// ======== MODO DEMONSTRAÇÃO ========

// Deixa qualquer pessoa testar o MotoGest sem criar conta e sem usar o servidor.
// Todas as telas buscam os dados com fetch(). Na demonstração, este arquivo troca o fetch
// por um que responde com dados inventados, guardados só no navegador da pessoa.
// Por isso nada daqui chega no banco de dados real.
//
// Pra entrar: botão "Entrar na demonstração" no login, ou o link login.html?demo=1
// Este arquivo precisa ser carregado antes dos outros scripts da página.

const CHAVE_DA_DEMO = "motogestDemo";
const ID_DA_ORGANIZACAO_DEMO = "demo";

// ======== DADOS INVENTADOS ========

// Ex.: criarDataPassada(2, 14) -> anteontem às 14h
function criarDataPassada(diasAtras, hora) {
  const data = new Date();
  data.setDate(data.getDate() - diasAtras);
  data.setHours(hora, 20, 0, 0);
  return data.toISOString();
}

// Monta uma venda e já calcula o total. "itens" é uma lista de [produto, quantidade]
function criarVendaInventada(idVenda, data, itens) {
  const venda = {
    idvenda: idVenda,
    datavenda: data,
    valortotal: 0,
    observacoes: null,
    itens: []
  };

  itens.forEach(function (item) {
    const produto = item[0];
    const quantidade = item[1];

    venda.valortotal += produto.precoproduto * quantidade;
    venda.itens.push({
      idproduto: produto.idproduto,
      nomeproduto: produto.nomeproduto,
      quantidade: quantidade,
      precounitario: produto.precoproduto
    });
  });

  return venda;
}

