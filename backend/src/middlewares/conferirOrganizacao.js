import pool from '../config/db.js';

// Cada oficina (organização) só pode ver e mudar os próprios dados.
// O id da oficina vem sempre do token (req.usuario), nunca do que o navegador mandou.

// Diz se um registro é da oficina. "tabela" e "colunaId" são sempre escritos no código,
// nunca vêm do navegador. O ::text é porque os ids podem ser UUID ou INTEGER
export async function pertenceAOrganizacao(tabela, colunaId, id, idOrganizacao) {
    const result = await pool.query(
        `SELECT 1 FROM ${tabela} WHERE ${colunaId}::text = $1 AND idorganizacao::text = $2`,
        [String(id), String(idOrganizacao)]
    );
    return result.rows.length > 0;
}

// Pra rotas com :idOrganizacao na URL. Uso: router.param('idOrganizacao', conferirOrganizacao)
export function conferirOrganizacao(req, res, next, idOrganizacao) {
    if (idOrganizacao !== String(req.usuario.idOrganizacao)) {
        return res.status(403).json({ error: 'Você não tem acesso a essa organização.' });
    }
    next();
}

// Pra rotas com o id de um registro na URL. Se ele for de outra oficina, responde 404,
// igual a um registro que não existe.
// Uso: router.param('idMoto', conferirRegistro('moto', 'idmoto'))
export function conferirRegistro(tabela, colunaId) {
    return async function (req, res, next, id) {
        try {
            const pertence = await pertenceAOrganizacao(tabela, colunaId, id, req.usuario.idOrganizacao);
            if (!pertence) {
                return res.status(404).json({ error: 'Registro não encontrado.' });
            }
            next();
        } catch (error) {
            console.error(error);
            return res.status(500).json({ error: 'Erro interno do servidor.' });
        }
    };
}
