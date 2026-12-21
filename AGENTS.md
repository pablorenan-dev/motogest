# MotoGest — guia do repositório

O MotoGest é um sistema de gestão para pequenas e médias oficinas de motocicletas, usado por uma oficina em operação (projeto acadêmico UNISC/LEPC 2026). Cada conta pertence a uma **organização** e o isolamento entre organizações vem do JWT. O estoque é o núcleo compartilhado por vendas, compras, serviços, painel e relatórios: ao mudar o contrato de produto, confira todos esses consumidores e preserve os registros antigos.

## Arquitetura

```
navegador
  └─ config.js define API_URL
       ├─ Vite em :5173 → proxy /api → backend local :3001
       └─ arquivo estático → API publicada no Render
                                └─ Express 5 → JWT → rotas → controllers → PostgreSQL (Supabase)
                                └─ Baileys → WhatsApp Web (sessão única, em memória)
```

- **Interface real:** HTML, CSS e JavaScript puro em [frontend-provisorio/](frontend-provisorio/). Não há framework nem build obrigatório; cada tela é uma página e `app.js` concentra os fluxos compartilhados. [frontend/](frontend/) é apenas o invólucro Vite para desenvolvimento/build e contém um esboço React sem uso (`src/App.jsx`).
- **Backend:** Node ESM com Express 5, sem ORM. Os controllers montam SQL parametrizado e usam o [pool PostgreSQL](backend/src/config/db.js). Rotas em `backend/src/routes/`, regras em `backend/src/controllers/`.
- **Processo único:** a mesma instância Express atende a API, mantém a conexão WhatsApp, a fila de envio em lote e os streams SSE. Reiniciar o backend derruba tudo isso.
- **Autenticação:** JWT assinado em `authController`. O middleware [autenticar.js](backend/src/middlewares/autenticar.js) aceita `Authorization: Bearer` e, como fallback para o `EventSource`, `?token=`.
- **Banco:** PostgreSQL no Supabase. Colunas em minúsculas; a API expõe camelCase. Algumas instalações usam UUID e outras INTEGER nos IDs — as tabelas de junção usam `TEXT` e as consultas comparam com `::text`.

### Fluxo de uma requisição

1. A página carrega [config.js](frontend-provisorio/config.js) e depois `app.js`.
2. O guard de `app.js` exige token em todas as páginas exceto `login.html` e `register.html`.
3. As chamadas usam `fetchAutenticado`, que injeta o token e, em `401`, limpa a sessão e volta ao login.
4. O Express autentica, o controller lê `req.usuario.idOrganizacao` e consulta o banco.
5. A sessão fica em `localStorage`: `token`, `usuarioLogado` (o JSON completo da resposta, com `usuario`) e `nomeOrganizacao`.

## Mapa do repositório

```
motogest/
├── AGENTS.md                    # este guia
├── README.md                    # Contexto, rotas e contrato da API
├── .env                         # Versionado; não imprima nem copie valores
├── .whatsapp-auth/              # Credenciais Baileys (ignorado pelo Git)
├── frontend-provisorio/         # Interface em uso (ver AGENTS.md da pasta)
│   ├── login.html / register.html
│   ├── home.html                # Painel: métricas e vendas recentes
│   ├── estoque.html + estoque.js # CRUD de produtos, filtros e foto
│   ├── moto.html / contato.html # Cadastros e vínculos moto↔contato
│   ├── servicos.html / servico.html
│   ├── vendas.html              # PDV com carrinho
│   ├── relatorios.html          # Vendas, serviços prontos e logs WhatsApp
│   ├── chats.html               # WhatsApp em três painéis
│   ├── configuracoes.html       # Conexão WhatsApp, conta e logout
│   ├── app.js                   # Auth, CRUDs e helpers compartilhados
│   └── config.js                # API_URL estática (Render)
├── frontend/                    # Vite: serve/copia frontend-provisorio
│   ├── index.html               # Redireciona para home.html
│   └── vite.config.js           # Proxy /api e config.js de desenvolvimento
└── backend/
    ├── app.js                   # Express, CORS, rotas e reconexão WhatsApp
    ├── src/server.js            # listen()
    ├── src/config/db.js         # Pool pg
    ├── src/middlewares/         # autenticar.js, fotoProduto.js
    ├── src/routes/              # Um router por recurso
    ├── src/controllers/         # Regras e SQL
    ├── src/services/whatsappService.js
    ├── migrations/              # 001 campos, 002 foto, 003/004 categorias, 005 pagamentos
    ├── src/services/pagamentos/ # Fluxo de cobrança e provedor mock
    └── test/                    # estoque.test.js e pagamento.test.js (PGlite)
```

