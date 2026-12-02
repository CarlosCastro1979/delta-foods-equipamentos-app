/**
 * Portal RC — login privado, só vendas/NF dos clientes do mapa, masters veem todos.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const CACHE = 'v2026-12-02-portal-rc';

const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');

assert.ok(html.includes(CACHE), 'index cache bump portal-rc');
assert.ok(sw.includes(CACHE), 'sw cache bump portal-rc');
assert.ok(html.includes('portal-rc.js?v=' + CACHE) || html.includes('portal-rc.js?v=2026-12-02-portal-rc'), 'script portal-rc');
assert.ok(html.includes('optgroup label="RC"') || html.includes('label="RC"'), 'login tem grupo RC');
assert.ok(html.includes('id="home-portal-rc-card"'), 'cartão Portal RC na home');
assert.ok(html.includes('id="panel-portal-rc"'), 'painel Portal RC');
assert.ok(html.includes('abrirPortalRcHome'), 'entrada Portal RC');
assert.ok(html.includes('portalRcShowSub'), '2 menus vendas/NF');
assert.ok(/view-portal-rc/.test(html), 'view portal-rc');

const portal = require('./portal-rc.js');
assert.equal(portal.isRcUser('Jocinei Neves'), true);
assert.equal(portal.isRcUser('Álvaro Mesquita'), true);
assert.equal(portal.isRcUser('Carlos Castro'), false);
assert.equal(portal.rcLoginCanonico('jocinei neves'), 'Jocinei Neves');

const mapa = {
  rcs: [
    {
      nome: 'JOCINEI NEVES',
      clientes: [
        { cod: '123', nome: 'Cliente A' },
        { cod: '00456', nome: 'Cliente B' },
      ],
    },
    {
      nome: 'RICARDO MIRANDA',
      clientes: [{ cod: '999', nome: 'Outro' }],
    },
  ],
};

const cods = portal.codigosClientesDoRc(mapa, 'Jocinei Neves');
assert.equal(cods['123'], 1);
assert.equal(cods['456'], 1);
assert.ok(!cods['999'], 'não mistura clientes de outro RC');

const notas = [
  { chave: '1', cod: '123', cliente: 'A', valor: 10 },
  { chave: '2', codigos: ['00456'], cliente: 'B', valor: 20 },
  { chave: '3', cod: '999', cliente: 'X', valor: 30 },
];
const filtradas = portal.filtrarNotasDoRc(notas, cods);
assert.equal(filtradas.length, 2);
assert.deepEqual(filtradas.map(n => n.chave), ['1', '2']);

assert.equal(portal.podeAcederPortalRc('Jocinei Neves', () => false), true);
assert.equal(portal.podeAcederPortalRc('Marcio Gorga', () => false), false);
assert.equal(portal.podeAcederPortalRc('Marcio Gorga', () => true), true);
assert.equal(portal.podeVerRc('Jocinei Neves', 'Ricardo Miranda', () => false), false);
assert.equal(portal.podeVerRc('Jocinei Neves', 'Jocinei Neves', () => false), true);
assert.equal(portal.podeVerRc('Carlos Castro', 'Ricardo Miranda', () => true), true);

const ctx = {
  console,
  normalizarMapaComissaoRc(raw) {
    return raw;
  },
  nomesRcIguais(a, b) {
    return String(a || '').toUpperCase() === String(b || '').toUpperCase();
  },
  normCodRc(cod) {
    const s = String(cod == null ? '' : cod).trim();
    return s.replace(/^0+/, '') || s;
  },
  calcularComissaoRc(mapaIn, mes) {
    const clientes = (mapaIn.rcs[0].clientes || []).map(c => ({
      cod: c.cod,
      nome: c.nome,
      faturacao: c.cod === '123' ? 100 : 0,
      comissao: c.cod === '123' ? 4 : 0,
      tem: c.cod === '123',
    }));
    return {
      linhas: [{
        nome: 'JOCINEI NEVES',
        nClientes: clientes.length,
        faturacao: 100,
        comissao: 4,
        clientes,
      }],
    };
  },
};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'portal-rc.js'), 'utf8'), ctx);
const linhas = ctx.linhasVendasRcMes(mapa, { clientes: {} }, 'Jocinei Neves');
assert.equal(linhas.faturacao, 100);
assert.equal(linhas.clientes.length, 2);

console.log('test-portal-rc: ok');
