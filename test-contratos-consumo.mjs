#!/usr/bin/env node
/** Consumo REAL dos contratos: dedup ISO/dd.mm + chávenas fora do GRÃO. */
import fs from 'fs';
import vm from 'vm';
import assert from 'assert';
import { fileURLToPath } from 'url';
import path from 'path';

const root = path.dirname(fileURLToPath(import.meta.url));
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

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

function check(title, fn) {
  try {
    fn();
    console.log('OK  ' + title);
  } catch (e) {
    console.error('FAIL ' + title);
    console.error(e && e.stack ? e.stack : e);
    process.exitCode = 1;
  }
}

const ctx = {
  console,
  Map,
  Set,
  parseFloat,
  isNaN,
  Math,
  String,
  Array,
  Object,
  Date,
  Number,
  RegExp,
};
vm.createContext(ctx);
for (const name of [
  'normalizeVendaCod',
  'formatDateISOLocal',
  'parseDateSC',
  'vendaDedupKey',
  'vol27NormTexto',
  'vol27TemToken',
  'vol27FamiliaNoTexto',
  'vol27FamiliaDeCampos',
  'vendaLinhaAcessorioNaoCafe',
  'classificarTipoQtyVenda',
  'somarConsumoRealContrato',
]) {
  vm.runInContext(extractFn(html, name), ctx);
}

check('chávena bonificada nunca é GRÃO (mesmo com GRAO na hierarquia)', () => {
  const a = ctx.classificarTipoQtyVenda(
    'CAFE / GRAO / ACESSORIOS',
    '282800 CHÁVENA DELTA STANDARD EXPRESSO',
    '',
    21.756
  );
  assert.strictEqual(a.tipo, 'OUTRO');
  assert.strictEqual(a.qty, 0);
  const b = ctx.classificarTipoQtyVenda(
    'CAFE / GRAO / ACESSORIOS',
    '282803 CHAVENA DELTA STANDARD CAPPUCCI',
    '',
    23.664
  );
  assert.strictEqual(b.tipo, 'OUTRO');
  assert.strictEqual(b.qty, 0);
});

check('GOLD grão continua GRÃO com qty = peso', () => {
  const g = ctx.classificarTipoQtyVenda(
    'CAFE / GRAO / TORREFACAO',
    '7801547 CAFÉ DELTA GOLD GR PC1Kg',
    '',
    100
  );
  assert.strictEqual(g.tipo, 'GRÃO');
  assert.strictEqual(g.qty, 100);
});

check('ISO + dd.mm.aaaa da mesma entrega não duplicam o REAL', () => {
  const inicio = new Date(2026, 3, 1); // Abr/2026
  const vendas = [
    { cod: '451543', data: '2026-05-10', tipo: 'GRÃO', qty: 60 },
    { cod: '451543', data: '10.05.2026', tipo: 'GRÃO', qty: 60 },
    { cod: '451543', data: '2026-11-02', tipo: 'GRÃO', qty: 40 },
  ];
  const real = ctx.somarConsumoRealContrato(vendas, 'GRÃO', inicio);
  assert.strictEqual(real, 100);
});

check('carga parcial + completa no mesmo dia fica com a maior qty', () => {
  const inicio = new Date(2026, 3, 1);
  const vendas = [
    { cod: '451543', data: '2026-05-10', tipo: 'GRÃO', qty: 60 },
    { cod: '451543', data: '2026-05-10', tipo: 'GRÃO', qty: 100 },
  ];
  assert.strictEqual(ctx.somarConsumoRealContrato(vendas, 'GRÃO', inicio), 100);
});

check('Bovinus: 100 kg GOLD + hoje 20 = 120 (chávenas ignoradas)', () => {
  const inicio = new Date(2026, 3, 1);
  const gold = ctx.classificarTipoQtyVenda('CAFE GRAO', 'CAFÉ DELTA GOLD GR PC1Kg', '', 100);
  const hoje = ctx.classificarTipoQtyVenda('CAFE GRAO', 'CAFÉ DELTA GOLD GR PC1Kg', '', 20);
  const ch1 = ctx.classificarTipoQtyVenda('CAFE GRAO', 'CHÁVENA DELTA STANDARD EXPRESSO', '', 21.756);
  const ch2 = ctx.classificarTipoQtyVenda('CAFE GRAO', 'CHÁVENA DELTA STANDARD CAPPUCCI', '', 23.664);
  const vendas = [
    { cod: '451543', data: '2026-05-10', tipo: gold.tipo, qty: gold.qty },
    { cod: '451543', data: '10.05.2026', tipo: gold.tipo, qty: gold.qty }, // duplicata formato
    { cod: '451543', data: '2026-05-10', tipo: ch1.tipo, qty: ch1.qty },
    { cod: '451543', data: '2026-05-10', tipo: ch2.tipo, qty: ch2.qty },
    { cod: '451543', data: '2026-12-02', tipo: hoje.tipo, qty: hoje.qty },
  ];
  assert.strictEqual(ctx.somarConsumoRealContrato(vendas, 'GRÃO', inicio), 120);
});

check('loadContratosTab usa somarConsumoRealContrato', () => {
  assert.ok(html.includes('somarConsumoRealContrato(vendasFamilia, tipo, dataInicio)'));
  assert.ok(html.includes('classificarTipoQtyVenda('));
});

if (process.exitCode) process.exit(process.exitCode);
console.log('contratos consumo: testes ok');