// Os nomes dos campos são os mesmos que a API devolve.
// Pessoas e telefones são inventados
function criarBancoInventado() {
  const produtos = [
    { idproduto: "p1", nomeproduto: "Óleo 10W30 1L", descricaoproduto: "Semissintético, 4 tempos", precoproduto: 38.9, quantidadeproduto: 24, quantidademinimaproduto: 10 },
    { idproduto: "p2", nomeproduto: "Filtro de óleo", descricaoproduto: "Serve na CG 160 e na Bros", precoproduto: 22.5, quantidadeproduto: 15, quantidademinimaproduto: 8 },
    { idproduto: "p3", nomeproduto: "Pastilha de freio dianteira", descricaoproduto: "Par, freio a disco", precoproduto: 45, quantidadeproduto: 3, quantidademinimaproduto: 5 },
    { idproduto: "p4", nomeproduto: "Kit relação", descricaoproduto: "Corrente, coroa e pinhão", precoproduto: 189.9, quantidadeproduto: 6, quantidademinimaproduto: 3 },
    { idproduto: "p5", nomeproduto: "Vela de ignição", descricaoproduto: "Rosca de 10 mm", precoproduto: 27, quantidadeproduto: 18, quantidademinimaproduto: 6 },
    { idproduto: "p6", nomeproduto: "Pneu traseiro 90/90-18", descricaoproduto: "Uso urbano", precoproduto: 259, quantidadeproduto: 2, quantidademinimaproduto: 4 },
    { idproduto: "p7", nomeproduto: "Lâmpada do farol H4", descricaoproduto: "12V 35/35W", precoproduto: 19.9, quantidadeproduto: 12, quantidademinimaproduto: 5 },
    { idproduto: "p8", nomeproduto: "Bateria 5Ah", descricaoproduto: "Selada, 12V", precoproduto: 164, quantidadeproduto: 5, quantidademinimaproduto: 2 }
  ];

  const motos = [
    { idmoto: 1, nomemoto: "Honda CG 160", descricaomoto: "Vermelha, 2021" },
    { idmoto: 2, nomemoto: "Yamaha Fazer 250", descricaomoto: "Azul, 2019" },
    { idmoto: 3, nomemoto: "Honda Biz 125", descricaomoto: "Branca, 2022" },
    { idmoto: 4, nomemoto: "Honda Bros 160", descricaomoto: "Preta, 2020" },
    { idmoto: 5, nomemoto: "Yamaha XTZ Lander", descricaomoto: "Verde, 2023" }
  ];

  const contatos = [
    { idcontato: 1, nomecontato: "Marina Teixeira", telefonecontato: "(51) 90000-0001", emailcontato: "marina@exemplo.com", idsMotos: [1] },
    { idcontato: 2, nomecontato: "Rogério Prates", telefonecontato: "(51) 90000-0002", emailcontato: "rogerio@exemplo.com", idsMotos: [2] },
    { idcontato: 3, nomecontato: "Dona Lurdes", telefonecontato: "(51) 90000-0003", emailcontato: "", idsMotos: [3] },
    { idcontato: 4, nomecontato: "Tele-entrega Sabor da Serra", telefonecontato: "(51) 90000-0004", emailcontato: "contato@exemplo.com", idsMotos: [4, 1] },
    { idcontato: 5, nomecontato: "Caio Becker", telefonecontato: "(51) 90000-0005", emailcontato: "caio@exemplo.com", idsMotos: [5] }
  ];

  const servicos = [
    { idservico: 1, nomeservico: "Troca de óleo e filtro", descricaoservico: "Óleo 10W30 e filtro novo", statusservico: "em_andamento", prioridade: "normal", dataentrada: criarDataPassada(0, 9), dataconclusao: null, valorservico: 95, observacoes: "Cliente espera na loja", idsMotos: [1], idsContatos: [1], produtos: [{ idproduto: "p1", quantidade: 1 }, { idproduto: "p2", quantidade: 1 }] },
    { idservico: 2, nomeservico: "Troca do kit relação", descricaoservico: "Corrente com folga e coroa gasta", statusservico: "aguardando", prioridade: "alto", dataentrada: criarDataPassada(1, 14), dataconclusao: null, valorservico: 280, observacoes: null, idsMotos: [2], idsContatos: [2], produtos: [{ idproduto: "p4", quantidade: 1 }] },
    { idservico: 3, nomeservico: "Pneu traseiro da tele-entrega", descricaoservico: "Trocar pneu e conferir o aro", statusservico: "impedimento", prioridade: "urgente", dataentrada: criarDataPassada(2, 10), dataconclusao: null, valorservico: 310, observacoes: "Faltou a câmara de ar no estoque", idsMotos: [4], idsContatos: [4], produtos: [{ idproduto: "p6", quantidade: 1 }] },
    { idservico: 4, nomeservico: "Revisão dos 10 mil km", descricaoservico: "Freios, velas e aperto geral", statusservico: "pronto", prioridade: "medio", dataentrada: criarDataPassada(6, 11), dataconclusao: criarDataPassada(4, 16), valorservico: 220, observacoes: null, idsMotos: [5], idsContatos: [5], produtos: [{ idproduto: "p5", quantidade: 1 }, { idproduto: "p3", quantidade: 1 }] },
    { idservico: 5, nomeservico: "Troca da bateria", descricaoservico: "Moto não segurava carga", statusservico: "pronto", prioridade: "normal", dataentrada: criarDataPassada(9, 15), dataconclusao: criarDataPassada(9, 17), valorservico: 190, observacoes: null, idsMotos: [3], idsContatos: [3], produtos: [{ idproduto: "p8", quantidade: 1 }] }
  ];

  const vendas = [
    criarVendaInventada(1, criarDataPassada(0, 10), [[produtos[0], 2], [produtos[1], 1]]),
    criarVendaInventada(2, criarDataPassada(1, 16), [[produtos[6], 1]]),
    criarVendaInventada(3, criarDataPassada(2, 11), [[produtos[3], 1], [produtos[0], 1]]),
    criarVendaInventada(4, criarDataPassada(3, 15), [[produtos[4], 2]]),
    criarVendaInventada(5, criarDataPassada(5, 9), [[produtos[2], 1], [produtos[0], 1]]),
    criarVendaInventada(6, criarDataPassada(6, 14), [[produtos[7], 1]]),
    criarVendaInventada(7, criarDataPassada(8, 17), [[produtos[5], 1], [produtos[4], 1]]),
    criarVendaInventada(8, criarDataPassada(10, 10), [[produtos[0], 3]])
  ];

  const logs = [
    { id: 1, idservico: 5, nomecontato: "Dona Lurdes", jid: "", status: "enviado", erro: null, createdat: criarDataPassada(9, 17) },
    { id: 2, idservico: 4, nomecontato: "Caio Becker", jid: "", status: "enviado", erro: null, createdat: criarDataPassada(4, 16) }
  ];

  const conversas = [
    {
      jid: "5551900000001@s.whatsapp.net",
      nome: "Marina Teixeira",
      mensagens: [
        { id: "m1", fromMe: false, body: "Oi! Deixei a CG aí hoje cedo, já sabe que horas fica pronta?", timestamp: pegarSegundos(criarDataPassada(1, 10)) },
        { id: "m2", fromMe: true, body: "Oi, Marina! É só a troca de óleo e filtro, em meia hora tá pronta.", timestamp: pegarSegundos(criarDataPassada(1, 10)) + 240 },
        { id: "m3", fromMe: false, body: "Perfeito, espero aqui perto então.", timestamp: pegarSegundos(criarDataPassada(1, 10)) + 300 }
      ]
    },
    {
      jid: "5551900000005@s.whatsapp.net",
      nome: "Caio Becker",
      mensagens: [
        { id: "m4", fromMe: true, body: "Olá! O serviço *Revisão dos 10 mil km* foi concluído. Yamaha XTZ Lander está pronta para retirada!", timestamp: pegarSegundos(criarDataPassada(4, 16)) },
        { id: "m5", fromMe: false, body: "Boa! Passo aí no fim da tarde.", timestamp: pegarSegundos(criarDataPassada(4, 16)) + 600 }
      ]
    }
  ];

  return {
    produtos: produtos,
    motos: motos,
    contatos: contatos,
    servicos: servicos,
    vendas: vendas,
    logs: logs,
    conversas: conversas,
    proximoId: 100
  };
}

