const porId = id => document.getElementById(id);
const formProduto = porId('form-produto');
const editor = porId('editor');
const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const percentual = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2, style: 'percent' });
let catalogoEstoque = [];
let aberturaEditor = 0;
let emEdicao = null;
let originais = {};
let fotoRemovida = false;
let urlTemporaria;
let versaoPreview = 0;

function limparPreview() {
    versaoPreview++;
    if (urlTemporaria) URL.revokeObjectURL(urlTemporaria);
    urlTemporaria = null;
    const img = porId('preview-produto');
    img.onload = img.onerror = null;
    img.removeAttribute('src');
    img.hidden = true;
    porId('foto-vazia').hidden = false;
}

async function mostrarPreview() {
    limparPreview();
    const versao = versaoPreview;
    const input = porId('arquivo-foto');
    const arquivo = input.files[0];
    const url = formProduto.elements.fotourl.value.trim();
    const salva = !fotoRemovida && emEdicao?.temfoto;
    const temImagem = Boolean(arquivo || url || salva);
    porId('remover-foto').hidden = !temImagem;
    porId('rotulo-arquivo').textContent = temImagem ? 'Trocar imagem' : 'Escolher imagem';
    const aviso = porId('aviso-foto');
    aviso.textContent = arquivo?.name || '';
    if (!temImagem || !input.validity.valid) return;
    const img = porId('preview-produto');
    try {
        let origem = url;
        if (arquivo || (!url && salva)) {
            let blob = arquivo;
            if (!blob) {
                const r = await fetchAutenticado(`${API_URL}/produtos/${encodeURIComponent(emEdicao.idproduto)}/foto`);
                if (!r?.ok) throw new Error();
                blob = await r.blob();
            }
            if (versao !== versaoPreview) return;
            origem = urlTemporaria = URL.createObjectURL(blob);
        } else if (!/^https?:\/\//i.test(origem)) return;
        img.onload = () => {
            img.hidden = false;
            porId('foto-vazia').hidden = true;
        };
        img.onerror = () => {
            aviso.textContent = 'A prévia não carregou. Confira a imagem selecionada.';
            if (arquivo) input.setCustomValidity('Selecione um arquivo de imagem válido.');
        };
        img.referrerPolicy = 'no-referrer';
        img.src = origem;
    } catch {
        if (versao === versaoPreview) aviso.textContent = 'Não foi possível carregar a foto cadastrada.';
    }
}
const miniaturas = new Map();
const observarFotos = new IntersectionObserver(entradas => {
    for (const entrada of entradas) {
        if (!entrada.isIntersecting) continue;
        observarFotos.unobserve(entrada.target);
        carregarMiniatura(entrada.target);
    }
});

async function carregarMiniatura(img) {
    try {
        const resposta = await fetchAutenticado(`${API_URL}/produtos/${encodeURIComponent(img.dataset.produto)}/foto`);
        if (!resposta?.ok) throw new Error();
        const foto = await resposta.blob();
        if (!img.isConnected) return;
        const url = URL.createObjectURL(foto);
        miniaturas.set(img, url);
        img.src = url;
    } catch { img.parentElement?.replaceChildren('📦'); }
}

function valoresUnicos(valores) {
    return [...new Set(valores.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

function preencherFiltro(campo, produtos) {
    const select = porId(campo);
    const anterior = select.value;
    const valores = valoresUnicos(produtos.map(p => p[campo]));
    select.replaceChildren(new Option(campo === 'marca' ? 'Todas as marcas' : 'Todas', ''));
    if (campo === 'categoria' && produtos.some(p => !p.categoria))
        select.add(new Option('Sem categoria', 'vazio'));
    for (const valor of valores) select.add(new Option(valor, '=' + valor));
    if ([...select.options].some(op => op.value === anterior)) select.value = anterior;
}

function corresponde(valor, filtro) {
    if (!filtro) return true;
    return filtro === 'vazio' ? !valor : valor === filtro.slice(1);
}

function critico(p) {
    const qtd = Number(p.quantidadeproduto ?? 0);
    return qtd > 0 && qtd <= Number(p.quantidademinimaproduto ?? 0);
}

function atualizarInventario() {
    preencherFiltro('categoria', pecas);
    const daCategoria = pecas.filter(p => corresponde(p.categoria, porId('categoria').value));
    preencherFiltro('subcategoria', daCategoria);
    preencherFiltro('marca', pecas);
    porId('total-estoque').textContent = pecas.length;
    porId('total-baixo').textContent = pecas.filter(critico).length;
    porId('total-zero').textContent = pecas.filter(p => !Number(p.quantidadeproduto)).length;
    const busca = textoPesquisa(porId('busca').value);
    const disponibilidade = porId('disponibilidade').value;
    const encontrados = daCategoria.filter(p => corresponde(p.subcategoria, porId('subcategoria').value)
        && corresponde(p.marca, porId('marca').value)
        && (disponibilidade !== 'disponivel' || Number(p.quantidadeproduto) > 0)
        && (disponibilidade !== 'baixo' || critico(p))
        && (disponibilidade !== 'zero' || !Number(p.quantidadeproduto))
        && ['nomeproduto','descricaoproduto','marca','sku','codigofabricante','codigobarras','ncm','categoria','subcategoria','compatibilidade']
            .some(c => textoPesquisa(p[c]).includes(busca)));
    const ordem = porId('ordem').value;
    const campo = ordem.replace('-', '');
    encontrados.sort((a, b) => {
        const diff = campo === 'nomeproduto' ? a[campo].localeCompare(b[campo], 'pt-BR') : Number(a[campo]) - Number(b[campo]);
        return ordem.startsWith('-') ? -diff : diff;
    });
    const lista = porId('lista-pecas');
    observarFotos.disconnect();
    for (const url of miniaturas.values()) URL.revokeObjectURL(url);
    miniaturas.clear();
    lista.classList.toggle('cards-estoque', porId('visual').value === 'Cards');
    const cards = porId('visual').value === 'Cards';
    const linhas = encontrados.map(p => linhaProduto(p,cards));
    if (cards || !linhas.length) lista.replaceChildren(...linhas);
    else {
        const tabela = elemento('table','','tabela-estoque');
        const cab = tabela.createTHead().insertRow();
        for (const titulo of ['Foto','Produto','Preço','Disponível','Ações']) cab.append(elemento('th',titulo));
        tabela.createTBody().append(...linhas);
        lista.replaceChildren(tabela);
    }
    porId('resultado').textContent = `${encontrados.length} ${encontrados.length === 1 ? 'produto encontrado' : 'produtos encontrados'}`;
}

function elemento(tag, texto, classe) {
    const el = document.createElement(tag);
    el.textContent = texto ?? '';
    if (classe) el.className = classe;
    return el;
}

function linhaProduto(p, cards) {
    const linha = cards ? elemento('article', '', 'linha-produto') : elemento('tr');
    const foto = elemento('div', '📦', 'foto-produto');
    foto.setAttribute('aria-hidden', 'true');
    if (p.temfoto || /^https?:\/\//i.test(p.fotourl ?? '')) {
        const img = new Image();
        img.alt = '';
        img.loading = 'lazy';
        img.referrerPolicy = 'no-referrer';
        img.onerror = () => foto.replaceChildren('📦');
        if (p.temfoto) {
            img.dataset.produto = p.idproduto;
            observarFotos.observe(img);
        } else img.src = p.fotourl;
        foto.replaceChildren(img);
    }
    const info = elemento('div', '', 'produto-info');
    const categoria = elemento('small', [p.categoria || 'Sem categoria', p.subcategoria].filter(Boolean).join(' / '),'rotulo-categoria');
    categoria.style.borderLeftColor = p.corcategoria || '#b9c6bf';
    info.append(categoria, elemento('h2', p.nomeproduto));
    if (p.descricaoproduto) info.append(elemento('p', p.descricaoproduto));
    if (p.marca || p.sku) info.append(elemento('small', [p.marca, p.sku && `SKU ${p.sku}`].filter(Boolean).join(' · ')));
    const saldo = elemento('div', `${p.quantidadeproduto ?? 0} ${p.unidadecomercial || 'un.'}`);
    if (critico(p)) saldo.append(elemento('strong', 'Estoque baixo', 'alerta-estoque'));
    if (!Number(p.quantidadeproduto)) saldo.append(elemento('strong','Sem estoque','alerta-estoque'));
    const editar = elemento('button', 'Editar', 'btn-edit');
    editar.onclick = () => abrirProduto(p);
    const excluir = elemento('button', 'Excluir', 'btn-delete');
    excluir.onclick = async () => {
        if (!confirm(`Excluir o produto “${p.nomeproduto}”?`)) return;
        excluir.disabled = true;
        try {
            await requisicaoProduto('/' + encodeURIComponent(p.idproduto), { method: 'DELETE' });
            await carregarEstoqueBanco();
        } catch (erro) { alert(erro.message); }
        finally { excluir.disabled = false; }
    };
    const acoes = elemento('div', '', 'item-actions');
    acoes.append(editar, excluir);
    for (const item of [foto, info, elemento('strong', moeda.format(p.precoproduto)), saldo, acoes]) {
        if (cards) linha.append(item);
        else linha.insertCell().append(item);
    }
    return linha;
}

function subcategoriasDoEditor(id = '') {
    const campos = formProduto.elements;
    const pai = catalogoEstoque.find(c => c.idcategoria === campos.idcategoria.value);
    campos.idsubcategoria.replaceChildren(new Option('Sem subcategoria',''),
        ...(pai?.subcategorias ?? []).map(s => new Option(s.nome,s.idsubcategoria)));
    campos.idsubcategoria.value = id;
    if (campos.idsubcategoria.selectedIndex < 0) campos.idsubcategoria.value = '';
    campos.idsubcategoria.disabled = !pai;
}

function atualizarPrecos() {
    const venda = formProduto.elements.precoProduto.valueAsNumber;
    const custo = formProduto.elements.precocusto.valueAsNumber;
    porId('venda-resumo').textContent = Number.isFinite(venda) ? moeda.format(venda) : '—';
    const indicadores = porId('indicadores');
    indicadores.replaceChildren();
    if (!Number.isFinite(venda) || !Number.isFinite(custo) || custo < 0 || venda < 0) return;
    const lucro = venda - custo;
    indicadores.append(elemento('span', `Lucro bruto unitário estimado: ${moeda.format(lucro)}`),
        elemento('span', `Margem bruta estimada: ${venda ? percentual.format(lucro / venda) : '—'}`),
        elemento('span', `Markup: ${custo ? percentual.format(lucro / custo) : '—'}`));
}

async function abrirProduto(produto = null) {
    const versao = ++aberturaEditor;
    emEdicao = produto;
    formProduto.reset();
    fotoRemovida = false;
    formProduto.elements.fotourl.disabled = false;
    porId('arquivo-foto').setCustomValidity('');
    for (const campo of formProduto.querySelectorAll('input[name]')) campo.value = produto?.[campo.name.toLowerCase()] ?? '';
    originais = Object.fromEntries(new FormData(formProduto));
    for (const secao of formProduto.querySelectorAll('details')) secao.open = false;
    porId('titulo-produto').textContent = produto ? 'Editar produto' : 'Adicionar produto';
    porId('erro-produto').textContent = '';
    porId('marcas').replaceChildren(...valoresUnicos(pecas.map(p=>p.marca)).map(v=>new Option(v,v)));
    const campos = formProduto.elements;
    campos.idcategoria.replaceChildren(new Option('Carregando…',''));
    campos.idcategoria.disabled = campos.idsubcategoria.disabled = true;
    atualizarPrecos();
    editor.showModal();
    mostrarPreview();
    formProduto.elements.nomeProduto.focus();
    try {
        const lista = await apiCategorias();
        if (versao !== aberturaEditor || !editor.open) return;
        catalogoEstoque = lista;
        campos.idcategoria.replaceChildren(new Option('Sem categoria',''),...lista.map(c=>new Option(c.nome,c.idcategoria)),
            new Option('Criar categoria…','criar'));
        campos.idcategoria.disabled = false;
        campos.idcategoria.value = produto?.idcategoria ?? '';
        campos.idcategoria.dataset.anterior = campos.idcategoria.value;
        subcategoriasDoEditor(produto?.idsubcategoria ?? '');
        originais.idcategoria = campos.idcategoria.value;
        originais.idsubcategoria = campos.idsubcategoria.value;
    } catch (erro) {
        if (versao === aberturaEditor) porId('erro-produto').textContent = erro.message;
    }
}

async function requisicaoProduto(sufixo, opcoes) {
    if (opcoes.body instanceof FormData) {
        const suporte = await fetch(`${API_URL}/recursos/foto-produto`, { cache: 'no-store' });
        if (suporte.status === 404 || (suporte.ok && suporte.status !== 204))
            throw new Error('Esta API ainda não aceita fotos. Para testar no computador, abra o MotoGest pelo Vite com o backend atualizado em execução.');
        if (!suporte.ok) throw new Error(`Servidor indisponível (HTTP ${suporte.status}). Tente novamente em instantes.`);
    }
    const resposta = await fetchAutenticado(`${API_URL}/produtos${sufixo}`, opcoes);
    if (!resposta?.ok) {
        const dados = await resposta?.json().catch(() => null);
        if (!resposta) throw new Error('Sua sessão expirou. Entre novamente.');
        const mensagem = resposta.status === 413 ? 'A imagem excede o limite permitido.' :
            `O servidor recusou a operação (HTTP ${resposta.status}). Confira os dados e tente novamente.`;
        throw new Error(dados?.error || mensagem);
    }
}

formProduto.addEventListener('submit', async event => {
    event.preventDefault();
    const valores = Object.fromEntries(new FormData(formProduto));
    // Enviar somente alterações evita repor um saldo antigo após uma venda concorrente.
    if (emEdicao) for (const campo of Object.keys(valores)) if (valores[campo] === originais[campo]) delete valores[campo];
    const arquivo = porId('arquivo-foto').files[0];
    if (fotoRemovida && !valores.fotourl) valores.fotourl = '';
    if (!arquivo && !Object.keys(valores).length) return editor.close();
    let body = JSON.stringify(valores);
    if (arquivo) {
        body = new FormData();
        for (const [nome, valor] of Object.entries(valores)) body.append(nome, valor);
        body.append('foto', arquivo);
    }
    const botao = formProduto.querySelector('[type=submit]');
    botao.disabled = true;
    botao.textContent = arquivo ? 'Enviando foto…' : 'Salvando…';
    porId('erro-produto').textContent = '';
    porId('cancelar').disabled = true;
    try {
        await requisicaoProduto(emEdicao ? '/' + encodeURIComponent(emEdicao.idproduto) : '', {
            method: emEdicao ? 'PUT' : 'POST', body
        });
        editor.close();
        await carregarEstoqueBanco();
    } catch (erro) {
        porId('erro-produto').textContent = erro instanceof TypeError ? 'Falha de conexão com o servidor. Tente novamente.' : erro.message;
    } finally {
        botao.textContent = 'Salvar produto';
        botao.disabled = false;
        porId('cancelar').disabled = false;
    }
});
editor.addEventListener('close', limparPreview);
editor.addEventListener('cancel', e => { if (porId('cancelar').disabled) e.preventDefault(); });
formProduto.addEventListener('invalid', e => { const secao = e.target.closest('details'); if (secao) secao.open = true; }, true);
porId('novo-produto').onclick = () => abrirProduto();
porId('cancelar').onclick = () => editor.close();
porId('arquivo-foto').onchange = event => {
    const input = event.target;
    const arquivo = input.files[0];
    input.setCustomValidity(arquivo?.size > 5 * 1024 * 1024 ? 'Selecione uma foto de até 5 MB.' : '');
    fotoRemovida = false;
    formProduto.elements.fotourl.disabled = Boolean(arquivo);
    input.reportValidity();
    mostrarPreview();
};
porId('remover-foto').onclick = () => {
    fotoRemovida = true;
    porId('arquivo-foto').value = '';
    porId('arquivo-foto').setCustomValidity('');
    formProduto.elements.fotourl.value = '';
    formProduto.elements.fotourl.disabled = false;
    mostrarPreview();
};
formProduto.elements.fotourl.oninput = mostrarPreview;
const dialogRapido = porId('categoria-rapida');
const formRapido = porId('form-categoria-rapida');
formProduto.elements.idcategoria.onchange = event => {
    const select = event.target;
    if (select.value === 'criar') {
        select.value = select.dataset.anterior || '';
        formRapido.reset();
        formRapido.querySelector('[role=alert]').textContent = '';
        dialogRapido.showModal();
        return;
    }
    select.dataset.anterior = select.value;
    subcategoriasDoEditor();
};
const cancelarRapido = formRapido.querySelector('[type=button]');
cancelarRapido.onclick = () => dialogRapido.close();
dialogRapido.oncancel = event => { if (cancelarRapido.disabled) event.preventDefault(); };
formRapido.onsubmit = async event => {
    event.preventDefault();
    const salvar = formRapido.querySelector('[type=submit]');
    if (salvar.disabled) return;
    salvar.disabled = cancelarRapido.disabled = true;
    try {
        const c = await apiCategorias('', 'POST', Object.fromEntries(new FormData(formRapido)));
        const select = formProduto.elements.idcategoria;
        catalogoEstoque.push({...c,subcategorias:[]});
        select.add(new Option(c.nome,c.idcategoria),select.options.length-1);
        select.value = select.dataset.anterior = c.idcategoria;
        subcategoriasDoEditor();
        dialogRapido.close();
    } catch (erro) { formRapido.querySelector('[role=alert]').textContent = erro.message; }
    finally { salvar.disabled = cancelarRapido.disabled = false; }
};
formProduto.elements.precoProduto.oninput = atualizarPrecos;
formProduto.elements.precocusto.oninput = atualizarPrecos;
porId('busca').oninput = atualizarInventario;
for (const id of ['categoria','subcategoria','marca','disponibilidade','ordem']) porId(id).onchange = atualizarInventario;
porId('visual').value = localStorage.getItem('estoque.visual') === 'Cards' ? 'Cards' : 'Lista';
porId('visual').onchange = () => {
    localStorage.setItem('estoque.visual',porId('visual').value);
    atualizarInventario();
};
porId('limpar-filtros').onclick = () => {
    for (const id of ['busca','categoria','subcategoria','marca','disponibilidade']) porId(id).value = '';
    atualizarInventario();
};
