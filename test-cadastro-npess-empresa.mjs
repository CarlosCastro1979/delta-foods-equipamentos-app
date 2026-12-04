#!/usr/bin/env node
/**
 * Cadastro a partir da Lista SAP: NPess manda em empresa (GN52/GN53) e código de vendedor.
 * Regressão: cliente QB (ex. 453894 / 99530002) não pode abrir como GN52 + 99520003.
 */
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

function extractConstObject(src, name) {
  const re = new RegExp(`const ${name} = (\\{[\\s\\S]*?\\n\\};)`);
  const m = src.match(re);
  if (!m) throw new Error('Const em falta: ' + name);
  return m[1];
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

const ctx = { console, String, Array, Object, Math, Number, RegExp, Map, Set, parseInt, isNaN };
vm.createContext(ctx);

vm.runInContext(`var PG_VENDEDORES = ${extractConstObject(html, 'PG_VENDEDORES')}`, ctx);
vm.runInContext(`var PG_VENDEDOR_SAP = ${extractConstObject(html, 'PG_VENDEDOR_SAP')}`, ctx);

for (const name of [
  'pgVendedorCodFromOption',
  'npessEmpresaGn',
  'npessEmpresaLabel',
  'pgEmpresaFromNpess',
  'pgVendedorSapFromNpess',
  'pgEmpresaFromVendedorSap',
  'pgVendedorSapFromNome',
  'pgRotaFromSapZd',
]) {
  vm.runInContext(extractFn(html, name), ctx);
}

vm.runInContext(`
  function fmtCnpjCadastro(v){ return String(v||''); }
  function formatCep(v){ return String(v||''); }
  function pgCanalFromSap(v){ return String(v||''); }
  function pgRegiaoFromCep(){ return ''; }
`, ctx);
vm.runInContext(extractFn(html, 'mesclarSapNoCadastro'), ctx);

check('99530002 → empresa Q-Brasil (GN53)', () => {
  assert.equal(ctx.pgEmpresaFromNpess(99530002), 'GN53 - Q-Brasil');
  assert.equal(ctx.npessEmpresaGn(99530002), 'GN53');
});

check('99520003 → empresa DFB (GN52)', () => {
  assert.equal(ctx.pgEmpresaFromNpess(99520003), 'GN52 - Delta Foods Brasil');
  assert.equal(ctx.npessEmpresaGn('99520003'), 'GN52');
});

check('vendedor pelo NPess QB ≠ nome Massimo (que apontava 9952)', () => {
  const qb = ctx.pgVendedorSapFromNpess(99530002);
  const dfbNome = ctx.pgVendedorSapFromNome('Massimo Bottello');
  assert.ok(qb.startsWith('99530002'));
  assert.ok(qb.includes('QBRASIL') || qb.includes('QB'));
  assert.ok(dfbNome.startsWith('99520003'), 'nome sozinho continua a mapear DFB (legado)');
  assert.notEqual(qb, dfbNome);
});

check('mesclar: NPess corrige ficha GN52 errada mesmo com onlyEmpty (caso 453894)', () => {
  const { cad, changed, campos } = ctx.mesclarSapNoCadastro(
    {
      nome: 'CLIENTE QB',
      empresa: 'GN52 - Delta Foods Brasil',
      vendedor: '99520003 - BOTTELLO MASSIMO',
      tel1: '11 9999-0000',
    },
    {
      nome: 'CLIENTE QB',
      npess: '99530002',
      vendedor: 'MASSIMO BOTTELLO',
      tel1: '11 9999-0000',
      zd: '3',
    },
    { onlyEmpty: true }
  );
  assert.equal(cad.empresa, 'GN53 - Q-Brasil');
  assert.ok(String(cad.vendedor).startsWith('99530002'));
  assert.ok(changed);
  assert.ok(campos.includes('Empresa'));
  assert.ok(campos.includes('Vendedor'));
});

check('mesclar: NPess DFB mantém GN52 + 9952', () => {
  const { cad } = ctx.mesclarSapNoCadastro(
    { nome: 'X' },
    { nome: 'X', npess: 99520003, vendedor: 'MASSIMO BOTTELLO' },
    { onlyEmpty: true }
  );
  assert.equal(cad.empresa, 'GN52 - Delta Foods Brasil');
  assert.ok(String(cad.vendedor).startsWith('99520003'));
});

check('pgRotaFromSapZd: ZD → opção rota', () => {
  assert.equal(ctx.pgRotaFromSapZd('3'), '3 - Rota 3');
  assert.equal(ctx.pgRotaFromSapZd('ZD03'), '3 - Rota 3');
  assert.equal(ctx.pgRotaFromSapZd(''), '');
});

check('preencherFichaCadastro força NPess em ficha já guardada', () => {
  const start = html.indexOf('async function preencherFichaCadastro');
  const slice = html.slice(start, start + 12000);
  assert.ok(slice.includes('pgEmpresaFromNpess'));
  assert.ok(slice.includes('pgVendedorSapFromNpess'));
  assert.ok(/cadastro_json[\s\S]*pgEmpresaFromNpess/.test(slice) || slice.includes('ficha antiga'));
});

check('prosCadastroApplyToForm aplica empresa antes do rebuild do vendedor', () => {
  const start = html.indexOf('function prosCadastroApplyToForm');
  const slice = html.slice(start, start + 4500);
  const iEmp = slice.indexOf('pg-empresa');
  const iRebuild = slice.indexOf('prosGanhoEmpresaChange');
  const iVend = slice.indexOf('pg-vendedor');
  assert.ok(iEmp > 0 && iRebuild > iEmp && iVend > iRebuild);
  assert.ok(slice.includes('pgEmpresaFromVendedorSap'));
});

if (process.exitCode) process.exit(process.exitCode);
console.log('cadastro npess/empresa: testes ok');