// O WhatsApp guarda a hora em segundos, não em milésimos
function pegarSegundos(data) {
  return Math.floor(new Date(data).getTime() / 1000);
}

// ======== BANCO GUARDADO NO NAVEGADOR ========

function estaNaDemonstracao() {
  return localStorage.getItem(CHAVE_DA_DEMO) !== null;
}

function lerBancoDaDemo() {
  return JSON.parse(localStorage.getItem(CHAVE_DA_DEMO));
}

function salvarBancoDaDemo(banco) {
  localStorage.setItem(CHAVE_DA_DEMO, JSON.stringify(banco));
}

// Cria os dados inventados, faz um login de mentira e abre o painel
function entrarNaDemonstracao() {
  salvarBancoDaDemo(criarBancoInventado());
  localStorage.setItem("token", "demo");
  localStorage.setItem("nomeOrganizacao", "Oficina Demonstração");
  localStorage.setItem("usuarioLogado", JSON.stringify({
    token: "demo",
    usuario: {
      idUsuario: "demo",
      nomeUsuario: "Visitante",
      emailUsuario: "visitante@exemplo.com",
      idOrganizacao: ID_DA_ORGANIZACAO_DEMO
    }
  }));
  window.location.replace("home.html");
}

// Apaga tudo que a demonstração guardou no navegador
function limparDemonstracao() {
  localStorage.removeItem(CHAVE_DA_DEMO);
  localStorage.removeItem("token");
  localStorage.removeItem("usuarioLogado");
  localStorage.removeItem("nomeOrganizacao");
}

// ======== RESPOSTAS NO LUGAR DO SERVIDOR ========

// Monta uma resposta igual à que o fetch de verdade devolve
function criarResposta(status, dados) {
  return new Response(JSON.stringify(dados), {
    status: status,
    headers: { "Content-Type": "application/json" }
  });
}

// Acha a posição de um item na lista pelo id. Compara como texto, porque na URL o id sempre é texto
function acharPosicao(lista, campoDoId, id) {
  return lista.findIndex(function (item) {
    return String(item[campoDoId]) === String(id);
  });
}

