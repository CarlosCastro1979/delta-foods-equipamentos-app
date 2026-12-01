#!/usr/bin/env node
/**
 * Carga de vendas: só lê e corrige o mês corrente e o mês anterior (data local).
 * Nesses dois meses o ficheiro manda. Meses anteriores ficam como estão
 * e não passam a pendentes por não serem relidos.
 */
import fs from 'fs';
import vm from 'vm';
import assert from 'assert';
import { fileURLToPath } from 'url';
import path from 'path';

const root = path.dirname(fileURLToPath(import.meta.url));
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

function extractFn(src, name) {
  let start = src.indexOf(`function ${name}(`);
  if (start < 0) throw new Error('Função em falta: ' + name);
  if (src.slice(Math.max(0, start - 6), start) === 'async ') start -= 6;
  const paren = src.indexOf('(', start);
  let depth = 0;
  let bodyBrace = -1;
  for (let i = paren; i < src.length; i++) {
    const ch = src[i];
    if (ch === '(') depth++;
    else if (ch === ')') {
      depth--;
      if (depth === 0) {
        bodyBrace = src.indexOf('{', i);
        break;
      }
    }
  }
  if (bodyBrace < 0) throw new Error('Corpo em falta: ' + name);
  depth = 0;
  for (let i = bodyBrace; i < src.length; i++) {
    const ch = src[i];
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  throw new Error('Chaveta não fechou: ' + name);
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

const HOJE = '2026-09-30'; // último dia útil de Set/2026 (quarta)

const ctx = {
  console,
  Date,
  Math,
  Number,
  String,
  Object,
  Array,
  Set,
  Map,
  parseInt,
  isNaN,
  window: {},
  HEADERS: { apikey: 'test' },
  SUPA_VENDAS: 'https://example.test/vendas',
  fetchUrls: [],
  fetch: async (url) => {
    ctx.fetchUrls.push(String(url));
    return { ok: true, status: 200, json: async () => [] };
  },
};
ctx.VENDAS_COBERTURA_REGRA_DESDE = '2026-07';
vm.createContext(ctx);

const fns = [
  'isVendasMesRegraNova',
  'vendasHojeISO',
  'vendasISODateOnly',
  'ultimoDiaUtilMes',
  'statusVendasCoberturaMes',
  'isVendasMesFechado',
  'vendasYmFromISO',
  'vendasYmAnterior',
  'mesesJanelaCargaVendas',
  'vendaDataNaJanelaCarga',
  'mesQuadroTemFatur',
  'mesClienteTemFaturGuardado',
  'mesVendasJaTemValor',
  'mesAntigoEmFaltaPodeCarregar',
  'vendaDataCaiEmMesFechado',
  'vendaDataEntraNaCarga',
  'mesesFechadosFromCobertura',
  'filtrarLinhasVendasMesesAbertos',
  'vendasCoberturaObjToMap',
  'aggregateVendasPorMes',
  'maxDataVendaISO',
  'ultimaDataGravadaNoMes',
  'fixarUltimaDataCoberturaJanela',
  'tipoCabecalhoDataVenda',
  'indiceColunaDataVenda',
  'dataVendaDaLinha',
  'alargarIntervaloFolhaExcel',
  'mergeCoberturaVendasMesesAbertos',
  'formatDateISOLocal',
  'parseDateSC',
  'normalizeVendaCod',
  'vendaDedupKey',
  'getVendasDedupKeySet',
  'parseValorVendaSap',
  'npessDeCelulaExcel',
  'npessVendaIgnorado',
  'codClienteVendaIgnorado',
  'codClienteLojasOnlineBr',
  'codClienteLojasOnlineAmazon',
  'codClienteDistRetalho',
  'arredondarRsPerdas',
  'ymLinhaPerdas',
  'vendasISODateOnly',
  'agregarFaturClienteMes',
  'agregarFaturClientePorDia',
  'misturarClientesDia',
  'vendasClienteVazio',
  'mesesJanelaCargaVendas',
  'mesAntigoEmFaltaPodeCarregar',
  'mesVendasJaTemValor',
  'mesQuadroTemFatur',
  'mesClienteTemFaturGuardado',
  'substituirClientesMesesJanela',
];
for (const name of fns) {
  vm.runInContext(extractFn(html, name), ctx);
}

function linha(data, cod, tipo = 'OUTRO') {
  return { cod, data, tipo, qty: 1, peso: 1 };
}

function coberturaInicial() {
  return new Map([
    ['2020-01', { linhas: 6400, clientes: 678, ultima_data: '2020-01-31' }],
    ['2026-06', { linhas: 2100, clientes: 140, ultima_data: '2026-06-30' }],
    ['2026-07', { linhas: 1700, clientes: 120, ultima_data: '2026-07-31' }],
    ['2026-08', { linhas: 501, clientes: 80, ultima_data: '2026-08-31' }],
    ['2026-09', { linhas: 458, clientes: 70, ultima_data: '2026-09-29' }],
  ]);
}

function snap(map, ym) {
  const info = map.get(ym);
  return { linhas: info.linhas, clientes: info.clientes, ultima_data: info.ultima_data };
}

check('regra antiga: Jun/2026 com dados está fechado; sem linhas está em falta', () => {
  assert.equal(ctx.statusVendasCoberturaMes('2026-06', { linhas: 2100, ultima_data: '2026-06-15' }), 'ok');
  assert.equal(ctx.statusVendasCoberturaMes('2019-09', { linhas: 746, clientes: 100 }), 'ok');
  assert.equal(ctx.statusVendasCoberturaMes('2026-06', { linhas: 0 }), 'falta');
  assert.equal(ctx.isVendasMesFechado('2026-06', { linhas: 2100 }, HOJE), true);
  assert.equal(ctx.isVendasMesFechado('2026-06', { linhas: 0 }, HOJE), false);
});

check('Jul/2026+ no próprio último dia útil continua aberto; no dia seguinte fecha', () => {
  assert.equal(ctx.ultimoDiaUtilMes('2026-07'), '2026-07-31');
  assert.equal(ctx.ultimoDiaUtilMes('2026-08'), '2026-08-31');
  assert.equal(ctx.ultimoDiaUtilMes('2026-09'), '2026-09-30');
  assert.equal(ctx.isVendasMesFechado('2026-07', { linhas: 1700, ultima_data: '2026-07-31' }, HOJE), true);
  assert.equal(ctx.isVendasMesFechado('2026-08', { linhas: 501, ultima_data: '2026-08-31' }, HOJE), true);
  // Jul/2026, com hoje em 30/09, é anterior ao mês passado. Com dados não fica pendente.
  assert.equal(ctx.isVendasMesFechado('2026-07', { linhas: 100, ultima_data: '2026-07-20' }, HOJE), true);
  assert.equal(ctx.statusVendasCoberturaMes('2026-08', { linhas: 40, ultima_data: '2026-08-10' }, '2026-10-02'), 'ok');
  assert.equal(ctx.statusVendasCoberturaMes('2026-10', { linhas: 12, ultima_data: '2026-10-01' }, '2026-10-02'), 'pendente');
  assert.equal(ctx.statusVendasCoberturaMes('2026-09', { linhas: 458, ultima_data: '2026-09-29' }, HOJE), 'pendente');
  assert.equal(ctx.isVendasMesFechado('2026-09', { linhas: 458, ultima_data: '2026-09-29' }, HOJE), false);
  assert.equal(ctx.statusVendasCoberturaMes('2026-09', { linhas: 100, ultima_data: '2026-09-10' }, '2026-09-15'), 'pendente');
  // Venda já gravada no dia 30 não fecha Setembro no próprio dia 30.
  assert.equal(ctx.statusVendasCoberturaMes('2026-09', { linhas: 500, ultima_data: '2026-09-30' }, HOJE), 'pendente');
  assert.equal(ctx.isVendasMesFechado('2026-09', { linhas: 500, ultima_data: '2026-09-30' }, HOJE), false);
  // Dia civil seguinte: aí fecha, se a última venda chegou ao último dia útil.
  assert.equal(ctx.statusVendasCoberturaMes('2026-09', { linhas: 586, ultima_data: '2026-09-30' }, '2026-10-01'), 'ok');
  assert.equal(ctx.isVendasMesFechado('2026-09', { linhas: 586, ultima_data: '2026-09-30' }, '2026-10-01'), true);
  assert.equal(ctx.statusVendasCoberturaMes('2026-09', { linhas: 458, ultima_data: '2026-09-29' }, '2026-10-01'), 'pendente');
});

check('2.ª carga no dia 30 com Setembro fechado no resumo ainda insere linhas novas desse dia', () => {
  const antes = new Map([
    ['2026-06', { linhas: 2100, clientes: 140, ultima_data: '2026-06-30' }],
    ['2026-08', { linhas: 501, clientes: 80, ultima_data: '2026-08-31' }],
    // 1.ª carga do dia 30 já gravou venda em 2026-09-30 (produção antiga dizia «fechado / até 30»)
    ['2026-09', { linhas: 500, clientes: 70, ultima_data: '2026-09-30' }],
  ]);
  const agoAntes = snap(antes, '2026-08');
  const junAntes = snap(antes, '2026-06');
  const setAntes = snap(antes, '2026-09');
  // A regra do último dia útil NÃO fecha Setembro no próprio dia 30.
  assert.equal(ctx.isVendasMesFechado('2026-09', antes.get('2026-09'), HOJE), false);
  const fechadosRegra = ctx.mesesFechadosFromCobertura(antes, HOJE);
  assert.ok(fechadosRegra.has('2026-08'));
  assert.ok(fechadosRegra.has('2026-06'));
  assert.ok(!fechadosRegra.has('2026-09'));
  // O resumo que o Carlos já vê pode continuar a tratar Setembro como fechado.
  const fechados = new Set(fechadosRegra);
  fechados.add('2026-09');

  const ficheiro = [
    linha('2026-08-31', '300'),
    linha('2026-09-15', '400', 'GRÃO'),
    linha('2026-09-29', '500', 'OUTRO'),
    linha('2026-09-30', '500', 'GRÃO'),
    linha('2026-09-30', '501', 'GRÃO'),
    linha('2026-09-30', '502', 'OUTRO'),
  ];
  const filtrado = ctx.filtrarLinhasVendasMesesAbertos(ficheiro, fechados, HOJE);
  assert.equal(filtrado.hoje, HOJE);
  assert.equal(filtrado.ignoradas, 0);
  assert.equal(filtrado.ignoradasOutroDia, 0);
  assert.deepEqual(filtrado.mesesIgnorados, []);
  assert.deepEqual(filtrado.mesesAbertos, ['2026-08', '2026-09']);
  assert.equal(filtrado.lidas, 6);
  assert.ok(filtrado.aceites.some(r => r.data === '2026-09-15'));
  assert.ok(filtrado.aceites.some(r => r.data === '2026-08-31'));

  const existentes = new Set([
    ctx.vendaDedupKey('500', '2026-09-30', 'GRÃO'),
  ]);
  const novas = [];
  let jaExistentes = 0;
  for (const row of filtrado.aceites) {
    const key = ctx.vendaDedupKey(row.cod, row.data, row.tipo);
    if (existentes.has(key)) { jaExistentes++; continue; }
    novas.push(row);
  }
  assert.equal(jaExistentes, 1);
  assert.equal(novas.length, 5);
  assert.ok(novas.some(r => r.cod === '501') && novas.some(r => r.cod === '502'));

  const depois = ctx.mergeCoberturaVendasMesesAbertos(antes, ctx.aggregateVendasPorMes(novas), HOJE);
  assert.equal(depois.get('2026-08').linhas, agoAntes.linhas + 1);
  assert.deepEqual(snap(depois, '2026-06'), junAntes);
  assert.equal(depois.get('2026-09').linhas, setAntes.linhas + 4);
  assert.equal(depois.get('2026-09').ultima_data, '2026-09-30');
  assert.equal(depois.get('2026-09').clientes, 70);
  assert.deepEqual(snap(antes, '2026-08'), agoAntes);
  assert.deepEqual(snap(antes, '2026-09'), setAntes);
});

check('no próprio dia 30 entram Agosto e Setembro inteiros; meses mais antigos ficam de fora', () => {
  const antes = new Map([
    ['2026-08', { linhas: 501, clientes: 80, ultima_data: '2026-08-31' }],
    ['2026-09', { linhas: 500, clientes: 70, ultima_data: '2026-09-30' }],
  ]);
  const fechados = ctx.mesesFechadosFromCobertura(antes, HOJE);
  assert.ok(!fechados.has('2026-09'));
  const filtrado = ctx.filtrarLinhasVendasMesesAbertos([
    linha('2026-09-15', '400'),
    linha('2026-09-29', '401'),
    linha('2026-08-31', '300'),
    linha('2026-09-30', '501', 'GRÃO'),
  ], fechados, HOJE);
  assert.equal(filtrado.lidas, 4);
  assert.ok(filtrado.aceites.some(r => r.data === '2026-09-30' && r.cod === '501'));
  assert.ok(filtrado.aceites.some(r => r.data === '2026-08-31'));
  assert.equal(filtrado.ignoradas, 0);
  assert.equal(filtrado.ignoradasOutroDia, 0);
  assert.deepEqual(filtrado.mesesIgnorados, []);
});

check('no dia 1/10 a carga lê Setembro e Outubro e deixa Agosto como está', () => {
  const antes = new Map([
    ['2026-08', { linhas: 501, clientes: 80, ultima_data: '2026-08-31' }],
    ['2026-09', { linhas: 586, clientes: 70, ultima_data: '2026-09-30' }],
  ]);
  const hoje = '2026-10-01';
  const fechados = ctx.mesesFechadosFromCobertura(antes, hoje);
  assert.ok(fechados.has('2026-08'));
  assert.ok(fechados.has('2026-09'));
  const filtrado = ctx.filtrarLinhasVendasMesesAbertos([
    linha('2026-09-30', '900'),
    linha('2026-09-15', '400'),
    linha('2026-08-31', '300'),
    linha('2026-10-01', '901'),
  ], fechados, hoje);
  assert.equal(filtrado.lidas, 3);
  assert.ok(filtrado.aceites.some(r => r.data === '2026-10-01'));
  assert.ok(filtrado.aceites.some(r => r.data === '2026-09-30'));
  assert.ok(filtrado.aceites.every(r => r.data !== '2026-08-31'));
  const soSetembro = ctx.filtrarLinhasVendasMesesAbertos([
    linha('2026-09-30', '900'),
    linha('2026-08-31', '300'),
  ], fechados, hoje);
  assert.equal(soSetembro.lidas, 1);
  assert.equal(soSetembro.ignoradas, 1);
  assert.equal(soSetembro.aceites[0].data, '2026-09-30');
  const depois = ctx.mergeCoberturaVendasMesesAbertos(
    antes,
    ctx.aggregateVendasPorMes([linha('2026-09-30', '900'), linha('2026-08-31', '300')]),
    hoje
  );
  assert.equal(depois.get('2026-09').linhas, 587);
  assert.equal(depois.get('2026-08').linhas, 501);
});

check('ficheiro misto: só o mês corrente e o anterior entram; o resto fica igual', () => {
  const antes = coberturaInicial();
  const fechadosAntes = {
    jan: snap(antes, '2020-01'),
    jun: snap(antes, '2026-06'),
    jul: snap(antes, '2026-07'),
    ago: snap(antes, '2026-08'),
  };
  const ficheiro = [
    linha('2026-06-15', '100'),
    linha('2026-06-16', '101'),
    linha('2026-06-30', '102'),
    linha('2026-07-31', '200'),
    linha('2026-07-10', '201'),
    linha('2026-08-31', '300'),
    linha('2020-01-15', '400'),
    linha('2020-01-16', '401'),
    linha('2026-09-30', '500'),
    linha('2026-09-30', '501'),
    linha('2026-09-29', '500'),
    linha('2020-03-02', '600'),
    linha('2020-03-03', '601'),
  ];
  const fechados = ctx.mesesFechadosFromCobertura(antes, HOJE);
  assert.ok(fechados.has('2026-06') && fechados.has('2026-07') && fechados.has('2026-08') && fechados.has('2020-01'));
  assert.ok(!fechados.has('2026-09'));
  assert.ok(!fechados.has('2020-03'));

  const filtrado = ctx.filtrarLinhasVendasMesesAbertos(ficheiro, fechados, HOJE);
  assert.equal(filtrado.ignoradas, 9);
  assert.equal(filtrado.ignoradasOutroDia, 0);
  assert.equal(filtrado.lidas, 4);
  assert.deepEqual(filtrado.mesesIgnorados, ['2020-01', '2020-03', '2026-06', '2026-07']);
  assert.deepEqual(filtrado.mesesAbertos, ['2026-08', '2026-09']);
  assert.ok(filtrado.aceites.every(r => r.data.startsWith('2026-08') || r.data.startsWith('2026-09')));

  const depois = ctx.mergeCoberturaVendasMesesAbertos(antes, ctx.aggregateVendasPorMes(filtrado.aceites), HOJE);
  assert.deepEqual(snap(depois, '2020-01'), fechadosAntes.jan);
  assert.deepEqual(snap(depois, '2026-06'), fechadosAntes.jun);
  assert.deepEqual(snap(depois, '2026-07'), fechadosAntes.jul);
  assert.equal(depois.get('2026-08').linhas, fechadosAntes.ago.linhas + 1);
  assert.equal(depois.get('2026-09').linhas, 458 + 3);
  assert.equal(depois.get('2026-09').ultima_data, '2026-09-30');
  assert.equal(depois.get('2026-09').clientes, 70);
  assert.equal(depois.has('2020-03'), false);
  assert.deepEqual(snap(antes, '2026-06'), fechadosAntes.jun);
});

check('agregado de mês fechado não substitui o resumo guardado', () => {
  const antes = coberturaInicial();
  const ataque = ctx.aggregateVendasPorMes([
    linha('2026-06-01', '1'),
    linha('2026-06-02', '2'),
    linha('2026-08-31', '3'),
  ]);
  const depois = ctx.mergeCoberturaVendasMesesAbertos(antes, ataque, HOJE);
  assert.equal(depois.get('2026-06').linhas, 2100);
  assert.equal(depois.get('2026-08').linhas, 502);
  assert.equal(depois.get('2026-09').linhas, 458);
});

check('sem resumo nenhum mês está fechado (primeira carga)', () => {
  const set = ctx.mesesFechadosFromCobertura(null, HOJE);
  assert.equal(set.size, 0);
  const filtrado = ctx.filtrarLinhasVendasMesesAbertos([
    linha('2020-01-01', '1'),
    linha('2026-09-30', '2'),
  ], set, HOJE);
  assert.equal(filtrado.lidas, 1);
  assert.equal(filtrado.ignoradas, 1);
  assert.equal(filtrado.ignoradasOutroDia, 0);
  assert.equal(filtrado.aceites[0].data, HOJE);
});

check('dia que não é hoje não reabre mês em falta nem mês com dados', () => {
  const map = new Map([
    ['2024-05', { linhas: 0, clientes: 0, ultima_data: null }],
    ['2024-06', { linhas: 3800, clientes: 400, ultima_data: '2024-06-28' }],
  ]);
  const fechados = ctx.mesesFechadosFromCobertura(map, HOJE);
  assert.ok(!fechados.has('2024-05'));
  assert.ok(fechados.has('2024-06'));
  const filtrado = ctx.filtrarLinhasVendasMesesAbertos([
    linha('2024-05-02', '9'),
    linha('2024-06-02', '8'),
    linha('2026-09-30', '7'),
  ], fechados, HOJE);
  assert.equal(filtrado.lidas, 1);
  assert.equal(filtrado.ignoradas, 2);
  assert.equal(filtrado.ignoradasOutroDia, 0);
  assert.equal(filtrado.aceites[0].data, HOJE);
});

check('processVendasFile não relê a base, não apaga meses antigos, não recalcula 500k', () => {
  const proc = extractFn(html, 'processVendasFile');
  const skipAt = proc.indexOf('vendaDataNaJanelaCarga');
  const pushAt = proc.indexOf('linhasJanela.push');
  const pesoAt = proc.indexOf('row[iPeso]');
  assert.ok(skipAt > 0 && pushAt > skipAt, 'salto fora da janela antes de gravar o modelo');
  assert.ok(pesoAt > skipAt, 'peso/tipo só depois de saltar meses fora da janela');
  assert.ok(proc.includes('mesesJanelaCargaVendas(hoje)'));
  assert.ok(proc.includes('vendaDataNaJanelaCarga'));
  assert.ok(proc.includes('vendasHojeISO()'));
  assert.ok(proc.includes('mergeCoberturaVendasMesesAbertos(baseMap, agregadoNovos, hoje, cargaCtx)'));
  assert.ok(proc.includes('meses: mesesDedup'));
  assert.ok(proc.includes('dias: diasDedup'));
  assert.ok(!proc.includes('meses: mesesAbertosArr'));
  assert.ok(!proc.includes('dia: diaAlvo'));
  const entraAt = proc.indexOf('vendaDataNaJanelaCarga');
  assert.ok(entraAt > 0 && entraAt < pesoAt, 'a janela é decidida antes de gravar o modelo');
  assert.ok(proc.indexOf('substituirValorMesesJanelaNoQuadro(linhasJanela, hoje, cargaCtx)') < proc.indexOf('getVendasDedupKeySet'));
  const hojeFn = extractFn(html, 'vendasHojeISO');
  assert.ok(hojeFn.includes('getFullYear') && hojeFn.includes('getDate'));
  assert.ok(!hojeFn.includes('toISOString'));
  assert.ok(!proc.includes('scSyncHistoricoFromVendas'));
  assert.ok(!proc.includes('loadVendasCobertura(true)'));
  assert.ok(!proc.includes('getVendas('));
  assert.ok(!proc.includes('fetchVendasCoberturaRows'));
  assert.ok(!proc.includes('invalidateVendasCoberturaCache'));
  assert.ok(!proc.includes("method: 'DELETE'"));
  assert.ok(!proc.includes('clearVendas('));
  const clears = proc.split('clearContratosCache()').length - 1;
  assert.equal(clears, 1);
  const dedup = extractFn(html, 'getVendasDedupKeySet');
  assert.ok(dedup.indexOf('data=lt.') > 0);
  assert.ok(dedup.indexOf('if (mesesSet)') < dedup.indexOf('data=lte.'));
});

check('mês fora da janela com Fatur. gravado não fica em falta; mês vazio antigo pode entrar; a carga não apaga os outros', () => {
  const hoje = '2026-10-14';
  assert.equal(ctx.statusVendasCoberturaMes('2026-08', { linhas: 0, temFatur: true }, hoje), 'ok');
  assert.equal(ctx.statusVendasCoberturaMes('2026-08', { linhas: 0 }, hoje), 'falta');
  assert.equal(ctx.statusVendasCoberturaMes('2026-08', { linhas: 618, ultima_data: '2026-08-31' }, hoje), 'ok');
  assert.equal(ctx.statusVendasCoberturaMes('2026-07', { linhas: 1422, ultima_data: '2026-07-17' }, hoje), 'ok');

  const antes = coberturaInicial();
  const agoAntes = snap(antes, '2026-08');
  const junAntes = snap(antes, '2026-06');
  const julAntes = snap(antes, '2026-07');
  const fontes = {
    fontesLidas: true,
    cobertura: antes,
    quadro: {
      meses: {
        '2026-08': { celulas: { a: { valor: 2533844.39, linhas: 2583, linhasComValor: 2583 } } },
      },
    },
    cliente: { meses: { '2026-08': { clientes: { '1\t1': { cod: '1', valor: 10 } } } } },
  };
  assert.equal(ctx.mesVendasJaTemValor('2026-08', fontes), true);
  assert.equal(ctx.mesAntigoEmFaltaPodeCarregar('2026-08', fontes), false);
  assert.equal(ctx.mesAntigoEmFaltaPodeCarregar('2026-05', fontes), true);
  assert.equal(ctx.mesAntigoEmFaltaPodeCarregar('2024-03', fontes), false);
  assert.equal(ctx.vendaDataNaJanelaCarga('2026-08-15', hoje, fontes), false);
  assert.equal(ctx.vendaDataNaJanelaCarga('2026-05-10', hoje, fontes), true);
  assert.equal(ctx.vendaDataNaJanelaCarga('2026-09-30', hoje, fontes), true);
  assert.equal(ctx.vendaDataNaJanelaCarga('2026-10-13', hoje, fontes), true);
  assert.equal(ctx.vendaDataNaJanelaCarga('2026-05-10', hoje), false);

  const filtrado = ctx.filtrarLinhasVendasMesesAbertos([
    linha('2026-05-10', '1'),
    linha('2026-08-15', '2'),
    linha('2026-06-15', '3'),
    linha('2024-03-02', '4'),
    linha('2026-09-30', '5'),
    linha('2026-10-13', '6'),
  ], new Set(), hoje, fontes);
  assert.deepEqual(filtrado.mesesAbertos, ['2026-05', '2026-09', '2026-10']);
  assert.ok(filtrado.mesesIgnorados.includes('2026-08'));
  assert.ok(filtrado.mesesIgnorados.includes('2026-06'));
  assert.ok(filtrado.mesesIgnorados.includes('2024-03'));

  const depois = ctx.mergeCoberturaVendasMesesAbertos(
    antes,
    ctx.aggregateVendasPorMes(filtrado.aceites.concat([
      linha('2026-08-15', '9'),
      linha('2026-06-15', '8'),
    ])),
    hoje,
    fontes
  );
  assert.deepEqual(snap(depois, '2026-08'), agoAntes);
  assert.deepEqual(snap(depois, '2026-06'), junAntes);
  assert.deepEqual(snap(depois, '2026-07'), julAntes);
  assert.equal(depois.get('2026-09').linhas, 458 + 1);
  assert.equal(depois.get('2026-10').linhas, 1);
  assert.equal(depois.get('2026-05').linhas, 1);
  assert.equal(depois.get('2020-01').linhas, 6400);
  assert.equal(ctx.statusVendasCoberturaMes('2026-05', { linhas: 0 }, hoje), 'falta');
});

check('Fatur. por cliente: dias 20–21 fundem sem apagar 1–19; dia repetido não duplica', () => {
  const hoje = '2026-10-21';
  let store = ctx.vendasClienteVazio();
  for (let d = 1; d <= 19; d++) {
    const dia = '2026-10-' + String(d).padStart(2, '0');
    store = ctx.substituirClientesMesesJanela(store, [
      { cod: '100', data: dia, valor: 1000, npess: 99520010, nome: 'A' },
    ], hoje, null);
  }
  const tot19 = Object.values(store.meses['2026-10'].clientes).reduce((s, c) => s + (+c.valor || 0), 0);
  assert.equal(tot19, 19000);
  store.meses['2026-09'] = { clientes: { '9\t99520010': { cod: '9', npess: 99520010, valor: 500, negativo: 0 } } };
  store = ctx.substituirClientesMesesJanela(store, [
    { cod: '200', data: '2026-10-20', valor: 5000, npess: 99520001, nome: 'B' },
    { cod: '201', data: '2026-10-21', valor: 3000, npess: 99520001, nome: 'C' },
  ], hoje, null);
  const tot = Object.values(store.meses['2026-10'].clientes).reduce((s, c) => s + (+c.valor || 0), 0);
  assert.equal(tot, 27000);
  assert.equal(store.meses['2026-09'].clientes['9\t99520010'].valor, 500, 'mês antigo intacto');
  store = ctx.substituirClientesMesesJanela(store, [
    { cod: '200', data: '2026-10-20', valor: 5500, npess: 99520001, nome: 'B' },
  ], hoje, null);
  const tot2 = Object.values(store.meses['2026-10'].clientes).reduce((s, c) => s + (+c.valor || 0), 0);
  assert.equal(tot2, 27500, 'dia 20 actualizado sem duplicar');
});

check('a data do mês não recua quando o ficheiro acaba antes do dia já gravado', () => {
  const map = new Map([
    ['2026-11', { linhas: 781, clientes: 92, ultima_data: '2026-11-24' }],
    ['2026-10', { linhas: 603, clientes: 37, ultima_data: '2026-10-31' }],
  ]);
  const quadro = {
    meses: {
      '2026-11': {
        ultima_data: '2026-11-27',
        porDia: { '2026-11-24': {}, '2026-11-27': {} },
        celulas: {},
      },
    },
  };
  const linhas = [
    { cod: '1', data: '2026-11-23' },
    { cod: '2', data: '2026-11-24' },
  ];
  ctx.fixarUltimaDataCoberturaJanela(map, linhas, '2026-11-30', new Set(['2026-11']), quadro);
  assert.equal(map.get('2026-11').ultima_data, '2026-11-27');
  assert.equal(map.get('2026-11').linhas, 781);
  assert.equal(map.get('2026-10').ultima_data, '2026-10-31');
  const soFicheiro = new Map([
    ['2026-11', { linhas: 10, clientes: 4, ultima_data: '2026-11-20' }],
  ]);
  ctx.fixarUltimaDataCoberturaJanela(soFicheiro, [
    { cod: '9', data: '2026-11-28' },
  ], '2026-11-30', null, null);
  assert.equal(soFicheiro.get('2026-11').ultima_data, '2026-11-28');
});

check('coluna Data vazia não esconde os dias que estão noutra coluna de data', () => {
  const headers = ['Emissor da ordem', 'Data', 'Data fatura', 'Peso líq.'];
  const rows = [];
  for (let d = 1; d <= 40; d++) {
    const dia = String((d % 28) + 1).padStart(2, '0') + '/11/2026';
    rows.push(['100 CLIENTE', d === 1 ? '01/11/2026' : '', dia, 1]);
  }
  assert.equal(ctx.indiceColunaDataVenda(headers, rows), 2);
  const cheia = rows.map(r => [r[0], r[2], r[2], r[3]]);
  assert.equal(ctx.indiceColunaDataVenda(headers, cheia), 1);
});

check('linha SAP sem data herda o dia anterior e uma linha em branco parte a herança', () => {
  const st = {};
  const a = ctx.dataVendaDaLinha(['100 LOJA', '24/11/2026', 10], 1, st);
  assert.equal(ctx.formatDateISOLocal(a.dt), '2026-11-24');
  assert.equal(a.arrastou, false);
  const b = ctx.dataVendaDaLinha(['101 LOJA', '', 12], 1, st);
  assert.equal(ctx.formatDateISOLocal(b.dt), '2026-11-24');
  assert.equal(b.arrastou, true);
  const c = ctx.dataVendaDaLinha(['', '', ''], 1, st);
  assert.equal(c.dt, null);
  const d = ctx.dataVendaDaLinha(['102 LOJA', '', 8], 1, st);
  assert.equal(d.dt, null);
  const e = ctx.dataVendaDaLinha(['103 LOJA', '27/11/2026', 9], 1, st);
  assert.equal(ctx.formatDateISOLocal(e.dt), '2026-11-27');
});

check('intervalo da folha alarga até à última célula, mesmo com !ref curto', () => {
  function decodeCell(ref) {
    const m = String(ref).match(/^([A-Z]+)(\d+)$/);
    const col = m[1].charCodeAt(0) - 65;
    return { c: col, r: parseInt(m[2], 10) - 1 };
  }
  function decodeRange(ref) {
    const [a, b] = String(ref).split(':');
    return { s: decodeCell(a), e: decodeCell(b || a) };
  }
  function encodeRange(r) {
    const col = (n) => String.fromCharCode(65 + n);
    return col(r.s.c) + (r.s.r + 1) + ':' + col(r.e.c) + (r.e.r + 1);
  }
  ctx.window.XLSX = { utils: { decode_cell: decodeCell, decode_range: decodeRange, encode_range: encodeRange } };
  const ws = { '!ref': 'A1:B2', A1: { v: 'Data' }, B1: { v: 'Valor' }, A40: { v: '30/11/2026' }, C40: { v: 99 } };
  ctx.alargarIntervaloFolhaExcel(ws);
  assert.equal(ws['!ref'], 'A1:C40');
});

check('texto da cobertura diz que a carga só lê o mês corrente e o anterior', () => {
  assert.ok(
    html.includes('A carga só lê o mês corrente e o mês anterior')
    || html.includes('funde só os dias do ficheiro')
    || html.includes('dias do ficheiro')
  );
  assert.ok(html.includes('mês corrente e o mês anterior'));
  assert.ok(!html.includes('só entram linhas do dia local de hoje'));
  assert.ok(!html.includes('desde ~2019'));
  assert.ok(!html.includes('desde 2019'));
  assert.ok(html.includes('v2026-12-01-comissao-ricardo-cencosud'));
  assert.ok(html.includes('dias presentes no ficheiro') || html.includes('dias do ficheiro'));
  assert.ok(!html.includes('v2026-10-21-nfe-contratos-prod'));
  assert.ok(!html.includes('v2026-10-20-nfe-boletos-parcelas'));
  assert.ok(!html.includes('v2026-10-14-volume-formulas'));
  assert.ok(html.includes('Os meses mais antigos ficam como estão'));
  assert.ok(html.includes('Um mês antigo que esteja mesmo em falta pode ser carregado'));
  assert.ok(html.includes('não é apagado nem fica em falta'));
  assert.ok(!html.includes('são relidos nem ficam pendentes'));
  assert.ok(!html.includes('Até Jun/2026 = fechado. De Jul/2026 em diante'));
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  assert.ok(sw.includes('v2026-12-01-comissao-ricardo-cencosud'));
  assert.ok(!sw.includes('v2026-10-21-nfe-contratos-prod'));
  assert.ok(!sw.includes('v2026-10-20-nfe-boletos-parcelas'));
  assert.ok(!sw.includes('v2026-10-14-volume-formulas'));
  assert.ok(!sw.includes('v2026-09-30-vendas-fechado'));
});

const pending = [];
function checkAsync(title, fn) {
  pending.push(Promise.resolve().then(fn).then(
    () => console.log('OK  ' + title),
    (e) => {
      console.error('FAIL ' + title);
      console.error(e && e.stack ? e.stack : e);
      process.exitCode = 1;
    }
  ));
}

checkAsync('dedup no servidor só pede o mês corrente e o anterior', async () => {
  ctx.fetchUrls = [];
  ctx.window._vendasMemCache = null;
  ctx.fetch = async (url) => {
    ctx.fetchUrls.push(String(url));
    const u = String(url);
    if (u.includes('data=gte.2026-09-01') && u.includes('data=lt.2026-10-01')) {
      return { ok: true, status: 200, json: async () => [{ cod: '500', data: '2026-09-30', tipo: 'GRÃO' }] };
    }
    return { ok: true, status: 200, json: async () => [] };
  };
  const out = await ctx.getVendasDedupKeySet({ meses: ['2026-09', '2026-10'] });
  assert.equal(ctx.fetchUrls.length, 2);
  assert.ok(ctx.fetchUrls.some(u => u.includes('data=gte.2026-09-01') && u.includes('data=lt.2026-10-01')));
  assert.ok(ctx.fetchUrls.some(u => u.includes('data=gte.2026-10-01') && u.includes('data=lt.2026-11-01')));
  assert.ok(ctx.fetchUrls.every(u => !u.includes('2019') && !u.includes('2026-08') && !u.includes('data=lte.')));
  assert.equal(out.count, 1);
  assert.ok(out.keys.has('500|2026-09-30|GRÃO'));

  ctx.window._vendasMemCache = [
    { cod: '1', data: '2026-06-30', tipo: 'OUTRO' },
    { cod: '2', data: '2026-09-15', tipo: 'GRÃO' },
    { cod: '3', data: '2026-09-30', tipo: 'OUTRO' },
  ];
  ctx.fetchUrls = [];
  const mem = await ctx.getVendasDedupKeySet({ dia: '2026-09-30' });
  assert.equal(ctx.fetchUrls.length, 0);
  assert.equal(mem.count, 1);
  assert.ok(mem.keys.has('3|2026-09-30|OUTRO'));
  ctx.window._vendasMemCache = null;

  ctx.fetchUrls = [];
  ctx.fetch = async (url) => {
    const u = String(url);
    ctx.fetchUrls.push(u);
    if (!u.includes('data=')) return { ok: false, status: 500, json: async () => ({ message: 'timeout' }) };
    if (u.includes('data=gte.') || u.includes('data=lt.') || u.includes('data=lte.')) {
      return { ok: false, status: 500, json: async () => ({ code: '57014' }) };
    }
    if (u.includes('data=eq.2026-10-14') || u.includes('14.10.2026')) {
      return { ok: true, status: 200, json: async () => [{ cod: '449796', data: '2026-10-14', tipo: 'GRÃO' }] };
    }
    return { ok: true, status: 200, json: async () => [] };
  };

  const porDias = await ctx.getVendasDedupKeySet({
    meses: ['2026-09', '2026-10'],
    dias: ['2026-10-14', '2026-08-31', '2025-12-01'],
  });
  assert.ok(ctx.fetchUrls.length > 0);
  assert.ok(ctx.fetchUrls.every(u => u.includes('data=eq.')), 'só igualdade de dia, sem o histórico');
  assert.ok(ctx.fetchUrls.every(u => !u.includes('order=id')), 'igualdade de dia não ordena pela chave primária');
  assert.ok(ctx.fetchUrls.every(u => !u.includes('2019') && !u.includes('2026-08') && !u.includes('2025-12')));
  assert.ok(ctx.fetchUrls.some(u => u.includes('data=eq.2026-10-14')));
  assert.equal(porDias.count, 1);
  assert.ok(porDias.keys.has('449796|2026-10-14|GRÃO'));

  ctx.fetchUrls = [];
  const porMes = await ctx.getVendasDedupKeySet({ meses: ['2026-10'] });
  assert.ok(ctx.fetchUrls.some(u => u.includes('data=gte.2026-10-01') && u.includes('data=lt.2026-11-01')));
  assert.ok(ctx.fetchUrls.some(u => u.includes('data=eq.2026-10-14')));
  assert.ok(ctx.fetchUrls.every(u => u.includes('data=') && !u.includes('2019') && !u.includes('2026-08')));
  assert.ok(!ctx.fetchUrls.some(u => /2026-09-01/.test(u) && !u.includes('2026-10')));
  assert.ok(porMes.keys.has('449796|2026-10-14|GRÃO'));

  const filtrado = ctx.filtrarLinhasVendasMesesAbertos([
    linha('2026-10-14', '449796', 'GRÃO'),
    linha('2026-09-30', '500', 'GRÃO'),
    linha('2026-08-31', '8', 'OUTRO'),
    linha('2025-06-01', '1', 'OUTRO'),
  ], new Set(), '2026-10-15');
  assert.deepEqual(filtrado.mesesAbertos, ['2026-09', '2026-10']);
  assert.equal(filtrado.aceites.length, 2);
  assert.ok(filtrado.aceites.some(r => r.data === '2026-10-14'));
  assert.equal(filtrado.ignoradas, 2);
  ctx.window._vendasMemCache = null;
});

await Promise.all(pending);

if (process.exitCode) {
  console.error('\nFalhou pelo menos um teste de meses abertos nas vendas.');
  process.exit(process.exitCode);
}
console.log('\nTodos os testes de vendas (só meses abertos) passaram.');
