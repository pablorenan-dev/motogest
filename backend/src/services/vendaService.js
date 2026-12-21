// Regras de venda compartilhadas pela venda manual (balcão) e pela venda paga com cartão.
// Tudo aqui roda dentro de uma transação aberta por quem chama (recebe o "client" do pool).

export class ErroVenda extends Error {
    constructor(status, mensagem) {
        super(mensagem);
        this.status = status;
    }
}

// Junta itens repetidos do mesmo produto e valida as quantidades.
// Devolve uma lista ordenada pelo id, para travar as linhas sempre na mesma ordem
// e evitar deadlock entre duas vendas ao mesmo tempo.
export function agruparItens(itens) {
    if (!Array.isArray(itens) || itens.length === 0) {
        throw new ErroVenda(400, 'Informe itens com quantidade válida.');
    }

    const porProduto = new Map();
    for (const item of itens) {
        const quantidade = Number(item?.quantidade);
        if (item?.idProduto == null || item.idProduto === '' || !Number.isSafeInteger(quantidade) || quantidade <= 0) {
            throw new ErroVenda(400, 'Informe itens com quantidade válida.');
        }
        const chave = String(item.idProduto);
        porProduto.set(chave, (porProduto.get(chave) ?? 0) + quantidade);
    }

    return [...porProduto.entries()]
        .map(([idProduto, quantidade]) => ({ idProduto, quantidade }))
        .sort((a, b) => a.idProduto.localeCompare(b.idProduto, 'en', { numeric: true }));
}

// Lê os produtos da organização travando as linhas (FOR UPDATE) e confere o saldo.
// O preço sempre vem do banco, nunca do navegador.
// Devolve [{ idProduto, quantidade, precoCentavos, nome }].
export async function travarProdutos(client, idOrganizacao, itensAgrupados) {
    const resultado = [];
    for (const item of itensAgrupados) {
        const produto = await client.query(
            `SELECT idproduto, nomeproduto, quantidadeproduto,
                    round(COALESCE(precoproduto, 0) * 100)::bigint AS precocentavos
             FROM produto
             WHERE idproduto = $1 AND idorganizacao = $2
             FOR UPDATE`,
            [item.idProduto, idOrganizacao]
        );

        if (produto.rows.length === 0) {
            throw new ErroVenda(404, `Produto ${item.idProduto} não encontrado.`);
        }

        const linha = produto.rows[0];
        const disponivel = Number(linha.quantidadeproduto ?? 0);
        if (disponivel < item.quantidade) {
            throw new ErroVenda(400,
                `Estoque insuficiente para "${linha.nomeproduto}". Disponível: ${disponivel}, solicitado: ${item.quantidade}.`);
        }

        resultado.push({
            idProduto: linha.idproduto,
            quantidade: item.quantidade,
            precoCentavos: Number(linha.precocentavos),
            nome: linha.nomeproduto
        });
    }
    return resultado;
}

// Grava a venda, os itens e baixa o estoque. Os produtos já devem estar travados
// por travarProdutos na mesma transação. Valores em centavos para não perder precisão.
export async function gravarVenda(client, { idOrganizacao, idServico, observacoes, itens }) {
    const totalCentavos = itens.reduce((soma, item) => soma + item.quantidade * item.precoCentavos, 0);

    const venda = await client.query(
        'INSERT INTO venda (idorganizacao, idservico, observacoes, valortotal) VALUES ($1, $2, $3, $4) RETURNING idvenda',
        [idOrganizacao, idServico ?? null, observacoes ?? null, centavosParaReais(totalCentavos)]
    );
    const idVenda = venda.rows[0].idvenda;

    for (const item of itens) {
        await client.query(
            'INSERT INTO itemvenda (idvenda, idproduto, quantidade, precounitario) VALUES ($1, $2, $3, $4)',
            [idVenda, item.idProduto, item.quantidade, centavosParaReais(item.precoCentavos)]
        );
        await client.query(
            'UPDATE produto SET quantidadeproduto = quantidadeproduto - $1 WHERE idproduto = $2 AND idorganizacao = $3',
            [item.quantidade, item.idProduto, idOrganizacao]
        );
    }

    return { idVenda, totalCentavos };
}

// 1234 -> "12.34" (texto, para o numeric do Postgres não passar por float)
export function centavosParaReais(centavos) {
    const sinal = centavos < 0 ? '-' : '';
    const absoluto = Math.abs(centavos);
    return `${sinal}${Math.floor(absoluto / 100)}.${String(absoluto % 100).padStart(2, '0')}`;
}