## Módulos e telas

| Tela | Arquivos | O que faz | API principal |
| --- | --- | --- | --- |
| Login / cadastro | `login.html`, `register.html`, `app.js` | Autentica ou cria usuário + organização | `/auth/login`, `/auth/registro` |
| Painel | `home.html` | Conta produtos, motos, contatos, peças críticas e lista vendas recentes no navegador | `/produtos`, `/motos`, `/contatos`, `/vendas` |
| Estoque | `estoque.html`, `estoque.js`, `style.css` | Lista/cria/edita/exclui produtos, filtros por categoria/marca, ordenação, visão lista/cards e foto | `/produtos` |
| Motos | `moto.html` + `app.js` | CRUD de motos e vínculo com contatos | `/motos`, `/contatos/:id/motos/:id` |
| Contatos | `contato.html` + `app.js` | CRUD de contatos e vínculo com motos | `/contatos` |
| Serviços | `servicos.html` + `app.js` | Lista, cria e edita serviços; vincula motos, contatos e produtos; status e prioridade | `/servicos` |
| Detalhe do serviço | `servico.html` | Visão somente leitura do serviço, com atalho para editar/excluir | `/servicos/detalhe/:id` |
| Vendas | `vendas.html` + `app.js` | PDV: adiciona produtos ao carrinho, valida saldo e finaliza a venda | `/vendas` |
| Relatórios | `relatorios.html` + `app.js` | Filtro por data, gráfico de receita/dia, produtos mais vendidos, serviços prontos e logs de WhatsApp | `/vendas`, `/servicos`, `/whatsapp/logs` |
| Chats | `chats.html` | Conversas, mensagens, mídia e nova conversa via SSE | `/whatsapp/*` |
| Configurações | `configuracoes.html` | Conecta/desconecta WhatsApp por QR, preferência de mensagens novas e logout | `/whatsapp/*` |

> `estoque.js` é independente; as demais telas de cadastro reutilizam funções globais de `app.js`. `servico.html` é a exceção: tem o próprio `fetchAuth` e lê o token de `usuarioLogado`, não de `token`.

## Dados e invariantes

- **Multi-tenant:** o `idOrganizacao` confiável vem de `req.usuario.idOrganizacao`. Produtos, vendas e compras validam a organização nas consultas e nos movimentos; serviços validam nas consultas. Motos, contatos, usuários, organizações e as mutações de serviço ainda não fazem isso — veja **Armadilhas**.
- **Estoque transacional:** venda e compra usam `BEGIN`/`COMMIT` e `FOR UPDATE`. A venda falha inteira se um item não existir ou não tiver saldo. Ao alterar, teste uma venda que falha depois do primeiro item e confira o saldo final.
- **Peça crítica:** `criticoproduto` é derivado no banco quando `quantidade <= quantidadeMinima`; a interface recalcula com os mesmos campos para filtros e destaques.
- **Produto:** nome e preço de venda são obrigatórios no cadastro. Quantidade e mínimo vazios viram zero. Custo vazio é `NULL`; custo zero é válido. Códigos são strings para preservar zeros à esquerda. O `PUT` é parcial: campo omitido é preservado, vazio/`null` limpa opcional.
- **Foto:** uma imagem binária WebP por produto em `produto_foto`, lida por rota autenticada. A listagem só informa `temfoto`; URLs externas em `fotourl` continuam aceitas.
- **Junções:** `servico_moto`, `servico_contato` e `servico_produto` usam `TEXT`; compare IDs com `::text` para conviver com UUID e INTEGER.
- **Criação automática de tabelas:** importar `servicoController.js` cria `servico_produto`; importar `whatsappController.js` cria `log_envio_whatsapp`. Isso exige permissão DDL e acontece também em testes; se o Supabase bloquear, crie manualmente.
- **WhatsApp:** chats, mensagens e contatos ficam em memória (até 200 mensagens por conversa e 100 conversas). Apenas credenciais e logs de envio persistem.

### Principais tabelas

