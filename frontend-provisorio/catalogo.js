async function apiCategorias(sufixo = '', metodo = 'GET', dados) {
    const token = localStorage.getItem('token');
    const resposta = await fetch(API_URL + '/categorias' + sufixo, {
        method: metodo,
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: dados === undefined ? undefined : JSON.stringify(dados)
    });
    if (resposta.status === 401) {
        localStorage.removeItem('token');
        location.replace('login.html');
        throw new Error('Entre novamente para continuar.');
    }
    const resultado = await resposta.json().catch(() => null);
    if (!resposta.ok || resultado === null) throw new Error(resultado?.error || 'Não foi possível acessar as categorias da oficina.');
    return resultado;
}

function textoPesquisa(valor) {
    return String(valor ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLocaleLowerCase('pt-BR');
}
