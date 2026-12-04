#!/usr/bin/env node
/**
 * Dist associação de contratos — autosave rascunho por código de cliente.
 * Fecha o modal / muda de tab sem perder nº contrato + NFs associadas.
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

check('cache + símbolos autosave Dist associação', () => {
  assert.ok(sw.includes(CACHE), 'sw.js tem ' + CACHE);
  assert.ok(html.includes(CACHE), 'index.html tem ' + CACHE);
  assert.ok(html.includes("const DIST_ASSOC_DRAFT_LS = 'dfb_dist_assoc_draft'"));
  assert.ok(html.includes('const DIST_ASSOC_AUTOSAVE_MS = 1000'));
  for (const name of [
    'distAssocDraftKey', 'distCollectAssocDraft', 'distSaveAssocDraft',
    'distLoadAssocDraft', 'distClearAssocDraft', 'distScheduleAutosave',
    'distFlushAutosave', 'distApplyAssocDraft', 'distTryRestoreDraft',
    'distBindAutosave',
  ]) {
    assert.ok(html.includes('function ' + name), name);
  }
  assert.ok(html.includes('id="f-dist-autosave-hint"'));
  assert.ok(html.includes('id="e-dist-autosave-hint"'));
  assert.ok(html.includes("distFlushAutosave('e')"));
  assert.ok(html.includes("distFlushAutosave('f')"));
  assert.ok(html.includes('distClearAssocDraft(cod)'));
  assert.ok(html.includes('distTryRestoreDraft(prefix, cod'));
  assert.ok(html.includes("bind('registo-dist-block', 'f')"));
  assert.ok(html.includes("bind('edit-dist-block', 'e')"));
});

const store = Object.create(null);
const els = Object.create(null);

function makeEl(value) {
  return {
    value: value == null ? '' : String(value),
    textContent: '',
    style: { display: 'none', color: '' },
    innerHTML: '',
    children: { length: 0 },
    classList: { toggle() {}, contains() { return false; }, add() {}, remove() {} },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    closest() { return null; },
    appendChild() {},
    addEventListener() {},
  };
}

['f-cod', 'e-cod', 'f-nome', 'e-nome', 'f-dist-autosave-hint', 'e-dist-autosave-hint',
  'f-dist-contratos-list', 'e-dist-contratos-list',
  'dist-contratos-ui', 'edit-dist-contratos-ui',
  'dist-comodato-pergunta', 'edit-dist-comodato-pergunta',
  'btn-dist-comodato-sim', 'btn-dist-comodato-nao',
  'btn-edit-dist-comodato-sim', 'btn-edit-dist-comodato-nao',
  'dist-sem-comodato-aviso', 'edit-dist-sem-comodato-aviso',
  'registo-dist-block', 'edit-dist-block',
].forEach(id => { els[id] = makeEl(''); });

els['f-dist-contratos-list'].querySelectorAll = () => [];
els['e-dist-contratos-list'].querySelectorAll = () => [];

const context = {
  console,
  Date,
  JSON,
  Object,
  Array,
  String,
  Number,
  Set,
  Map,
  clearTimeout() {},
  setTimeout(fn) { if (typeof fn === 'function') fn(); return 1; },
  localStorage: {
    getItem(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
    setItem(k, v) { store[k] = String(v); },
    removeItem(k) { delete store[k]; },
  },
  document: {
    getElementById(id) { return els[id] || null; },
  },
  window: { addEventListener() {} },
  AbortController: class { constructor() { this.signal = {}; } abort() {} },
  _distUi: {
    f: { temComodato: null, activeContratoIdx: 0 },
    e: { temComodato: null, activeContratoIdx: 0 },
  },
  _distAutosaveReady: { f: false, e: false },
  _distAutosaveTimer: null,
  _distAutosaveHintTimer: null,
  _distAutosaveAbort: null,
  distNormCodCliente(c) { return String(c || '').replace(/^0+/, '') || String(c || ''); },
  normCod(c) { return String(c || '').replace(/^0+/, '') || String(c || ''); },
  distGetContratosFromForm(prefix) {
    return context._fakeContratos || [];
  },
  distApplyComodatoUi() {},
  distSetComodatoPerguntaVisible() {},
  distAddContrato() {},
  distRefreshPoolForCod: async () => {},
};
vm.createContext(context);

vm.runInContext(extractConstAsVar(html, 'DIST_ASSOC_DRAFT_LS'), context);
vm.runInContext(extractConstAsVar(html, 'DIST_ASSOC_AUTOSAVE_MS'), context);
for (const name of [
  'distAssocCodKey', 'distAssocDraftKey', 'distAssocFormCod',
  'distAssocDraftIsEmpty', 'distCollectAssocDraft', 'distSaveAssocDraft',
  'distLoadAssocDraft', 'distClearAssocDraft', 'distFlashAssocAutosave',
  'distScheduleAutosave', 'distFlushAutosave',
]) {
  vm.runInContext(extractFn(html, name), context);
}

check('chave rascunho por código + debounce 1s', () => {
  assert.equal(context.DIST_ASSOC_AUTOSAVE_MS, 1000);
  assert.equal(context.distAssocDraftKey('748133'), 'dfb_dist_assoc_draft_748133');
  assert.equal(context.distAssocDraftKey(''), '');
});

check('grava e restaura rascunho Dist (nº + equips)', () => {
  Object.keys(store).forEach(k => delete store[k]);
  els['f-cod'].value = '748133';
  context._distUi.f.temComodato = true;
  context._distAutosaveReady.f = true;
  context._fakeContratos = [{
    numero: 'B0029/25',
    equipamentos: [{ tipo: 'MAYOR', tag: 'T1', nf: '123', codigo: '4001', carga_id: 'c1' }],
  }];
  assert.equal(context.distSaveAssocDraft('f'), true);
  const key = context.distAssocDraftKey('748133');
  assert.ok(store[key], 'gravou no localStorage');
  const loaded = context.distLoadAssocDraft('748133');
  assert.equal(loaded.temComodato, true);
  assert.equal(loaded.dist_contratos[0].numero, 'B0029/25');
  assert.equal(loaded.dist_contratos[0].equipamentos[0].nf, '123');
  assert.equal(context.distAssocDraftIsEmpty(loaded), false);
});

check('flush grava mesmo ao sair; clear apaga após Guardar', () => {
  Object.keys(store).forEach(k => delete store[k]);
  els['e-cod'].value = '99520003';
  context._distUi.e.temComodato = true;
  context._distAutosaveReady.e = true;
  context._fakeContratos = [{ numero: 'D1', equipamentos: [{ tipo: 'Q', nf: '9' }] }];
  context.distFlushAutosave('e');
  assert.ok(store[context.distAssocDraftKey('99520003')]);
  context.distClearAssocDraft('99520003');
  assert.equal(context.distLoadAssocDraft('99520003'), null);
});

check('rascunho vazio (sem comodato decidido) não grava lixo', () => {
  Object.keys(store).forEach(k => delete store[k]);
  els['f-cod'].value = '111';
  context._distUi.f.temComodato = null;
  context._fakeContratos = [];
  context._distAutosaveReady.f = true;
  assert.equal(context.distSaveAssocDraft('f'), true);
  assert.equal(store[context.distAssocDraftKey('111')], undefined);
});

if (!process.exitCode) console.log('\nTodos os testes Dist assoc autosave passaram.');
