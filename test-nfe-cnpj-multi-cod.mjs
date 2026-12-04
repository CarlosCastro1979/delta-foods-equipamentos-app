/**
 * CNPJ em mais do que um código: desambiguar pelo código SAP
 * (hint do XML ou vendas do dia com o mesmo valor).
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const nfe = require('./nfe-emitidas.js');

function canal(np) {
  const n = parseInt(np, 10);
  if (n === 99520020 || n === 99520003) return 'distribuidores';
  if (n === 99520004) return 'varejo';
  if (n === 99520008 || n === 99520001) return 'ecommerce';
  return '';
}

const CNPJ_BEER = '13140521000439';
const listaBeer = [
  { cod: '453756', cnpj: CNPJ_BEER, npess: '99520004', vendedor: 'DIOGO OLIVEIRA' },
  { cod: '455724', cnpj: CNPJ_BEER, npess: '99520004', vendedor: 'DIOGO OLIVEIRA' },
  { cod: '458532', cnpj: CNPJ_BEER, npess: '99520020', vendedor: 'EDUARDO MADEIRA' },
];
const idx = nfe.nfeIndexClientes(listaBeer);

const multi = nfe.nfeCruzarNota({
  chave: 'BB1',
  numero: '103585',
  destDoc: CNPJ_BEER,
  cliente: 'BEER BEV COM.IMP.E DIST.ALIMENTOS,',
  valor: 26510,
  data: '2026-12-01T10:00:00-03:00',
}, idx, canal);
assert.equal(multi.status, 'cnpj_multiplos', 'sem código continua MULTI');
assert.ok(!multi.vendedor, 'MULTI sem vendedor');

const porHint = nfe.nfeCruzarNota({
  chave: 'BB2',
  numero: '103585',
  destDoc: CNPJ_BEER,
  cliente: 'BEER BEV COM.IMP.E DIST.ALIMENTOS,',
  valor: 26510,
  data: '2026-12-01T10:00:00-03:00',
  codHint: '458532',
}, idx, canal);
assert.equal(porHint.status, 'unico', 'codHint 458532 atribui');
assert.equal(porHint.cod, '458532');
assert.equal(porHint.npess, '99520020');
assert.equal(nfe.nfeNormNome(porHint.vendedor), 'EDUARDO MADEIRA');
assert.equal(porHint.canalId, 'distribuidores');

const porOpts = nfe.nfeCruzarNota({
  chave: 'BB3',
  numero: '103580',
  destDoc: CNPJ_BEER,
  cliente: 'BEER BEV COM.IMP.E DIST.ALIMENTOS,',
  valor: 3098.83,
  data: '2026-12-01',
}, idx, canal, null, { codPreferido: '458532' });
assert.equal(porOpts.status, 'unico');
assert.equal(porOpts.cod, '458532');
assert.equal(porOpts.npess, '99520020');

const vendas = [
  { cod: '453756', data: '2026-12-01', valor: 1000 },
  { cod: '458532', data: '2026-12-01', valor: 26510 },
  { cod: '455724', data: '2026-12-01', valor: 500 },
];
const porVenda = nfe.nfeCruzarNota({
  chave: 'BB4',
  numero: '103585',
  destDoc: CNPJ_BEER,
  cliente: 'BEER BEV COM.IMP.E DIST.ALIMENTOS,',
  valor: 26510,
  data: '2026-12-01T12:00:00-03:00',
}, idx, canal, null, { vendasLinhas: vendas });
assert.equal(porVenda.status, 'unico', 'venda do dia com o mesmo valor → 458532');
assert.equal(porVenda.cod, '458532');
assert.equal(porVenda.npess, '99520020');

const soUmNoDia = nfe.nfeCruzarNota({
  chave: 'BB5',
  numero: '103580',
  destDoc: CNPJ_BEER,
  cliente: 'BEER BEV',
  valor: 3098.83,
  data: '2026-12-01',
}, idx, canal, null, {
  vendasLinhas: [
    { cod: '458532', data: '2026-12-01', valor: 50 },
  ],
});
assert.equal(soUmNoDia.status, 'unico', 'só um candidato com movimento no dia');
assert.equal(soUmNoDia.cod, '458532');

const chave44 = '35261214830817000165500200010358512345678901';
assert.equal(chave44.length, 44);
const xml = `<?xml version="1.0"?>
<NFe><infNFe Id="NFe${chave44}">
<ide><nNF>103585</nNF><serie>2</serie><dhEmi>2026-12-01T10:00:00-03:00</dhEmi></ide>
<emit><CNPJ>14830817000100</CNPJ></emit>
<dest><CNPJ>13140521000439</CNPJ><xNome>BEER BEV COM.IMP.E DIST.ALIMENTOS,</xNome></dest>
<total><ICMSTot><vNF>26510.00</vNF></ICMSTot></total>
<infAdic><infCpl>Codigo do Cliente: 458532 Pedido XYZ</infCpl></infAdic>
</infNFe></NFe>`;
const parsed = nfe.nfeParseXml(xml, 'nfe.xml');
assert.ok(parsed, 'parse XML');
assert.equal(parsed.codHint, '458532', 'extrai código do cliente do infCpl');
const doXml = nfe.nfeCruzarNota(parsed, idx, canal);
assert.equal(doXml.status, 'unico');
assert.equal(doXml.cod, '458532');
assert.equal(doXml.npess, '99520020');

const reap = nfe.nfeReaplicarCnpjMultiplos([
  {
    chave: 'OLD',
    status: 'cnpj_multiplos',
    destDoc: CNPJ_BEER,
    cliente: 'BEER BEV',
    valor: 26510,
    data: '2026-12-01',
    codigos: ['453756', '455724', '458532'],
    vendedor: '',
    canalId: '',
  },
], idx, canal, null, { vendasLinhas: vendas });
assert.equal(reap.alteradas, 1);
assert.equal(reap.notas[0].status, 'unico');
assert.equal(reap.notas[0].cod, '458532');
assert.equal(reap.notas[0].npess, '99520020');

/* Sem preferência e com vários candidatos no dia → continua MULTI */
const ambig = nfe.nfeCruzarNota({
  chave: 'BB6',
  numero: '9',
  destDoc: CNPJ_BEER,
  cliente: 'BEER BEV',
  valor: 999,
  data: '2026-12-01',
}, idx, canal, null, {
  vendasLinhas: [
    { cod: '453756', data: '2026-12-01', valor: 100 },
    { cod: '458532', data: '2026-12-01', valor: 200 },
  ],
});
assert.equal(ambig.status, 'cnpj_multiplos', 'dois códigos no dia sem match de valor → MULTI');

assert.equal(nfe.nfeNormCodSap('00458532'), '458532');
assert.equal(nfe.nfeDiaDeData('2026-12-01T10:00:00-03:00'), '2026-12-01');
assert.equal(nfe.nfeDiaDeData('01/12/2026'), '2026-12-01');

console.log('ok: test-nfe-cnpj-multi-cod');
