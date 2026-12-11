BEGIN;
-- Herda o tipo de idproduto usado nesta instalação.
CREATE TABLE produto_foto AS SELECT idproduto FROM produto WITH NO DATA;
ALTER TABLE produto_foto
    ADD PRIMARY KEY (idproduto),
    ADD FOREIGN KEY (idproduto) REFERENCES produto(idproduto) ON DELETE CASCADE,
    ADD COLUMN imagem bytea NOT NULL;
ALTER TABLE produto_foto ENABLE ROW LEVEL SECURITY;
COMMIT;
