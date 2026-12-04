#!/usr/bin/env node
/**
 * Dist: um contrato pode ter 2+ NFs associadas; payload e riqueza no reload.
 */
import fs from 'fs';
import vm from 'vm';
import assert from 'assert';
import { fileURLToPath } from 'url';
import path from 'path';

const root = path.dirname(fileURLToPath(import.meta.url));
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const CACHE = 'v2026-12-04-cadastro-dados-mestre';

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

check('cache multi-NF', () => {
  assert.ok(sw.includes(CACHE), 'sw.js');
  assert.ok(html.includes(CACHE), 'index.html');
  assert.ok(html.includes('contratoDocsUnionValor'));
  assert.ok(html.includes('distAssocRiqueza'));
  assert.ok(html.includes('draftR > serverR'));
});

const context = {
  console,
  String,
  Array,
  Set,
  Map,
  Number,
  JSON,
  Math,
  Date,
  _distUi: { f: { temComodato: true, hasCarga: true, activeContratoIdx: 0 }, e: {} },
  document: {
    getElementById() { return null; },
    querySelectorAll() { return []; },
  },
  window: {},
  localStorage: {
    _s: Object.create(null),
    getItem(k) { return k in this._s ? this._s[k] : null; },
    setItem(k, v) { this._s[k] = String(v); },
    removeItem(k) { delete this._s[k]; },
  },
  msgContratoJaCriado(n) { return 'Já existe ' + n; },
  normNumContrato(n) { return String(n || '').toUpperCase().replace(/\s+/g, ''); },
  equipIsDelonghi() { return false; },
};
vm.createContext(context);

for (const name of [
  'distAssocRiqueza',
  'distNormalizeRegisto',
]) {
  vm.runInContext(extractFn(html, name), context);
}

check('riqueza conta 2 NFs no mesmo contrato', () => {
  const one = context.distAssocRiqueza([{
    numero: 'B1',
    equipamentos: [{ tipo: 'A', nf: '100' }, { tipo: 'B', nf: '100' }],
  }]);
  const two = context.distAssocRiqueza([{
    numero: 'B1',
    equipamentos: [
      { tipo: 'A', nf: '100' },
      { tipo: 'B', nf: '100' },
      { tipo: 'C', nf: '200' },
    ],
  }]);
  assert.ok(two > one, '2 NFs > 1 NF');
});

check('normalize preserva equipamentos de 2 NFs num contrato', () => {
  const r = {
    tem_comodato: true,
    contrato: 'B0029/25',
    dist_contratos: [{
      numero: 'B0029/25',
      equipamentos: [
        { tipo: 'Mayor 1GR', tag: 'T1', codigo: 'M1', nf: '84696', carga_id: 'a1' },
        { tipo: 'Mayor 2GR', tag: 'T2', codigo: 'M2', nf: '84700', carga_id: 'a2' },
      ],
    }],
    equipamentos: [],
  };
  const n = context.distNormalizeRegisto(r);
  assert.equal(n.dist_contratos.length, 1);
  assert.equal(n.dist_contratos[0].equipamentos.length, 2);
  const nfs = n.dist_contratos[0].equipamentos.map(e => e.nf);
  assert.deepEqual(nfs, ['84696', '84700']);
  const body = JSON.stringify({
    tem_comodato: true,
    dist_contratos: n.dist_contratos,
    equipamentos: n.dist_contratos[0].equipamentos.map(e => ({
      tipo: e.tipo, tag: e.tag, codigo: e.codigo, nf: e.nf,
    })),
  });
  assert.ok(body.includes('84696') && body.includes('84700'));
  JSON.parse(body); // serialização válida (evita HTTP 400 por JSON partido)
});

check('docs lista sempre array no código (sem colapsar para string)', () => {
  const canon = extractFn(html, 'contratoDocsListaCanon');
  assert.ok(canon.includes('return u;'));
  assert.ok(!canon.includes('if (u.length === 1) return u[0];'));
});

if (process.exitCode) {
  console.error('\nFalhou pelo menos um teste multi-NF.');
  process.exit(process.exitCode);
}
console.log('\nTodos os testes Dist/contrato multi-NF passaram.');
