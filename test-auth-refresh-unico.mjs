/**
 * Dois refresh em paralelo têm de partilhar o mesmo pedido.
 * O segundo, com o refresh token já rodado, apagava a sessão nova.
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const auth = require('./auth-delta.js');

const mem = new Map();
globalThis.localStorage = {
  getItem(k) { return mem.has(k) ? mem.get(k) : null; },
  setItem(k, v) { mem.set(String(k), String(v)); },
  removeItem(k) { mem.delete(String(k)); },
  clear() { mem.clear(); },
};
globalThis.SUPA_KEY = 'ANON-TEST-KEY';

auth.gravarSessaoAuth({
  access_token: 'OLD',
  refresh_token: 'R1',
  expires_at: Math.floor(Date.now() / 1000) - 30,
  email: 'carlos.castro@deltafoodsbrasil.com.br',
});

let refreshCalls = 0;
globalThis.fetch = async (url, opts) => {
  const u = String(url);
  if (!u.includes('grant_type=refresh_token')) throw new Error('fetch inesperado ' + u);
  refreshCalls++;
  const body = JSON.parse(opts.body);
  assert.equal(body.refresh_token, 'R1');
  await new Promise(r => setTimeout(r, 40));
  const payload = {
    access_token: 'NEW',
    refresh_token: 'R2',
    expires_in: 3600,
    user: { email: 'carlos.castro@deltafoodsbrasil.com.br' },
  };
  return { ok: true, status: 200, json: async () => payload };
};

const [a, b] = await Promise.all([auth.refrescarSessaoAuth(), auth.refrescarSessaoAuth()]);
assert.equal(refreshCalls, 1);
assert.equal(a.ok, true);
assert.equal(b.ok, true);
assert.equal(auth.accessTokenAuth(), 'NEW');
assert.equal(auth.lerSessaoAuth().refresh_token, 'R2');
console.log('test-auth-refresh-unico: ok');
