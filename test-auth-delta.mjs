/**
 * Auth — allowlist + login email/código de acesso (password).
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
const md = fs.readFileSync(path.join(root, 'supabase-auth-fase1.md'), 'utf8');

assert.ok(html.includes('auth-delta.js?v='), 'script auth-delta');
assert.ok(html.includes('loginEntrarComCodigo'), 'UI entra com código');
assert.ok(html.includes('loginEntrarComPin'), 'UI entra com PIN');
assert.ok(html.includes('Outro utilizador'), 'modo código opcional');
assert.ok(html.includes('entrarComSenhaAuth') || html.includes('loginEntrarComCodigo'), 'fluxo password');
assert.ok(html.includes('id="login-email"'), 'campo email');
assert.ok(html.includes('id="login-codigo-acesso"'), 'campo código de acesso');
assert.ok(html.includes('código de acesso'), 'copy código de acesso');
assert.ok(html.includes('ensureAuthAccessToken'), 'refresh JWT antes de API');
assert.ok(html.includes('nfeFetchJsonPdf'), 'fetch PDF');

assert.ok(!html.includes('Enviar código</button>'), 'já não envia OTP por email no botão principal');
assert.ok(html.includes('authBearerToken'), 'bearer dinâmico');
assert.ok(sw.includes('v2026-12-10-nfe-pdf-cs-fallback') || sw.includes('vendas-data') || sw.includes('auth-jwt'), 'cache SW');
assert.ok(html.includes('renovarSessaoComCodigoDispositivo'), 'ensureAuth usa DF-… guardado');
assert.ok(typeof auth.renovarSessaoComCodigoDispositivo === 'function', 'API renovar sessão com secret');
assert.ok(md.includes('código de acesso'), 'docs código manual');
assert.ok(typeof auth.entrarComSenhaAuth === 'function', 'API entrarComSenhaAuth');

const emails = {
  'CARLOS CASTRO': 'carlos.castro@deltafoodsbrasil.com.br',
  'PAULO FONTES': 'paulo.fontes@deltafoodsbrasil.com.br',
  'CHRISTIAN SOUZA': 'christian.souza@deltafoodsbrasil.com.br',
  'JOCINEI NEVES': 'representantegourmet@gmail.com',
  'ALVARO MESQUITA': 'mesquitammc@gmail.com',
  'HELCIO GREGIO': 'helcio.gregio@deltafoodsbrasil.com.br',
};

assert.equal(auth.emailNaAllowlist('carlos.castro@deltafoodsbrasil.com.br', emails), true);
assert.equal(auth.emailNaAllowlist('intruso@gmail.com', emails), false);
assert.equal(auth.normEmailAuth('  A@B.Com '), 'a@b.com');

const nomes = [
  'Carlos Castro', 'Paulo Fontes', 'Christian Souza', 'Jocinei Neves',
  'Álvaro Mesquita', 'Hélcio Grégio',
];
assert.equal(auth.nomeLoginDeEmail('representantegourmet@gmail.com', emails, nomes), 'Jocinei Neves');
assert.equal(auth.nomeLoginDeEmail('mesquitammc@gmail.com', emails, nomes), 'Álvaro Mesquita');
assert.equal(auth.nomeLoginDeEmail('helcio.gregio@deltafoodsbrasil.com.br', emails, nomes), 'Hélcio Grégio');

assert.ok(auth.traduzirErroAuth('Invalid login credentials').toLowerCase().indexOf('código') >= 0);
assert.ok(auth.traduzirErroAuth('email rate limit exceeded').toLowerCase().indexOf('código de acesso') >= 0);

const link = 'https://qnscwppgljobelplgbkp.supabase.co/auth/v1/verify?token=abcTOKEN123&type=magiclink&redirect_to=http://127.0.0.1:8765/';
assert.equal(auth.extrairTokenDeLinkAuth(link).token, 'abcTOKEN123');

for (const em of [
  'paulo.fontes@deltafoodsbrasil.com.br',
  'daniela.kucinski@deltafoodsbrasil.com.br',
  'marcio.gorga@deltafoodsbrasil.com.br',
  'emanuelvalle@outlook.com',
  'fabricio.fernandes@hotmail.com.br',
]) {
  assert.ok(html.toLowerCase().includes(em.toLowerCase()), 'email na app: ' + em);
}

console.log('test-auth-delta: ok');
