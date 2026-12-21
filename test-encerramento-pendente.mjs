/**
 * Pedido de encerramento: gravar com JWT, não tratar 401 como sucesso,
 * fechar o modal e manter o cliente na lista de Encerramento pendente.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = path.dirname(fileURLToPath(import.meta.url));
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

assert.match(html, /async function enviarEncerramento[\s\S]*encerramentoFetch/);
assert.match(html, /async function enviarEncerramento[\s\S]*encerramentoExigirOk/);
assert.match(html, /async function enviarEncerramento[\s\S]*closeModal\(\)/);
assert.match(html, /async function enviarEncerramento[\s\S]*showAnalise\('encerramento-pendente'\)/);
assert.match(html, /async function loadSCEncerramentosPendentes[\s\S]*fetchComAuthRetry/);
assert.match(html, /Não consegui ler os pedidos de encerramento/);
assert.doesNotMatch(
  html,
  /async function enviarEncerramento[\s\S]*await fetch\(`\$\{SUPA_URL\}\?id=eq\.\$\{r\.id\}`/
);

function extractBetween(startMarker, endMarker) {
  const start = html.indexOf(startMarker);
  const end = html.indexOf(endMarker, start);
  if (start < 0 || end < 0) throw new Error('não achei bloco ' + startMarker);
  return html.slice(start, end);
}

const src = [
  'function normCod(v) { return String(v || "").trim().replace(/^0+/, "") || "0"; }',
  extractBetween('const _encerramentosLocais = new Map();', 'async function apagarEncerradosPorIds'),
  extractBetween('async function loadSCEncerramentosPendentes', 'let _encPendIdx = null;'),
  extractBetween('function getSCEncerramentosPendentesLista', 'function buildSCEncerramentosPendentesHtml'),
  extractBetween('async function enviarEncerramento()', '// ─── PASSAR A CONTENCIOSO'),
].join('\n');

function makeRes(status, body) {
  const ok = status >= 200 && status < 300;
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return {
    ok,
    status,
    json: async () => JSON.parse(text),
    text: async () => text,
  };
}

const calls = [];
let patchStatus = 204;
let postStatus = 201;
let getStatus = 200;
let getRows = [];

const elements = {
  'encerramento-motivo': { value: 'Cliente sem compras' },
  'encerramento-outro': { value: '' },
  'encerramento-status': { textContent: '', innerHTML: '' },
  'encerramento-overlay': { style: { display: 'flex' } },
  'modal-overlay': { classList: { contains: (c) => c === 'open' } },
};

let closedModal = false;
let closedOverlay = false;
let openedAnalise = '';
const toasts = [];

const sandbox = {
  console,
  SUPA_URL: 'https://example.test/rest/v1/registos',
  ENCERRADOS_URL: 'https://example.test/rest/v1/clientes_encerrados',
  HEADERS: {},
  scEncerramentosPendentes: new Map(),
  allData: [{
    id: 'reg-1',
    cod: '799283',
    nome: 'WOODS WINE COM E INTERM.BERIC',
    cep: '20031-900',
    vendedor: 'MASSIMO BOTTELLO',
    encerramento_pendente: false,
  }],
  _encerramentoRegisto: null,
  _encPendIdxGen: 0,
  _canalActivo: 'distribuidores',
  CANAIS_APP: { distribuidores: { nome: 'Distribuidores' } },
  EMAIL_DADOS_MESTRE: 'dados@example.test',
  document: {
    getElementById: (id) => elements[id] || null,
  },
  getUtilizadorAtual: () => 'Carlos Castro',
  getEmailUtilizador: () => '',
  isCanalHorecaActivo: () => false,
  normNomeUtilizador: (v) => String(v || '').trim().toLowerCase(),
  bloquearEncerramentoSeDivida: () => false,
  outlookAbrirEmailTexto: async () => true,
  sessionCacheFresh: () => false,
  sessionCacheRun: async (_key, fn) => fn(),
  sessionCacheTouch: () => {},
  sessionCacheInvalidate: () => {},
  _sessionCacheTs: {},
  codClienteAindaActivo: () => true,
  registosReadHeaders: () => ({}),
  fetchComAuthRetry: async (url, opts) => sandbox.fetch(url, opts),
  fetch: async (url, opts = {}) => {
    const method = String(opts.method || 'GET').toUpperCase();
    calls.push({ url: String(url), method, body: opts.body || '' });
    if (method === 'PATCH') return makeRes(patchStatus, patchStatus === 204 ? '' : { message: 'JWT expired' });
    if (method === 'POST') {
      if (postStatus === 201) {
        const row = JSON.parse(opts.body);
        row.id = 'enc-1';
        row.criado_em = '2026-12-21T20:00:00Z';
        getRows = [row];
        return makeRes(201, [row]);
      }
      return makeRes(postStatus, { message: 'permission denied' });
    }
    if (getStatus !== 200) return makeRes(getStatus, { message: 'permission denied', code: '42501' });
    return makeRes(200, getRows);
  },
  renderTable: () => {},
  renderSemCompras: () => {},
  renderEncerramentoPendente: async () => {},
  closeModal: () => { closedModal = true; },
  fecharEncerramento: () => { closedOverlay = true; elements['encerramento-overlay'].style.display = 'none'; },
  showAnalise: (sub) => { openedAnalise = sub; },
  toast: (msg, type) => { toasts.push({ msg, type: type || 'success' }); },
  getVendedorScope: () => null,
  filterByUtilizadorActivo: (rows) => rows,
};
sandbox._encerramentoRegisto = sandbox.allData[0];
vm.createContext(sandbox);
vm.runInContext(src + `
this.enviarEncerramento = enviarEncerramento;
this.loadSCEncerramentosPendentes = loadSCEncerramentosPendentes;
this.getSCEncerramentosPendentesLista = getSCEncerramentosPendentesLista;
this.scEncerramentosPendentes = scEncerramentosPendentes;
this._encerramentosLocais = _encerramentosLocais;
`, sandbox);

await sandbox.enviarEncerramento();
assert.equal(closedOverlay, true, 'overlay de encerramento fecha depois de gravar');
assert.equal(closedModal, true, 'Editar Registo fecha depois de gravar');
assert.equal(openedAnalise, 'encerramento-pendente');
assert.ok(calls.some(c => c.method === 'PATCH' && c.url.includes('reg-1')));
assert.ok(calls.some(c => c.method === 'POST' && c.url.includes('clientes_encerrados')));
assert.equal(sandbox.allData[0].encerramento_pendente, true);
const listaOk = sandbox.getSCEncerramentosPendentesLista('');
assert.equal(listaOk.length, 1);
assert.equal(String(listaOk[0].cod), '799283');
assert.ok(toasts.some(t => /enviado/.test(t.msg)));

// 401 no POST: não fecha, não finge sucesso, cliente não entra como gravado.
calls.length = 0;
closedModal = false;
closedOverlay = false;
openedAnalise = '';
toasts.length = 0;
patchStatus = 204;
postStatus = 401;
getRows = [];
sandbox.allData[0].encerramento_pendente = false;
sandbox._encerramentoRegisto = sandbox.allData[0];
elements['encerramento-overlay'].style.display = 'flex';
elements['encerramento-status'].innerHTML = '';
sandbox.scEncerramentosPendentes.clear();
sandbox._encerramentosLocais.clear();

await sandbox.enviarEncerramento();
assert.equal(closedModal, false, '401 não fecha o Editar Registo');
assert.equal(closedOverlay, false, '401 mantém o pedido aberto para nova tentativa');
assert.equal(openedAnalise, '');
assert.match(elements['encerramento-status'].innerHTML, /não ficou na lista/);
// O PATCH já marcou o registo: a lista mostra o cliente pelo fallback, sem fingir que o POST gravou.
assert.equal(sandbox.allData[0].encerramento_pendente, true);
assert.equal(sandbox._encerramentosLocais.size, 0);
assert.equal(sandbox.getSCEncerramentosPendentesLista('').length, 1);
assert.ok(toasts.some(t => t.type === 'error'));

// Leitura 401 não pode esvaziar um pedido já visto.
getStatus = 401;
sandbox.scEncerramentosPendentes.set('799283', { cod: '799283', nome: 'WOODS' });
const carregou = await sandbox.loadSCEncerramentosPendentes(true);
assert.equal(carregou, false);
assert.equal(sandbox.scEncerramentosPendentes.has('799283'), true);

// Registo marcado continua na lista mesmo sem linha em clientes_encerrados.
getStatus = 200;
getRows = [];
sandbox.scEncerramentosPendentes.clear();
sandbox._encerramentosLocais.clear();
sandbox.allData[0].encerramento_pendente = true;
sandbox.allData[0].encerramento_motivo = 'Cliente sem compras';
const listaFallback = sandbox.getSCEncerramentosPendentesLista('');
assert.equal(listaFallback.length, 1);
assert.equal(listaFallback[0].nome, 'WOODS WINE COM E INTERM.BERIC');

console.log('test-encerramento-pendente: ok');
