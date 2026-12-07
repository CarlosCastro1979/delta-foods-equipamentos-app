/**
 * Depois da 1.ª entrada com DF-…, o reboot do PC deve preferir email + PIN.
 * Falha de refresh NÃO pode apagar email nem a marca do dispositivo.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const auth = require('./auth-delta.js');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');

const mem = new Map();
globalThis.localStorage = {
  getItem(k) { return mem.has(k) ? mem.get(k) : null; },
  setItem(k, v) { mem.set(String(k), String(v)); },
  removeItem(k) { mem.delete(String(k)); },
  clear() { mem.clear(); },
};

const email = 'carlos.castro@deltafoodsbrasil.com.br';

assert.equal(auth.preferirLoginComPin(email), false, 'sem marca → não preferir PIN');

auth.marcarDispositivoAuth(email);
assert.equal(auth.dispositivoAuthPronto(email), true);
assert.equal(auth.emailAuthGuardado(), email);
assert.equal(auth.preferirLoginComPin(), true, 'com marca do dispositivo → PIN');

auth.gravarSessaoAuth({
  access_token: 'tok',
  refresh_token: 'ref',
  expires_at: Math.floor(Date.now() / 1000) - 10,
  email,
});
assert.equal(auth.sessaoAuthValida(), false, 'JWT expirado');
assert.equal(auth.preferirLoginComPin(), true, 'mesmo com JWT expirado preferir PIN');

// Simula limpeza «hard» de refresh: tokens fora, email+device ficam
auth.limparSessaoAuth({ manterEmail: true, manterDevice: true });
assert.equal(auth.lerSessaoAuth(), null);
assert.equal(auth.emailAuthGuardado(), email);
assert.equal(auth.dispositivoAuthPronto(email), true);
assert.equal(auth.preferirLoginComPin(), true, 'após limpar tokens ainda PIN');

auth.limparSessaoAuth(); // outro utilizador
assert.equal(auth.emailAuthGuardado(), '');
assert.equal(auth.dispositivoAuthPronto(email), false);
assert.equal(auth.preferirLoginComPin(email), false);

assert.ok(html.includes('preferirLoginComPin') || html.includes('loginEntrarComPin'));
assert.ok(html.includes('Neste PC já entraste') || html.includes('PIN de 4 dígitos'));
assert.ok(html.includes('auth-delta.js?v=2026-12-07-pin-persiste'));
assert.ok(sw.includes('v2026-12-07-auth-pin-persiste'));
assert.ok(typeof auth.refrescarSessaoAuth === 'function');

console.log('test-auth-pin-persiste: ok');
