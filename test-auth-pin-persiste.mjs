/**
 * Neste PC: 1.ª vez DF-…; depois email + PIN para sempre.
 * O DF- fica gravado no dispositivo e renova o JWT em silêncio.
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
globalThis.btoa = (s) => Buffer.from(s, 'binary').toString('base64');
globalThis.atob = (s) => Buffer.from(s, 'base64').toString('binary');

const email = 'carlos.castro@deltafoodsbrasil.com.br';
const df = 'DF-TESTE-1234';

assert.equal(auth.preferirLoginComPin(email), false);
assert.equal(auth.temCodigoAcessoDispositivo(email), false);

assert.equal(auth.gravarCodigoAcessoDispositivo(email, df), true);
assert.equal(auth.temCodigoAcessoDispositivo(email), true);
assert.equal(auth.lerCodigoAcessoDispositivo(email), df);
assert.equal(auth.emailAuthGuardado(), email);
assert.equal(auth.preferirLoginComPin(), true);

// JWT morto / sem sessão: ainda preferir PIN (secret no PC)
auth.limparSessaoAuth({ manterEmail: true, manterDevice: true });
assert.equal(auth.lerSessaoAuth(), null);
assert.equal(auth.temCodigoAcessoDispositivo(email), true, 'secret sobrevive limpar tokens');
assert.equal(auth.preferirLoginComPin(), true);

// Outro utilizador: limpa tudo
auth.limparSessaoAuth();
assert.equal(auth.temCodigoAcessoDispositivo(email), false);
assert.equal(auth.preferirLoginComPin(email), false);

assert.ok(html.includes('gravarCodigoAcessoDispositivo'));
assert.ok(html.includes('lerCodigoAcessoDispositivo'));
assert.ok(html.includes('renovarSessaoComCodigoDispositivo'));
assert.ok(html.includes('para sempre') || html.includes('já não é preciso'));
assert.ok(html.includes('auth-delta.js?v=2026-12-16-pin-qualquer-pc'));
assert.ok(sw.includes('v2026-12-17-contrato-abre-cliente'));
assert.equal(typeof auth.renovarSessaoComCodigoDispositivo, 'function');
assert.equal(typeof auth.ligarAcessoAuthAoPin, 'function');
assert.equal(auth.senhaAuthDoPinHash('ab'), '');
assert.equal(
  auth.senhaAuthDoPinHash('a'.repeat(64)),
  'dfb-pin.' + 'a'.repeat(64)
);

console.log('test-auth-pin-persiste: ok');
