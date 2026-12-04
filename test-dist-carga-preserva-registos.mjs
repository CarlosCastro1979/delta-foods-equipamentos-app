#!/usr/bin/env node
/**
 * Reimport da carga Dist NÃO pode apagar contratos/tags já registados.
 * Só actualiza dist_equip_carga (pool); registos ficam intactos.
 */
import fs from 'fs';
import assert from 'assert';
import { fileURLToPath } from 'url';
import path from 'path';

const root = path.dirname(fileURLToPath(import.meta.url));
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const CACHE = 'v2026-12-04-cadastro-dados-mestre';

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

const start = html.indexOf('async function distCargaEquipConfirmMap');
const end = html.indexOf('function distCargaEquipClearLocal');
assert.ok(start > 0 && end > start, 'bloco confirmMap');
const fn = html.slice(start, end);

check('cache actualizado', () => {
  assert.ok(sw.includes(CACHE));
  assert.ok(html.includes(CACHE));
});

check('import só DELETE em dist_equip_carga (nunca registos)', () => {
  assert.ok(fn.includes('SUPA_DIST_EQUIP_CARGA'));
  assert.ok(fn.includes("method: 'DELETE'"));
  // Não pode haver DELETE à tabela registos neste fluxo
  assert.ok(!/registos\?[^'"]*method:\s*'DELETE'/.test(fn));
  assert.ok(!fn.includes("SUPA_URL + '?") || !/DELETE/.test(fn.split('SUPA_URL')[1] || ''));
  assert.ok(fn.includes('NÃO toca em'));
  assert.ok(fn.includes('nunca em registos') || fn.includes('Nunca em registos') || fn.includes('Só DELETE em dist_equip_carga'));
});

check('após import: refresca pool, não reconstrói formulário de contratos', () => {
  assert.ok(fn.includes('distRefreshPoolForCod'));
  assert.ok(!fn.includes("distPrepareFormForCod(prefix, el.value"));
  assert.ok(fn.includes('contratos/tags registados mantêm-se'));
});

check('UI avisa que reimportar não apaga o registado', () => {
  assert.ok(html.includes('Reimportar é seguro para o já registado'));
  assert.ok(html.includes('não</em> são apagados') || html.includes('não são apagados'));
});

if (!process.exitCode) console.log('\nTodos os testes Dist carga preserva registos passaram.');
