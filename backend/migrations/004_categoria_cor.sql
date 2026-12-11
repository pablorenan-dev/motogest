BEGIN;
-- Clientes legados podem criar categorias enviando apenas o nome no produto.
ALTER TABLE categoria ALTER COLUMN cor SET DEFAULT '#377659';
UPDATE categoria SET cor = '#377659' WHERE cor IS NULL;
ALTER TABLE categoria ALTER COLUMN cor SET NOT NULL;
COMMIT;
