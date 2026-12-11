BEGIN;
LOCK TABLE produto IN SHARE ROW EXCLUSIVE MODE;
CREATE TABLE categoria AS SELECT idorganizacao FROM organizacao WITH NO DATA;
ALTER TABLE categoria
    ALTER COLUMN idorganizacao SET NOT NULL,
    ADD FOREIGN KEY (idorganizacao) REFERENCES organizacao(idorganizacao),
    ADD COLUMN idcategoria uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    ADD COLUMN nome text NOT NULL CHECK (btrim(nome) <> ''),
    ADD COLUMN descricao text,
    ADD COLUMN cor text CHECK (cor ~ '^#[0-9A-Fa-f]{6}$'),
    ADD COLUMN criacao timestamptz NOT NULL DEFAULT now(),
    ADD COLUMN atualizacao timestamptz NOT NULL DEFAULT now(),
    ADD UNIQUE (idorganizacao, idcategoria);
CREATE UNIQUE INDEX categoria_nome_org ON categoria (idorganizacao, lower(btrim(nome)));
CREATE TABLE subcategoria (
    idsubcategoria uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    idcategoria uuid NOT NULL REFERENCES categoria ON DELETE CASCADE,
    nome text NOT NULL CHECK (btrim(nome) <> ''),
    descricao text,
    UNIQUE (idcategoria, idsubcategoria)
);
CREATE UNIQUE INDEX subcategoria_nome_pai ON subcategoria (idcategoria, lower(btrim(nome)));
ALTER TABLE categoria ENABLE ROW LEVEL SECURITY;
ALTER TABLE subcategoria ENABLE ROW LEVEL SECURITY;
ALTER TABLE produto
    ADD COLUMN idcategoria uuid,
    ADD COLUMN idsubcategoria uuid,
    ADD FOREIGN KEY (idorganizacao, idcategoria) REFERENCES categoria(idorganizacao, idcategoria),
    ADD FOREIGN KEY (idcategoria, idsubcategoria) REFERENCES subcategoria(idcategoria, idsubcategoria),
    ADD CHECK (idsubcategoria IS NULL OR idcategoria IS NOT NULL);
CREATE INDEX produto_classificacao ON produto (idorganizacao, idcategoria, idsubcategoria);

INSERT INTO categoria (idorganizacao, nome)
SELECT idorganizacao, min(btrim(categoria)) FROM produto
WHERE nullif(btrim(categoria), '') IS NOT NULL
GROUP BY idorganizacao, lower(btrim(categoria));
UPDATE produto p SET idcategoria = c.idcategoria FROM categoria c
WHERE p.idorganizacao = c.idorganizacao AND lower(btrim(p.categoria)) = lower(c.nome);
INSERT INTO subcategoria (idcategoria, nome)
SELECT idcategoria, min(btrim(subcategoria)) FROM produto
WHERE idcategoria IS NOT NULL AND nullif(btrim(subcategoria), '') IS NOT NULL
GROUP BY idcategoria, lower(btrim(subcategoria));
UPDATE produto p SET idsubcategoria = s.idsubcategoria FROM subcategoria s
WHERE p.idcategoria = s.idcategoria AND lower(btrim(p.subcategoria)) = lower(s.nome);

-- Compatibilidade com clientes que ainda enviam os nomes como texto.
CREATE FUNCTION vincular_classificacao_produto() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.idcategoria IS NOT DISTINCT FROM OLD.idcategoria
       AND NEW.categoria IS DISTINCT FROM OLD.categoria THEN
        NEW.idcategoria := NULL;
        IF nullif(btrim(NEW.categoria), '') IS NOT NULL THEN
            INSERT INTO categoria (idorganizacao,nome) VALUES (NEW.idorganizacao,btrim(NEW.categoria))
            ON CONFLICT (idorganizacao,lower(btrim(nome))) DO UPDATE SET nome=categoria.nome
            RETURNING idcategoria INTO NEW.idcategoria;
        END IF;
    END IF;
    IF NEW.idcategoria IS DISTINCT FROM OLD.idcategoria AND NEW.idsubcategoria IS NOT DISTINCT FROM OLD.idsubcategoria THEN
        NEW.idsubcategoria := NULL;
    END IF;
    IF NEW.subcategoria IS DISTINCT FROM OLD.subcategoria AND
       (NEW.idsubcategoria IS NULL OR NEW.idsubcategoria IS NOT DISTINCT FROM OLD.idsubcategoria) THEN
        NEW.idsubcategoria := NULL;
        IF NEW.idcategoria IS NOT NULL AND nullif(btrim(NEW.subcategoria),'') IS NOT NULL THEN
            INSERT INTO subcategoria (idcategoria,nome) VALUES (NEW.idcategoria,btrim(NEW.subcategoria))
            ON CONFLICT (idcategoria,lower(btrim(nome))) DO UPDATE SET nome=subcategoria.nome
            RETURNING idsubcategoria INTO NEW.idsubcategoria;
        END IF;
    END IF;
    IF NEW.idcategoria IS NOT NULL THEN
        NEW.categoria := (SELECT nome FROM categoria WHERE idcategoria=NEW.idcategoria AND idorganizacao=NEW.idorganizacao);
    ELSE
        NEW.categoria := NULL;
    END IF;
    IF NEW.idsubcategoria IS NOT NULL THEN
        NEW.subcategoria := (SELECT nome FROM subcategoria WHERE idsubcategoria=NEW.idsubcategoria AND idcategoria=NEW.idcategoria);
    ELSIF NEW.idcategoria IS DISTINCT FROM OLD.idcategoria OR OLD.idsubcategoria IS NOT NULL OR NEW.idcategoria IS NOT NULL THEN
        NEW.subcategoria := NULL;
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER classificar_produto BEFORE INSERT OR UPDATE OF categoria, subcategoria, idcategoria, idsubcategoria
ON produto FOR EACH ROW EXECUTE FUNCTION vincular_classificacao_produto();
COMMIT;
