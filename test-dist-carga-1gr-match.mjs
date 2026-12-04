#!/usr/bin/env node
/**
 * Dist carga: Mayor 1 grupo no Excel SAP («1 GR» / «1GRUPO») tem de entrar
 * mesmo sem código SAP — antes falhava o match com o catálogo «1GR».
 * Caso real: NF 84696 — 3× 1 grupo ausentes na pool.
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

function extractConstAsVar(src, name) {
  const start = src.indexOf(`const ${name} =`);
  if (start < 0) throw new Error('Const em falta: ' + name);
  let i = src.indexOf('=', start);
  let depth = 0;
  let inStr = null;
  for (; i < src.length; i++) {
    const ch = src[i];
    if (inStr) {
      if (ch === inStr && src[i - 1] !== '\\') inStr = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') { inStr = ch; continue; }
    if (ch === '[' || ch === '{') depth++;
    else if (ch === ']' || ch === '}') depth--;
    else if (ch === ';' && depth === 0) {
      return 'var ' + src.slice(start + 'const '.length, i + 1);
    }
  }
  throw new Error('Const sem fim: ' + name);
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

check('cache + norm 1GR no código', () => {
  assert.ok(sw.includes(CACHE));
  assert.ok(html.includes(CACHE));
  assert.ok(html.includes("replace(/\\b(\\d)\\s*GR(?:UPO|UPOS)?\\b/g, '$1GR')"));
  assert.ok(html.includes("replace(/\\bDIGITAL\\b/g, 'DIG')"));
});

const context = {
  console,
  Set,
  Array,
  String,
  Object,
  _distEquipProfCodigoSet: null,
  AT_FILTRO_COMPLETO_MATS: new Set(['4001014', '4001573', '4001574', '4001575']),
  distNormCodigoSap(cod) {
    let s = String(cod ?? '').trim();
    if (/^\d+\.0+$/.test(s)) s = s.replace(/\.0+$/, '');
    return s.replace(/^0+/, '') || s;
  },
  distCatalogDescricao(codigo) {
    const n = context.distNormCodigoSap(codigo);
    const hit = context.EQUIPAMENTOS_PROFISSIONAIS.find(e => context.distNormCodigoSap(e.codigo) === n);
    return hit ? String(hit.descricao || '').trim() : '';
  },
};
vm.createContext(context);
vm.runInContext(extractConstAsVar(html, 'EQUIPAMENTOS_PROFISSIONAIS'), context);
for (const name of [
  'distEquipProfCodigoSet',
  'distIsEquipProfissionalCodigo',
  'distNormDescEquip',
  'distIsFiltroCarga',
  'distMatchCatalogByDescricao',
  'distIsEquipProfissionalRow',
]) {
  vm.runInContext(extractFn(html, name), context);
}

check('norm unifica 1 GR / 1GR / 1 GRUPO / DIGITAL', () => {
  assert.equal(context.distNormDescEquip('MAQ.MAYOR DIG. 1 GR PRETA'), 'MAQ MAYOR DIG 1GR PRETA');
  assert.equal(context.distNormDescEquip('MAQ.MAYOR DIG 1GR PRETA'), 'MAQ MAYOR DIG 1GR PRETA');
  assert.equal(context.distNormDescEquip('MAQ MAYOR DIGITAL 1 GRUPO PRETA'), 'MAQ MAYOR DIG 1GR PRETA');
  assert.equal(context.distNormDescEquip('MAQ.MAYOR DIG.2 GR PRETA'), 'MAQ MAYOR DIG 2GR PRETA');
});

check('Excel «1 GR» sem código SAP → aceite (NF 84696)', () => {
  const variants = [
    'MAQ.MAYOR DIG. 1 GR PRETA',
    'MAQ.MAYOR DIG.1 GR PRETA',
    'MAQ. MAYOR DIG. 1GR. PRETA',
    'MAQ MAYOR DIGITAL 1 GRUPO PRETA',
  ];
  for (const desc of variants) {
    assert.equal(
      context.distIsEquipProfissionalRow('', desc),
      true,
      'deveria aceitar: ' + desc
    );
    const hit = context.distMatchCatalogByDescricao(desc);
    assert.ok(hit, 'match catálogo: ' + desc);
    assert.equal(context.distNormCodigoSap(hit.codigo), '4000925');
  }
});

check('código 4000925 continua a aceitar; filtros continuam fora', () => {
  assert.equal(context.distIsEquipProfissionalRow('4000925', ''), true);
  assert.equal(context.distIsEquipProfissionalRow('4001573', 'FILTRO COMPLETO BESTMAX V'), false);
  assert.equal(context.distIsEquipProfissionalRow('', 'CAPSULAS DELTA Q 10'), false);
});

check('NF 84696: 4 modelos — Quorum + Delta Q + Moinho + 1GR', () => {
  const linhas = [
    { codigo: '17463', desc: 'DELTA Q MAQ QUORUM QONNECT 220V' },
    { codigo: '4000931', desc: 'MAQ.MAYOR DELTA Q BRASIL PR' },
    { codigo: '4000133', desc: 'MOINHO MAYOR IBERYA 75 ON DEMA.PR BRASIL' },
    { codigo: '', desc: 'MAQ.MAYOR DIG. 1 GR PRETA' }, // o que falhava
  ];
  const ok = linhas.filter(l => context.distIsEquipProfissionalRow(l.codigo, l.desc));
  assert.equal(ok.length, 4, 'os 4 modelos da NF entram na carga');
});

if (!process.exitCode) console.log('\nTodos os testes Dist carga 1GR passaram.');