// Pega da lista só os itens que têm o id dentro de "ids"
function pegarPorIds(lista, campoDoId, ids) {
  return lista.filter(function (item) {
    return ids.includes(item[campoDoId]);
  });
}

// Entrega o contato com as motos dele dentro, como a API faz
function montarContato(banco, contato) {
  return {
    idcontato: contato.idcontato,
    nomecontato: contato.nomecontato,
    telefonecontato: contato.telefonecontato,
    emailcontato: contato.emailcontato,
    motos: pegarPorIds(banco.motos, "idmoto", contato.idsMotos)
  };
}

// Entrega o serviço com as motos, os contatos e os produtos dele dentro
function montarServico(banco, servico) {
  const completo = Object.assign({}, servico);
  completo.motos = pegarPorIds(banco.motos, "idmoto", servico.idsMotos);
  completo.contatos = pegarPorIds(banco.contatos, "idcontato", servico.idsContatos);
  completo.produtos = [];

  servico.produtos.forEach(function (item) {
    const posicao = acharPosicao(banco.produtos, "idproduto", item.idproduto);
    if (posicao !== -1) {
      completo.produtos.push({
        idproduto: item.idproduto,
        nomeproduto: banco.produtos[posicao].nomeproduto,
        quantidade: item.quantidade
      });
    }
  });

  return completo;
}

function criarIdNovo(banco) {
  banco.proximoId = banco.proximoId + 1;
  return banco.proximoId;
}

// Apaga um item da lista e devolve a resposta certa
function responderExclusao(lista, campoDoId, id) {
  const posicao = acharPosicao(lista, campoDoId, id);
  if (posicao === -1) {
    return criarResposta(404, { error: "Não encontrado." });
  }
  lista.splice(posicao, 1);
  return criarResposta(200, { message: "Deletado com sucesso." });
}

// Liga ou desliga dois cadastros. Ex.: colocar a moto 3 na lista de motos do contato 1
function mudarVinculo(metodo, ids, id) {
  const posicao = ids.indexOf(id);

  if (metodo === "POST" && posicao === -1) {
    ids.push(id);
  }
  if (metodo === "DELETE" && posicao !== -1) {
    ids.splice(posicao, 1);
  }
  return criarResposta(200, { message: "Vínculo atualizado." });
}

function responderProdutos(banco, metodo, id, corpo) {
  if (metodo === "GET") {
    return criarResposta(200, banco.produtos);
  }
  if (metodo === "DELETE") {
    return responderExclusao(banco.produtos, "idproduto", id);
  }

  let produto = null;
  if (metodo === "POST") {
    produto = { idproduto: "p" + criarIdNovo(banco) };
    banco.produtos.push(produto);
  } else {
    produto = banco.produtos[acharPosicao(banco.produtos, "idproduto", id)];
  }

  produto.nomeproduto = corpo.nomeProduto;
  produto.descricaoproduto = corpo.descricaoProduto;
  produto.precoproduto = corpo.precoProduto;
  produto.quantidadeproduto = corpo.quantidadeProduto;
  produto.quantidademinimaproduto = corpo.quantidadeMinimaProduto;
  return criarResposta(200, { produto: produto });
}

function responderMotos(banco, metodo, id, corpo) {
  if (metodo === "GET") {
    return criarResposta(200, banco.motos);
  }
  if (metodo === "DELETE") {
    return responderExclusao(banco.motos, "idmoto", id);
  }

  let moto = null;
  if (metodo === "POST") {
    moto = { idmoto: criarIdNovo(banco) };
    banco.motos.push(moto);
  } else {
    moto = banco.motos[acharPosicao(banco.motos, "idmoto", id)];
  }

  moto.nomemoto = corpo.nomeMoto;
  moto.descricaomoto = corpo.descricaoMoto;
  return criarResposta(200, { moto: moto });
}

