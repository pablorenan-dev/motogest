// Maquininha de mentira, para testar o fluxo do caixa sem dinheiro real.
// O resultado é escolhido pelo "cenário" (no corpo do pedido, campo cenarioMock,
// ou na variável MOCK_PAGAMENTO_CENARIO; o padrão é "aprovado"):
//   aprovado          -> aprova na hora
//   recusado          -> recusa na hora (ex.: saldo insuficiente)
//   processando       -> fica aguardando o cliente; ao consultar, aprova
//   timeout           -> não responde; ao consultar, descobre-se que APROVOU
//   timeout_recusado  -> não responde; ao consultar, descobre-se que recusou
//   sem_resposta      -> não responde nem na consulta (fica desconhecido)
//   falha_tecnica     -> a maquininha rejeita o pedido antes de cobrar
//   expirado          -> fica aguardando; ao consultar, a cobrança expirou
// O estado fica só na memória do processo: reiniciar o servidor "esquece" as cobranças,
// e a consulta passa a responder "desconhecido" (como uma maquininha fora do ar).
import { randomUUID } from 'node:crypto';
import { ErroProvedor } from './erros.js';

export const CENARIOS = ['aprovado', 'recusado', 'processando', 'timeout', 'timeout_recusado', 'sem_resposta', 'falha_tecnica', 'expirado'];

const cobrancas = new Map(); // idintencao -> { idExterno, estado, depois }

const esperar = () => {
    const ms = Number(process.env.MOCK_PAGAMENTO_ATRASO_MS ?? 0);
    return ms > 0 ? new Promise(r => setTimeout(r, ms)) : Promise.resolve();
};

const provedorMock = {
    nome: 'mock',

    async iniciar({ intencao, cenario }) {
        const escolhido = cenario ?? process.env.MOCK_PAGAMENTO_CENARIO ?? 'aprovado';
        if (!CENARIOS.includes(escolhido)) throw new ErroProvedor('rejeitado', `Cenário de teste inválido: ${escolhido}.`);
        await esperar();

        const idExterno = 'MOCK-' + randomUUID();
        const chave = String(intencao.idintencao);

        switch (escolhido) {
            case 'aprovado':
                cobrancas.set(chave, { idExterno, estado: 'aprovado' });
                return { estado: 'aprovado', idExterno, mensagem: 'Aprovado (teste).' };
            case 'recusado':
                cobrancas.set(chave, { idExterno, estado: 'recusado' });
                return { estado: 'recusado', idExterno, mensagem: 'Recusado pelo emissor (teste).' };
            case 'processando':
                cobrancas.set(chave, { idExterno, estado: 'processando', depois: 'aprovado' });
                return { estado: 'processando', idExterno, mensagem: 'Aguardando o cliente na maquininha (teste).' };
            case 'expirado':
                cobrancas.set(chave, { idExterno, estado: 'processando', depois: 'expirado' });
                return { estado: 'processando', idExterno, mensagem: 'Aguardando o cliente na maquininha (teste).' };
            case 'timeout':
                cobrancas.set(chave, { idExterno, estado: 'aprovado' });
                throw new ErroProvedor('timeout', 'A maquininha não respondeu (teste).');
            case 'timeout_recusado':
                cobrancas.set(chave, { idExterno, estado: 'recusado' });
                throw new ErroProvedor('timeout', 'A maquininha não respondeu (teste).');
            case 'sem_resposta':
                cobrancas.set(chave, { idExterno, estado: 'sem_resposta' });
                throw new ErroProvedor('timeout', 'A maquininha não respondeu (teste).');
            case 'falha_tecnica':
                throw new ErroProvedor('rejeitado', 'A maquininha rejeitou o pedido antes de cobrar (teste).');
        }
    },

    async consultar({ intencao }) {
        await esperar();
        const cobranca = cobrancas.get(String(intencao.idintencao));
        if (!cobranca || cobranca.estado === 'sem_resposta') {
            throw new ErroProvedor('timeout', 'A maquininha não respondeu à consulta (teste).');
        }
        if (cobranca.estado === 'processando' && cobranca.depois) {
            cobranca.estado = cobranca.depois;
            delete cobranca.depois;
        }
        return { estado: cobranca.estado, idExterno: cobranca.idExterno, mensagem: `Consulta: ${cobranca.estado} (teste).` };
    },

    async cancelar({ intencao }) {
        await esperar();
        const cobranca = cobrancas.get(String(intencao.idintencao));
        if (cobranca) cobranca.estado = 'cancelado';
        return { estado: 'cancelado', mensagem: 'Cancelado na maquininha (teste).' };
    }
};

export default provedorMock;
