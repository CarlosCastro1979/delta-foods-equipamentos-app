/**
 * Balancete de dívidas: Saldo Total, Saldo Vencido, Vencido +120 dias.
 * GN52 (Delta Foods) e GN53 (Q Brasil) fundem-se sem apagar o outro.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const CACHE = 'v2026-12-10-nfe-pdf-cs-fallback';
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');

assert.ok(sw.includes(CACHE), 'sw.js tem ' + CACHE);
assert.ok(html.includes(CACHE), 'index.html tem ' + CACHE);
assert.ok(html.includes('id="tab-dividas-canal"'), 'separador Dívidas no canal');
assert.ok(html.includes('id="panel-dividas-canal"'), 'painel de dívidas do canal');
assert.ok(html.includes("switchTab('dividas-canal')"), 'entrar no canal abre dívidas');
assert.ok(html.includes('Saldo Total') && html.includes('Saldo Vencido') && html.includes('Vencido +120 dias'), 'três colunas');
assert.ok(html.includes('function parseBalanceteDividasSheet'), 'parser do balancete');
assert.ok(html.includes('function fundirItensBalanceteEmpresas'), 'funde GN52/GN53');
assert.ok(html.includes('function agregarItensBalancetePorCod'), 'agrega por cliente');
assert.ok(html.includes('multiple') && html.includes('dados-dividas-input'), 'input aceita vários ficheiros');
assert.ok(html.includes('mantém a outra') || html.includes('mantidos'), 'texto diz que mantém a outra empresa');
assert.ok(html.includes("id: DIVIDAS_BALANCETE_ID") || html.includes('dividas_balancete'), 'grava o balancete');
assert.ok(!html.includes('Excel de dívidas — usa a coluna G'), 'texto antigo da carga saiu');
assert.ok(!html.includes('Cada carga substitui a fotografia das dívidas'), 'já não diz que cada carga substitui tudo');

function extractFn(src, name) {
  const start = src.indexOf(`function ${name}(`);
  if (start < 0) throw new Error('Função em falta: ' + name);
  const brace = src.indexOf('{', start);
  let depth = 0;
  for (let i = brace; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') {
      depth--;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  throw new Error('Chaveta não fechou: ' + name);
}

const names = [
  'parseValorDivida',
  'round2Divida',
  'valorDividaNaoZero',
  'normHeaderDivida',
  'celulaCodClienteDivida',
  'celulaCodVendedorDivida',
  'idxColunaSaldoTotal',
  'idxColunaVencido120',
  'idxColunaSaldoVencido',
  'vendedorDividaAnulado',
  'assinaturaSaldoBalancete',
  'normalizarEmpresaDivida',
  'empresaDeNPessDivida',
  'itemEmpresaBalancete',
  'detectarEmpresaBalancete',
  'fundirItensBalanceteEmpresas',
  'agregarItensBalancetePorCod',
  'itensBalanceteDePayloadRemoto',
  'cabecalhoBalancetePosicional',
  'parseBalanceteDividasSheet',
  'saldoTotalDivida',
  'saldoVencidoDivida',
  'vencido120Divida',
  'getValorDivida',
];
const consts = html.match(/const BAL_COL_VENDEDOR = 3;[\s\S]*?const BAL_COL_VENCIDO = 14;/);
if (!consts) throw new Error('Constantes das colunas do balancete em falta');
const src = consts[0] + '\n' + names.map(n => extractFn(html, n)).join('\n');
const ctx = { normalizaCodSC: (raw) => String(raw == null ? '' : raw).replace(/\D/g, '').replace(/^0+/, '') || '0' };
vm.createContext(ctx);
vm.runInContext(src, ctx);

assert.equal(ctx.normalizarEmpresaDivida('GN52 - Delta Foods'), 'GN52');
assert.equal(ctx.normalizarEmpresaDivida('Q Brasil'), 'GN53');
assert.equal(ctx.empresaDeNPessDivida('99530099'), 'GN53');
assert.equal(ctx.empresaDeNPessDivida('99520004'), 'GN52');

const header = new Array(15).fill('');
header[0] = 'Código'; // isco: não é o cliente
header[1] = 'Nome';
header[3] = 'Cod.Vend';          // D
header[4] = 'Cod.Cliente';       // E — título sem espaço, que a leitura antiga rejeitava
header[7] = 'Saldo Total';       // H
header[13] = 'Vencido +120 dias'; // N
header[14] = 'Saldo Vencido';     // O

function linhaBal(cod, nome, vend, total, v120, venc, isco) {
  const row = new Array(15).fill('');
  row[0] = isco || '';
  row[1] = nome;
  row[3] = vend;
  row[4] = cod;
  row[7] = total;
  row[13] = v120;
  row[14] = venc;
  return row;
}

const parsed = ctx.parseBalanceteDividasSheet([
  ['Balancete Brasil', 'extra'],
  [],
  header,
  linhaBal('004102', 'CAFE DO ZE', 99520018, '1.234,56', '400,00', '800,10', '999001'),
  linhaBal('4102', 'CAFE DO ZE', 99520018, 10, 0, 5, '999001'),
  linhaBal('441908', 'ZERO', 99520003, 0, 0, 0),
  linhaBal('', 'TOTAL', '', 999, 1, 1),
  linhaBal('55001', 'SÓ +120', '99520002 - HELCIO', 0, '90,5', 0),
]);

assert.equal(parsed.ok, true);
assert.equal(parsed.headerRow, 2);
assert.equal(parsed.cols.codigo, 4);
assert.equal(parsed.cols.vendedor, 3);
assert.equal(parsed.cols.saldoTotal, 7);
assert.equal(parsed.cols.vencido120, 13);
assert.equal(parsed.cols.saldoVencido, 14);
assert.equal(parsed.itens.length, 2);
assert.equal(parsed.itens.some(i => i.cod === '999001'), false, 'coluna A não é o cliente');
const cafe = parsed.itens.find(i => i.cod === '4102');
assert.ok(cafe, 'soma o mesmo código da coluna E');
assert.equal(cafe.saldoTotal, 1244.56);
assert.equal(cafe.saldoVencido, 805.1);
assert.equal(cafe.vencido120, 400);
assert.equal(cafe.vendedorCod, '99520018');
assert.equal(cafe.nome, 'CAFE DO ZE');
assert.equal(cafe.gn, 'GN52');
assert.equal(parsed.empresa, 'GN52');
const so120 = parsed.itens.find(i => i.cod === '55001');
assert.equal(so120.vencido120, 90.5);
assert.equal(so120.saldoTotal, 0);
assert.equal(so120.vendedorCod, '99520002');

// Balancete SAP: a linha do vendedor 999 repete o mesmo saldo e não pode dobrar.
const sapHeader = [
  'Empresa', 'Organização vendas', 'Escritório de vendas', 'Nº pessoal', 'Cliente', 'Nome',
  'Cód.Razão Especial', 'Saldo Total',
  'Venc. Escalão 1', 'Venc. Escalão 2', 'Venc. Escalão 3', 'Venc. Escalão 4', 'Venc. Escalão 5', 'Venc. Escalão 6',
  'Total Vencido', 'Total a Vencer',
];
function linhaSap(emp, vend, cod, nome, total, e1, e2, e3, e4, e5, e6, venc, aVencer) {
  return [emp, 'DF01', 'DFSP', vend, cod, nome, '', total, e1, e2, e3, e4, e5, e6, venc, aVencer];
}
const sap = ctx.parseBalanceteDividasSheet([
  sapHeader,
  linhaSap('GN52', 99520004, '410730', 'RUBI DISTRIBUIDORA DE ALIMENTOS LTD', 865772.46, 0, 0, 301294.7, 0, 0, -11350.83, 289943.87, 575828.59),
  linhaSap('GN52', 99529999, '410730', 'RUBI DISTRIBUIDORA DE ALIMENTOS LTD', 865772.46, 0, 0, 301294.7, 0, 0, -11350.83, 289943.87, 575828.59),
  linhaSap('GN52', 99520018, '749004', 'CENCOSUD BRASIL COMERCIAL S.A', 139269.08, 0, 0, 0, 0, 0, 139269.08, 139269.08, 0),
  linhaSap('GN52', 99520099, '441908', 'UNILOG EXPRESS LOGISTICA S/A', 2564.92, 0, 0, 0, 0, 0, 0, 2564.92, 0),
  linhaSap('GN52', 99529999, '441908', 'UNILOG EXPRESS LOGISTICA S/A', 2564.92, 0, 0, 0, 0, 0, 0, 2564.92, 0),
  linhaSap('GN53', 99530099, '441908', 'UNILOG EXPRESS LOGISTICA S/A', 5190.63, 0, 0, 0, 0, 0, 0, 5190.63, 0),
]);
assert.equal(sap.ok, true);
assert.equal(sap.cols.saldoTotal, 7);
assert.equal(sap.cols.vencido120, 13, 'Escalão 6 é o +120');
assert.equal(sap.cols.saldoVencido, 14, 'Total Vencido é o saldo vencido');
const rubi = sap.itens.find(i => i.cod === '410730');
assert.equal(rubi.saldoTotal, 865772.46, 'RUBI não dobra com a cópia 999');
assert.equal(rubi.saldoVencido, 289943.87);
assert.equal(rubi.vencido120, -11350.83);
assert.equal(rubi.vendedorCod, '99520004');
assert.equal(rubi.gn, 'GN52');
const cenco = sap.itens.find(i => i.cod === '749004');
assert.equal(cenco.saldoTotal, 139269.08);
assert.equal(cenco.vencido120, 139269.08);
const unilogLinhas = sap.itens.filter(i => i.cod === '441908');
assert.equal(unilogLinhas.length, 2, 'GN52 e GN53 ficam linhas separadas');
assert.equal(unilogLinhas.find(i => i.gn === 'GN52').saldoTotal, 2564.92);
assert.equal(unilogLinhas.find(i => i.gn === 'GN53').saldoTotal, 5190.63);
const unilogAgg = ctx.agregarItensBalancetePorCod(unilogLinhas);
assert.equal(unilogAgg.length, 1);
assert.equal(unilogAgg[0].saldoTotal, 7755.55, 'saldos diferentes (GN52 e GN53) somam; a cópia 999 não');
assert.equal(unilogAgg[0].saldoVencido, 7755.55);
assert.equal(unilogAgg[0].gn, 'GN52+GN53');

// Títulos dos saldos mandam, mesmo fora de H/N/O. Cliente continua na coluna E.
const movedHeader = new Array(8).fill('');
movedHeader[1] = 'Saldo Vencido';
movedHeader[2] = 'Vencido +120 dias';
movedHeader[3] = 'Cod.Vend';
movedHeader[4] = 'Cod.Cliente';
movedHeader[5] = 'Saldo Total';
movedHeader[6] = 'Nome';
const moved = ctx.parseBalanceteDividasSheet([
  movedHeader,
  ['', '10,00', '3,00', 99520006, 123456, '40,00', 'LOJA'],
]);
assert.equal(moved.ok, true);
assert.equal(moved.itens[0].cod, '123456');
assert.equal(moved.itens[0].vendedorCod, '99520006');
assert.equal(moved.itens[0].saldoTotal, 40);
assert.equal(moved.itens[0].saldoVencido, 10);
assert.equal(moved.itens[0].vencido120, 3);
assert.equal(moved.itens[0].nome, 'LOJA');

const legado = ctx.parseBalanceteDividasSheet([
  ['CÓDIGO', 'VENCIDO', 'A VENCER', 'TOTAL'],
  ['100', 10, 5, 15],
]);
assert.equal(legado.ok, false);
assert.equal(legado.quase, undefined);

const semCod = ctx.parseBalanceteDividasSheet([
  ['Nome', 'Saldo Total', 'Saldo Vencido', 'Vencido +120 dias'],
  ['X', 1, 1, 1],
]);
assert.equal(semCod.ok, false);
assert.equal(semCod.quase, true);

const divBal = {
  fonte: 'balancete',
  saldoTotal: 100,
  saldoVencido: 40,
  vencido120: 15,
  total: 100,
  vencido: 100,
};
assert.equal(ctx.saldoTotalDivida(divBal), 100);
assert.equal(ctx.saldoVencidoDivida(divBal), 40);
assert.equal(ctx.vencido120Divida(divBal), 15);
assert.equal(ctx.getValorDivida(divBal), 100);

const legadoDiv = { vencido: 80, total: 80, a120: 20 };
assert.equal(ctx.saldoTotalDivida(legadoDiv), 80);
assert.equal(ctx.saldoVencidoDivida(legadoDiv), 80);
assert.equal(ctx.vencido120Divida(legadoDiv), 20);

// Fundir: carregar GN53 não apaga GN52; recarregar GN52 substitui só GN52.
const gn52 = [
  { cod: '100', nome: 'A', saldoTotal: 10, saldoVencido: 5, vencido120: 1, vendedorCod: '99520001', gn: 'GN52' },
  { cod: '200', nome: 'B', saldoTotal: 20, saldoVencido: 0, vencido120: 0, vendedorCod: '99520002', gn: 'GN52' },
];
const gn53 = [
  { cod: '100', nome: 'A QB', saldoTotal: 7, saldoVencido: 2, vencido120: 0, vendedorCod: '99530001', gn: 'GN53' },
  { cod: '300', nome: 'C', saldoTotal: 30, saldoVencido: 10, vencido120: 4, vendedorCod: '99530002', gn: 'GN53' },
];
const apos53 = ctx.fundirItensBalanceteEmpresas(gn52, gn53, 'GN53');
assert.equal(apos53.filter(i => i.gn === 'GN52').length, 2, 'mantém GN52');
assert.equal(apos53.filter(i => i.gn === 'GN53').length, 2, 'grava GN53');
const apos52novo = ctx.fundirItensBalanceteEmpresas(apos53, [
  { cod: '100', nome: 'A2', saldoTotal: 11, saldoVencido: 6, vencido120: 1, vendedorCod: '99520001', gn: 'GN52' },
], 'GN52');
assert.equal(apos52novo.filter(i => i.gn === 'GN52').length, 1, 'substitui só GN52');
assert.equal(apos52novo.filter(i => i.gn === 'GN53').length, 2, 'GN53 intacto');
assert.equal(apos52novo.find(i => i.gn === 'GN52').saldoTotal, 11);
const agg = ctx.agregarItensBalancetePorCod(apos52novo);
const cli100 = agg.find(i => i.cod === '100');
assert.equal(cli100.saldoTotal, 18, '100 = GN52 11 + GN53 7');
assert.equal(cli100.gn, 'GN52+GN53');

const remoto = ctx.itensBalanceteDePayloadRemoto({
  itens: [{ c: '9', n: 'X', t: 1, sv: 0, d120: 0, np: '99520001', gn: 'GN52' }],
});
assert.equal(remoto[0].cod, '9');
assert.equal(remoto[0].gn, 'GN52');


// Fotografia antiga sem gn: não duplica ao carregar GN52/GN53.
const legadoSemGn = [
  { cod: '100', nome: 'OLD', saldoTotal: 99, saldoVencido: 1, vencido120: 0 },
];
const aposLegado = ctx.fundirItensBalanceteEmpresas(legadoSemGn, gn52, 'GN52');
assert.equal(aposLegado.length, 2);
assert.ok(aposLegado.every(i => i.gn === 'GN52'));
assert.ok(!aposLegado.some(i => i.saldoTotal === 99), 'descarta legado sem empresa');

console.log('test-dividas-balancete: ok');