// "idVinculado" só vem nas rotas contatos/1/motos/3
function responderContatos(banco, metodo, id, idVinculado, corpo) {
  if (metodo === "GET") {
    const contatos = banco.contatos.map(function (contato) {
      return montarContato(banco, contato);
    });
    return criarResposta(200, contatos);
  }

  if (idVinculado !== undefined) {
    const contatoDoVinculo = banco.contatos[acharPosicao(banco.contatos, "idcontato", id)];
    return mudarVinculo(metodo, contatoDoVinculo.idsMotos, Number(idVinculado));
  }
  if (metodo === "DELETE") {
    return responderExclusao(banco.contatos, "idcontato", id);
  }

  let contato = null;
  if (metodo === "POST") {
    contato = { idcontato: criarIdNovo(banco), idsMotos: [] };
    banco.contatos.push(contato);
  } else {
    contato = banco.contatos[acharPosicao(banco.contatos, "idcontato", id)];
  }

  contato.nomecontato = corpo.nomeContato;
  contato.telefonecontato = corpo.telefoneContato;
  contato.emailcontato = corpo.emailContato;
  return criarResposta(200, { contato: montarContato(banco, contato) });
}

// Liga ou desliga uma moto, um contato ou um produto de um serviço
function responderVinculoDoServico(metodo, servico, tipo, idVinculado) {
  if (tipo === "motos") {
    return mudarVinculo(metodo, servico.idsMotos, Number(idVinculado));
  }
  if (tipo === "contatos") {
    return mudarVinculo(metodo, servico.idsContatos, Number(idVinculado));
  }

  const posicao = acharPosicao(servico.produtos, "idproduto", idVinculado);
  if (metodo === "POST" && posicao === -1) {
    servico.produtos.push({ idproduto: idVinculado, quantidade: 1 });
  }
  if (metodo === "DELETE" && posicao !== -1) {
    servico.produtos.splice(posicao, 1);
  }
  return criarResposta(200, { message: "Vínculo atualizado." });
}

// "pedacos" é a URL cortada. Ex.: servicos/2/motos/1 -> ["servicos", "2", "motos", "1"]
function responderServicos(banco, metodo, pedacos, corpo) {
  // Um serviço só: servicos/detalhe/2
  if (metodo === "GET" && pedacos[1] === "detalhe") {
    const posicao = acharPosicao(banco.servicos, "idservico", pedacos[2]);
    if (posicao === -1) {
      return criarResposta(404, { error: "Serviço não encontrado." });
    }
    return criarResposta(200, montarServico(banco, banco.servicos[posicao]));
  }
  if (metodo === "GET") {
    const servicos = banco.servicos.map(function (servico) {
      return montarServico(banco, servico);
    });
    return criarResposta(200, servicos);
  }

  const id = pedacos[1];
  if (pedacos[3] !== undefined) {
    const servicoDoVinculo = banco.servicos[acharPosicao(banco.servicos, "idservico", id)];
    return responderVinculoDoServico(metodo, servicoDoVinculo, pedacos[2], pedacos[3]);
  }
  if (metodo === "DELETE") {
    return responderExclusao(banco.servicos, "idservico", id);
  }

  let servico = null;
  if (metodo === "POST") {
    servico = {
      idservico: criarIdNovo(banco),
      dataentrada: new Date().toISOString(),
      dataconclusao: null,
      idsMotos: [],
      idsContatos: [],
      produtos: []
    };
    // Os mais novos aparecem primeiro, como na API
    banco.servicos.unshift(servico);
  } else {
    servico = banco.servicos[acharPosicao(banco.servicos, "idservico", id)];
  }

  servico.nomeservico = corpo.nomeServico;
  servico.descricaoservico = corpo.descricaoServico;
  servico.observacoes = corpo.observacoes;
  servico.valorservico = corpo.valorServico;
  servico.statusservico = corpo.statusServico;
  servico.prioridade = corpo.prioridade;
  return criarResposta(200, { servico: montarServico(banco, servico) });
}

