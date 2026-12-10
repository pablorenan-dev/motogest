-- Migração aditiva: mantém produtos existentes e permite cadastro progressivo.
-- Aplicar em homologação e fazer backup antes de executar em produção.
BEGIN;
ALTER TABLE produto
    ADD COLUMN IF NOT EXISTS sku text,
    ADD COLUMN IF NOT EXISTS codigofabricante text,
    ADD COLUMN IF NOT EXISTS codigobarras text,
    ADD COLUMN IF NOT EXISTS marca text,
    ADD COLUMN IF NOT EXISTS categoria text,
    ADD COLUMN IF NOT EXISTS subcategoria text,
    ADD COLUMN IF NOT EXISTS compatibilidade text,
    ADD COLUMN IF NOT EXISTS localizacao text,
    ADD COLUMN IF NOT EXISTS fotourl text,
    ADD COLUMN IF NOT EXISTS precocusto numeric(14,2),
    ADD COLUMN IF NOT EXISTS unidadecomercial text,
    ADD COLUMN IF NOT EXISTS ncm text,
    ADD COLUMN IF NOT EXISTS cest text,
    ADD COLUMN IF NOT EXISTS origemfiscal text;
COMMIT;
