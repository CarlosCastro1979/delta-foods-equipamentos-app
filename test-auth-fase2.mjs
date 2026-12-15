/**
 * Auth Fase 2 — RLS docs, sync pós-Auth, Storage autenticado, headers JWT.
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
const sql = fs.readFileSync(path.join(root, 'supabase-rls-fase2.sql'), 'utf8');
const md = fs.readFileSync(path.join(root, 'supabase-auth-fase2.md'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const comissao = fs.readFileSync(path.join(root, 'comissao-rc.js'), 'utf8');
const validades = fs.readFileSync(path.join(root, 'validades-stock.js'), 'utf8');

assert.ok(sql.includes('delta_equipa'), 'SQL cria delta_equipa');
assert.ok(sql.includes('delta_email_na_equipa'), 'SQL função equipa');
assert.ok(sql.includes('equipa_all_'), 'SQL policies equipa_all_*');
assert.ok(sql.includes("public = false"), 'SQL bucket contratos privado');
assert.ok(sql.includes('equipa_select_contratos'), 'SQL storage select');
assert.ok(/ordem/i.test(md) && md.includes('supabase-rls-fase2.sql'), 'doc ordem publicar→SQL');

assert.ok(html.includes('sincronizarDadosPosAuth'), 'sync só pós-Auth');
assert.ok(html.includes('dataApiHeaders'), 'helper headers JWT');
assert.ok(
  html.includes('nfe-pdf-janela') || html.includes('nfe-pdf-cobre') || html.includes('vendas-data-act') || html.includes('auth-rls') || html.includes('portal-rc-auth-rls') || html.includes('contratos-cache-algo') || html.includes('lista-sap-tel-cpgt'),
  'cache bump html'
);
assert.ok(
  sw.includes('nfe-pdf-janela') || sw.includes('nfe-pdf-cobre') || sw.includes('vendas-data-act') || sw.includes('auth-rls') || sw.includes('portal-rc-auth-rls') || sw.includes('contratos-cache-algo') || sw.includes('lista-sap-tel-cpgt'),
  'cache bump sw'
);
assert.ok(!html.includes('object/public/contratos'), 'sem URLs Storage públicas');
assert.ok(html.includes("STORAGE_BASE + '/' + STORAGE_BUCKET"), 'STORAGE autenticado');
assert.ok(html.includes('contratoDocsDownload'), 'download contratos');
assert.ok(html.includes('URL.createObjectURL'), 'download via blob autenticado');

assert.equal(typeof auth.temJwtAuth, 'function');
assert.equal(auth.temJwtAuth(), false);

assert.ok(comissao.includes('headersComissaoRc'), 'comissao-rc usa JWT headers');
assert.ok(validades.includes('vldAuthHeaders'), 'validades usa JWT headers');

// Nenhum Bearer hardcoded só com SUPA_KEY (exceto fallbacks authBearerToken)
const bare = html.match(/Authorization:\s*'Bearer '\s*\+\s*SUPA_KEY/g) || [];
const bareQ = html.match(/'Authorization':\s*'Bearer '\s*\+\s*SUPA_KEY/g) || [];
assert.equal(bare.length + bareQ.length, 0, 'sem Authorization directo a SUPA_KEY');

console.log('test-auth-fase2: ok');
