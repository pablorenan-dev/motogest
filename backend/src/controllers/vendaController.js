import pool from '../config/db.js';
import { ErroVenda, agruparItens, travarProdutos, gravarVenda, centavosParaReais } from '../services/vendaService.js';

export const getVendas = async (req, res) => {
    const { idOrganizacao } = req.usuario;
    if (req.params.idOrganizacao !== String(idOrganizacao)) return res.status(403).json({ error: 'Organização inválida.' });

    try {
        const result = await pool.query(
            `SELECT
                v.idvenda,
                v.idorganizacao,
                v.idservico,
                v.datavenda,
                v.valortotal,
                v.observacoes,
                COALESCE(
                    json_agg(
                        json_build_object(
                            'iditemvenda', iv.iditemvenda,
                            'idproduto', iv.idproduto,
                            'nomeproduto', p.nomeproduto,
                            'quantidade', iv.quantidade,
                            'precounitario', iv.precounitario
                        )
                    ) FILTER (WHERE iv.iditemvenda IS NOT NULL),
                    '[]'
                ) AS itens
            FROM venda v
            LEFT JOIN itemvenda iv ON v.idvenda = iv.idvenda
            LEFT JOIN produto p ON iv.idproduto = p.idproduto AND p.idorganizacao = v.idorganizacao
            WHERE v.idorganizacao = $1
            GROUP BY v.idvenda
            ORDER BY v.datavenda DESC`,
            [idOrganizacao]
        );

        return res.status(200).json(result.rows);

    } catch (error) {
        console.error(error);
        return res.status(500).json({ error: 'Erro interno do servidor.' });
    }
};

export const criarVenda = async (req, res) => {
    const { idOrganizacao } = req.usuario;
    const { idServico, observacoes, itens } = req.body;

    if (req.body.idOrganizacao != null && String(req.body.idOrganizacao) !== String(idOrganizacao))
        return res.status(403).json({ error: 'Organização inválida.' });
    if (!idOrganizacao) return res.status(403).json({ error: 'Organização inválida.' });

    // O navegador ainda manda precoUnitario, mas ele é ignorado: o preço vem do cadastro do produto.
    let itensAgrupados;
    try {
        itensAgrupados = agruparItens(itens);
    } catch (error) {
        return res.status(error.status ?? 400).json({ error: error.message });
    }

    const client = await pool.connect();

    try {
        await client.query('BEGIN');

        if (idServico != null) {
            const servico = await client.query(
                'SELECT 1 FROM servico WHERE idservico = $1 AND idorganizacao = $2',
                [idServico, idOrganizacao]
            );
            if (servico.rows.length === 0) throw new ErroVenda(404, 'Serviço não encontrado.');
        }

        const produtos = await travarProdutos(client, idOrganizacao, itensAgrupados);
        const { idVenda, totalCentavos } = await gravarVenda(client, { idOrganizacao, idServico, observacoes, itens: produtos });

        await client.query('COMMIT');

        return res.status(201).json({
            message: 'Venda registrada com sucesso.',
            idvenda: idVenda,
            valortotal: Number(centavosParaReais(totalCentavos))
        });

    } catch (error) {
        await client.query('ROLLBACK');
        return responderErro(res, error);
    } finally {
        client.release();
    }
};

// Exclui a venda e devolve as peças ao estoque, tudo na mesma transação.
// Venda paga por cartão não pode ser apagada por aqui: o pagamento precisa ser cancelado/estornado antes.
export const deletarVenda = async (req, res) => {
    const { idVenda } = req.params;
    const { idOrganizacao } = req.usuario;

    const client = await pool.connect();

    try {
        await client.query('BEGIN');

        const venda = await client.query(
            'SELECT idvenda FROM venda WHERE idvenda = $1 AND idorganizacao = $2 FOR UPDATE',
            [idVenda, idOrganizacao]
        );
        if (venda.rows.length === 0) throw new ErroVenda(404, 'Venda não encontrada.');

        // A tabela de pagamentos só existe depois da migration 005.
        const temPagamentos = await client.query("SELECT to_regclass('intencao_pagamento') IS NOT NULL AS existe");
        if (temPagamentos.rows[0].existe) {
            const paga = await client.query('SELECT 1 FROM intencao_pagamento WHERE idvenda = $1', [idVenda]);
            if (paga.rows.length > 0) {
                throw new ErroVenda(409, 'Esta venda foi paga por cartão. Cancele o pagamento antes de excluir.');
            }
        }

        // Trava os produtos em ordem fixa antes de devolver o saldo
        const itens = await client.query(
            `SELECT iv.idproduto, sum(iv.quantidade)::int AS quantidade
             FROM itemvenda iv
             WHERE iv.idvenda = $1
             GROUP BY iv.idproduto
             ORDER BY iv.idproduto`,
            [idVenda]
        );
        for (const item of itens.rows) {
            await client.query(
                'SELECT 1 FROM produto WHERE idproduto = $1 AND idorganizacao = $2 FOR UPDATE',
                [item.idproduto, idOrganizacao]
            );
            await client.query(
                'UPDATE produto SET quantidadeproduto = COALESCE(quantidadeproduto, 0) + $1 WHERE idproduto = $2 AND idorganizacao = $3',
                [item.quantidade, item.idproduto, idOrganizacao]
            );
        }

        await client.query('DELETE FROM itemvenda WHERE idvenda = $1', [idVenda]);
        await client.query('DELETE FROM venda WHERE idvenda = $1 AND idorganizacao = $2', [idVenda, idOrganizacao]);

        await client.query('COMMIT');
        return res.status(200).json({ message: 'Venda deletada e estoque devolvido com sucesso.' });

    } catch (error) {
        await client.query('ROLLBACK');
        return responderErro(res, error);
    } finally {
        client.release();
    }
};

function responderErro(res, error) {
    if (error instanceof ErroVenda) return res.status(error.status).json({ error: error.message });
    // 22P02 = texto que não converte para o tipo do id (ex.: "abc" num id inteiro)
    if (error?.code === '22P02') return res.status(400).json({ error: 'Identificador inválido.' });
    console.error(error);
    return res.status(500).json({ error: 'Erro interno do servidor.' });
}
