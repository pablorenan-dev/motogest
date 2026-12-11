# Backend MotoGest

O [servidor](src/server.js) inicia a aplicação definida em [app.js](app.js). As rotas ficam em `src/routes/` e os controllers usam o [pool PostgreSQL](src/config/db.js). Iniciar a aplicação também aciona a integração de WhatsApp. Para testes de produtos, siga a montagem isolada de rotas em [estoque.test.js](test/estoque.test.js).

## Contrato de produtos

- [produtoRoutes.js](src/routes/produtoRoutes.js) define os endpoints. O [middleware JWT](src/middlewares/autenticar.js) preenche `req.usuario`. Use `req.usuario.idOrganizacao` para delimitar as consultas, inclusive leitura de fotos, movimentações de estoque e vínculos com serviços.
- [produtoController.js](src/controllers/produtoController.js) normaliza os campos e monta SQL parametrizado a partir de uma lista fixa. Nome e preço de venda são obrigatórios no cadastro. Quantidade e mínimo vazios assumem zero. Custo desconhecido é `NULL`; custo zero é válido.
- O PUT aceita edições parciais. Omitir um campo preserva seu valor. Enviar vazio ou `null` limpa um campo opcional. Códigos são strings para preservar zeros iniciais. NCM tem oito dígitos e CEST tem sete.
- Compras somam e vendas descontam o estoque em transações. Ao alterar essas operações, teste também uma venda que falha depois do primeiro item e confira o saldo final.

## Fotos e banco

O catálogo por organização usa [categoriaRoutes.js](src/routes/categoriaRoutes.js) e a [migration 003](migrations/003_categorias.sql). As chaves compostas garantem que cada subcategoria pertença à categoria escolhida e que a categoria pertença à organização do produto. O trigger de compatibilidade atende clientes que ainda enviam nomes. Exclusão e reclassificação ocorrem na mesma transação.

A [migration 001](migrations/001_produto_campos_opcionais.sql) acrescenta campos opcionais. A [002](migrations/002_produto_foto.sql) cria `produto_foto`, com uma imagem binária por produto. A tabela e a coluna `imagem bytea` foram verificadas no banco usado pela oficina durante esta etapa. A 002 usa `CREATE TABLE` e sua reexecução em uma instalação já migrada gera erro.

POST e PUT aceitam JSON ou `multipart/form-data` com o arquivo no campo `foto`. [fotoProduto.js](src/middlewares/fotoProduto.js) limita o upload a 5 MB, valida JPEG, PNG ou WebP e usa Sharp para orientar e converter a imagem para WebP, com maior lado de até 1.000 pixels. O controller grava produto e imagem na mesma instrução SQL. URLs externas continuam aceitas em `fotourl`.

A listagem indica a presença do arquivo com `temfoto`. Os bytes são lidos separadamente por `GET /api/produtos/:idproduto/foto`, com autenticação. Para diagnosticar a versão do backend, `GET /api/recursos/foto-produto` deve responder 204. Essa rota confirma suporte do código ao upload. A presença da tabela deve ser verificada separadamente.
