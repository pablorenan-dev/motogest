# Interface da oficina

As páginas deste diretório são a interface usada pela oficina. Para alterar o estoque, comece por [estoque.html](estoque.html), [estoque.js](estoque.js) e [style.css](style.css). A autenticação, o carregamento de produtos e os fluxos compartilhados com outras páginas ficam em [app.js](app.js).

## API e sessão

Carregue [config.js](config.js) antes dos scripts que usam `API_URL`. No desenvolvimento, o [Vite](../frontend/vite.config.js) serve uma configuração própria que usa o proxy `/api`. O arquivo estático aponta para o Render. Se uma mudança local parecer ausente, confira a URL do navegador e o destino da requisição antes de investigar o banco.

Use `fetchAutenticado` para rotas protegidas. O helper acrescenta o token e trata sessão expirada. Ao enviar `FormData`, deixe o navegador preencher o cabeçalho `Content-Type` com o delimitador do multipart.

## Cadastro e foto

- O formulário serve para criar e editar. Na edição, envie apenas campos alterados. Isso evita que uma alteração de descrição reponha o saldo anterior a uma venda concorrente.
- O seletor de categoria envia `idcategoria` e restringe `idsubcategoria` à categoria escolhida. A seção Categorias em Configurações usa [categorias.js](categorias.js). [catalogo.js](catalogo.js) compartilha o acesso autenticado e a normalização da pesquisa. “Sem categoria” é um rótulo de exibição.
- A prévia usa o arquivo escolhido no navegador. O envio ocorre ao clicar em **Salvar produto**. Ao editar, a tela pode carregar a imagem já salva pela API autenticada. Libere URLs temporárias ao trocar de imagem ou fechar o editor.
- Na validação manual, confira a prévia antes de salvar, o cancelamento, a miniatura após recarregar, a troca e a remoção. Use um banco de teste para persistir dados fictícios. Nos modos lista e cards, confira também o placeholder de peças sem imagem.
