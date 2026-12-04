/**
 * Dist: Eduardo Madeira tem o mesmo acesso operativo que Massimo Bottello.
 */
import fs from 'fs';
import vm from 'vm';
import assert from 'assert';
import { fileURLToPath } from 'url';
import path from 'path';

const root = path.dirname(fileURLToPath(import.meta.url));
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
      if (depth === 0) {
        bodyBrace = src.indexOf('{', i);
        break;
      }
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

let utilizador = 'Eduardo Madeira';
let canalDist = true;
let canalHoreca = false;
const context = {
  HORECA_VE_TUDO: ['Filipe Neves'],
  getUtilizadorAtual: () => utilizador,
  isAdmin: () => false,
  isCanalHorecaActivo: () => canalHoreca,
  isCanalDistribuidores: () => canalDist,
  podeAcederAreaTecnica: () => false,
  resolveCanalActivoId: () => (canalDist ? 'distribuidores' : (canalHoreca ? 'horeca' : null)),
  getVendedorScope: () => null,
  getVendedoresCanalActivo: () => canalDist ? ['Massimo Bottello', 'Eduardo Madeira'] : [],
  console,
};
vm.createContext(context);
vm.runInContext(extractFn(html, 'normNomeUtilizador'), context);
for (const name of [
  'isDistTeamMember',
  'isSharedDistPair',
  'podeEditarRegisto',
  'podeEditarContratoRegistado',
  'podeEliminarChamadoAT',
  'scopeVendedorDividasCanal',
  'equipaVendedorVendas',
]) {
  vm.runInContext(extractFn(html, name), context);
}

check('helpers Dist equipa reconhecem Massimo e Eduardo (typo Moreira→Madeira)', () => {
  assert.equal(context.isDistTeamMember('Eduardo Madeira'), true);
  assert.equal(context.isDistTeamMember('Eduardo Moreira'), true);
  assert.equal(context.isDistTeamMember('Massimo Bottello'), true);
  assert.equal(context.isDistTeamMember('Paulo Fontes'), false);
  assert.equal(context.isSharedDistPair('Eduardo Madeira', 'Massimo Bottello'), true);
  assert.equal(context.isSharedDistPair('Massimo Bottello', 'Eduardo Madeira'), true);
  assert.equal(context.isSharedDistPair('Eduardo Madeira', 'Paulo Fontes'), false);
  assert.ok(html.includes("'EDUARDO MADEIRA': 'eduardo.madeira@deltafoodsbrasil.com.br'"));
  assert.ok(!html.includes('eduardo.moreira@deltafoodsbrasil.com.br'));
  assert.equal(context.normNomeUtilizador('Eduardo Moreira'), 'EDUARDO MADEIRA');
});

check('Eduardo edita registo e contrato de cliente Massimo', () => {
  utilizador = 'Eduardo Madeira';
  canalDist = true;
  assert.equal(context.podeEditarRegisto('Massimo Bottello'), true);
  assert.equal(context.podeEditarRegisto('MASSIMO BOTTELLO'), true);
  assert.equal(context.podeEditarContratoRegistado('Massimo Bottello'), true);
  assert.equal(context.podeEditarRegisto('Paulo Fontes'), false);
});

check('Massimo edita registo de cliente Eduardo', () => {
  utilizador = 'Massimo Bottello';
  assert.equal(context.podeEditarRegisto('Eduardo Madeira'), true);
  assert.equal(context.podeEditarContratoRegistado('Eduardo Madeira'), true);
});

check('Eduardo elimina chamado AT do Massimo', () => {
  utilizador = 'Eduardo Madeira';
  assert.equal(context.podeEliminarChamadoAT({ vendedor: 'Massimo Bottello' }), true);
  assert.equal(context.podeEliminarChamadoAT({ vendedor: 'Paulo Fontes' }), false);
});

check('dívidas Dist: equipa vê o canal todo (scope null)', () => {
  utilizador = 'Eduardo Madeira';
  canalDist = true;
  assert.equal(context.scopeVendedorDividasCanal(), null);
  utilizador = 'Massimo Bottello';
  assert.equal(context.scopeVendedorDividasCanal(), null);
});

check('filtro vendas: Eduardo expande para Massimo+Eduardo', () => {
  const eq = context.equipaVendedorVendas('Eduardo Madeira');
  assert.ok(eq.includes('MASSIMO BOTTELLO') && eq.includes('EDUARDO MADEIRA'));
  const eqM = context.equipaVendedorVendas('Massimo Bottello');
  assert.ok(eqM.includes('MASSIMO BOTTELLO') && eqM.includes('EDUARDO MADEIRA'));
});

check('Previsão: Eduardo na lista de acesso e consulta', () => {
  assert.ok(html.includes("'Eduardo Madeira'"));
  const bloco = html.slice(html.indexOf('const PREV_VENDAS_ACESSO'), html.indexOf('const PV_MESES'));
  assert.ok(bloco.includes('Eduardo Madeira'));
  assert.ok(html.includes('isDistTeamMember(atual)') && html.includes('pvPodeEditarPrevFechoLinha'));
});

check('Horeca continua own-only (Paulo não edita Daniela)', () => {
  utilizador = 'Paulo Fontes';
  canalDist = false;
  canalHoreca = true;
  assert.equal(context.podeEditarRegisto('Daniela Santos'), false);
  assert.equal(context.podeEditarRegisto('Paulo Fontes'), true);
});

if (!process.exitCode) console.log('\nTodos os testes Dist Eduardo↔Massimo passaram.');
