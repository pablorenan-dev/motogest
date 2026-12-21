-- 005: estrutura de pagamento com maquininha (primeiro piloto com provedor mock).
-- Aditiva: só cria tabelas novas, não mexe em venda, itemvenda nem produto.
-- NÃO é idempotente (CREATE TABLE): rode uma única vez, com backup, e só quando for pedido.
-- Nenhuma coluna guarda número de cartão, CVV, senha ou trilha: isso fica só na maquininha.
-- Os tipos de idorganizacao, idvenda e idservico são herdados das tabelas existentes
-- (há instalações com UUID e outras com INTEGER).
BEGIN;

-- CNPJ que recebe o dinheiro. Uma organização (a oficina) pode ter mais de um MEI.
CREATE TABLE empresa_vendedora AS SELECT idorganizacao FROM organizacao WITH NO DATA;
ALTER TABLE empresa_vendedora
    ALTER COLUMN idorganizacao SET NOT NULL,
    ADD FOREIGN KEY (idorganizacao) REFERENCES organizacao(idorganizacao),
    ADD COLUMN idempresa uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    ADD COLUMN razaosocial text NOT NULL CHECK (btrim(razaosocial) <> ''),
    ADD COLUMN nomefantasia text,
    ADD COLUMN cnpj text NOT NULL CHECK (cnpj ~ '^[0-9]{14}$'),
    ADD COLUMN ativo boolean NOT NULL DEFAULT true,
    ADD COLUMN criacao timestamptz NOT NULL DEFAULT now(),
    ADD UNIQUE (idorganizacao, cnpj),
    ADD UNIQUE (idorganizacao, idempresa);

-- Maquininha física (ou o mock), sempre ligada a um CNPJ da mesma organização.
CREATE TABLE terminal_pagamento AS SELECT idorganizacao FROM organizacao WITH NO DATA;
ALTER TABLE terminal_pagamento
    ALTER COLUMN idorganizacao SET NOT NULL,
    ADD COLUMN idterminal uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    ADD COLUMN idempresa uuid NOT NULL,
    ADD COLUMN provedor text NOT NULL CHECK (provedor IN ('mock', 'vero', 'sicredi')),
    ADD COLUMN apelido text NOT NULL CHECK (btrim(apelido) <> ''),
    ADD COLUMN identificadorexterno text,
    ADD COLUMN ativo boolean NOT NULL DEFAULT true,
    ADD COLUMN criacao timestamptz NOT NULL DEFAULT now(),
    ADD FOREIGN KEY (idorganizacao, idempresa) REFERENCES empresa_vendedora(idorganizacao, idempresa),
    ADD UNIQUE (idorganizacao, idterminal);

-- Uma cobrança. Guarda o carrinho congelado (itens e preços em centavos);
-- a venda só é criada, e o estoque só baixa, quando o estado vira "aprovado".
CREATE TABLE intencao_pagamento AS
    SELECT o.idorganizacao, v.idvenda, v.idservico FROM organizacao o, venda v WITH NO DATA;
ALTER TABLE intencao_pagamento
    ALTER COLUMN idorganizacao SET NOT NULL,
    ADD COLUMN idintencao uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    ADD COLUMN idempresa uuid NOT NULL,
    ADD COLUMN idterminal uuid NOT NULL,
    ADD COLUMN provedor text NOT NULL,
    ADD COLUMN chaveidempotencia text NOT NULL CHECK (length(chaveidempotencia) BETWEEN 8 AND 100),
    ADD COLUMN hashpedido text NOT NULL,
    ADD COLUMN valorcentavos bigint NOT NULL CHECK (valorcentavos > 0),
    ADD COLUMN metodo text NOT NULL CHECK (metodo IN ('credito', 'debito', 'pix')),
    ADD COLUMN parcelas smallint NOT NULL DEFAULT 1 CHECK (parcelas BETWEEN 1 AND 12),
    ADD COLUMN estado text NOT NULL DEFAULT 'pendente' CHECK (estado IN (
        'pendente', 'processando', 'aprovado', 'recusado', 'cancelado', 'expirado', 'falha_tecnica', 'desconhecido')),
    ADD COLUMN idexterno text,
    ADD COLUMN mensagem text,
    ADD COLUMN itens jsonb NOT NULL,
    ADD COLUMN observacoes text,
    ADD COLUMN criacao timestamptz NOT NULL DEFAULT now(),
    ADD COLUMN atualizacao timestamptz NOT NULL DEFAULT now(),
    ADD COLUMN finalizadaem timestamptz,
    ADD FOREIGN KEY (idorganizacao, idempresa) REFERENCES empresa_vendedora(idorganizacao, idempresa),
    ADD FOREIGN KEY (idorganizacao, idterminal) REFERENCES terminal_pagamento(idorganizacao, idterminal),
    ADD FOREIGN KEY (idvenda) REFERENCES venda(idvenda),
    ADD UNIQUE (idorganizacao, chaveidempotencia),
    ADD UNIQUE (idvenda),
    ADD CHECK (metodo = 'credito' OR parcelas = 1),
    ADD CHECK (idvenda IS NULL OR estado = 'aprovado');
CREATE INDEX intencao_pagamento_org_estado ON intencao_pagamento (idorganizacao, estado, criacao DESC);

-- Histórico de tudo que aconteceu com cada cobrança (nunca é apagado pelo sistema).
CREATE TABLE evento_pagamento (
    idevento bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    idintencao uuid NOT NULL REFERENCES intencao_pagamento(idintencao),
    tipo text NOT NULL,
    estadoanterior text,
    estadonovo text,
    detalhe jsonb,
    criacao timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX evento_pagamento_intencao ON evento_pagamento (idintencao, idevento);

ALTER TABLE empresa_vendedora ENABLE ROW LEVEL SECURITY;
ALTER TABLE terminal_pagamento ENABLE ROW LEVEL SECURITY;
ALTER TABLE intencao_pagamento ENABLE ROW LEVEL SECURITY;
ALTER TABLE evento_pagamento ENABLE ROW LEVEL SECURITY;

COMMIT;
