#!/usr/bin/env node
/**
 * Repro: PostgREST data->pdfs=cs.[{chave}] returns [] while the PDF bytes
 * exist in nfe_pdfs_N. Current code treats that as «não tem o PDF na nuvem»
 * (erro:false) instead of falling back to a full chunk byte scan.
 *
 * Also probes auth silent renew when DF-… secret is missing.
 *
 * Usage: node scripts/repro-nfe-pdf-cs-empty.js
 * Writes NDJSON to /opt/cursor/logs/debug.log (instrumentation in index.html).
 */
'use strict';

const fs = require('fs');
const path = require('path');
const nfe = require('../nfe-emitidas.js');

const LOG = '/opt/cursor/logs/debug.log';
try { fs.mkdirSync(path.dirname(LOG), { recursive: true }); } catch (_) {}
try { fs.writeFileSync(LOG, ''); } catch (_) {}

global._nfeRelogio = new Date(2026, 11, 10, 12, 0, 0);

function loadNfeUi(notas) {
  const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  const start = html.indexOf('function nfeBucket(');
  const end = html.indexOf('async function nfeMontarVista(');
  const src = html.slice(start, end);
  const els = {};
  function el(id) {
    if (!els[id]) {
      els[id] = {
        id,
        style: { display: 'none' },
        classList: { toggle() {}, contains() { return false; }, add() {}, remove() {} },
        innerHTML: '',
        textContent: '',
        disabled: false,
      };
    }
    return els[id];
  }
  const names = ['CANAIS_APP', 'escHtml', 'nfeNormNome', 'nfeNotasDoCanal', 'resolveCanalActivoId', 'document', '_pvView', '_nfeNotas', '_nfeTodas', '_nfeMesesCarregados', '_nfeMesesDisponiveis', '_nfePorMes', '_nfePorMesSrc', '_nfeFiltro', '_nfeStatusMsg', '_nfeAtualizadoEm', '_nfeBusy'];
  const vals = [
    { horeca: { id: 'horeca', nome: 'Horeca' } },
    (s) => String(s == null ? '' : s),
    nfe.nfeNormNome,
    nfe.nfeNotasDoCanal,
    () => '',
    {
      getElementById: el,
      body: { appendChild() {}, removeChild() {} },
      createElement() {
        return { href: '', download: '', target: '', rel: '', style: {}, click() {}, remove() {} };
      },
    },
    'nfe',
    notas,
    null,
    null,
    [],
    null,
    null,
    '',
    '',
    null,
    false,
  ];
  return new Function(...names, src + `
    return { nfeAbrirPdf, nfeCarregarPdfDaNuvem, nfePdfResolvido, nfeProcurarChunkPdf, nfeChunksPdfPorIndice };
  `)(...vals);
}

