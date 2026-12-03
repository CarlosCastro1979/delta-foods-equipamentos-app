/**
 * Auth — allowlist, mapeamento email→nome, OTP código-first.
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
assert.ok(html.includes('loginEnviarCodigo'), 'UI envia OTP');
assert.ok(html.includes('loginVerificarCodigo'), 'UI verifica OTP');
assert.ok(html.includes('loginReenviarCodigo'), 'UI reenvio com cooldown');
assert.ok(html.includes('id="login-email"'), 'campo email login');
assert.ok(html.includes('id="login-otp"'), 'campo OTP');
assert.ok(html.includes('id="login-otp-avancado"'), 'opções avançadas link');
assert.ok(html.includes('consumirCallbackAuthUrl'), 'consome magic link na URL');
assert.ok(html.includes('authBearerToken'), 'bearer dinâmico');
assert.ok(html.includes('código de 6 dígitos'), 'copy código-first');
assert.ok(html.includes('Enviar código'), 'botão enviar código');
assert.ok(!html.includes('Enviar link'), 'já não manda «Enviar link»');
assert.ok(html.includes('loginArmarCooldownReenvio'), 'cooldown reenvio');
assert.ok(sw.includes('v2026-12-03-auth-otp-codigo'), 'cache SW');
assert.ok(md.includes('{{ .Token }}'), 'docs pedem Token no template');
assert.ok(md.includes('sem botão Log In') || md.includes('Não precisas de clicar'), 'docs sem floresta de links');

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
assert.equal(auth.nomeLoginDeEmail('carlos.castro@deltafoodsbrasil.com.br', emails, nomes), 'Carlos Castro');
assert.equal(auth.nomeLoginDeEmail('christian.souza@deltafoodsbrasil.com.br', emails, nomes), 'Christian Souza');

assert.equal(auth.extrairCodigoOtpDeTexto('123456'), '123456');
assert.equal(auth.extrairCodigoOtpDeTexto('O teu código é: 847291'), '847291');
assert.equal(auth.extrairCodigoOtpDeTexto('abc'), '');

const link = 'https://qnscwppgljobelplgbkp.supabase.co/auth/v1/verify?token=abcTOKEN123&type=magiclink&redirect_to=http://127.0.0.1:8765/';
const parsed = auth.extrairTokenDeLinkAuth(link);
assert.equal(parsed.kind, 'otp');
assert.equal(parsed.token, 'abcTOKEN123');
assert.equal(parsed.type, 'magiclink');
assert.equal(auth.extrairTokenDeLinkAuth('123456'), null);
assert.ok(auth.traduzirErroAuth('email rate limit exceeded').indexOf('30–60') >= 0);
assert.ok(auth.traduzirErroAuth('email rate limit exceeded').toLowerCase().indexOf('código') >= 0);

const safe = 'https://nam12.safelinks.protection.outlook.com/?url='
  + encodeURIComponent(link)
  + '&data=05%7C02%7Ccarlos%40x%7Cabc%7C0%7C0%7C0&reserved=0';
const fromSafe = auth.extrairTokenDeLinkAuth(safe);
assert.ok(fromSafe, 'desembrulha Safe Links Outlook');
assert.equal(fromSafe.token, 'abcTOKEN123');
assert.equal(
  auth.desembrulharSafeLinks(safe).indexOf('supabase.co/auth/v1/verify') >= 0,
  true
);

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
