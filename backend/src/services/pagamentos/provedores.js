// Ponto único de escolha do provedor de pagamento (maquininha).
// Todo provedor segue a mesma interface:
//   iniciar({ intencao, cenario })  -> { estado, idExterno, mensagem }
//   consultar({ intencao })         -> { estado, idExterno, mensagem }
//   cancelar({ intencao })          -> { estado, mensagem }
// Erros de comunicação viram ErroProvedor (ver erros.js).
import provedorMock from './provedorMock.js';
import { ErroProvedor } from './erros.js';

export { ErroProvedor };

// O mock só liga com PAGAMENTO_MOCK_HABILITADO=true e fora de NODE_ENV=production.
// Sem isso, nenhuma cobrança "de mentira" pode aparecer como aprovada.
export function mockHabilitado(env = process.env) {
    return env.PAGAMENTO_MOCK_HABILITADO === 'true' && env.NODE_ENV !== 'production';
}

export function obterProvedor(nome) {
    if (nome === 'mock') {
        if (!mockHabilitado()) {
            throw new ErroProvedor('indisponivel', 'O provedor de teste (mock) está desligado neste ambiente. Nenhuma cobrança foi feita.');
        }
        return provedorMock;
    }
    // Vero e Sicredi ainda não foram integrados: erro claro, nunca sucesso.
    throw new ErroProvedor('indisponivel', `A integração com "${nome}" ainda não existe. Nenhuma cobrança foi feita.`);
}

// Limita o tempo de espera da maquininha. Estourou o tempo = estado desconhecido, não recusa.
export async function comTempoLimite(promessa, ms = Number(process.env.PAGAMENTO_TIMEOUT_MS ?? 60000)) {
    let timer;
    const limite = new Promise((_, rejeitar) => {
        timer = setTimeout(() => rejeitar(new ErroProvedor('timeout', 'A maquininha não respondeu a tempo.')), ms);
    });
    try {
        return await Promise.race([promessa, limite]);
    } finally {
        clearTimeout(timer);
    }
}