// Registra a venda e desconta do estoque
function responderVendas(banco, metodo, corpo) {
  if (metodo === "GET") {
    return criarResposta(200, banco.vendas);
  }

  const itens = [];
  corpo.itens.forEach(function (item) {
    const produto = banco.produtos[acharPosicao(banco.produtos, "idproduto", item.idProduto)];
    produto.quantidadeproduto = produto.quantidadeproduto - item.quantidade;
    itens.push([produto, item.quantidade]);
  });

  const venda = criarVendaInventada(criarIdNovo(banco), new Date().toISOString(), itens);
  banco.vendas.unshift(venda);
  return criarResposta(201, { idvenda: venda.idvenda, valortotal: venda.valortotal });
}

// Lista de conversas no formato que a tela de Chats espera
function montarListaDeConversas(banco) {
  return banco.conversas.map(function (conversa) {
    const ultima = conversa.mensagens[conversa.mensagens.length - 1];
    let hora = 0;
    if (ultima !== undefined) {
      hora = ultima.timestamp;
    }
    return { jid: conversa.jid, nome: conversa.nome, lastMsg: ultima, ts: hora, naoLidas: 0 };
  });
}

// Acha a conversa pelo jid. Se ainda não existe, cria uma vazia
function acharConversa(banco, jid, nome) {
  const posicao = acharPosicao(banco.conversas, "jid", jid);
  if (posicao !== -1) {
    return banco.conversas[posicao];
  }

  const conversa = { jid: jid, nome: nome, mensagens: [] };
  banco.conversas.unshift(conversa);
  return conversa;
}

// Guarda uma mensagem "enviada". Ela só aparece na tela, não sai do navegador
function guardarMensagem(banco, conversa, texto) {
  const mensagem = {
    id: "m" + criarIdNovo(banco),
    jid: conversa.jid,
    fromMe: true,
    body: texto,
    timestamp: pegarSegundos(new Date())
  };
  conversa.mensagens.push(mensagem);
  return mensagem;
}

function responderWhatsapp(banco, metodo, pedacos, corpo) {
  const rota = pedacos[1];

  if (rota === "status") {
    return criarResposta(200, { status: "connected", qr: null });
  }
  if (rota === "logs") {
    return criarResposta(200, banco.logs);
  }
  if (rota === "configuracao") {
    return criarResposta(200, { somenteMensagensNovas: false });
  }
  if (rota === "mensagens") {
    const jid = decodeURIComponent(pedacos[2]);
    return criarResposta(200, acharConversa(banco, jid, jid).mensagens);
  }
  if (rota === "enviar") {
    const conversa = acharConversa(banco, corpo.jid, corpo.jid);
    return criarResposta(200, { ok: true, mensagem: guardarMensagem(banco, conversa, corpo.texto) });
  }
  if (rota === "iniciar") {
    const conversa = acharConversa(banco, corpo.telefone + "@s.whatsapp.net", corpo.telefone);
    return criarResposta(200, { ok: true, jid: conversa.jid, nome: conversa.nome });
  }
  // Aviso de serviço pronto: vai pra vários contatos de uma vez
  if (rota === "enviar-lote") {
    corpo.contatos.forEach(function (contato) {
      guardarMensagem(banco, acharConversa(banco, contato.jid, contato.nome), corpo.mensagem);
      banco.logs.unshift({
        id: criarIdNovo(banco),
        idservico: corpo.idServico,
        nomecontato: contato.nome,
        jid: contato.jid,
        status: "enviado",
        erro: null,
        createdat: new Date().toISOString()
      });
    });
    return criarResposta(200, { ok: true });
  }
  if (rota === "conectar" || rota === "desconectar") {
    return criarResposta(200, { ok: true });
  }
  return criarResposta(404, { error: "Não disponível na demonstração." });
}

