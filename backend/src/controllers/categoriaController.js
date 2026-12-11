import pool from '../config/db.js';

function problema(status, message) {
    return Object.assign(new Error(message), { status });
}

function responderErro(res, erro) {
    if (erro.code === '42P01') return res.status(503).json({ error: 'O banco desta instalação ainda precisa da migração de categorias.' });
    if (erro.status) return res.status(erro.status).json({ error: erro.message });
    if (erro.code === '23505') return res.status(409).json({ error: 'Já existe um nome igual neste grupo.' });
    if (['23503', '22P02', '23514'].includes(erro.code))
        return res.status(400).json({ error: 'Categoria ou subcategoria inválida.' });
    return res.status(500).json({ error: 'Falha ao acessar as categorias.' });
}

function texto(valor) {
    if (valor == null) return null;
    if (typeof valor !== 'string') throw problema(400, 'Informe um texto válido.');
    return valor.trim() || null;
}

export async function listarCategorias(req, res) {
    try {
        const { rows } = await pool.query(`SELECT c.*,
            (SELECT count(*)::int FROM produto p WHERE p.idorganizacao=c.idorganizacao AND p.idcategoria=c.idcategoria) AS produtos,
            COALESCE((SELECT json_agg(s ORDER BY lower(s.nome)) FROM subcategoria s
                      WHERE s.idcategoria=c.idcategoria), '[]') AS subcategorias
            FROM categoria c WHERE c.idorganizacao=$1 ORDER BY lower(c.nome)`, [req.usuario.idOrganizacao]);
        return res.json(rows);
    } catch (erro) { return responderErro(res, erro); }
}

// A trava da categoria coordena reclassificações, exclusões e edições dos filhos.
export async function alterarCategoria(req, res) {
    const org = req.usuario.idOrganizacao;
    const { categoria, subcategoria } = req.params;
    const filha = req.route.path.includes('/subcategorias');
    const criar = req.method === 'POST';
    const excluir = req.method === 'DELETE';
    const body = req.body ?? {};
    let client;
    try {
        client = await pool.connect();
        await client.query('BEGIN');
        if (categoria) {
            const pai = await client.query('SELECT 1 FROM categoria WHERE idcategoria=$1 AND idorganizacao=$2 FOR UPDATE', [categoria, org]);
            if (!pai.rows.length) throw problema(404, 'Categoria não encontrada.');
        }
        let resultado;
        if (excluir && filha) {
            await client.query('UPDATE produto SET idsubcategoria=NULL WHERE idorganizacao=$1 AND idcategoria=$2 AND idsubcategoria=$3', [org,categoria,subcategoria]);
            resultado = await client.query('DELETE FROM subcategoria WHERE idcategoria=$1 AND idsubcategoria=$2 RETURNING idsubcategoria', [categoria,subcategoria]);
        } else if (excluir) {
            const destino = texto(body.destino);
            if (destino) {
                const alvo = await client.query('SELECT 1 FROM categoria WHERE idcategoria=$1 AND idorganizacao=$2 AND idcategoria<>$3 FOR KEY SHARE', [destino,org,categoria]);
                if (!alvo.rows.length) throw problema(400, 'Escolha outra categoria da oficina.');
            }
            const vinculados = await client.query('SELECT 1 FROM produto WHERE idorganizacao=$1 AND idcategoria=$2 LIMIT 1', [org,categoria]);
            if (vinculados.rows.length && body.confirmar !== true) throw problema(409, 'Confirme o destino dos produtos vinculados.');
            await client.query('UPDATE produto SET idcategoria=$1, idsubcategoria=NULL WHERE idorganizacao=$2 AND idcategoria=$3', [destino,org,categoria]);
            resultado = await client.query('DELETE FROM categoria WHERE idcategoria=$1 AND idorganizacao=$2 RETURNING idcategoria', [categoria,org]);
        } else {
            const nome = texto(body.nome);
            if (!nome) throw problema(400, 'Informe o nome.');
            if (filha) {
                const descricao = texto(body.descricao);
                resultado = criar
                    ? await client.query('INSERT INTO subcategoria (idcategoria,nome,descricao) VALUES ($1,$2,$3) RETURNING *', [categoria,nome,descricao])
                    : await client.query('UPDATE subcategoria SET nome=$1,descricao=$2 WHERE idcategoria=$3 AND idsubcategoria=$4 RETURNING *', [nome,descricao,categoria,subcategoria]);
            } else {
                const cor = texto(body.cor);
                if (!cor || !/^#[0-9a-f]{6}$/i.test(cor)) throw problema(400, 'Escolha uma cor para a categoria.');
                resultado = criar
                    ? await client.query('INSERT INTO categoria (idorganizacao,nome,cor) VALUES ($1,$2,$3) RETURNING *', [org,nome,cor])
                    : await client.query('UPDATE categoria SET nome=$1,cor=$2,atualizacao=now() WHERE idcategoria=$3 AND idorganizacao=$4 RETURNING *', [nome,cor,categoria,org]);
            }
            if (!criar && resultado.rows.length) {
                // O trigger atualiza também os nomes lidos pelos clientes legados.
                await client.query(`UPDATE produto SET idcategoria=idcategoria WHERE idorganizacao=$1 AND idcategoria=$2
                    AND ($3::uuid IS NULL OR idsubcategoria=$3)`, [org,categoria,subcategoria ?? null]);
            }
        }
        if (!resultado.rows.length) throw problema(404, 'Registro não encontrado.');
        await client.query('COMMIT');
        return res.status(criar ? 201 : 200).json(resultado.rows[0]);
    } catch (erro) {
        if (client) await client.query('ROLLBACK');
        return responderErro(res, erro);
    } finally { client?.release(); }
}
