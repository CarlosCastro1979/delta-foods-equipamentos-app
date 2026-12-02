/**
 * Portal RC — login privado, vendas mês/ano (só ≠0), NF e dívida dos clientes do mapa.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const CACHE = 'v2026-12-02-contratos-consumo-dedup';
const CACHE_QS = '2026-12-02-contratos-consumo-dedup';

const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');

assert.ok(html.includes(CACHE), 'index cache bump portal-rc');
assert.ok(sw.includes(CACHE), 'sw cache bump portal-rc');
assert.ok(html.includes('portal-rc.js?v=' + CACHE_QS), 'script portal-rc');
assert.ok(html.includes('optgroup label="RC"') || html.includes('label="RC"'), 'login tem grupo RC');
assert.ok(html.includes('id="home-portal-rc-card"'), 'cartão Portal RC na home');
assert.ok(html.includes('id="panel-portal-rc"'), 'painel Portal RC');
assert.ok(html.includes('abrirPortalRcHome'), 'entrada Portal RC');
assert.ok(html.includes("portalRcShowSub('vendas-mes')"), 'submenu Vendas mês');
assert.ok(html.includes("portalRcShowSub('vendas-ano')"), 'submenu Vendas ano');
assert.ok(html.includes("portalRcShowSub('notas')"), 'menu Notas fiscais');
assert.ok(html.includes("portalRcShowSub('divida')"), 'menu Dívida');
assert.ok(html.includes("portalRcShowSub('comissao')"), 'menu Comissão');
assert.ok(html.includes("portalRcShowSub('clientes')"), 'menu Lista de clientes');
assert.ok(html.includes("portalRcShowSub('investimento')"), 'menu Aprovação de investimento');
assert.ok(html.includes('id="portal-rc-pane-divida"'), 'painel dívida');
assert.ok(html.includes('id="portal-rc-pane-comissao"'), 'painel comissão');
assert.ok(html.includes('id="portal-rc-pane-clientes"'), 'painel clientes');
assert.ok(html.includes('id="portal-rc-pane-investimento"'), 'painel investimento');
assert.ok(html.includes('portalRcPaintComissao'), 'pintura comissão portal');
assert.ok(html.includes("portalRcComissaoShowSub('anual')"), 'submenu anual comissão');
assert.ok(html.includes('portalRcInvestEnviarEmail'), 'envio email investimento');
assert.ok(html.includes("portalRcInvestShowSub('conta')"), 'submenu conta corrente');
assert.ok(html.includes('portalRcInvestEliminarPedido'), 'eliminar pedido na conta corrente');
assert.ok(html.includes('id="portal-rc-invest-tipo-novo-wrap"'), 'novo tipo só masters');
assert.ok(html.includes('portal-rc-invest-tipo-novo-wrap" style="display:none'), 'novo tipo escondido por omissão');
assert.ok(html.includes('id="home-portal-rc-title"'), 'título do cartão Portal RC');
assert.ok(html.includes('id="portal-rc-titulo"'), 'título do painel Portal RC');
assert.ok(html.includes("Portal RC — '"), 'nome do RC no título');
assert.ok(/view-portal-rc/.test(html), 'view portal-rc');

const portal = require('./portal-rc.js');
assert.equal(portal.isRcUser('Jocinei Neves'), true);
assert.equal(portal.isRcUser('Álvaro Mesquita'), true);
assert.equal(portal.isRcUser('Carlos Castro'), false);
assert.ok(html.includes('id="user-pin-email-wrap"'), 'PIN pede email aos RC');
assert.ok(html.includes("userPinExigeEmail"), 'gate email no PIN');
assert.ok(html.includes("'JOCINEI NEVES': 'representantegourmet@gmail.com'"), 'email Jocinei');
assert.ok(html.includes("'ALVARO MESQUITA': 'mesquitammc@gmail.com'"), 'email Álvaro');
assert.ok(html.includes("'EMANUEL VALLE': 'emanuelvalle@outlook.com'"), 'email Emanuel');
assert.ok(html.includes("'RICARDO MIRANDA': 'vendas@ricardomirandarepresentacoes.com'"), 'email Ricardo');
assert.ok(html.includes("'JACSON': 'essencerepresentacao@gmail.com'"), 'email Jacson');
assert.ok(html.includes("'FABRICIO FERNANDES': 'fabricio.fernandes@hotmail.com.br'"), 'email Fabricio Fernandes');
assert.ok(html.includes("'FABRICIO BERTASINI': 'frbrepresentacao@outlook.com'"), 'email Fabricio Bertasini');
assert.equal(portal.rcLoginCanonico('jocinei neves'), 'Jocinei Neves');

const mapa = {
  rcs: [
    {
      nome: 'JOCINEI NEVES',
      clientes: [
        { cod: '123', nome: 'Cliente A' },
        { cod: '00456', nome: 'Cliente B' },
      ],
    },
    {
      nome: 'RICARDO MIRANDA',
      clientes: [{ cod: '999', nome: 'Outro' }],
    },
  ],
};

const cods = portal.codigosClientesDoRc(mapa, 'Jocinei Neves');
assert.equal(cods['123'], 1);
assert.equal(cods['456'], 1);
assert.ok(!cods['999'], 'não mistura clientes de outro RC');

const notas = [
  { chave: '1', cod: '123', cliente: 'A', valor: 10 },
  { chave: '2', codigos: ['00456'], cliente: 'B', valor: 20 },
  { chave: '3', cod: '999', cliente: 'X', valor: 30 },
];
const filtradas = portal.filtrarNotasDoRc(notas, cods);
assert.equal(filtradas.length, 2);
assert.deepEqual(filtradas.map(n => n.chave), ['1', '2']);

assert.equal(portal.podeAcederPortalRc('Jocinei Neves', () => false), true);
assert.equal(portal.podeAcederPortalRc('Marcio Gorga', () => false), false);
assert.equal(portal.podeAcederPortalRc('Marcio Gorga', () => true), true);
assert.equal(portal.podeVerRc('Jocinei Neves', 'Ricardo Miranda', () => false), false);
assert.equal(portal.podeVerRc('Jocinei Neves', 'Jocinei Neves', () => false), true);
assert.equal(portal.podeVerRc('Carlos Castro', 'Ricardo Miranda', () => true), true);

const ctx = {
  console,
  normalizarMapaComissaoRc(raw) {
    return raw;
  },
  nomesRcIguais(a, b) {
    return String(a || '').toUpperCase() === String(b || '').toUpperCase();
  },
  normCodRc(cod) {
    const s = String(cod == null ? '' : cod).trim();
    return s.replace(/^0+/, '') || s;
  },
  calcularComissaoRc(mapaIn, mes) {
    const ym = mes && mes.__ym;
    const clientes = (mapaIn.rcs[0].clientes || []).map(c => {
      let fat = 0;
      if (c.cod === '123' && ym === '2026-01') fat = 100;
      if (c.cod === '123' && ym === '2026-03') fat = 50;
      if (c.cod === '00456' && ym === '2026-03') fat = 20;
      return {
        cod: c.cod,
        nome: c.nome,
        faturacao: fat,
        comissao: fat * 0.04,
        tem: fat !== 0,
      };
    });
    const fatTotal = clientes.reduce((s, c) => s + c.faturacao, 0);
    return {
      linhas: [{
        nome: 'JOCINEI NEVES',
        nClientes: clientes.length,
        faturacao: fatTotal,
        comissao: fatTotal * 0.04,
        clientes,
      }],
    };
  },
};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'portal-rc.js'), 'utf8'), ctx);

const linhasMes = ctx.linhasVendasRcMes(mapa, { __ym: '2026-01', clientes: {} }, 'Jocinei Neves');
assert.equal(linhasMes.clientes.length, 1, 'mês esconde zeros');
assert.equal(linhasMes.faturacao, 100);

const linhasComZero = ctx.linhasVendasRcMes(mapa, { __ym: '2026-01', clientes: {} }, 'Jocinei Neves', { incluirZeros: true });
assert.equal(linhasComZero.clientes.length, 2);

const store = {
  meses: {
    '2026-01': { __ym: '2026-01', clientes: {} },
    '2026-02': { __ym: '2026-02', clientes: {} },
    '2026-03': { __ym: '2026-03', clientes: {} },
  },
};
const quadro = ctx.quadroVendasRcAno(mapa, store, 'Jocinei Neves', 2026);
assert.equal(Array.from(quadro.meses).join(','), '2026-01,2026-03', 'só meses com venda');
assert.equal(quadro.clientes.length, 2);
assert.equal(quadro.clientes[0].cod, '123');
assert.equal(quadro.clientes[0].total, 150);
assert.equal(quadro.total, 170);

const dividas = ctx.filtrarDividasDoRc({
  '123': { nome: 'A', saldoTotal: 10, saldoVencido: 5, vencido120: 1 },
  '999': { nome: 'X', saldoTotal: 99, saldoVencido: 99, vencido120: 0 },
  '456': { nome: 'B', saldoTotal: 0, saldoVencido: 0, vencido120: 0 },
}, cods);
assert.equal(dividas.length, 1);
assert.equal(dividas[0].cod, '123');

const lista = ctx.listaClientesDoRc(mapa, 'Jocinei Neves', [
  { cod: '123', nome: 'Cliente A SAP', cnpj: '11222333000144', vendedor: 'PAULO FONTES' },
  { cod: '456', nome: 'Cliente B SAP', cnpj: '99888777000166', vendedor: 'HELIO GREGIO' },
]);
assert.equal(lista.length, 2);
assert.equal(lista[0].cnpj, '11222333000144');
assert.ok(lista.some(c => c.vendedor === 'PAULO FONTES'));

const tipos = ctx.normalizarTiposInvestimento(['Campanha Equipa Comerciais', 'Material POS']);
assert.ok(tipos.includes('Produto degustação'));
assert.ok(tipos.includes('Invs Trade'));
assert.ok(tipos.includes('Material POS'));
assert.equal(tipos.filter(t => t === 'Campanha Equipa Comerciais').length, 1);

const pedido = ctx.montarPedidoInvestimentoRc({
  rcNome: 'Jocinei Neves',
  cod: '123',
  clienteNome: 'Cliente A',
  cnpj: '11.222.333/0001-44',
  tipo: 'Produto degustação',
  detalhe: '2 kg de café',
  pagamento: 'Abatimento em Boleto',
  vendedor: 'PAULO FONTES',
  vendedorEmail: 'paulo.fontes@deltafoodsbrasil.com.br',
});
assert.equal(pedido.ok, true);
assert.equal(pedido.to, 'carlos.castro@deltafoodsbrasil.com.br');
assert.equal(pedido.cc[0], 'paulo.fontes@deltafoodsbrasil.com.br');
assert.ok(pedido.subject.includes('Produto degustação'));
assert.ok(pedido.body.includes('2 kg de café'));
assert.ok(pedido.body.includes('Abatimento em Boleto'));

const pedidoMau = ctx.montarPedidoInvestimentoRc({
  rcNome: 'Jocinei Neves',
  cod: '',
  tipo: '',
  detalhe: '',
  pagamento: 'Pix',
});
assert.equal(pedidoMau.ok, false);
assert.ok(pedidoMau.erros.length >= 3);

const pedidos = ctx.normalizarListaPedidosInvestimentoRc([
  { id: 'a', rcNome: 'Jocinei Neves', cod: '123', tipo: 'Invs Trade', valor: 100, pago: false },
  { id: 'b', rcNome: 'Jocinei Neves', cod: '456', tipo: 'Produto degustação', valor: 50, pago: true },
  { id: 'c', rcNome: 'Ricardo Miranda', cod: '999', tipo: 'Invs Trade', valor: 20, pago: false },
]);
const doRc = ctx.filtrarPedidosInvestimentoDoRc(pedidos, 'Jocinei Neves');
assert.equal(doRc.length, 2);
const resumo = ctx.resumoContaInvestimentoRc(doRc);
assert.equal(resumo.total, 150);
assert.equal(resumo.pago, 50);
assert.equal(resumo.aberto, 100);

console.log('test-portal-rc: ok');