// Olha a URL e chama a função que responde por aquela parte do sistema
function responderPelaDemo(url, metodo, corpo) {
  const banco = lerBancoDaDemo();

  // Ex.: ".../api/motos/3?x=1" -> "motos/3" -> ["motos", "3"]
  const caminho = url.split("/api/")[1].split("?")[0];
  const pedacos = caminho.split("/");
  const recurso = pedacos[0];
  const id = pedacos[1];
  let resposta = null;

  if (recurso === "produtos") {
    resposta = responderProdutos(banco, metodo, id, corpo);
  } else if (recurso === "motos") {
    resposta = responderMotos(banco, metodo, id, corpo);
  } else if (recurso === "contatos") {
    resposta = responderContatos(banco, metodo, id, pedacos[3], corpo);
  } else if (recurso === "servicos") {
    resposta = responderServicos(banco, metodo, pedacos, corpo);
  } else if (recurso === "vendas") {
    resposta = responderVendas(banco, metodo, corpo);
  } else if (recurso === "whatsapp") {
    resposta = responderWhatsapp(banco, metodo, pedacos, corpo);
  } else if (recurso === "organizacoes") {
    resposta = criarResposta(200, { idorganizacao: ID_DA_ORGANIZACAO_DEMO, nomeorganizacao: "Oficina Demonstração" });
  } else {
    // Nada escapa pro servidor de verdade, nem rota que a demonstração não conhece
    resposta = criarResposta(404, { error: "Não disponível na demonstração." });
  }

  salvarBancoDaDemo(banco);
  return resposta;
}

// Troca o fetch e o EventSource do navegador pelos da demonstração
function ligarRespostasDaDemo() {
  const fetchDeVerdade = window.fetch;

  window.fetch = async function (url, opcoes) {
    // O que não é da API (se um dia tiver) continua normal
    if (String(url).includes("/api/") === false) {
      return fetchDeVerdade(url, opcoes);
    }

    let metodo = "GET";
    let corpo = null;
    if (opcoes !== undefined && opcoes.method !== undefined) {
      metodo = opcoes.method;
    }
    if (opcoes !== undefined && opcoes.body !== undefined) {
      corpo = JSON.parse(opcoes.body);
    }
    return responderPelaDemo(String(url), metodo, corpo);
  };

  // As telas de Chats e Configurações esperam avisos do servidor pelo EventSource.
  // Este avisa uma vez que o WhatsApp está "conectado" e entrega as conversas
  window.EventSource = function () {
    this.addEventListener = function (nome, funcao) {
      setTimeout(function () {
        if (nome === "status") {
          funcao({ data: JSON.stringify({ status: "connected", qr: null }) });
        }
        if (nome === "chats") {
          funcao({ data: JSON.stringify(montarListaDeConversas(lerBancoDaDemo())) });
        }
      }, 0);
    };
    this.close = function () {};
  };
}

// ======== AVISO NA TELA ========

// Mostra que é uma demonstração, com os botões de recomeçar e sair
function mostrarAvisoDaDemo() {
  document.body.insertAdjacentHTML("beforeend", `
    <div class="demo-aviso" role="status">
      <span><b>Demonstração.</b> Os dados são inventados e ficam só no teu navegador.</span>
      <button type="button" id="demo-recomecar">Recomeçar</button>
      <button type="button" id="demo-sair">Sair</button>
    </div>
  `);

  document.querySelector("#demo-recomecar").addEventListener("click", entrarNaDemonstracao);
  document.querySelector("#demo-sair").addEventListener("click", function () {
    limparDemonstracao();
    window.location.href = "login.html";
  });
}

// ======== INÍCIO ========

// Diz se a página aberta é o login ou o cadastro
function estaForaDoSistema() {
  const caminho = window.location.pathname;
  return caminho.endsWith("login.html") || caminho.endsWith("register.html");
}

function iniciarDemonstracao() {
  // Voltou pro login: a demonstração acaba, pra não atrapalhar o login de verdade
  if (estaForaDoSistema() === true) {
    if (estaNaDemonstracao() === true) {
      limparDemonstracao();
    }

    const parametros = new URLSearchParams(window.location.search);
    if (parametros.get("demo") === "1") {
      entrarNaDemonstracao();
    }
    return;
  }

  if (estaNaDemonstracao() === true) {
    ligarRespostasDaDemo();
    document.addEventListener("DOMContentLoaded", mostrarAvisoDaDemo);
  }
}

iniciarDemonstracao();
