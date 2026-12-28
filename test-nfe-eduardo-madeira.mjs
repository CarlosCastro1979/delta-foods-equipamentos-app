#!/usr/bin/env node
/**
 * NF Dist: typo SAP «Eduardo Moreira» junta-se a Eduardo Madeira no resumo/lista.
 */
import fs from 'fs';
import vm from 'vm';
import assert from 'assert';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import path from 'path';

const root = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const nfe = require('./nfe-emitidas.js');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

function extractFn(src, name) {
  const start = src.indexOf(`function ${name}(`);
  if (start < 0) throw new Error('Função em falta: ' + name);
  const paren = src.indexOf('(', start);
  let depth = 0;
  let bodyBrace = -1;
  for (let i = paren; i < src.length; i++) {
    if (src[i] === '(') depth++;
    else if (src[i] === ')') {
      depth--;
      if (depth === 0) { bodyBrace = src.indexOf('{', i); break; }
    }
  }
  depth = 0;
  for (let i = bodyBrace; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') {
      depth--;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  throw new Error('Chaveta: ' + name);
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

check('nfeNormNome: Moreira → Madeira', () => {
  assert.equal(nfe.nfeNormNome('EDUARDO MOREIRA'), 'EDUARDO MADEIRA');
  assert.equal(nfe.nfeNormNome('Eduardo Moreira'), 'EDUARDO MADEIRA');
  assert.equal(nfe.nfeNormNome('EDUARDO MADEIRA'), 'EDUARDO MADEIRA');
});

const ctx = {
  console, String, Array, Object, Math, Number, Map, Set, parseInt, isNaN,
  nfeNormNome: nfe.nfeNormNome,
  normNomeUtilizador: (s) => {
    let n = String(s || '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
    if (n === 'EDUARDO MOREIRA') n = 'EDUARDO MADEIRA';
    return n;
  },
};
vm.createContext(ctx);
for (const name of [
  'nfeVendDisplay',
  'nfeCanonizarVendedorNotas',
  'nfeBucketVend',
  'nfeResumoCanalRows',
]) {
  vm.runInContext(extractFn(html, name), ctx);
}

check('resumo canal junta Moreira + Madeira numa só linha', () => {
  const rows = ctx.nfeResumoCanalRows([
    { vendedor: 'EDUARDO MADEIRA', valor: 100 },
    { vendedor: 'EDUARDO MOREIRA', valor: 50 },
    { vendedor: 'EDUARDO MOREIRA', valor: 25 },
    { vendedor: 'MASSIMO BOTTELLO', valor: 10 },
  ]);
  const labels = rows.map(r => r.label);
  assert.ok(!labels.includes('EDUARDO MOREIRA'), 'não mostra Moreira');
  const edu = rows.find(r => r.label === 'EDUARDO MADEIRA');
  assert.ok(edu, 'tem Madeira');
  assert.equal(edu.n, 3);
  assert.equal(edu.valor, 175);
  assert.equal(rows.find(r => r.key === 'total').n, 4);
});

check('nfeCanonizarVendedorNotas reescreve o campo', () => {
  const out = ctx.nfeCanonizarVendedorNotas([
    { numero: '1', vendedor: 'EDUARDO MOREIRA' },
    { numero: '2', vendedor: 'MASSIMO BOTTELLO' },
  ]);
  assert.equal(out[0].vendedor, 'EDUARDO MADEIRA');
  assert.equal(out[1].vendedor, 'MASSIMO BOTTELLO');
});

check('script nfe-emitidas com cache-bust actual', () => {
  assert.ok(/nfe-emitidas\.js\?v=[^"]+/.test(html), 'nfe-emitidas.js tem cache-bust');
  assert.ok(
    /nfe-emitidas\.js\?v=[^"]*(?:eduardo-madeira|cnpj-multi-cod|sem-canal-marcio|grava-pdf)/.test(html),
    'cache-bust reflecte Madeira / multi-cod / sem-canal / grava-pdf'
  );
});

if (process.exitCode) process.exit(process.exitCode);
console.log('nfe eduardo madeira: testes ok');
