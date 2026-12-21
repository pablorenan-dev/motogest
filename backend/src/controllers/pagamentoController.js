import pool from '../config/db.js';
import { ErroVenda } from '../services/vendaService.js';
import { ErroProvedor, mockHabilitado } from '../services/pagamentos/provedores.js';
import {
    criarIntencao, consultarIntencao, cancelarIntencao, listarIntencoes, buscarIntencao, listarEventos
} from '../services/pagamentos/pagamentoService.js';

const PROVEDORES = ['mock', 'vero', 'sicredi'];

function responderErro(res, error) {
    if (error instanceof ErroVenda) return res.status(error.status).json({ error: error.message });
    if (error instanceof ErroProvedor) return res.status(503).json({ error: error.message });
    if (error?.code === '22P02') return res.status(400).json({ error: 'Identificador inválido.' });
    if (error?.code === '23505') return res.status(409).json({ error: 'Registro já existe.' });
    console.error(error);
    return res.status(500).json({ error: 'Erro interno do servidor.' });
}

// Confere os dois dígitos verificadores do CNPJ (só números)
export function cnpjValido(cnpj) {
    if (!/^\d{14}$/.test(cnpj) || /^(\d)\1{13}$/.test(cnpj)) return false;
    const digito = (base) => {
        const pesos = base.length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
        const soma = [...base].reduce((total, numero, i) => total + Number(numero) * pesos[i], 0);
        const resto = soma % 11;
        return resto < 2 ? 0 : 11 - resto;
    };
    const primeiro = digito(cnpj.slice(0, 12));
    const segundo = digito(cnpj.slice(0, 12) + primeiro);
    return cnpj.endsWith(`${primeiro}${segundo}`);
}

export const getStatus = (_req, res) => res.json({ mockHabilitado: mockHabilitado() });

export const getEmpresas = async (req, res) => {
    try {
        const result = await pool.query(
            'SELECT idempresa, razaosocial, nomefantasia, cnpj, ativo, criacao FROM empresa_vendedora WHERE idorganizacao = $1 ORDER BY razaosocial',
            [req.usuario.idOrganizacao]
        );
        return res.json(result.rows);
    } catch (error) { return responderErro(res, error); }
};

export const criarEmpresa = async (req, res) => {
    const razaoSocial = typeof req.body?.razaoSocial === 'string' ? req.body.razaoSocial.trim() : '';
    const cnpj = String(req.body?.cnpj ?? '').replace(/\D/g, '');
    if (!razaoSocial) return res.status(400).json({ error: 'Informe a razão social.' });
    if (!cnpjValido(cnpj)) return res.status(400).json({ error: 'CNPJ inválido.' });
    try {
        const result = await pool.query(
            `INSERT INTO empresa_vendedora (idorganizacao, razaosocial, nomefantasia, cnpj)
             VALUES ($1, $2, $3, $4) RETURNING idempresa, razaosocial, nomefantasia, cnpj, ativo`,
            [req.usuario.idOrganizacao, razaoSocial, req.body?.nomeFantasia?.trim?.() || null, cnpj]
        );
        return res.status(201).json(result.rows[0]);
    } catch (error) { return responderErro(res, error); }
};

export const getTerminais = async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT t.idterminal, t.idempresa, e.razaosocial, e.cnpj, t.provedor, t.apelido, t.identificadorexterno, t.ativo
             FROM terminal_pagamento t JOIN empresa_vendedora e ON e.idempresa = t.idempresa
             WHERE t.idorganizacao = $1 ORDER BY t.apelido`,
            [req.usuario.idOrganizacao]
        );
        return res.json(result.rows);
    } catch (error) { return responderErro(res, error); }
};

export const criarTerminal = async (req, res) => {
    const { idEmpresa, provedor, identificadorExterno } = req.body ?? {};
    const apelido = typeof req.body?.apelido === 'string' ? req.body.apelido.trim() : '';
    if (!apelido) return res.status(400).json({ error: 'Informe um apelido para a maquininha.' });
    if (!PROVEDORES.includes(provedor)) return res.status(400).json({ error: 'Provedor deve ser mock, vero ou sicredi.' });
    try {
        // A empresa precisa ser da mesma organização (a chave estrangeira composta também garante)
        const empresa = await pool.query('SELECT 1 FROM empresa_vendedora WHERE idempresa = $1 AND idorganizacao = $2',
            [idEmpresa, req.usuario.idOrganizacao]);
        if (empresa.rows.length === 0) return res.status(404).json({ error: 'Empresa não encontrada.' });
        const result = await pool.query(
            `INSERT INTO terminal_pagamento (idorganizacao, idempresa, provedor, apelido, identificadorexterno)
             VALUES ($1, $2, $3, $4, $5) RETURNING idterminal, idempresa, provedor, apelido, identificadorexterno, ativo`,
            [req.usuario.idOrganizacao, idEmpresa, provedor, apelido, identificadorExterno ?? null]
        );
        return res.status(201).json(result.rows[0]);
    } catch (error) { return responderErro(res, error); }
};

export const postIntencao = async (req, res) => {
    try {
        const { intencao, repetida } = await criarIntencao(req.usuario.idOrganizacao, req.body);
        return res.status(repetida ? 200 : 201).json({ intencao, repetida });
    } catch (error) { return responderErro(res, error); }
};

export const getIntencoes = async (req, res) => {
    try {
        return res.json(await listarIntencoes(req.usuario.idOrganizacao));
    } catch (error) { return responderErro(res, error); }
};

export const getIntencao = async (req, res) => {
    try {
        const intencao = await buscarIntencao(pool, req.usuario.idOrganizacao, req.params.idIntencao);
        if (!intencao) return res.status(404).json({ error: 'Cobrança não encontrada.' });
        const { hashpedido, ...resto } = intencao;
        return res.json({ intencao: { ...resto, valorcentavos: Number(resto.valorcentavos) }, eventos: await listarEventos(intencao.idintencao) });
    } catch (error) { return responderErro(res, error); }
};

export const postConsultar = async (req, res) => {
    try {
        return res.json({ intencao: await consultarIntencao(req.usuario.idOrganizacao, req.params.idIntencao) });
    } catch (error) { return responderErro(res, error); }
};

export const postCancelar = async (req, res) => {
    try {
        return res.json({ intencao: await cancelarIntencao(req.usuario.idOrganizacao, req.params.idIntencao) });
    } catch (error) { return responderErro(res, error); }
};
