#!/usr/bin/env node
/** Lista SAP: coluna Telefone 1 + CPgt no cadastro (sem default errado). */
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

const ctx = { console, String, Array, Object, Math, Number, RegExp, Map, Set, parseInt, isNaN };
vm.createContext(ctx);
for (const name of [
  'prazoPagtoCode',
  'prazoPagtoLabel',
  'prosDefaultPagtoForCanal',
  'prosResolvePagtoForCanal',
  'mesclarSapNoCadastro',
]) {
  // mesclarSapNoCadastro depends on helpers — stub minimal
  if (name === 'mesclarSapNoCadastro') {
    vm.runInContext(`
      function fmtCnpjCadastro(v){ return String(v||''); }
      function formatCep(v){ return String(v||''); }
      function pgCanalFromSap(v){ return String(v||''); }
      function pgVendedorSapFromNome(v){ return String(v||''); }
      function pgRegiaoFromCep(){ return ''; }
    `, ctx);
  }
  vm.runInContext(extractFn(html, name), ctx);
}
// Constants used by prazo helpers
vm.runInContext(`
  var PRAZOS_PAGAMENTO = ${html.match(/const PRAZOS_PAGAMENTO = (\{[\s\S]*?\n\};)/)[1]};
  var PRAZOS_POR_CANAL = ${html.match(/const PRAZOS_POR_CANAL = (\{[\s\S]*?\n\};)/)[1]};
  var PRAZO_PAGTO_LEGACY = ${html.match(/const PRAZO_PAGTO_LEGACY = (\{[\s\S]*?\n\};)/)[1]};
`, ctx);
// Re-run functions after consts (they close over consts in browser; in vm need redefine)
for (const name of [
  'prazoPagtoCode',
  'prazoPagtoLabel',
  'prosDefaultPagtoForCanal',
  'prosResolvePagtoForCanal',
]) {
  vm.runInContext(extractFn(html, name), ctx);
}

check('01AT e BRD1 do CPgt não caem no default do canal', () => {
  assert.ok(ctx.prosResolvePagtoForCanal('01AT', '01').startsWith('01AT'));
  assert.ok(ctx.prosResolvePagtoForCanal('BRD1', '01').startsWith('BRD1'));
  assert.ok(ctx.prosResolvePagtoForCanal('BRD2 - 21 DIAS', '04').startsWith('BRD2'));
  assert.notEqual(ctx.prosResolvePagtoForCanal('01AT', '09'), ctx.prosDefaultPagtoForCanal('01'));
});

check('mesclarSapNoCadastro: tel e CPgt do SAP ganham mesmo com onlyEmpty', () => {
  const { cad, changed, campos } = ctx.mesclarSapNoCadastro(
    { tel1: '', pagto: 'BRD3 - 30 DIAS', nome: 'X' },
    { tel1: '11 3129-7389', pagto: 'BRD1', nome: 'X' },
    { onlyEmpty: true }
  );
  assert.equal(cad.tel1, '11 3129-7389');
  assert.equal(String(cad.pagto).split(/\s+/)[0].toUpperCase(), 'BRD1');
  assert.ok(changed);
  assert.ok(campos.includes('Tel 1'));
  assert.ok(campos.includes('Cond. Pagamento'));
});

check('carregarListaSAP mapeia Telefone 1 e CPgt', () => {
  const start = html.indexOf('async function carregarListaSAP');
  const slice = html.slice(start, start + 12000);
  assert.ok(slice.includes('Telefone 1') || slice.includes('telefone\\s*1'));
  assert.ok(slice.includes('findSapColunaPagto') || slice.includes('CPgt'));
  assert.ok(slice.includes('tel1:'));
  assert.ok(slice.includes('pagto:'));
});

check('preencherFichaCadastro copia sap.pagto', () => {
  const start = html.indexOf('async function preencherFichaCadastro');
  const slice = html.slice(start, start + 9000);
  assert.ok(/cad\.pagto\s*=\s*String\(sap\.pagto\)/.test(slice) || /cad\.pagto\s*=\s*sap\.pagto/.test(slice));
});

check('PRAZOS inclui 01AT', () => {
  assert.ok(html.includes("'01AT': 'À vista'") || html.includes('"01AT": "À vista"') || html.includes("01AT: 'À vista'") || /'01AT'\s*:\s*'À vista'/.test(html));
});

if (process.exitCode) process.exit(process.exitCode);
console.log('lista sap tel/cpgt: testes ok');
