/**
 * 2.ª carga ZIP parcial não pode apagar PDF da 1.ª (índice parcial + limpeza).
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import vm from 'vm';
import { createRequire } from 'module';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const nfe = require('./nfe-emitidas.js');
const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');

function assert(cond, msg) {
  if (!cond) {
    console.error('FAIL:', msg);
    process.exit(1);
  }
}

const chaveA = '35261114830817000100550020001032311192374464';
const chaveB = '35261114830817000100550020001032361206868970';
const notaA = {
  chave: chaveA, numero: '103231', data: '2026-11-23', temPdf: true,
  temPdfJunto: true, pdfNome: 'a.pdf', pdfJuntoNome: 'a-junto.pdf', cliente: 'FEEL A',
};

const syncVazio = nfe.nfeAplicarIndicePdfNasNotas([notaA], {});
assert(syncVazio.limpas === 0 && syncVazio.notas[0].temPdf, 'índice {} não apaga temPdf');
assert(syncVazio.notas[0].temPdfJunto && syncVazio.notas[0].pdfNome === 'a.pdf', 'índice {} não apaga nomes/junto');

const syncAdd = nfe.nfeAplicarIndicePdfNasNotas([{ chave: chaveB, numero: '103236', data: '2026-11-23' }], { [chaveB]: 1 });
assert(syncAdd.notas[0].temPdf === true, 'índice acrescenta temPdf quando a chave existe');

assert(html.includes('nfeIndicePdfCompletoParaGravar'), 'helper de merge do índice no index');
assert(html.includes('nfeRepararIndicePdfSeIncompleto'), 'reparação do índice incompleto no hydrate');
assert(html.includes('NUNCA apagar marcas') || html.includes('desconhecido'), 'comentário anti-wipe presente');

const store = new Map();
store.set('nfe_pdfs_0', {
  id: 'nfe_pdfs_0',
  data: { __format: 'nfe_pdfs', pdfs: [{ chave: chaveA, b64: 'JVBERi0x', nome: 'a.pdf' }] },
});

function extract(name) {
  let start = html.indexOf('async function ' + name + '(');
  if (start < 0) start = html.indexOf('\nfunction ' + name + '(');
  if (start < 0) start = html.indexOf('function ' + name + '(');
  assert(start >= 0, 'achei ' + name);
  let depth = 0;
  let i = html.indexOf('{', start);
  for (; i < html.length; i++) {
    const c = html[i];
    if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) return html.slice(start, i + 1);
    }
  }
  throw new Error('bloco ' + name);
}

const sandbox = {
  console,
  Object,
  Math,
  Number,
  String,
  Array,
  JSON,
  encodeURIComponent,
  _nfeIndicePdfMem: null,
  nfeMapaDoCatalogo: () => null,
  nfeMapaIndiceDeChunks: nfe.nfeMapaIndiceDeChunks || function (chunks, baseIdx) {
    const map = {};
    const baseN = Number(baseIdx) || 0;
    (chunks || []).forEach((lista, i) => {
      (lista || []).forEach(p => {
        if (p && p.chave) map[String(p.chave)] = baseN + i;
      });
    });
    return map;
  },
  nfeListaUrlPdf: () => 'https://example.test/lista',
  nfePrefixPdfNuvem: () => 'nfe_pdfs_',
  nfeIdIndicePdf: () => 'nfe_pdfs_indice',
  _nfeRepararIndicePromise: null,
  nfeLerIndicePdfNuvem: async () => sandbox._nfeIndicePdfMem,
  nfeFetchJsonPdf: async (url) => {
    const u = String(url);
    if (u.includes('id=like.nfe_pdfs_') && u.includes('select=id')) {
      return [...store.keys()].filter(k => /^nfe_pdfs_\d+$/.test(k)).map(id => ({ id }));
    }
    const min = u.match(/id=in\.\(([^)]+)\)/);
    if (min) {
      return min[1].split(',').map(id => store.get(id)).filter(Boolean);
    }
    const m = u.match(/id=eq\.([^&]+)/);
    if (m) {
      const id = decodeURIComponent(m[1]);
      const row = store.get(id);
      return row ? [row] : [];
    }
    return [];
  },
  nfeGravarIndicePdf: async (map, ate, cobre) => {
    const c = Number.isFinite(Number(cobre)) ? Number(cobre) : 0;
    sandbox._nfeIndicePdfMem = { ate, map, cobre: c };
    store.set('nfe_pdfs_indice', {
      id: 'nfe_pdfs_indice',
      data: { __format: 'nfe_pdfs_indice', ate, cobre: c, chunks: map },
    });
    return true;
  },
};
vm.createContext(sandbox);
for (const name of [
  'nfeListaPdfsDoDado',
  'nfeContagemRealChunksPdf',
  'nfeMapaChavesDosChunks',
  'nfeIndicePdfCompletoParaGravar',
  'nfeRepararIndicePdfSeIncompleto',
]) {
  vm.runInContext(extract(name), sandbox);
  sandbox[name] = vm.runInContext(name, sandbox);
}

const total = await sandbox.nfeContagemRealChunksPdf();
assert(total === 1, 'há 1 bloco legado, veio ' + total);

const mapLegadoRaw = await sandbox.nfeMapaChavesDosChunks(0, 1);
const mapLegado = (mapLegadoRaw && mapLegadoRaw.map) ? mapLegadoRaw.map : mapLegadoRaw;
assert(mapLegado[chaveA] === 0, 'bloco 0 mapeia A');

const chunksB = [[{ chave: chaveB, b64: 'JVBERi0y', nome: 'b.pdf' }]];
const planoMerge = await sandbox.nfeIndicePdfCompletoParaGravar(1, chunksB, 2);
const mapMerge = planoMerge.map || planoMerge;
assert(mapMerge[chaveA] === 0, '2.ª carga mantém A no índice, veio ' + JSON.stringify(planoMerge));
assert(mapMerge[chaveB] === 1, '2.ª carga acrescenta B no índice');
assert(planoMerge.cobre === 2, 'acréscimo marca cobre=totalChunks');

sandbox._nfeIndicePdfMem = { ate: 0, map: { [chaveB]: 1 }, cobre: 0 };
const reparado = await sandbox.nfeRepararIndicePdfSeIncompleto();
assert(reparado && reparado.cobre === 1, 'repara cobre incompleto, veio ' + JSON.stringify(reparado));
assert(reparado.map[chaveA] === 0, 'reparação recupera A a partir dos bytes');
assert(Number(reparado.falhas) === 0, 'sem falhas de leitura, falhas=' + reparado.falhas);

const origFetch = sandbox.nfeFetchJsonPdf;
sandbox.nfeFetchJsonPdf = async (url) => {
  if (String(url).includes('id=eq.nfe_pdfs_1')) throw Object.assign(new Error('timeout'), { status: 408 });
  return origFetch(url);
};
const scanFalha = await sandbox.nfeMapaChavesDosChunks(0, 3);
assert(scanFalha.falhas >= 1, 'bloco 1 a falhar conta falhas, veio ' + JSON.stringify(scanFalha));
assert(scanFalha.cobre === 1, 'cobre pára no primeiro buraco, veio ' + scanFalha.cobre);
assert(scanFalha.map[chaveA] === 0, 'bloco 0 continua no mapa');

sandbox._nfeIndicePdfMem = { ate: 2, map: {}, cobre: 0 };
sandbox.nfeFetchJsonPdf = async (url) => {
  const u = String(url);
  if (u.includes('id=like.')) return [{ id: 'nfe_pdfs_0' }, { id: 'nfe_pdfs_1' }, { id: 'nfe_pdfs_2' }];
  if (u.includes('id=eq.nfe_pdfs_1')) throw Object.assign(new Error('timeout'), { status: 408 });
  return origFetch(url);
};
const reparoFalha = await sandbox.nfeRepararIndicePdfSeIncompleto({ force: true });
assert(reparoFalha && Number(reparoFalha.falhas) >= 1, 'reparação reporta falhas, veio ' + JSON.stringify(reparoFalha));
assert(reparoFalha.cobre < 3, 'reparação com falhas NÃO marca cobre=total, veio ' + reparoFalha.cobre);

console.log('ok nfe-pdf-merge');
