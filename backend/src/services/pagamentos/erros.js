// Erro de comunicação com a maquininha. codigo:
//   'indisponivel' -> nada foi enviado à maquininha (seguro dizer que não cobrou)
//   'rejeitado'    -> a maquininha recusou o pedido antes de cobrar (falha técnica)
//   'timeout'      -> enviamos e não veio resposta: NÃO sabemos se cobrou
export class ErroProvedor extends Error {
    constructor(codigo, mensagem) {
        super(mensagem);
        this.codigo = codigo;
    }
}
