/**
 * Por registar tem de renovar o JWT antes de ler lista_clientes / registos.
 * Sem isto, um token velho cai em 401 e a tabela aparece vazia.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = path.dirname(fileURLToPath(import.meta.url));
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const authSrc = fs.readFileSync(path.join(root, 'auth-delta.js'), 'utf8');

assert.match(html, /async function fetchRegistosPaginado[\s\S]*fetchComAuthRetry/);
assert.match(html, /async function fetchListaClientesRemota[\s\S]*fetchComAuthRetry/);
assert.match(html, /function avisarSessaoAuthCaiu/);
assert.match(html, /Não consegui ler os clientes/);
assert.match(html, /auth-delta\.js\?v=2026-12-21-refresh-unico/);
assert.match(authSrc, /_refreshSessaoInflight/);

function extractFn(name) {
  const re = new RegExp('async function ' + name + '\\([\\s\\S]*?\\n\\}\\n(?:try \\{ window\\.' + name + '|async function |function |let |const )');
  const m = html.match(re);
  if (!m) throw new Error('não achei ' + name);
  return m[0].replace(/\n(?:try \{ window\.[^\n]+|async function [\s\S]*|function [\s\S]*|let [\s\S]*|const [\s\S]*)$/, '');
}

const calls = [];
let token = 'EXPIRED';
const sandbox = {
  SUPA_URL: 'https://example.test/rest/v1/registos',
  SUPA_KEY: 'ANON',
  LISTA_CLIENTES_SUPA_URL: 'https://example.test/rest/v1/lista_clientes',
  LISTA_CLIENTES_META_ID: 'v1',
  LISTA_CLIENTES_CHUNK_PREFIX: 'v1__',
  accessTokenAuth: () => token,
  authBearerToken: () => token || 'ANON',
  registosReadHeaders: () => ({ apikey: 'ANON', Authorization: 'Bearer ' + (token || 'ANON') }),
  dataApiHeaders: () => ({ apikey: 'ANON', Authorization: 'Bearer ' + (token || 'ANON') }),
  ensureAuthAccessToken: async () => token,
  refrescarSessaoAuth: async () => {
    token = 'FRESH';
    return { ok: true };
  },
  renovarSessaoComCodigoDispositivo: async () => ({ ok: false }),
  avisarSessaoAuthCaiu: () => {},
  fetchWithTimeout: async (url, opts) => sandbox.fetch(url, opts),
  fetch: async (url, opts) => {
    const auth = String((opts && opts.headers && opts.headers.Authorization) || '');
    calls.push({ url: String(url), auth });
    if (!auth.includes('FRESH')) {
      return { ok: false, status: 401, json: async () => ({ message: 'JWT expired' }) };
    }
    if (String(url).includes('lista_clientes')) {
      return {
        ok: true,
        status: 200,
        json: async () => ([{ data: [{ cod: '1', nome: 'Cafe' }], atualizado_em: '2026-12-21T00:00:00Z' }]),
      };
    }
    return { ok: true, status: 200, json: async () => ([{ cod: '9' }]) };
  },
  isListaClientesChunkedMeta: () => false,
  console,
};
vm.createContext(sandbox);
vm.runInContext(
  extractFn('fetchComAuthRetry') + '\n' +
  extractFn('fetchRegistosPaginado') + '\n' +
  extractFn('fetchListaClientesRemota') + '\n' +
  'this.fetchRegistosPaginado = fetchRegistosPaginado;\n' +
  'this.fetchListaClientesRemota = fetchListaClientesRemota;',
  sandbox
);

const regs = await sandbox.fetchRegistosPaginado('cod', 'cod.asc');
assert.equal(regs.length, 1);
assert.equal(regs[0].cod, '9');
assert.ok(calls.some(c => c.url.includes('/registos') && c.auth.includes('EXPIRED')));
assert.ok(calls.some(c => c.url.includes('/registos') && c.auth.includes('FRESH')));

token = 'EXPIRED';
calls.length = 0;
const lista = await sandbox.fetchListaClientesRemota();
assert.equal(lista.lista.length, 1);
assert.equal(lista.lista[0].cod, '1');
assert.ok(calls.some(c => c.url.includes('lista_clientes') && c.auth.includes('FRESH')));

console.log('test-registo-clientes-401: ok');