`organizacao`, `usuario`, `produto`, `produto_foto`, `moto`, `contato`, `contato_moto`, `servico`, `servico_moto`, `servico_contato`, `servico_produto`, `venda`, `itemvenda`, `compra`, `itemcompra`, `log_envio_whatsapp`.

## Contrato de produto e migrations

Os detalhes estão em [backend/AGENTS.md](backend/AGENTS.md) e na seção final do [README](README.md). Em resumo:

- 14 campos opcionais definidos em [001_produto_campos_opcionais.sql](backend/migrations/001_produto_campos_opcionais.sql): `sku`, `codigofabricante`, `codigobarras`, `marca`, `categoria`, `subcategoria`, `compatibilidade`, `localizacao`, `fotourl`, `precocusto`, `unidadecomercial`, `ncm`, `cest`, `origemfiscal`.
- NCM tem 8 dígitos; CEST tem 7. `fotourl` aceita apenas HTTP/HTTPS.
- [002_produto_foto.sql](backend/migrations/002_produto_foto.sql) cria `produto_foto` herdando o tipo de `idproduto`. Ela **não é idempotente**: reexecutar gera erro.
- Ordem de aplicação em banco existente: 001 e depois 002, uma única vez, com o papel proprietário. Não execute SQL em produção sem pedido explícito.
- `POST`/`PUT` de produto aceitam JSON ou `multipart/form-data` com o arquivo no campo `foto`. Limite de 5 MB, JPEG/PNG/WebP, conversão para WebP com maior lado de 1.000 px.
- `GET /api/recursos/foto-produto` responde `204` quando o código em execução suporta upload. Isso não confirma que a tabela existe.

## WhatsApp e tempo real

- Integração não oficial via **Baileys**; a sessão é uma só para o processo inteiro, não por organização.
- Credenciais em `.whatsapp-auth/` na raiz. Logout/`loggedOut` apaga a pasta para forçar novo QR.
- SSE em `/api/whatsapp/sse?token=...` emite `status`, `qr`, `chats` e `mensagem`.
- Envio em lote é assíncrono, com 1 mensagem por minuto. Reiniciar o servidor **cancela a fila pendente**; os logs já gravados permanecem.
- Imagens e áudios são baixados ao receber e enviados em base64. Vídeos e documentos ficam como placeholder e são baixados sob demanda.
- O histórico de envios (`log_envio_whatsapp`) é gravado no banco; chats e mensagens não.

## Rodar a versão local

Pré-requisitos: Node 18+ e acesso ao PostgreSQL (Supabase). Na raiz, abra dois terminais:

```bash
npm --prefix backend ci        # se faltarem dependências
npm --prefix backend run dev   # API em http://localhost:3001

npm --prefix frontend ci       # se faltarem dependências
npm --prefix frontend run dev  # Vite, normalmente http://localhost:5173/
```

| Como abrir | API usada |
| --- | --- |
| Endereço do Vite (`http://localhost:5173/`) | O navegador chama `/api`; o Vite encaminha para `127.0.0.1:3001`. O `config.js` de desenvolvimento é gerado pelo Vite com `API_URL = '/api'`. |
| `frontend-provisorio/*.html` direto no navegador, ou build estático | `config.js` aponta para `https://motogest-hnz8.onrender.com/api`. |

O backend lê `backend/.env` (`DB_*`, `PORT`, `JWT_SECRET`, `JWT_EXPIRES_IN`). Esse arquivo **pode apontar para o banco de produção**: salvar, editar ou excluir pela interface altera dados reais. O `.env` da raiz está versionado; não imprima credenciais no chat nem em logs. Guarde credenciais locais em `backend/.env`, que é ignorado.

## Verificar alterações

| Comando | O que valida |
| --- | --- |
| `npm --prefix backend test` | Teste de integração em PostgreSQL temporário (PGlite). Cria as tabelas mínimas, aplica 001/002 e monta um Express isolado com JWT. |
| `npm --prefix frontend run build` | Gera o site estático em `frontend/dist/` (ignorado pelo Git). |
| `npm --prefix frontend run preview` | Serve o build para conferência. |

O teste atual cobre foto (upload, leitura isolada por organização, remoção, limites e validação), cadastro mínimo/completo, zeros e registros antigos, validações, compra/venda com rollback, e escopo de organização em produtos, movimentos e vínculos de serviço. Ele **não** cobre motos, contatos, usuários, organizações nem as mutações de serviço sem escopo.

