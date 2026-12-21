// Fluxo de cobrança na maquininha.
// Regra de ouro: a venda só é gravada (e o estoque só baixa) UMA vez, depois de "aprovado".
// Nunca seguramos uma transação do banco aberta enquanto esperamos a maquininha.
import { createHash } from 'node:crypto';
import pool from '../../config/db.js';
import { ErroVenda, agruparItens, travarProdutos, gravarVenda } from '../vendaService.js';
import { ErroProvedor, obterProvedor, comTempoLimite } from './provedores.js';
import { EM_ABERTO, podeMudar } from './estados.js';
import { CENARIOS } from './provedorMock.js';

const METODOS = ['credito', 'debito', 'pix'];

const COLUNAS = `idintencao, idorganizacao, idempresa, idterminal, provedor, chaveidempotencia, valorcentavos,
    metodo, parcelas, estado, idexterno, mensagem, itens, idservico, observacoes, idvenda, criacao, atualizacao, finalizadaem`;

export async function buscarIntencao(executor, idOrganizacao, idIntencao, { travar = false } = {}) {
    const result = await executor.query(
        `SELECT ${COLUNAS}, hashpedido FROM intencao_pagamento
         WHERE idintencao = $1 AND idorganizacao = $2 ${travar ? 'FOR UPDATE' : ''}`,
        [idIntencao, idOrganizacao]
    );
    return result.rows[0] ?? null;
}

export async function listarEventos(idIntencao) {
    const result = await pool.query(
        `SELECT tipo, estadoanterior, estadonovo, detalhe, criacao FROM evento_pagamento
         WHERE idintencao = $1 ORDER BY idevento`,
        [idIntencao]
    );
    return result.rows;
}

function publico(intencao) {
    if (!intencao) return intencao;
    const { hashpedido, ...resto } = intencao;
    return { ...resto, valorcentavos: Number(resto.valorcentavos) };
}

async function registrarEvento(executor, idIntencao, tipo, estadoAnterior, estadoNovo, detalhe) {
    await executor.query(
        `INSERT INTO evento_pagamento (idintencao, tipo, estadoanterior, estadonovo, detalhe)
         VALUES ($1, $2, $3, $4, $5)`,
        [idIntencao, tipo, estadoAnterior, estadoNovo, detalhe == null ? null : JSON.stringify(detalhe)]
    );
}

// Muda o estado só se ninguém mudou antes (compara o estado atual no WHERE).
// Devolve a intenção atualizada, ou a atual sem mudança se a troca não era permitida.
async function mudarEstado(intencao, novoEstado, tipo, { idExterno, mensagem, detalhe } = {}) {
    if (!podeMudar(intencao.estado, novoEstado)) {
        await registrarEvento(pool, intencao.idintencao, 'mudanca_ignorada', intencao.estado, novoEstado, { tipo, mensagem });
        return intencao;
    }
    const result = await pool.query(
        `UPDATE intencao_pagamento
         SET estado = $3, idexterno = COALESCE($4, idexterno), mensagem = COALESCE($5, mensagem), atualizacao = now()
         WHERE idintencao = $1 AND estado = $2 AND (estado <> 'aprovado' OR idvenda IS NULL)
         RETURNING ${COLUNAS}, hashpedido`,
        [intencao.idintencao, intencao.estado, novoEstado, idExterno ?? null, mensagem ?? null]
    );
    if (result.rows.length === 0) {
        // Outra requisição mudou antes; devolve o que está gravado
        return buscarIntencao(pool, intencao.idorganizacao, intencao.idintencao);
    }
    await registrarEvento(pool, intencao.idintencao, tipo, intencao.estado, novoEstado, { mensagem, ...detalhe });
    return result.rows[0];
}

