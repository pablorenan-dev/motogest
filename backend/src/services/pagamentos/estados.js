// Estados de uma cobrança e quais mudanças são permitidas.
// "desconhecido" NÃO é recusa: a maquininha pode ter cobrado; só uma consulta resolve.
export const ESTADOS = ['pendente', 'processando', 'aprovado', 'recusado', 'cancelado', 'expirado', 'falha_tecnica', 'desconhecido'];

export const EM_ABERTO = ['pendente', 'processando', 'desconhecido'];
export const FINAIS = ['recusado', 'cancelado', 'expirado', 'falha_tecnica'];

const PERMITIDAS = {
    pendente: ['processando', 'aprovado', 'recusado', 'desconhecido', 'falha_tecnica', 'cancelado'],
    processando: ['aprovado', 'recusado', 'cancelado', 'expirado', 'desconhecido', 'falha_tecnica'],
    desconhecido: ['aprovado', 'recusado', 'cancelado', 'expirado', 'processando'],
    // Aprovado só volta para cancelado quando a venda não chegou a ser gravada (ex.: faltou estoque)
    aprovado: ['cancelado'],
    recusado: [], cancelado: [], expirado: [], falha_tecnica: []
};

export function podeMudar(de, para) {
    return de === para || (PERMITIDAS[de] ?? []).includes(para);
}
