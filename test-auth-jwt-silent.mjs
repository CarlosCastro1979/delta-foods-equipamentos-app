/**
 * JWT morto + DF-… no PC → ensureAuthAccessToken / fetchComAuthRetry renovam
 * sem pedir o código (NF e boletos deixam de ficar em 401).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const auth = require('./auth-delta.js');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

const mem = new Map();
globalThis.localStorage = {
  getItem(k) { return mem.has(k) ? mem.get(k) : null; },
  setItem(k, v) { mem.set(String(k), String(v)); },
  removeItem(k) { mem.delete(String(k)); },
  clear() { mem.clear(); },
};
globalThis.btoa = (s) => Buffer.from(s, 'binary').toString('base64');
globalThis.atob = (s) => Buffer.from(s, 'base64').toString('binary');
globalThis.SUPA_KEY = 'ANON-TEST-KEY';

const email = 'carlos.castro@deltafoodsbrasil.com.br';
const df = 'DF-SILENT-9999';
assert.equal(auth.gravarCodigoAcessoDispositivo(email, df), true);
assert.equal(auth.lerCodigoAcessoDispositivo(email), df);

let passwordGrant = 0;
globalThis.fetch = async (url, opts) => {
  const u = String(url);
  const body = opts && opts.body ? JSON.parse(opts.body) : {};
  if (u.includes('grant_type=password')) {
    passwordGrant++;
    assert.equal(body.email, email);
    assert.equal(body.password, df);
    const payload = {
      access_token: 'AT-SILENT',
      refresh_token: 'RT-SILENT',
      expires_in: 3600,
      user: { email },
    };
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify(payload),
      json: async () => payload,
    };
  }
  throw new Error('fetch inesperado: ' + u);
};

const emails = { 'CARLOS CASTRO': email };
const r = await auth.renovarSessaoComCodigoDispositivo(emails);
assert.equal(r.ok, true, r && r.erro);
assert.equal(passwordGrant, 1);
assert.equal(auth.accessTokenAuth(), 'AT-SILENT');

assert.ok(html.includes('renovarSessaoComCodigoDispositivo'));
assert.ok(html.includes('ensureAuthAccessToken'));
assert.ok(html.includes('pinCacheGet'));
assert.ok(html.includes('v2026-12-10-nfe-pdf-cs-fallback'));

// extract ensureAuthAccessToken and simulate: no access, refresh hard-fail, secret ok
function extractEnsure() {
  const re = /async function ensureAuthAccessToken\(\) \{[\s\S]*?\n\}\ntry \{ window\.ensureAuthAccessToken/;
  const m = html.match(re);
  assert.ok(m, 'ensureAuthAccessToken no index');
  return m[0].replace(/\ntry \{ window\.ensureAuthAccessToken/, '');
}

auth.limparSessaoAuth({ manterEmail: true, manterDevice: true });
assert.equal(auth.accessTokenAuth(), '');
assert.equal(auth.temCodigoAcessoDispositivo(email), true);
passwordGrant = 0;
const sandbox = {
  accessTokenAuth: () => auth.accessTokenAuth(),
  lerSessaoAuth: () => auth.lerSessaoAuth(),
  refrescarSessaoAuth: async () => ({ ok: false, hard: true }),
  renovarSessaoComCodigoDispositivo: auth.renovarSessaoComCodigoDispositivo,
  UTILIZADOR_EMAILS: emails,
  console,
};
vm.createContext(sandbox);
vm.runInContext(extractEnsure() + '\nthis.ensureAuthAccessToken = ensureAuthAccessToken;', sandbox);
const tok = await sandbox.ensureAuthAccessToken();
assert.equal(tok, 'AT-SILENT');
assert.equal(passwordGrant, 1);

console.log('test-auth-jwt-silent: ok');
