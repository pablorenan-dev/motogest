// Teste do fluxo de pagamento com a maquininha de mentira (mock), em PostgreSQL temporário (PGlite).
// Nada aqui fala com banco real nem com maquininha real.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import express from 'express';
import jwt from 'jsonwebtoken';
import { PGlite } from '@electric-sql/pglite';
import pool from '../src/config/db.js';
import autenticar from '../src/middlewares/autenticar.js';
import vendas from '../src/routes/vendaRoutes.js';
import pagamentos from '../src/routes/pagamentoRoutes.js';

test('pagamento com provedor mock', async t => {
    const db = new PGlite();
    t.after(() => db.close());

    // O PGlite tem uma conexão só. Esta fila faz cada transação esperar a anterior terminar,
    // como as travas de linha fariam num Postgres de verdade, para testar cliques simultâneos.
    let fila = Promise.resolve();
    const adquirir = () => {
        let liberar;
        const anterior = fila;
        fila = new Promise(resolve => { liberar = resolve; });
        return anterior.then(() => liberar);
    };
    const executar = async (sql, valores) => {
        const result = await db.query(sql, valores);
        return { rows: result.rows, rowCount: result.affectedRows };
    };
    t.mock.method(pool, 'query', async (sql, valores) => {
        const liberar = await adquirir();
        try { return await executar(sql, valores); } finally { liberar(); }
    });
    t.mock.method(pool, 'connect', async () => {
        const liberar = await adquirir();
        let solto = false;
        return { query: executar, release() { if (!solto) { solto = true; liberar(); } } };
    });

    await db.exec(`
        CREATE TABLE organizacao (idorganizacao int PRIMARY KEY);
        INSERT INTO organizacao VALUES (1),(2);
        CREATE TABLE produto (idproduto serial PRIMARY KEY, nomeproduto text NOT NULL,
            descricaoproduto text, precoproduto numeric, quantidadeproduto int, quantidademinimaproduto int, idorganizacao int);
        INSERT INTO produto VALUES (100, 'Pastilha', null, 49.90, 10, 1, 1), (101, 'Óleo', null, 32.50, 5, 1, 1),
            (200, 'Peça da outra oficina', null, 10, 9, 1, 2);
        CREATE TABLE servico (idservico int PRIMARY KEY, idorganizacao int);
        INSERT INTO servico VALUES (1,1), (2,2);
        CREATE TABLE venda (idvenda serial PRIMARY KEY, idorganizacao int, idservico int, observacoes text, valortotal numeric, datavenda timestamp DEFAULT now());
        CREATE TABLE itemvenda (iditemvenda serial PRIMARY KEY, idvenda int REFERENCES venda, idproduto int REFERENCES produto, quantidade int, precounitario numeric);
    `);
    await db.exec(await readFile(new URL('../migrations/005_pagamentos.sql', import.meta.url), 'utf8'));

    process.env.JWT_SECRET = 'segredo-apenas-para-teste-local';
    process.env.NODE_ENV = 'test';
    process.env.PAGAMENTO_MOCK_HABILITADO = 'false';
    delete process.env.MOCK_PAGAMENTO_CENARIO;

    const app = express();
    app.use(express.json(), autenticar);
    app.use('/vendas', vendas);
    app.use('/pagamentos', pagamentos);
    const server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    t.after(() => new Promise(resolve => server.close(resolve)));

    async function api(method, path, body, status = 200, org = 1) {
        const token = jwt.sign({ idOrganizacao: org }, process.env.JWT_SECRET);
        const res = await fetch('http://127.0.0.1:' + server.address().port + path, {
            method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(body)
        });
        const dados = await res.json();
        assert.equal(res.status, status, method + ' ' + path + ' ' + JSON.stringify(dados));
        return dados;
    }
    const saldo = async id => (await db.query('SELECT quantidadeproduto FROM produto WHERE idproduto = $1', [id])).rows[0].quantidadeproduto;
    const totalVendas = async () => Number((await db.query('SELECT count(*)::int AS n FROM venda')).rows[0].n);

    let terminal;
    let chave = 0;
    const novaChave = () => 'clique-teste-' + String(++chave).padStart(4, '0');
    const cobrar = (cenarioMock, extra = {}) => ({
        chaveIdempotencia: novaChave(), idTerminal: terminal.idterminal, metodo: 'credito', parcelas: 1,
        itens: [{ idProduto: 100, quantidade: 1 }], cenarioMock, ...extra
    });

    await t.test('cadastro de CNPJ e maquininha, isolado por organização', async () => {
        await api('POST', '/pagamentos/empresas', { razaoSocial: 'MEI Teste', cnpj: '11.222.333/0001-82' }, 400);
        const empresa = await api('POST', '/pagamentos/empresas', { razaoSocial: 'MEI Teste', cnpj: '11.222.333/0001-81' }, 201);
        await api('POST', '/pagamentos/empresas', { razaoSocial: 'Repetida', cnpj: '11222333000181' }, 409);
        await api('POST', '/pagamentos/terminais', { idEmpresa: empresa.idempresa, provedor: 'mock', apelido: 'Outra' }, 404, 2);
        await api('POST', '/pagamentos/terminais', { idEmpresa: empresa.idempresa, provedor: 'cielo', apelido: 'X' }, 400);
        terminal = await api('POST', '/pagamentos/terminais', { idEmpresa: empresa.idempresa, provedor: 'mock', apelido: 'Mock balcão' }, 201);
        assert.equal((await api('GET', '/pagamentos/terminais', undefined, 200, 2)).length, 0);
        assert.equal((await api('GET', '/pagamentos/empresas')).length, 1);
    });

    await t.test('mock desligado ou em produção nunca aprova', async () => {
        const erro = await api('POST', '/pagamentos/intencoes', cobrar('aprovado'), 503);
        assert.match(erro.error, /Nenhuma cobrança foi feita/);
        process.env.PAGAMENTO_MOCK_HABILITADO = 'true';
        process.env.NODE_ENV = 'production';
        await api('POST', '/pagamentos/intencoes', cobrar('aprovado'), 503);
        assert.equal((await api('GET', '/pagamentos/status')).mockHabilitado, false);
        process.env.NODE_ENV = 'test';
        assert.equal((await api('GET', '/pagamentos/status')).mockHabilitado, true);
        assert.equal((await db.query('SELECT count(*)::int AS n FROM intencao_pagamento')).rows[0].n, 0);
        assert.equal(await saldo(100), 10);
    });

    await t.test('aprovado grava a venda uma vez, com o preço do cadastro', async () => {
        const pedido = cobrar('aprovado', { itens: [{ idProduto: 100, quantidade: 2, precoUnitario: 1 }, { idProduto: 101, quantidade: 1 }] });
        const { intencao } = await api('POST', '/pagamentos/intencoes', pedido, 201);
        assert.equal(intencao.estado, 'aprovado');
        assert.equal(intencao.valorcentavos, 2 * 4990 + 3250);
        assert.ok(intencao.idvenda);
        assert.equal(await saldo(100), 8);
        assert.equal(await saldo(101), 4);
        const venda = (await db.query('SELECT valortotal FROM venda WHERE idvenda = $1', [intencao.idvenda])).rows[0];
        assert.equal(Number(venda.valortotal), 132.30);

        // Reenvio do mesmo pedido (rede caiu e o navegador tentou de novo): mesma cobrança, sem nova venda
        const reenvio = await api('POST', '/pagamentos/intencoes', pedido, 200);
        assert.equal(reenvio.repetida, true);
        assert.equal(reenvio.intencao.idintencao, intencao.idintencao);
        assert.equal(await saldo(100), 8);
        // Mesma chave com carrinho diferente é bloqueada
        await api('POST', '/pagamentos/intencoes', { ...pedido, itens: [{ idProduto: 100, quantidade: 3 }] }, 409);
        // Consultar uma aprovada não grava outra venda
        await api('POST', '/pagamentos/intencoes/' + intencao.idintencao + '/consultar');
        assert.equal(await saldo(100), 8);
    });

    await t.test('duplo clique simultâneo gera uma cobrança e uma venda', async () => {
        const antes = await totalVendas();
        const pedido = cobrar('aprovado');
        const respostas = await Promise.all([1, 2, 3].map(async () => {
            const token = jwt.sign({ idOrganizacao: 1 }, process.env.JWT_SECRET);
            const res = await fetch('http://127.0.0.1:' + server.address().port + '/pagamentos/intencoes', {
                method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(pedido)
            });
            return { status: res.status, dados: await res.json() };
        }));
        assert.deepEqual(respostas.map(r => r.status).sort(), [200, 200, 201]);
        assert.equal(new Set(respostas.map(r => r.dados.intencao.idintencao)).size, 1);
        assert.equal(await totalVendas(), antes + 1);
        assert.equal(await saldo(100), 7);
    });

    await t.test('recusado não grava venda nem mexe no estoque', async () => {
        const antes = await totalVendas();
        const { intencao } = await api('POST', '/pagamentos/intencoes', cobrar('recusado'), 201);
        assert.equal(intencao.estado, 'recusado');
        assert.equal(intencao.idvenda, null);
        await api('POST', '/pagamentos/intencoes/' + intencao.idintencao + '/cancelar', {}, 409);
        assert.equal(await totalVendas(), antes);
        assert.equal(await saldo(100), 7);
    });

    await t.test('timeout fica desconhecido (não é recusa) e a consulta resolve', async () => {
        const { intencao } = await api('POST', '/pagamentos/intencoes', cobrar('timeout'), 201);
        assert.equal(intencao.estado, 'desconhecido');
        assert.equal(intencao.idvenda, null);
        assert.equal(await saldo(100), 7);
        const consultada = (await api('POST', '/pagamentos/intencoes/' + intencao.idintencao + '/consultar')).intencao;
        assert.equal(consultada.estado, 'aprovado');
        assert.ok(consultada.idvenda);
        assert.equal(await saldo(100), 6);
        await api('POST', '/pagamentos/intencoes/' + intencao.idintencao + '/consultar');
        assert.equal(await saldo(100), 6);
        const { eventos } = await api('GET', '/pagamentos/intencoes/' + intencao.idintencao);
        assert.deepEqual(eventos.map(e => e.tipo).slice(0, 5), ['criada', 'enviada', 'iniciar_erro', 'consultar', 'venda_finalizada']);
        assert.equal(eventos[2].estadonovo, 'desconhecido');

        const recusada = (await api('POST', '/pagamentos/intencoes', cobrar('timeout_recusado'), 201)).intencao;
        assert.equal(recusada.estado, 'desconhecido');
        assert.equal((await api('POST', '/pagamentos/intencoes/' + recusada.idintencao + '/consultar')).intencao.estado, 'recusado');

        const muda = (await api('POST', '/pagamentos/intencoes', cobrar('sem_resposta'), 201)).intencao;
        assert.equal((await api('POST', '/pagamentos/intencoes/' + muda.idintencao + '/consultar')).intencao.estado, 'desconhecido');
        assert.equal(await saldo(100), 6);
    });

    await t.test('cancelar, expirar e falha técnica', async () => {
        const aguardando = (await api('POST', '/pagamentos/intencoes', cobrar('processando'), 201)).intencao;
        assert.equal(aguardando.estado, 'processando');
        const cancelada = (await api('POST', '/pagamentos/intencoes/' + aguardando.idintencao + '/cancelar', {})).intencao;
        assert.equal(cancelada.estado, 'cancelado');
        assert.equal((await api('POST', '/pagamentos/intencoes/' + aguardando.idintencao + '/consultar')).intencao.estado, 'cancelado');

        const expira = (await api('POST', '/pagamentos/intencoes', cobrar('expirado'), 201)).intencao;
        assert.equal((await api('POST', '/pagamentos/intencoes/' + expira.idintencao + '/consultar')).intencao.estado, 'expirado');

        const falha = (await api('POST', '/pagamentos/intencoes', cobrar('falha_tecnica'), 201)).intencao;
        assert.equal(falha.estado, 'falha_tecnica');
        assert.equal(await saldo(100), 6);
    });

    await t.test('estoque insuficiente antes e depois de aprovar', async () => {
        await api('POST', '/pagamentos/intencoes', cobrar('aprovado', { itens: [{ idProduto: 101, quantidade: 99 }] }), 400);

        // Cobrança fica esperando o cliente; no meio, uma venda de balcão leva as últimas unidades
        const pedido = cobrar('processando', { itens: [{ idProduto: 101, quantidade: 4 }] });
        const { intencao } = await api('POST', '/pagamentos/intencoes', pedido, 201);
        await api('POST', '/vendas', { itens: [{ idProduto: 101, quantidade: 2 }] }, 201);
        const aprovada = (await api('POST', '/pagamentos/intencoes/' + intencao.idintencao + '/consultar')).intencao;
        assert.equal(aprovada.estado, 'aprovado');
        assert.equal(aprovada.idvenda, null);
        assert.match(aprovada.mensagem, /Estoque insuficiente/);
        assert.equal(await saldo(101), 2);
        // O operador cancela (no real seria estorno) e nada é gravado
        assert.equal((await api('POST', '/pagamentos/intencoes/' + intencao.idintencao + '/cancelar', {})).intencao.estado, 'cancelado');
        assert.equal(await saldo(101), 2);
    });

    await t.test('outra organização não vê nem mexe nas cobranças', async () => {
        const { intencao } = await api('POST', '/pagamentos/intencoes', cobrar('processando'), 201);
        const caminho = '/pagamentos/intencoes/' + intencao.idintencao;
        await api('GET', caminho, undefined, 404, 2);
        await api('POST', caminho + '/consultar', {}, 404, 2);
        await api('POST', caminho + '/cancelar', {}, 404, 2);
        await api('POST', '/pagamentos/intencoes', cobrar('aprovado'), 404, 2);
        await api('POST', '/pagamentos/intencoes', cobrar('aprovado', { itens: [{ idProduto: 200, quantidade: 1 }] }), 404);
        await api('POST', '/pagamentos/intencoes', cobrar('aprovado', { idServico: 2 }), 404);
        await api('POST', '/pagamentos/intencoes', cobrar('aprovado', { idOrganizacao: 2 }), 403);
        assert.equal((await api('GET', '/pagamentos/intencoes', undefined, 200, 2)).length, 0);
        await api('GET', '/pagamentos/intencoes/nao-e-uuid', undefined, 400);
        await api('POST', caminho + '/cancelar', {});
    });

    await t.test('validações do pedido', async () => {
        for (const alteracao of [{ chaveIdempotencia: 'curta' }, { metodo: 'boleto' }, { metodo: 'debito', parcelas: 3 },
            { parcelas: 13 }, { cenarioMock: 'inventado' }, { itens: [] }, { itens: [{ idProduto: 100, quantidade: 0 }] }])
            await api('POST', '/pagamentos/intencoes', { ...cobrar('aprovado'), ...alteracao }, 400);
    });

    await t.test('venda manual: preço do cadastro, exclusão devolve estoque, isolamento', async () => {
        const criada = await api('POST', '/vendas', { itens: [{ idProduto: 100, quantidade: 1, precoUnitario: '0.01' }, { idProduto: 100, quantidade: 1 }] }, 201);
        assert.equal(criada.valortotal, 99.8);
        assert.equal(await saldo(100), 4);
        await api('DELETE', '/vendas/' + criada.idvenda, undefined, 404, 2);
        await api('DELETE', '/vendas/' + criada.idvenda);
        assert.equal(await saldo(100), 6);
        await api('DELETE', '/vendas/' + criada.idvenda, undefined, 404);

        // Venda paga por cartão não é apagada por aqui
        const { idvenda } = (await db.query("SELECT idvenda FROM intencao_pagamento WHERE idvenda IS NOT NULL LIMIT 1")).rows[0];
        await api('DELETE', '/vendas/' + idvenda, undefined, 409);

        await api('POST', '/vendas', { itens: [{ idProduto: 200, quantidade: 1 }] }, 404);
        await api('POST', '/vendas', { idServico: 2, itens: [{ idProduto: 100, quantidade: 1 }] }, 404);
        await api('POST', '/vendas', { itens: [{ idProduto: 'abc', quantidade: 1 }] }, 400);
        await api('GET', '/vendas/2', undefined, 403);
        assert.equal(await saldo(100), 6);
        assert.equal(await saldo(200), 9);
    });
});
