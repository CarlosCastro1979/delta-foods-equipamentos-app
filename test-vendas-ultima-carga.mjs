/**
 * Data «Actualizado em…» das vendas: local + IndexedDB + nuvem (e fallback quadro).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');

assert.ok(html.includes('VENDAS_ULTIMA_SUPA_ID'));
assert.ok(html.includes('guardarUltimaVendasCarga'));
assert.ok(html.includes('carregarUltimaVendasCargaRemoto'));
assert.ok(html.includes('carregarIsoVendasQuadroRemoto'));
assert.ok(html.includes('async function renderUltimaVendasCarga'));
assert.ok(html.includes('v2026-12-10-nfe-pdf-cs-fallback'));
assert.ok(sw.includes('v2026-12-10-nfe-pdf-cs-fallback'));
assert.ok(html.includes('vem da nuvem'));

function extractFn(src, name) {
  let start = src.indexOf('async function ' + name + '(');
  if (start < 0) start = src.indexOf('function ' + name + '(');
  if (start < 0) throw new Error('falta ' + name);
  const brace = src.indexOf('{', start);
  let depth = 0;
  for (let i = brace; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') {
      depth--;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  throw new Error('chaveta ' + name);
}

const mem = new Map();
const idb = new Map();
const fetches = [];
const el = { textContent: '', innerHTML: '' };

const sandbox = {
  console,
  Date,
  JSON,
  Object,
  Number,
  String,
  Array,
  VENDAS_ULTIMA_LS_KEY: 'delta_vendas_ultima_carga',
  VENDAS_ULTIMA_IDB_KEY: 'delta_vendas_ultima_carga',
  VENDAS_ULTIMA_SUPA_ID: 'vendas_ultima_carga',
  localStorage: {
    getItem(k) { return mem.has(k) ? mem.get(k) : null; },
    setItem(k, v) { mem.set(String(k), String(v)); },
    removeItem(k) { mem.delete(String(k)); },
  },
  document: {
    getElementById(id) { return id === 'dados-vendas-ultima' ? el : null; },
  },
  LISTA_CLIENTES_SUPA_URL: 'https://example.test/lista',
  SUPA_KEY: 'ANON',
  VENDAS_QUADRO_SUPA_ID: 'vendas_quadro',
  authBearerToken: () => 'JWT',
  dadosFmtAtualizadoEm(iso) {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return '10/12/2026, 10:00:00';
  },
  dadosHtmlAtualizadoEm(iso, extra) {
    const ts = sandbox.dadosFmtAtualizadoEm(iso);
    if (!ts) return 'Ainda sem data de actualização.';
    return 'Actualizado em <strong>' + ts + '</strong>' + (extra ? (' · ' + extra) : '');
  },
  dadosPickMaisRecente() {
    let best = 0;
    let bestRaw = null;
    for (let i = 0; i < arguments.length; i++) {
      const v = arguments[i];
      if (v == null || v === '') continue;
      const t = Date.parse(String(v)) || 0;
      if (t > best) { best = t; bestRaw = v; }
    }
    return bestRaw;
  },
  idbGet: async (k) => idb.get(k) || null,
  idbSet: async (k, v) => { idb.set(k, v); },
  fetchComAuthRetry: async (url) => {
    fetches.push(String(url));
    const u = String(url);
    if (u.includes('vendas_ultima_carga')) {
      return {
        ok: true,
        status: 200,
        json: async () => [{
          data: { data: '2026-12-09T15:00:00.000Z', ficheiro: 'vendas.xlsx', novos: 12, ignorados: 3, lidas: 15 },
          atualizado_em: '2026-12-09T15:00:00.000Z',
        }],
      };
    }
    if (u.includes('vendas_quadro')) {
      return {
        ok: true,
        status: 200,
        json: async () => [{ atualizado_em: '2026-12-08T12:00:00.000Z', data: { meses: {} } }],
      };
    }
    return { ok: true, status: 200, json: async () => [] };
  },
};

vm.createContext(sandbox);
const code = [
  extractFn(html, 'vendasUltimaCargaParts'),
  extractFn(html, 'guardarUltimaVendasCarga'),
  extractFn(html, 'carregarUltimaVendasCargaRemoto'),
  extractFn(html, 'carregarIsoVendasQuadroRemoto'),
  extractFn(html, 'renderUltimaVendasCarga'),
].join('\n');
vm.runInContext(code, sandbox);

await sandbox.renderUltimaVendasCarga();
assert.ok(el.innerHTML.includes('Actualizado em'), el.innerHTML);
assert.ok(el.innerHTML.includes('vendas.xlsx'), el.innerHTML);
assert.ok(fetches.some(u => u.includes('vendas_ultima_carga')), fetches.join('|'));
assert.equal(mem.get('delta_vendas_ultima_carga') != null, true);

// Sem meta na nuvem → fallback quadro
fetches.length = 0;
mem.clear();
idb.clear();
el.innerHTML = '';
el.textContent = '';
sandbox.fetchComAuthRetry = async (url) => {
  fetches.push(String(url));
  const u = String(url);
  if (u.includes('vendas_ultima_carga')) {
    return { ok: true, status: 200, json: async () => [] };
  }
  if (u.includes('vendas_quadro')) {
    return {
      ok: true,
      status: 200,
      json: async () => [{ atualizado_em: '2026-12-01T08:00:00.000Z', data: { meses: {}, atualizado_em: '2026-12-01T08:00:00.000Z' } }],
    };
  }
  return { ok: true, status: 200, json: async () => [] };
};
await sandbox.renderUltimaVendasCarga();
assert.ok(el.innerHTML.includes('Actualizado em'), el.innerHTML);
assert.ok(el.innerHTML.includes('mapa de vendas') || el.innerHTML.includes('nuvem'), el.innerHTML);

console.log('test-vendas-ultima-carga: ok');