// Converte a resposta (ou o erro) da maquininha em mudança de estado.
// No envio (tipo "iniciar"): sem resposta -> desconhecido; rejeitada antes de cobrar -> falha_tecnica.
// Na consulta: sem resposta não muda nada, só fica registrado no histórico.
async function aplicarResposta(intencao, chamada, tipo) {
    try {
        const resposta = await comTempoLimite(chamada());
        return await mudarEstado(intencao, resposta.estado, tipo, { idExterno: resposta.idExterno, mensagem: resposta.mensagem });
    } catch (error) {
        const conhecido = error instanceof ErroProvedor;
        if (!conhecido) console.error(error);
        const mensagem = conhecido ? error.message : 'Erro inesperado ao falar com a maquininha.';

        if (tipo === 'iniciar' && intencao.estado === 'processando') {
            const novo = conhecido && error.codigo === 'rejeitado' ? 'falha_tecnica' : 'desconhecido';
            return mudarEstado(intencao, novo, tipo + '_erro', { mensagem });
        }
        await registrarEvento(pool, intencao.idintencao, tipo + '_sem_resposta', intencao.estado, intencao.estado, { mensagem });
        return intencao;
    }
}

// Grava a venda de uma intenção aprovada. Pode ser chamada várias vezes: só a primeira grava.
export async function finalizarVenda(idOrganizacao, idIntencao) {
    const client = await pool.connect();
    let erroVenda = null;
    let finalizada = false;
    try {
        await client.query('BEGIN');
        const intencao = await buscarIntencao(client, idOrganizacao, idIntencao, { travar: true });
        if (!intencao || intencao.estado !== 'aprovado' || intencao.idvenda != null) {
            await client.query('ROLLBACK');
        } else {
            const congelados = intencao.itens; // [{ idProduto, quantidade, precoCentavos }]
            const travados = await travarProdutos(client, idOrganizacao, agruparItens(congelados));
            const precoPorProduto = new Map(congelados.map(item => [String(item.idProduto), item.precoCentavos]));
            const itens = travados.map(item => ({ ...item, precoCentavos: precoPorProduto.get(String(item.idProduto)) }));

            const { idVenda, totalCentavos } = await gravarVenda(client, {
                idOrganizacao,
                idServico: intencao.idservico,
                observacoes: intencao.observacoes,
                itens
            });
            if (totalCentavos !== Number(intencao.valorcentavos)) {
                throw new Error(`Total da venda (${totalCentavos}) diferente do cobrado (${intencao.valorcentavos}).`);
            }

            await client.query(
                'UPDATE intencao_pagamento SET idvenda = $2, finalizadaem = now(), atualizacao = now() WHERE idintencao = $1',
                [idIntencao, idVenda]
            );
            await registrarEvento(client, idIntencao, 'venda_finalizada', 'aprovado', 'aprovado', { idvenda: String(idVenda) });
            await client.query('COMMIT');
            finalizada = true;
        }
    } catch (error) {
        await client.query('ROLLBACK');
        if (!(error instanceof ErroVenda)) throw error;
        erroVenda = error;
    } finally {
        client.release();
    }

    if (erroVenda) {
        // Pagamento aprovado, mas a venda não fechou (ex.: alguém vendeu a última peça no meio).
        // Fica aprovado sem venda: o operador consulta de novo depois de ajustar, ou cancela.
        await pool.query('UPDATE intencao_pagamento SET mensagem = $2, atualizacao = now() WHERE idintencao = $1',
            [idIntencao, 'Pago, mas a venda não foi gravada: ' + erroVenda.message]);
        await registrarEvento(pool, idIntencao, 'venda_nao_finalizada', 'aprovado', 'aprovado', { erro: erroVenda.message });
    }
    return { intencao: await buscarIntencao(pool, idOrganizacao, idIntencao), finalizada, erro: erroVenda?.message };
}

function validarPedido(corpo) {
    const { chaveIdempotencia, idTerminal, metodo, cenarioMock } = corpo ?? {};
    const parcelas = corpo?.parcelas == null ? 1 : Number(corpo.parcelas);

    if (typeof chaveIdempotencia !== 'string' || chaveIdempotencia.length < 8 || chaveIdempotencia.length > 100) {
        throw new ErroVenda(400, 'Envie uma chaveIdempotencia (texto de 8 a 100 caracteres) gerada uma vez por clique de cobrança.');
    }
    if (idTerminal == null || idTerminal === '') throw new ErroVenda(400, 'Informe o idTerminal.');
    if (!METODOS.includes(metodo)) throw new ErroVenda(400, 'Método deve ser credito, debito ou pix.');
    if (!Number.isSafeInteger(parcelas) || parcelas < 1 || parcelas > 12 || (metodo !== 'credito' && parcelas !== 1)) {
        throw new ErroVenda(400, 'Parcelas inválidas (1 a 12, e só no crédito).');
    }
    if (cenarioMock != null && !CENARIOS.includes(cenarioMock)) {
        throw new ErroVenda(400, 'cenarioMock inválido. Use: ' + CENARIOS.join(', ') + '.');
    }
    return { chaveIdempotencia, idTerminal: String(idTerminal), metodo, parcelas, cenarioMock };
}