async function main() {
  const chave = '35261210987654321000123456789012345678901234';
  const pdfBytes = Buffer.from('%PDF-1.4 repro-cs-miss');
  const chunk = [{
    id: 'nfe_pdfs_0',
    data: {
      __format: 'nfe_pdfs',
      pdfs: [{
        chave,
        nome: 'danfe.pdf',
        b64: pdfBytes.toString('base64'),
      }],
    },
  }];
  const nota = {
    chave,
    numero: '160',
    data: '2026-12-05',
    cliente: 'Cliente Repro',
    valor: 10,
    status: 'unico',
    canalId: 'horeca',
    temPdf: true,
    pdfNome: 'danfe.pdf',
  };

  const fetches = [];
  global.LISTA_CLIENTES_SUPA_URL = 'https://example.test/lista_clientes';
  global.SUPA_KEY = 'test-key';
  global.NFE_PDF_CHUNK_PREFIX = 'nfe_pdfs_';
  global._nfePdfChunks = 2;
  global._nfeIndicePdfMem = null;
  global._nfePdfsNuvem = null;
  global.idbGet = async () => null;
  global.idbSet = async () => {};
  global.toast = (m) => { global.__toasts = (global.__toasts || []).concat([String(m)]); };
  global.window = global.window || {};
  Object.defineProperty(global, 'navigator', {
    value: { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', maxTouchPoints: 0 },
    configurable: true,
  });
  global.URL = URL;
  global.URL.createObjectURL = () => 'blob:repro';
  global.URL.revokeObjectURL = () => {};
  global.window.open = () => ({ closed: false, location: { href: '', replace() {} }, close() {} });

  // Hypothesis A: cs filter returns [] even though PDF lives in chunk bytes.
  global.fetch = async (url) => {
    const u = String(url);
    fetches.push(u);
    if (u.indexOf('nfe_pdfs_indice') >= 0) {
      // Índice «coberto» sem a chave → força nfeProcurarChunkPdf
      return {
        ok: true,
        status: 200,
        json: async () => [{ data: { __format: 'nfe_pdfs_indice', ate: 1, chunks: {} } }],
      };
    }
    if (u.indexOf('cs.') >= 0) {
      // PostgREST cs miss (or shape mismatch) — empty success
      return { ok: true, status: 200, json: async () => [] };
    }
    if (u.indexOf('id=eq.nfe_pdfs_') >= 0 && u.indexOf('select=data') >= 0) {
      return { ok: true, status: 200, json: async () => chunk };
    }
    if (u.indexOf('id=like.nfe_pdfs_') >= 0 && u.indexOf('select=id') >= 0) {
      return { ok: true, status: 200, json: async () => [{ id: 'nfe_pdfs_0' }, { id: 'nfe_pdfs_1' }] };
    }
    if (u.indexOf('nfe_emitidas') >= 0) {
      return { ok: true, status: 200, json: async () => [{ data: { notas: [nota] } }] };
    }
    return { ok: true, status: 200, json: async () => [] };
  };

  const api = loadNfeUi([nota]);
  global.__toasts = [];
  await api.nfeAbrirPdf(chave);

  const byteScan = await api.nfeChunksPdfPorIndice(chave);
  const byteHit = !!(byteScan && byteScan.length);

  const summary = {
    hypothesisId: 'A',
    location: 'scripts/repro-nfe-pdf-cs-empty.js',
    message: 'repro summary',
    data: {
      toasts: global.__toasts,
      falseNoPdf: (global.__toasts || []).some(t => t.indexOf('não tem o PDF na nuvem') >= 0),
      csFetches: fetches.filter(u => u.indexOf('cs.') >= 0).length,
      eqDataFetches: fetches.filter(u => u.indexOf('id=eq.nfe_pdfs_') >= 0 && u.indexOf('select=data') >= 0).length,
      byteScanWouldFind: byteHit,
      agentLogs: (global.window && global.window.__agentDbgLogs) || [],
    },
    timestamp: Date.now(),
  };
  fs.appendFileSync(LOG, JSON.stringify(summary) + '\n');
  console.log(JSON.stringify(summary, null, 2));

  // Hypothesis C/D: silent DF renew without secret
  global.emailAuthGuardado = () => 'user@example.com';
  global.lerCodigoAcessoDispositivo = () => '';
  global.accessTokenAuth = () => '';
  global.renovarSessaoComCodigoDispositivo = async () => {
    const r = { ok: false, erro: 'Sem código DF-… guardado neste PC.' };
    fs.appendFileSync(LOG, JSON.stringify({
      hypothesisId: 'C',
      location: 'scripts/repro-nfe-pdf-cs-empty.js',
      message: 'simulated missing DF secret',
      data: r,
      timestamp: Date.now(),
    }) + '\n');
    return r;
  };
  const ensureSrc = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  const m = ensureSrc.match(/async function ensureAuthAccessToken\(\) \{[\s\S]*?\n\}/);
  if (m) {
    // light probe: call renovar path only
    const r2 = await global.renovarSessaoComCodigoDispositivo(null);
    console.log('auth probe:', r2);
  }

  if (!summary.data.falseNoPdf) {
    console.error('UNEXPECTED: did not reproduce false «não tem o PDF» toast');
    process.exit(2);
  }
  if (!summary.data.byteScanWouldFind) {
    console.error('UNEXPECTED: byte scan also missed PDF');
    process.exit(3);
  }
  console.log('REPRO OK: cs=[] → false no-PDF toast; byte scan would have found PDF');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
