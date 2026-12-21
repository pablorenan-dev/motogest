import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import express from 'express';
import jwt from 'jsonwebtoken';
import sharp from 'sharp';
import { PGlite } from '@electric-sql/pglite';
import pool from '../src/config/db.js';
import autenticar from '../src/middlewares/autenticar.js';
import produtos from '../src/routes/produtoRoutes.js';
import vendas from '../src/routes/vendaRoutes.js';
import compras from '../src/routes/compraRoutes.js';
import categorias from '../src/routes/categoriaRoutes.js';

test('cadastro, estoque e organização em PostgreSQL temporário', async t => {
    const db = new PGlite();
    t.after(() => db.close());
    const query = async (sql, valores) => {
        const result = await db.query(sql, valores);
        return { rows: result.rows, rowCount: result.affectedRows };
    };
    t.mock.method(pool, 'query', query);
    t.mock.method(pool, 'connect', async () => ({ query, release() {} }));
    await db.exec(`
        CREATE TABLE organizacao (idorganizacao int PRIMARY KEY);
        INSERT INTO organizacao VALUES (1),(2);
        CREATE TABLE produto (idproduto serial PRIMARY KEY, nomeproduto text NOT NULL,
            descricaoproduto text, precoproduto numeric, quantidadeproduto int, quantidademinimaproduto int, idorganizacao int);
        INSERT INTO produto VALUES (100, 'Anterior', null, 15, 3, 1, 1), (101, 'Outra oficina', null, 7, 9, 2, 2);
        CREATE TABLE servico (idservico int PRIMARY KEY, idorganizacao int, nomeservico text, descricaoservico text,
            statusservico text, prioridade text, dataentrada date, dataconclusao date, valorservico numeric, observacoes text);
        CREATE TABLE moto (idmoto int, nomemoto text, descricaomoto text);
        CREATE TABLE contato (idcontato int, nomecontato text, telefonecontato text, emailcontato text);
        CREATE TABLE servico_moto (idservico int, idmoto int);
        CREATE TABLE servico_contato (idservico int, idcontato int);
        INSERT INTO servico VALUES (1,1), (2,2);
        CREATE TABLE venda (idvenda serial PRIMARY KEY, idorganizacao int, idservico int, observacoes text, valortotal numeric, datavenda timestamp);
        CREATE TABLE itemvenda (iditemvenda serial PRIMARY KEY, idvenda int, idproduto int REFERENCES produto, quantidade int, precounitario numeric);
        CREATE TABLE compra (idcompra serial PRIMARY KEY, idorganizacao int, nomefornecedor text, observacoes text, valortotal numeric, datacompra timestamp);
        CREATE TABLE itemcompra (iditemcompra serial PRIMARY KEY, idcompra int, idproduto int REFERENCES produto, quantidade int, precounitario numeric);
    `);
    await db.exec(await readFile(new URL('../migrations/001_produto_campos_opcionais.sql', import.meta.url), 'utf8'));
    await db.exec(await readFile(new URL('../migrations/002_produto_foto.sql', import.meta.url), 'utf8'));
    await db.exec("UPDATE produto SET categoria=' Elétrica ', subcategoria='Cabos' WHERE idproduto=100");
    await db.exec(await readFile(new URL('../migrations/003_categorias.sql', import.meta.url), 'utf8'));
    await db.exec(await readFile(new URL('../migrations/004_categoria_cor.sql', import.meta.url), 'utf8'));
    const servicos = (await import('../src/routes/servicoRoutes.js')).default;
    process.env.JWT_SECRET = 'segredo-apenas-para-teste-local';
    const app = express();
    app.use(express.json(), autenticar);
    for (const [nome, router] of Object.entries({ produtos, vendas, compras, servicos, categorias })) app.use('/' + nome, router);
    const server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    t.after(() => new Promise(resolve => server.close(resolve)));
    async function api(method, path, body, status = 200, org = 1) {
        const token = jwt.sign({ idOrganizacao: org }, process.env.JWT_SECRET);
        const res = await fetch('http://127.0.0.1:' + server.address().port + path, {
            method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(body)
        });
        const dados = await res.json();
        assert.equal(res.status, status, method + ' ' + path + ' ' + JSON.stringify(dados));
        return dados;
    }
    const listar = () => api('GET', '/produtos/1');
    await t.test('migração, manutenção e isolamento das categorias', async () => {
        const [antiga] = await api('GET','/categorias');
        assert.equal(antiga.produtos,1);
        const raiz = '/categorias/' + antiga.idcategoria;
        assert.equal(antiga.cor,'#377659');
        await api('POST','/categorias',{nome:'Sem cor'},400);
        await api('POST','/categorias',{nome:'  ELÉTRICA ',cor:'#123456'},409);
        const outra = await api('POST','/categorias',{nome:' elÉtrica ',cor:'#123456'},201,2);
        await api('PUT',raiz,{nome:'Fora'},404,2);
        await api('PUT','/produtos/100',{idcategoria:outra.idcategoria},400);
        const nova = await api('POST','/categorias',{nome:'Motor',cor:'#0a0b0c'},201);
        const sub = await api('POST','/categorias/'+nova.idcategoria+'/subcategorias',{nome:'Pistão'},201);
        await api('PUT','/produtos/100',{idsubcategoria:sub.idsubcategoria},400);
        await api('PUT',raiz,{nome:'Ignição',cor:'#377659'});
        const subRota = raiz+'/subcategorias/'+antiga.subcategorias[0].idsubcategoria;
        await api('PUT',subRota,{nome:'Fiação'});
        let p=(await listar()).find(p=>p.idproduto===100);
        assert.equal(p.categoria,'Ignição');
        assert.equal(p.subcategoria,'Fiação');
        await api('DELETE',raiz,{},409);
        await api('DELETE',raiz,{confirmar:true,destino:outra.idcategoria},400);
        await api('DELETE',raiz,{confirmar:true,destino:nova.idcategoria});
        p=(await listar()).find(p=>p.idproduto===100);
        assert.equal(p.categoria,'Motor');
        assert.equal(p.idsubcategoria,null);
        await api('PUT','/produtos/100',{idsubcategoria:sub.idsubcategoria});
        await api('DELETE','/categorias/'+nova.idcategoria+'/subcategorias/'+sub.idsubcategoria);
        await api('DELETE','/categorias/'+nova.idcategoria,{confirmar:true});
        assert.equal((await listar()).find(p=>p.idproduto===100).categoria,null);
    });
    await t.test('enviar, consultar, trocar e remover foto com isolamento por organização', async () => {
        const base = 'http://127.0.0.1:' + server.address().port + '/produtos';
        const headers = org => ({ Authorization: 'Bearer ' + jwt.sign({ idOrganizacao: org }, process.env.JWT_SECRET) });
        const png = await sharp({ create: { width: 3, height: 2, channels: 3, background: 'red' } }).png().toBuffer();
        async function enviar(path, bytes, campos = {}, org = 1) {
            const form = new FormData();
            form.append('foto', new Blob([bytes], { type: 'image/png' }), 'foto.png');
            for (const [campo, valor] of Object.entries(campos)) form.append(campo, valor);
            return fetch(base + path, { method: path ? 'PUT' : 'POST', headers: headers(org), body: form });
        }
        assert.equal((await enviar('', png, { nomeProduto: 'Com foto', precoProduto: '20' })).status, 201);
        const produto = (await listar()).find(p => p.nomeproduto === 'Com foto');
        assert.equal(produto.temfoto, true);
        const path = '/' + produto.idproduto;
        const ler = org => fetch(base + path + '/foto', { headers: headers(org) });
        assert.equal((await ler(2)).status, 404);
        assert.equal((await enviar(path, png, {}, 2)).status, 404);
        assert.equal((await enviar(path, Buffer.from('inválida'), {nomeProduto: 'Outro'})).status, 400);
        assert.equal((await enviar(path, Buffer.alloc(5 * 1024 * 1024 + 1))).status, 413);
        await api('PUT', '/produtos' + path, { precoProduto: 21 });
        const resposta = await ler(1);
        assert.equal(resposta.headers.get('content-type'), 'image/webp');
        assert.equal((await sharp(Buffer.from(await resposta.arrayBuffer())).metadata()).width, 3);
        await api('PUT', '/produtos' + path, {fotourl: 'https://example.org/foto.jpg'});
        assert.equal((await ler(1)).status, 404);
        assert.equal((await enviar(path, png)).status, 200);
        const atualizado = (await listar()).find(p => p.idproduto === produto.idproduto);
        assert.equal(atualizado.fotourl, null);
        assert.equal(atualizado.nomeproduto, 'Com foto');
        await api('PUT', '/produtos' + path, {fotourl: ''});
        assert.equal((await ler(1)).status, 404);
        await enviar(path, png);
        await api('DELETE', '/produtos' + path);
        assert.equal((await db.query('SELECT * FROM produto_foto')).rows.length, 0);
    });
    const campos = { sku: '001', codigofabricante: '002', codigobarras: '003', marca: 'Marca', categoria: 'Personalizada',
        subcategoria: 'Linha', compatibilidade: 'Moto', localizacao: 'A1', fotourl: 'https://example.org/foto.jpg',
        precocusto: '0.00', unidadecomercial: 'un', ncm: '00000001', cest: '0000002', origemfiscal: '0' };
    let id;
    await t.test('cadastro mínimo, campos completos, zeros e registros anteriores', async () => {
        await api('POST', '/produtos', { nomeProduto: 'Mínimo', precoProduto: 0 }, 201);
        await api('POST', '/produtos', { nomeProduto: 'Completo', precoProduto: 30, ...campos }, 201);
        const lista = await listar();
        assert.equal(lista.length, 3);
        const minimo = lista.find(p => p.nomeproduto === 'Mínimo');
        for (const chave of Object.keys(campos)) assert.equal(minimo[chave], null);
        assert.equal(minimo.quantidadeproduto, 0);
        assert.equal(minimo.quantidademinimaproduto, 0);
        const completo = lista.find(p => p.nomeproduto === 'Completo');
        id = completo.idproduto;
        for (const [chave, valor] of Object.entries(campos)) assert.equal(completo[chave], valor);
        await api('PUT', '/produtos/100', { nomeProduto: 'Anterior editado' });
        const { produto } = await api('PUT', '/produtos/' + id, { nomeProduto: 'Novo', precoProduto: 30 });
        assert.equal(produto.codigobarras, '003');
        const limpo = await api('PUT', '/produtos/' + id, { sku: '  ', precocusto: null });
        assert.equal(limpo.produto.sku, null);
        assert.equal(limpo.produto.precocusto, null);
    });
    await t.test('validações de cadastro', async () => {
        for (const alteracao of [{ nomeProduto: ' ' }, { precoProduto: null }, { ncm: '123' }, { cest: '000000A' },
            { sku: 12 }, { quantidadeProduto: -1 }, { precocusto: -5 }, { fotourl: 'data:image/png;base64,AA' }])
            await api('POST', '/produtos', { nomeProduto: 'Produto', precoProduto: 1, ...alteracao }, 400);
    });
    const item = (idProduto, quantidade) => ({ idProduto, quantidade, precoUnitario: 15 });
    await t.test('comprar, vender produtos novos e antigos e reverter venda sem saldo', async () => {
        await api('POST', '/compras', { itens: [item(id, 4)] }, 201);
        await api('POST', '/vendas', { itens: [item(id, 2), item(100, 1)] }, 201);
        await api('POST', '/vendas', { itens: [item(id, 2), item(id, 1)] }, 400);
        assert.equal((await listar()).find(p => p.idproduto === id).quantidadeproduto, 2);
        assert.equal((await listar()).find(p => p.idproduto === 100).quantidadeproduto, 2);
        const [venda] = await api('GET', '/vendas/1');
        // O corpo manda precoUnitario 15, mas o total usa o preço do cadastro: 2 x 30 + 1 x 15
        assert.equal(Number(venda.valortotal), 75);
        assert.equal(venda.itens.length, 2);
        assert.equal((await api('GET', '/compras/1'))[0].itens[0].nomeproduto, 'Novo');
        await api('DELETE', '/produtos/' + id, undefined, 409);
    });
    await t.test('escopo da organização em produtos, movimentos e vínculos', async () => {
        await api('GET', '/produtos/2', undefined, 403);
        await api('POST', '/produtos', { idOrganizacao: 2, nomeProduto: 'X', precoProduto: 1 }, 403);
        await api('PUT', '/produtos/101', { quantidadeProduto: 0 }, 404);
        await api('DELETE', '/produtos/101', undefined, 404);
        for (const rota of ['/vendas', '/compras']) {
            await api('GET', rota + '/2', undefined, 403);
            await api('POST', rota, { itens: [item(id, 1), item(101, 1)] }, 404);
        }
        await api('POST', '/servicos/1/produtos/' + id, {}, 201);
        assert.equal((await api('GET', '/servicos/detalhe/1')).produtos[0].nomeproduto, 'Novo');
        assert.equal((await api('GET', '/servicos/1'))[0].produtos[0].idproduto, id);
        await api('GET', '/servicos/detalhe/1', undefined, 404, 2);
        await api('GET', '/servicos/1', undefined, 403, 2);
        await api('POST', '/servicos/1/produtos/101', {}, 404);
        await api('POST', '/servicos/2/produtos/' + id, {}, 404);
        await api('DELETE', '/servicos/1/produtos/' + id, undefined, 404, 2);
        await api('DELETE', '/servicos/1/produtos/' + id);
        assert.equal((await listar()).find(p => p.idproduto === id).quantidadeproduto, 2);
        assert.equal((await api('GET', '/produtos/2', undefined, 200, 2))[0].quantidadeproduto, 9);
    });
});
