(() => {
    const el = id => document.getElementById(id);
    const dialog = el('dialog-categoria');
    const form = el('form-categoria');
    const campos = form.elements;
    let catalogo = [];
    let operacao;

    function botao(texto, acao) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = texto;
        btn.onclick = acao;
        return btn;
    }

    function abrir(acao, pai = null, sub = null, filha = false) {
        operacao = { acao, pai, sub, filha };
        form.reset();
        const registro = filha ? sub : pai;
        const excluir = acao === 'Excluir';
        el('titulo-classificacao').textContent = acao + ' ' + (filha ? 'subcategoria' : 'categoria');
        el('dados-classificacao').hidden = excluir;
        campos.nome.required = !excluir;
        campos.nome.value = registro?.nome ?? '';
        campos.descricao.value = registro?.descricao ?? '';
        el('descricao-subcategoria').hidden = !filha;
        campos.cor.value = registro?.cor ?? '#377659';
        campos.cor.disabled = filha || excluir;
        el('campo-cor').hidden = filha;
        el('campo-destino').hidden = !excluir || filha;
        campos.destino.replaceChildren(new Option('Deixar sem categoria',''),
            ...catalogo.filter(c => c !== pai).map(c => new Option(c.nome,c.idcategoria)));
        el('aviso-exclusao').textContent = excluir ? (filha
            ? `Excluir “${sub.nome}”? Os produtos manterão a categoria “${pai.nome}”.`
            : `Excluir “${pai.nome}” e suas subcategorias? Produtos vinculados: ${pai.produtos}. Os produtos serão preservados.`) : '';
        el('erro-categoria').textContent = '';
        form.querySelector('[type=submit]').textContent = excluir ? 'Confirmar exclusão' : 'Salvar';
        dialog.showModal();
    }

    function renderizar() {
        const busca = textoPesquisa(el('pesquisar-categorias').value);
        const lista = el('lista-categorias');
        lista.replaceChildren();
        const encontrados = catalogo.filter(c => [c.nome,...c.subcategorias.map(s=>s.nome)].some(v=>textoPesquisa(v).includes(busca)));
        el('status-categorias').textContent = encontrados.length ? '' : 'Nenhuma categoria encontrada.';
        for (const c of encontrados) {
            const grupo = document.createElement('details');
            grupo.open = Boolean(busca);
            const titulo = document.createElement('summary');
            titulo.textContent = `${c.nome} · ${c.produtos} ${c.produtos === 1 ? 'produto' : 'produtos'}`;
            titulo.style.borderLeftColor = c.cor || '#cbd7d0';
            grupo.append(titulo);
            if (c.descricao) {
                const descricao = document.createElement('p');
                descricao.textContent = c.descricao;
                grupo.append(descricao);
            }
            grupo.append(botao('Editar categoria',()=>abrir('Editar',c)),botao('Excluir categoria',()=>abrir('Excluir',c)),
                botao('Adicionar subcategoria',()=>abrir('Criar',c,null,true)));
            for (const s of c.subcategorias) {
                const linha = document.createElement('div');
                linha.className = 'linha-subcategoria';
                const nome = document.createElement('span');
                nome.textContent = [s.nome,s.descricao].filter(Boolean).join(' · ');
                linha.append(nome,botao('Editar',()=>abrir('Editar',c,s,true)),botao('Excluir',()=>abrir('Excluir',c,s,true)));
                grupo.append(linha);
            }
            lista.append(grupo);
        }
    }
    async function carregar() {
        try { catalogo = await apiCategorias(); renderizar(); }
        catch (erro) { el('status-categorias').textContent = erro.message; }
    }
    form.onsubmit = async event => {
        event.preventDefault();
        const { acao,pai,sub,filha } = operacao;
        const botaoSalvar = form.querySelector('[type=submit]');
        if (botaoSalvar.disabled) return;
        botaoSalvar.disabled = true;
        el('cancelar-categoria').disabled = true;
        const caminho = (pai ? '/' + pai.idcategoria : '') + (filha ? '/subcategorias' : '') + (sub ? '/' + sub.idsubcategoria : '');
        try {
            if (acao === 'Excluir') await apiCategorias(caminho, 'DELETE', {confirmar:true,destino:campos.destino.value});
            else await apiCategorias(caminho, acao === 'Criar' ? 'POST' : 'PUT', {
                nome:campos.nome.value, ...(filha ? {descricao:campos.descricao.value} : {cor:campos.cor.value})
            });
            dialog.close();
            await carregar();
        } catch (erro) { el('erro-categoria').textContent = erro.message; }
        finally { botaoSalvar.disabled = false; el('cancelar-categoria').disabled = false; }
    };
    dialog.oncancel = event => { if (el('cancelar-categoria').disabled) event.preventDefault(); };
    el('nova-categoria').onclick = ()=>abrir('Criar');
    el('cancelar-categoria').onclick = ()=>dialog.close();
    el('pesquisar-categorias').oninput = renderizar;
    carregar();
})();
