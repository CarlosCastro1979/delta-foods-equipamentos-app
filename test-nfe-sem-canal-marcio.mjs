#!/usr/bin/env node
/**
 * Ab Freitas / Márcio Restauração QB (99530003): nota com vendedor mas sem canalId
 * passa a Ecommerce (menu do Marcio), não fica em «Cliente sem canal».
 */
import fs from 'fs';
import vm from 'vm';
import assert from 'assert';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import path from 'path';

const root = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const nfe = require('./nfe-emitidas.js');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

function extractFn(src, name) {
  const start = src.indexOf(`function ${name}(`);
  if (start < 0) throw new Error('Função em falta: ' + name);
  const paren = src.indexOf('(', start);
  let depth = 0;
  let bodyBrace = -1;
  for (let i = paren; i < src.length; i++) {
    if (src[i] === '(') depth++;
    else if (src[i] === ')') {
      depth--;
      if (depth === 0) { bodyBrace = src.indexOf('{', i); break; }
    }
  }
  depth = 0;
  for (let i = bodyBrace; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') {
      depth--;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  throw new Error('Chaveta: ' + name);
}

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

const ctx = {
  CANAIS_APP: {
    ecommerce: {
      id: 'ecommerce',
      nome: 'Ecommerce',
      vendedores: ['Marcio Gorga'],
      vendedorCods: [99520001, 99520009, 99520008, 99520011, 99520012, 99520005, 99530003],
    },
    horeca: {
      id: 'horeca',
      nome: 'Horeca',
      vendedores: ['Hélcio Grégio'],
      vendedorCods: [99520002],
    },
  },
  NFE_TRANSF_CANAL_NOME: 'Transferências internas',
  _canalPorNpess: null,
  console,
};
vm.createContext(ctx);
for (const name of [
  'getCanalIdPorVendedorCod',
  'getCanalIdPorVendedorNome',
  'nfeCanalDeNpess',
  'nfeNpessDeTexto',
  'nfeComCanal',
  'nfeReaplicarCanalEmFalta',
]) {
  // getCanal* vivem mais acima no index — copiar a lógica mínima se extract falhar
  try {
    vm.runInContext(extractFn(html, name), ctx);
  } catch (e) {
    if (name === 'getCanalIdPorVendedorCod' || name === 'getCanalIdPorVendedorNome') {
      // extract from earlier in file — same extractFn
      throw e;
    }
    throw e;
  }
}

// normNomeUtilizador used by getCanalIdPorVendedorNome
if (typeof ctx.normNomeUtilizador !== 'function') {
  vm.runInContext(`
    function normNomeUtilizador(s) {
      return String(s || '').normalize('NFD').replace(/[\\u0300-\\u036f]/g, '')
        .toUpperCase().replace(/\\s+/g, ' ').trim();
    }
  `, ctx);
  // re-run getCanalIdPorVendedorNome with norm available — already defined, OK if it closes over global
}

check('99530003 → canal ecommerce', () => {
  assert.equal(ctx.getCanalIdPorVendedorCod(99530003), 'ecommerce');
  assert.equal(ctx.nfeCanalDeNpess(99530003), 'ecommerce');
});

check('Ab Freitas com npess Restauração QB ganha canal', () => {
  const out = ctx.nfeComCanal({
    status: 'unico',
    cliente: 'AB FREITAS FOOD SERVICE LTDA',
    vendedor: 'MARCIO GORGA',
    npess: '99530003',
    canalId: '',
    valor: 71412.79,
    numero: '226',
    serie: '1',
  });
  assert.equal(out.canalId, 'ecommerce');
  assert.equal(out.canalNome, 'Ecommerce');
});

check('só nome Márcio (sem npess) → Ecommerce', () => {
  const out = ctx.nfeComCanal({
    status: 'unico',
    vendedor: 'Marcio Gorga',
    canalId: '',
  });
  assert.equal(out.canalId, 'ecommerce');
});

check('vendedor «99530003 - Cafetaria Marcio» → Ecommerce + npess', () => {
  const out = ctx.nfeComCanal({
    status: 'unico',
    vendedor: '99530003 - Cafetaria Marcio',
    canalId: '',
  });
  assert.equal(out.canalId, 'ecommerce');
  assert.equal(String(out.npess), '99530003');
});

check('reaplicar preenche canal em falta e não mexe em MULTI', () => {
  const reap = ctx.nfeReaplicarCanalEmFalta([
    {
      chave: 'AF1', status: 'unico', vendedor: 'MARCIO GORGA', npess: '99530003',
      canalId: '', cliente: 'AB FREITAS FOOD SERVICE LTDA',
    },
    {
      chave: 'M1', status: 'cnpj_multiplos', vendedor: '', canalId: '',
      cliente: 'BEER BEV',
    },
  ]);
  assert.equal(reap.alteradas, 1);
  assert.equal(reap.notas[0].canalId, 'ecommerce');
  assert.equal(reap.notas[1].status, 'cnpj_multiplos');
  assert.equal(reap.notas[1].canalId, '');
});

check('bucket deixa de ser sem_canal', () => {
  // nfeBucket from index — extract if present
  vm.runInContext(extractFn(html, 'nfeBucket'), ctx);
  const nota = ctx.nfeComCanal({
    status: 'unico', vendedor: 'MARCIO GORGA', npess: '99530003', canalId: '',
  });
  assert.equal(ctx.nfeBucket(nota), 'canal:ecommerce');
});

check('atribuir lê NPess do texto do vendedor', () => {
  function canal(np) {
    const n = parseInt(np, 10);
    if (n === 99530003) return 'ecommerce';
    return '';
  }
  const a = nfe.nfeAtribuirDestinatario([
    { cod: '1', vendedor: '99530003 - Cafetaria Marcio', npess: '' },
  ], canal);
  assert.equal(a.status, 'unico');
  assert.equal(a.canalId, 'ecommerce');
  assert.equal(a.npess, '99530003');
});

check('cache-bust actual', () => {
  assert.ok(/nfe-emitidas\.js\?v=[^"]+/.test(html), 'nfe-emitidas tem cache-bust');
  assert.ok(/v2026-12-\d{2}-/.test(html), 'dfb-build / SW version actual');
});

if (process.exitCode) process.exit(process.exitCode);
console.log('nfe sem-canal marcio: testes ok');