Para validar o fluxo real, abra a tela no navegador. O combinado com o responsável é testar localmente antes do commit; publicação no Render e SQL em produção dependem de pedido explícito. Em homologação, confira se as 14 colunas e `produto_foto` existem antes de considerar a migration aplicada.

## Convenções de código

- **Backend:** ESM (`import`), `async/await`, um controller por recurso, respostas de erro no formato `{ error }` e sucesso com `{ message, ... }` nos endpoints mais antigos. Mantenha SQL parametrizado; nomes de coluna só podem vir de listas fixas.
- **Frontend:** scripts na ordem `config.js` → `app.js` → script da página. Use `fetchAutenticado`; em `FormData`, não defina `Content-Type` manualmente. Renderize dados de usuário com `textContent`/`escaparHtml`; evite `innerHTML` com texto não confiável.
- **Idioma:** interface e mensagens em português; campos da API em camelCase e colunas em minúsculas.
- **Produto:** no `PUT`, envie apenas campos alterados. Isso evita repor um saldo antigo após uma venda concorrente.
- **Migrações:** aditivas e com backup; não reescreva registros antigos. Preserve compatibilidade com produtos cadastrados antes dos campos opcionais.
- **Não migre para React** sem pedido: `frontend/` é só o invólucro Vite; a interface mantida é `frontend-provisorio/`.
- **Segredos:** nunca versione `backend/.env`, `.whatsapp-auth/` ou imprima valores de ambiente.

## Armadilhas conhecidas

1. **Escopo de organização incompleto:** `moto`, `contato`, `usuario` e `organizacao` leem pelo `idOrganizacao` da URL e editam/excluem apenas pelo ID, sem conferir o JWT. Em `servico`, `criarServico` aceita `idOrganizacao` do corpo e `editarServico`/`deletarServico`/vínculos não validam a organização. Ao tocar nessas rotas, corrija o escopo; não copie o padrão antigo.
2. **Senhas em texto puro:** `authController` compara e grava `senhausuario` diretamente; `bcrypt` está nas dependências mas não é usado. Não descreva o sistema como tendo hash de senha.
3. **Configurações incompletas:** em `configuracoes.html`, “Salvar” da conta apenas mostra uma mensagem e “Alterar senha” exibe um alerta; não há endpoint.
4. **Token em dois formatos:** `app.js` lê `localStorage.token`; `servico.html` lê o token de dentro de `usuarioLogado`. Mantenha os dois ao mexer em sessão.
5. **WhatsApp global:** a sessão e as conversas são compartilhadas por todas as organizações do processo. Não presuma isolamento por tenant nessa área.
6. **Dependências declaradas e não usadas:** `bcrypt` e `@supabase/supabase-js` não aparecem no código. `pino` é importado em `whatsappService.js`, mas não está declarado no `package.json` (vem transitivamente do Baileys).
7. **Migration 002 não idempotente:** `CREATE TABLE produto_foto AS ...` falha se a tabela já existir. Não a execute “por garantia”.
8. **DDL no import:** as tabelas `servico_produto` e `log_envio_whatsapp` são criadas ao carregar os controllers. Sem permissão DDL, a criação falha silenciosamente e os recursos degradam.
9. **Cast de IDs:** sem `::text` nas junções, a consulta quebra quando IDs misturam UUID e INTEGER.
10. **URL errada parece bug de dados:** se uma alteração local não aparecer, confirme se a página está no Vite (`/api` para o backend local) ou aberta como arquivo (API do Render).
11. **Relatórios dependem de CDN:** `relatorios.html` carrega Chart.js de `cdn.jsdelivr.net`; sem rede, os gráficos não renderizam.
12. **Express 5 e ordem de rotas:** `/:idOrganizacao` e `/:idproduto/foto` convivem porque têm números diferentes de segmentos; ao adicionar rotas, não capture o caminho errado.

## Próximos passos do produto

Maquininhas **Sicredi** e **Banrisul/Vero** foram indicadas como próxima prioridade. A base já existe com um provedor mock (ver Pagamentos em [backend/AGENTS.md](backend/AGENTS.md)); nenhuma integração real foi feita. Pix automático, emissão fiscal, múltiplos CNPJs, importação de XML e garantias ficaram para etapas futuras.
