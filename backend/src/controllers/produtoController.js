import pool from '../config/db.js';

const campos = [
    'nomeProduto', 'precoProduto', 'quantidadeProduto', 'quantidadeMinimaProduto', 'descricaoProduto',
    'sku', 'codigofabricante', 'codigobarras', 'marca', 'categoria', 'subcategoria', 'compatibilidade',
    'localizacao', 'fotourl', 'precocusto', 'unidadecomercial', 'ncm', 'cest', 'origemfiscal',
    'idcategoria', 'idsubcategoria'
];

function normalizar(campo, entrada) {
    const valor = typeof entrada === 'string' ? entrada.trim() : entrada;
    const vazio = valor == null || valor === '';
    if (campo === 'quantidadeProduto' || campo === 'quantidadeMinimaProduto') {
        if (vazio) return 0;
        if (!['string', 'number'].includes(typeof valor) || !/^\d+$/.test(valor) || Number(valor) > 2147483647)
            throw new Error('Informe uma quantidade inteira maior ou igual a zero.');
        return Number(valor);
    }
    if (campo === 'precoProduto' || campo === 'precocusto') {
        if (vazio && campo === 'precocusto') return null;
        if (!['string', 'number'].includes(typeof valor) || !/^\d{1,12}([.,]\d{1,2})?$/.test(valor))
            throw new Error('Informe um preço válido com até duas casas decimais.');
        return String(valor).replace(',', '.');
    }
    if (vazio && campo !== 'nomeProduto') return null;
    if (typeof valor !== 'string' || !valor || valor.includes('\0')) throw new Error('Texto inválido no campo ' + campo + '.');
    if (campo === 'ncm' && !/^\d{8}$/.test(valor)) throw new Error('O NCM deve conter 8 dígitos.');
    if (campo === 'cest' && !/^\d{7}$/.test(valor)) throw new Error('O CEST deve conter 7 dígitos.');
    if (campo === 'fotourl') {
        let url;
        try { url = new URL(valor); } catch { throw new Error('URL da foto inválida.'); }
        if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password)
            throw new Error('Informe uma URL HTTP ou HTTPS para a foto.');
    }
    return valor;
}

function falha(res, erro) {
    if (['22P02', '23514'].includes(erro.code) || (erro.code === '23503' && /categoria/.test(erro.constraint ?? '')))
        return res.status(400).json({ error: 'Confira a categoria e a subcategoria selecionadas.' });
    if (erro.code === '23503') return res.status(409).json({ error: 'Produto vinculado a outro registro.' });
    return res.status(500).json({ error: 'Erro ao acessar os produtos.' });
}

export async function getProdutos(req, res) {
    const org = req.usuario.idOrganizacao;
    if (String(org) !== req.params.idOrganizacao) return res.status(403).json({ error: 'Organização inválida.' });
    try {
        const result = await pool.query(`SELECT p.*, COALESCE(c.nome,p.categoria) AS categoria,
            COALESCE(s.nome,p.subcategoria) AS subcategoria, c.cor AS corcategoria, f.idproduto IS NOT NULL AS temfoto FROM produto p
            LEFT JOIN categoria c ON c.idcategoria=p.idcategoria AND c.idorganizacao=p.idorganizacao
            LEFT JOIN subcategoria s ON s.idsubcategoria=p.idsubcategoria AND s.idcategoria=p.idcategoria
            LEFT JOIN produto_foto f USING (idproduto) WHERE p.idorganizacao = $1 ORDER BY p.nomeproduto`, [org]);
        return res.json(result.rows);
    } catch (erro) {
        // Durante a preparação da migration 003, os módulos existentes ainda consultam o estoque.
        if (erro.code === '42P01') {
            try {
                const legado = await pool.query(`SELECT p.*, f.idproduto IS NOT NULL AS temfoto
                    FROM produto p LEFT JOIN produto_foto f USING (idproduto)
                    WHERE p.idorganizacao=$1 ORDER BY p.nomeproduto`, [org]);
                return res.json(legado.rows);
            } catch (erroLegado) { return falha(res, erroLegado); }
        }
        return falha(res, erro);
    }
}