// Cria a cobrança e manda para a maquininha. Repetir a mesma chaveIdempotencia
// (duplo clique, reenvio da rede) devolve a mesma cobrança sem cobrar de novo.
export async function criarIntencao(idOrganizacao, corpo) {
    if (corpo?.idOrganizacao != null && String(corpo.idOrganizacao) !== String(idOrganizacao)) {
        throw new ErroVenda(403, 'Organização inválida.');
    }
    const pedido = validarPedido(corpo);
    const itensAgrupados = agruparItens(corpo.itens);
    const idServico = corpo.idServico ?? null;
    const observacoes = corpo.observacoes ?? null;

    const hashPedido = createHash('sha256').update(JSON.stringify({
        idTerminal: pedido.idTerminal, metodo: pedido.metodo, parcelas: pedido.parcelas,
        itens: itensAgrupados, idServico: idServico == null ? null : String(idServico), observacoes
    })).digest('hex');

    const repetida = async () => {
        const existente = await pool.query(
            `SELECT ${COLUNAS}, hashpedido FROM intencao_pagamento WHERE idorganizacao = $1 AND chaveidempotencia = $2`,
            [idOrganizacao, pedido.chaveIdempotencia]
        );
        const linha = existente.rows[0];
        if (!linha) return null;
        if (linha.hashpedido !== hashPedido) {
            throw new ErroVenda(409, 'Esta chaveIdempotencia já foi usada em outra cobrança com dados diferentes.');
        }
        return { intencao: publico(linha), repetida: true };
    };

    const jaExiste = await repetida();
    if (jaExiste) return jaExiste;

    // Terminal e CNPJ precisam ser da organização e estar ativos
    const terminal = (await pool.query(
        `SELECT t.idterminal, t.idempresa, t.provedor FROM terminal_pagamento t
         JOIN empresa_vendedora e ON e.idempresa = t.idempresa AND e.idorganizacao = t.idorganizacao
         WHERE t.idterminal = $1 AND t.idorganizacao = $2 AND t.ativo AND e.ativo`,
        [pedido.idTerminal, idOrganizacao]
    )).rows[0];
    if (!terminal) throw new ErroVenda(404, 'Maquininha não encontrada ou inativa.');

    // Falha cedo, antes de gravar qualquer coisa, se o provedor não existe neste ambiente
    const provedor = obterProvedor(terminal.provedor);

    const client = await pool.connect();
    let intencao;
    try {
        await client.query('BEGIN');

        if (idServico != null) {
            const servico = await client.query('SELECT 1 FROM servico WHERE idservico = $1 AND idorganizacao = $2', [idServico, idOrganizacao]);
            if (servico.rows.length === 0) throw new ErroVenda(404, 'Serviço não encontrado.');
        }

        // Confere saldo e congela o preço do cadastro. Não reserva estoque: a baixa é na aprovação.
        const produtos = await travarProdutos(client, idOrganizacao, itensAgrupados);
        const itens = produtos.map(p => ({ idProduto: String(p.idProduto), quantidade: p.quantidade, precoCentavos: p.precoCentavos }));
        const valorCentavos = itens.reduce((soma, item) => soma + item.quantidade * item.precoCentavos, 0);
        if (valorCentavos <= 0) throw new ErroVenda(400, 'O valor da cobrança precisa ser maior que zero.');

        const inserida = await client.query(
            `INSERT INTO intencao_pagamento (idorganizacao, idempresa, idterminal, provedor, chaveidempotencia, hashpedido,
                valorcentavos, metodo, parcelas, itens, idservico, observacoes)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
             ON CONFLICT (idorganizacao, chaveidempotencia) DO NOTHING
             RETURNING ${COLUNAS}, hashpedido`,
            [idOrganizacao, terminal.idempresa, terminal.idterminal, terminal.provedor, pedido.chaveIdempotencia, hashPedido,
                valorCentavos, pedido.metodo, pedido.parcelas, JSON.stringify(itens), idServico, observacoes]
        );

        if (inserida.rows.length === 0) {
            // Duas requisições com a mesma chave ao mesmo tempo: a outra ganhou
            await client.query('ROLLBACK');
        } else {
            intencao = inserida.rows[0];
            await registrarEvento(client, intencao.idintencao, 'criada', null, 'pendente', { valorcentavos: valorCentavos });
            await client.query('COMMIT');
        }
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
    if (!intencao) return await repetida();

    // A partir daqui a cobrança foi enviada: qualquer silêncio vira "desconhecido", nunca "recusado"
    intencao = await mudarEstado(intencao, 'processando', 'enviada');
    intencao = await aplicarResposta(intencao, () => provedor.iniciar({ intencao, cenario: pedido.cenarioMock }), 'iniciar');

    if (intencao.estado === 'aprovado') {
        const resultado = await finalizarVenda(idOrganizacao, intencao.idintencao);
        intencao = resultado.intencao;
    }
    return { intencao: publico(intencao), repetida: false };
}

// Pergunta à maquininha como ficou uma cobrança em aberto. Também reprocessa
// uma cobrança aprovada cuja venda não foi gravada (ex.: queda no meio).
export async function consultarIntencao(idOrganizacao, idIntencao) {
    let intencao = await buscarIntencao(pool, idOrganizacao, idIntencao);
    if (!intencao) throw new ErroVenda(404, 'Cobrança não encontrada.');

    if (['processando', 'desconhecido'].includes(intencao.estado)) {
        const provedor = obterProvedor(intencao.provedor);
        intencao = await aplicarResposta(intencao, () => provedor.consultar({ intencao }), 'consultar');
    }
    if (intencao.estado === 'aprovado' && intencao.idvenda == null) {
        intencao = (await finalizarVenda(idOrganizacao, intencao.idintencao)).intencao;
    }
    return publico(intencao);
}

// Cancela uma cobrança que ainda não virou venda.
export async function cancelarIntencao(idOrganizacao, idIntencao) {
    let intencao = await buscarIntencao(pool, idOrganizacao, idIntencao);
    if (!intencao) throw new ErroVenda(404, 'Cobrança não encontrada.');
    if (intencao.estado === 'cancelado') return publico(intencao);
    if (intencao.idvenda != null) {
        throw new ErroVenda(409, 'Pagamento aprovado e venda gravada. Estorno ainda não existe neste piloto.');
    }
    if (!EM_ABERTO.includes(intencao.estado) && intencao.estado !== 'aprovado') {
        throw new ErroVenda(409, `Cobrança já está "${intencao.estado}" e não pode ser cancelada.`);
    }

    if (intencao.estado === 'pendente') {
        // Ainda não foi para a maquininha
        return publico(await mudarEstado(intencao, 'cancelado', 'cancelada', { mensagem: 'Cancelada antes do envio.' }));
    }

    const provedor = obterProvedor(intencao.provedor);
    let resposta;
    try {
        resposta = await comTempoLimite(provedor.cancelar({ intencao }));
    } catch (error) {
        if (!(error instanceof ErroProvedor)) throw error;
        await registrarEvento(pool, intencao.idintencao, 'cancelar_sem_resposta', intencao.estado, intencao.estado, { mensagem: error.message });
        throw new ErroVenda(502, 'A maquininha não confirmou o cancelamento. Consulte a cobrança de novo antes de tentar outra vez.');
    }
    intencao = await mudarEstado(intencao, resposta.estado, 'cancelada', { mensagem: resposta.mensagem });
    return publico(intencao);
}

export async function listarIntencoes(idOrganizacao) {
    const result = await pool.query(
        `SELECT ${COLUNAS} FROM intencao_pagamento WHERE idorganizacao = $1 ORDER BY criacao DESC LIMIT 100`,
        [idOrganizacao]
    );
    return result.rows.map(publico);
}