export async function getFoto(req, res) {
    try {
        const result = await pool.query(`SELECT f.imagem FROM produto_foto f JOIN produto p USING (idproduto)
            WHERE p.idproduto = $1 AND p.idorganizacao = $2`, [req.params.idproduto, req.usuario.idOrganizacao]);
        if (!result.rows.length) return res.sendStatus(404);
        return res.set('Cache-Control', 'private, no-store').type('image/webp').send(Buffer.from(result.rows[0].imagem));
    } catch (erro) { return falha(res, erro); }
}

async function salvar(req, res, criar) {
    const org = req.usuario.idOrganizacao;
    const body = req.body || {};
    if (!org || (body.idOrganizacao != null && String(body.idOrganizacao) !== String(org)))
        return res.status(403).json({ error: 'Organização inválida.' });

    if (req.fotoProduto) body.fotourl = null;
    const enviados = campos.filter(c => Object.hasOwn(body, c) ||
        (criar && ['nomeProduto','precoProduto','quantidadeProduto','quantidadeMinimaProduto'].includes(c)));
    if (!enviados.length) return res.status(400).json({ error: 'Informe os campos a atualizar.' });
    let valores;
    try {
        valores = enviados.map(c => normalizar(c, body[c]));
    } catch (erro) { return res.status(400).json({ error: erro.message }); }

    // Os nomes de coluna vêm exclusivamente da lista fixa acima.
    const colunas = enviados.map(c => c.toLowerCase());
    const orgParam = '$' + valores.push(org);
    try {
        let gravarProduto;
        if (criar) {
            const params = valores.map((_, i) => '$' + (i + 1));
            gravarProduto = `INSERT INTO produto (${colunas.join(', ')}, idorganizacao) VALUES (${params.join(', ')})`;
        } else {
            const atribuicoes = colunas.map((c, i) => c + ' = $' + (i + 1));
            const idParam = '$' + valores.push(req.params.idproduto);
            gravarProduto = `UPDATE produto SET ${atribuicoes.join(', ')}
                WHERE idorganizacao = ${orgParam} AND idproduto = ${idParam}`;
        }
        // Uma única instrução mantém a peça e sua foto na mesma transação.
        let gravarFoto = '';
        if (req.fotoProduto) {
            const fotoParam = '$' + valores.push(req.fotoProduto);
            gravarFoto = `, foto AS (INSERT INTO produto_foto (idproduto, imagem)
                SELECT idproduto, ${fotoParam} FROM salvo
                ON CONFLICT (idproduto) DO UPDATE SET imagem = EXCLUDED.imagem)`;
        } else if (!criar && Object.hasOwn(body, 'fotourl')) {
            gravarFoto = ', foto AS (DELETE FROM produto_foto WHERE idproduto IN (SELECT idproduto FROM salvo))';
        }
        const result = await pool.query(`WITH salvo AS (${gravarProduto} RETURNING *)${gravarFoto} SELECT * FROM salvo`, valores);
        if (!result.rows.length) return res.status(404).json({ error: 'Produto não encontrado.' });
        if (criar) return res.status(201).json({ message: 'Produto cadastrado com sucesso.' });
        return res.json({ message: 'Produto atualizado com sucesso.', produto: result.rows[0] });
    } catch (erro) { return falha(res, erro); }
}

export const criarProduto = (req, res) => salvar(req, res, true);
export const editarProduto = (req, res) => salvar(req, res, false);

export async function deletarProduto(req, res) {
    try {
        const result = await pool.query('DELETE FROM produto WHERE idproduto = $1 AND idorganizacao = $2',
            [req.params.idproduto, req.usuario.idOrganizacao]);
        if (!result.rowCount) return res.status(404).json({ error: 'Produto não encontrado.' });
        return res.json({ message: 'Produto deletado com sucesso.' });
    } catch (erro) { return falha(res, erro); }
}
