#!/usr/bin/env node
/**
 * Prémios Equipa: mensal ≥100%, comissão 2,3% acima 55k,
 * recuperação trim (3) + semestre (6) + anual (12).
 */
import fs from 'fs';
import path from 'path';
import assert from 'assert';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';

const root = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const pe = require(path.join(root, 'premios-equipa.js'));
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');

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

check('UI: separador Prémios Equipa ao lado de Comissão de RC', () => {
  assert.ok(html.includes("showAreaFinanceira('premios-equipa')"));
  assert.ok(html.includes('id="af-sec-premios-equipa"'));
  assert.ok(html.includes('id="af-tab-pe"'));
  assert.ok(html.includes('premios-equipa.js'));
  const iRc = html.indexOf("showAreaFinanceira('comissao-rc')");
  const iPe = html.indexOf("showAreaFinanceira('premios-equipa')");
  assert.ok(iRc > 0 && iPe > iRc, 'tab Prémios depois de Comissão RC');
  assert.ok(html.includes("'premios-equipa': 'af-sec-premios-equipa'"));
  assert.ok(html.includes('renderPremiosEquipa'));
});

check('pacotes 2026: valores mensais/trim e comissão só Hélcio/Daniela', () => {
  const by = Object.fromEntries(pe.PREMIOS_EQUIPA_PESSOAS.map(p => [p.id, p]));
  assert.equal(by.marcio.mensal, 500);
  assert.equal(by.marcio.trim, 1000);
  assert.equal(by.massimo.mensal, 3000);
  assert.equal(by.eduardo.mensal, 3000);
  assert.equal(by.diogo.mensal, 3000);
  assert.equal(by.filipe.mensal, 3000);
  assert.equal(by.filipe.scope, 'filipe_equipa');
  assert.equal(by.helcio.mensal, 1300);
  assert.equal(by.helcio.trim, 1600);
  assert.equal(by.helcio.comissao, true);
  assert.equal(by.daniela.mensal, 1300);
  assert.equal(by.daniela.trim, 1600);
  assert.equal(by.daniela.comissao, true);
  assert.equal(by.paulo.mensal, 1650);
  assert.equal(by.paulo.trim, 2050);
  assert.equal(by.paulo.comissao, false);
  assert.equal(pe.PREMIOS_LIMIAR_COMISSAO, 55000);
  assert.equal(pe.PREMIOS_TAXA_COMISSAO, 0.023);
});

check('mensal: ≥100% paga; <100% zero; sem obj zero', () => {
  assert.equal(pe.premiosValorMensal(1, 3000), 3000);
  assert.equal(pe.premiosValorMensal(1.05, 3000), 3000);
  assert.equal(pe.premiosValorMensal(0.99, 3000), 0);
  assert.equal(pe.premiosValorMensal(null, 3000), 0);
  assert.equal(pe.premiosPctCumprimento(100, 100), 1);
  assert.equal(pe.premiosPctCumprimento(50, 100), 0.5);
  assert.equal(pe.premiosPctCumprimento(50, null), null);
});

check('var. obj. %: (N−obj)/obj — Excel/menu, não base 100', () => {
  assert.ok(Math.abs(pe.premiosVarObjPct(339848.80, 350129) - ((339848.80 - 350129) / 350129)) < 1e-9);
  assert.ok(pe.premiosVarObjPct(339848.80, 350129) < 0); // Set Filipe ≈ −3%
  assert.ok(Math.abs(pe.premiosVarObjPct(118, 100) - 0.18) < 1e-9);
  assert.equal(pe.peFmtVarObj(-0.03), '−3%');
  assert.equal(pe.peFmtVarObj(0.186), '+18,6%');
  assert.equal(pe.peFmtVarObj(0), '0%');
  // Cumprimento 0.97 (= −3%) NÃO paga
  assert.equal(pe.premiosValorMensal(pe.premiosPctCumprimento(339848.80, 350129), 3000), 0);
});

check('YYYY-MM → mês 1–12 (sem off-by-one: Set=9 não 8)', () => {
  assert.deepEqual(pe.premiosYmParaMesAno('2026-09'), { ano: 2026, mes: 9 });
  assert.deepEqual(pe.premiosYmParaMesAno('2026-01'), { ano: 2026, mes: 1 });
  assert.deepEqual(pe.premiosYmParaMesAno('2026-12'), { ano: 2026, mes: 12 });
});

check('comissão: (fat−55k)×2,3%; abaixo de 55k = 0', () => {
  assert.equal(pe.premiosComissaoExcedente(54999), 0);
  assert.equal(pe.premiosComissaoExcedente(55000), 0);
  const c = pe.premiosComissaoExcedente(92055);
  assert.ok(Math.abs(c - (92055 - 55000) * 0.023) < 0.001);
  // typo Abril Excel (5500) NÃO se replica
  assert.ok(pe.premiosComissaoExcedente(92055, 5500) > pe.premiosComissaoExcedente(92055));
});

check('trimestre: recuperação = tecto − já pago; só se fechou trim', () => {
  assert.equal(pe.premiosTectoTrim(3000), 9000);
  assert.equal(pe.premiosTectoSem(3000), 18000);
  assert.equal(pe.premiosTectoAnoMensal(3000), 36000);
  assert.equal(pe.premiosRecuperacaoTrim(false, [0, 0, 3000], 9000), 0);
  assert.equal(pe.premiosRecuperacaoTrim(true, [0, 0, 3000], 9000), 6000);
  assert.equal(pe.premiosRecuperacaoTrim(true, [3000, 3000, 3000], 9000), 0);
  assert.equal(pe.premiosRecuperacaoTrim(true, [3000, 0, 3000], 9000), 3000);
  assert.equal(pe.premiosRecuperacaoPeriodo(true, [0, 0, 0, 0, 0, 3000], 18000, 6000), 9000);
  assert.equal(pe.premiosValorTrim(true, 1600), 1600);
  assert.equal(pe.premiosValorTrim(false, 1600), 0);
});

check('Massimo Jan falhou / Fev falhou / Mar ok + trim ok → recuperação 6000', () => {
  const cfg = { id: 'massimo', nome: 'Massimo', mensal: 3000, trim: 3000, comissao: false };
  const serie = [
    { vendas: 100, obj: 200, temVendas: true }, // 50%
    { vendas: 100, obj: 200, temVendas: true }, // 50%
    { vendas: 700, obj: 200, temVendas: true }, // 350% → trim ok
  ];
  // pad rest
  while (serie.length < 12) serie.push({ vendas: 0, obj: null, temVendas: false });
  const mar = pe.premiosCalcularPessoaMes(cfg, serie, 2);
  assert.equal(mar.premio, 3000);
  assert.ok(mar.atingiuTrim);
  assert.equal(mar.premioTrim, 3000);
  assert.equal(mar.recuperacaoTrim, 6000);
  assert.equal(mar.recuperacaoSem, 0);
  assert.equal(mar.recuperacaoAnual, 0);
  assert.equal(mar.recuperacao, 6000);
  assert.equal(mar.totalFecho, 3000 + 6000 + 3000);
  assert.equal(mar.ehFechoTrim, true);
  assert.equal(mar.ehFechoSem, false);
});

check('semestre: Q1 falhou + H1 ok → rec. sem recupera os 3 meses do Q1 (sem duplicar rec. trim Q2)', () => {
  const cfg = { id: 'diogo', nome: 'Diogo', mensal: 3000, trim: 3000, comissao: false };
  // Jan–Mai = 0; Jun = 600 (obj 100) → H1 600/600 e Q2 600/300
  const serie = Array.from({ length: 12 }, () => ({ vendas: 0, obj: 100, temVendas: true }));
  serie[5] = { vendas: 600, obj: 100, temVendas: true };
  const jun = pe.premiosCalcularPessoaMes(cfg, serie, 5);
  assert.ok(jun.ehFechoTrim && jun.ehFechoSem);
  assert.ok(jun.atingiuTrim, 'Q2 atingiu');
  assert.ok(jun.atingiuSem, 'H1 atingiu');
  assert.equal(jun.recuperacaoTrim, 6000); // Abr+Mai
  assert.equal(jun.recuperacaoSem, 9000); // Jan+Fev+Mar (Q1 sem rec. trim)
  assert.equal(jun.recuperacaoAnual, 0);
  assert.equal(jun.recuperacao, 15000);
  assert.equal(jun.premio, 3000);
});

check('anual: H2 falhou nos meses mas ano ok → rec. anual cobre o que trim/sem não pagaram', () => {
  const cfg = { id: 'eduardo', nome: 'Eduardo', mensal: 3000, trim: 3000, comissao: false };
  // H1 tudo 100%; Jul–Nov = 0; Dez = 1200 → ano 1800/1200, Q4 1200/300, H2 1200/600
  const serie = Array.from({ length: 12 }, (_, m) => (
    m <= 5
      ? { vendas: 100, obj: 100, temVendas: true }
      : { vendas: 0, obj: 100, temVendas: true }
  ));
  serie[11] = { vendas: 1200, obj: 100, temVendas: true };
  const dez = pe.premiosCalcularPessoaMes(cfg, serie, 11);
  assert.ok(dez.ehFechoAnual && dez.ehFechoSem && dez.ehFechoTrim);
  assert.ok(dez.atingiuAno);
  assert.ok(dez.atingiuSem);
  assert.ok(dez.atingiuTrim);
  // Q4=Out+Nov+Dez → rec.trim 6000; H2 → rec.sem 9000 (Jul–Set); ano já coberto → rec.anual 0
  assert.equal(dez.recuperacaoTrim, 6000);
  assert.equal(dez.recuperacaoSem, 9000);
  assert.equal(dez.recuperacaoAnual, 0);
  assert.equal(dez.recuperacao, 15000);
});

check('anual: só Dez salva o ano quando trim/sem H2 falham → rec. anual = meses em falta', () => {
  const cfg = { id: 'paulo', nome: 'Paulo', mensal: 1650, trim: 2050, comissao: false };
  // H1 ok; H2: Jul–Nov 0; Dez vendas exactamente 100 (obj 100) → Q4=100/300 fail, H2=100/600 fail, ano=(600+100)/1200 fail
  // Need ano ok: Dez = 700 → ano 1300/1200 ok; Q4 700/300 ok; H2 700/600 ok → then sem/trim take most
  // Force trim+sem H2 fail but year ok: impossible if equal monthly objs because year = H1+H2.
  // Use uneven objs: H1 obj small, H2 obj large, miss H2 months but year still ok via H1 overperformance.
  const serie = Array.from({ length: 12 }, () => ({ vendas: 0, obj: 100, temVendas: true }));
  // H1 smash: each month 200/100
  for (let m = 0; m < 6; m++) serie[m] = { vendas: 200, obj: 100, temVendas: true };
  // H2 miss all but tiny Dez so H2 and Q4 fail; year = 1200+50 / 1200 < 1 — still fail.
  // Year needs >=1200: H1=1200 already → year ok even with H2=0!
  for (let m = 6; m < 12; m++) serie[m] = { vendas: 0, obj: 100, temVendas: true };
  const dez = pe.premiosCalcularPessoaMes(cfg, serie, 11);
  assert.ok(dez.atingiuAno);
  assert.ok(!dez.atingiuTrim, 'Q4 falhou');
  assert.ok(!dez.atingiuSem, 'H2 falhou');
  assert.equal(dez.recuperacaoTrim, 0);
  assert.equal(dez.recuperacaoSem, 0);
  // 6 meses H2 × 1650 ainda por recuperar
  assert.equal(dez.recuperacaoAnual, 6 * 1650);
  assert.equal(dez.recuperacao, 6 * 1650);
});

check('Hélcio: prémio + comissão no mesmo mês', () => {
  const cfg = { id: 'helcio', nome: 'Hélcio', mensal: 1300, trim: 1600, comissao: true };
  const serie = Array.from({ length: 12 }, () => ({ vendas: 0, obj: null, temVendas: false }));
  serie[0] = { vendas: 92055, obj: 80000, temVendas: true };
  const jan = pe.premiosCalcularPessoaMes(cfg, serie, 0);
  assert.equal(jan.premio, 1300);
  assert.ok(Math.abs(jan.comissao - (92055 - 55000) * 0.023) < 0.001);
  assert.ok(Math.abs(jan.totalMes - (1300 + jan.comissao)) < 0.001);
  assert.equal(jan.ehFechoTrim, false);
});

check('Marcio 99% → 0; 100% → 500', () => {
  const cfg = { id: 'marcio', nome: 'Marcio', mensal: 500, trim: 1000, comissao: false };
  const serie = Array.from({ length: 12 }, () => ({ vendas: 0, obj: null, temVendas: false }));
  serie[3] = { vendas: 99, obj: 100, temVendas: true };
  assert.equal(pe.premiosCalcularPessoaMes(cfg, serie, 3).premio, 0);
  serie[3] = { vendas: 100, obj: 100, temVendas: true };
  assert.equal(pe.premiosCalcularPessoaMes(cfg, serie, 3).premio, 500);
});

check('Total a Pagar (não Total mês); Outlook sem forceEmlFallback; rec. sem/anual', () => {
  const js = fs.readFileSync(path.join(root, 'premios-equipa.js'), 'utf8');
  assert.ok(js.includes('Var. trim. %'));
  assert.ok(js.includes('Rec. trim.'));
  assert.ok(js.includes('Rec. sem.'));
  assert.ok(js.includes('Rec. anual'));
  assert.ok(js.includes('Total a Pagar'));
  assert.ok(!js.includes('Total mês'));
  assert.ok(!js.includes('Total fecho'));
  assert.ok(js.includes('varPctTrim'));
  assert.ok(js.includes('recuperacaoSem'));
  assert.ok(js.includes('recuperacaoAnual'));
  assert.ok(js.includes('premiosCalcularScorecard'));
  assert.ok(js.includes('premiosEquipaExportarEmail'));
  assert.ok(!/forceEmlFallback\s*:/.test(js), 'seguir padrão Comissão RC — ponte Outlook, não .eml em Transferências');
  assert.ok(js.includes("typeof outlookAbrirRascunho !== 'function'"));
  assert.ok(html.includes('premiosEquipaExportarEmail()'));
  assert.ok(html.includes("showPremiosEquipaSub('scorecard')"));
  assert.ok(html.includes('id="pe-btn-email"'));
  assert.ok(html.includes('To vazio + anexos'));
  assert.ok(html.includes('semestre (6) e anual (12)'));
});

check('scorecard: ganhos÷tecto; comissão fora; tecto = 12×mensal+4×trim', () => {
  assert.equal(pe.premiosTectoAnual({ mensal: 3000, trim: 3000 }), 12 * 3000 + 4 * 3000);
  assert.equal(pe.premiosTectoAteMes({ mensal: 3000, trim: 3000 }, 2), 3 * 3000 + 1 * 3000); // Jan–Mar
  assert.equal(pe.premiosTectoAteMes({ mensal: 3000, trim: 3000 }, 8), 9 * 3000 + 3 * 3000); // Jan–Set
  const cfg = { id: 'x', nome: 'X', mensal: 3000, trim: 3000, comissao: false };
  const serie = Array.from({ length: 12 }, () => ({ vendas: 200, obj: 100, temVendas: true }));
  // todos os meses batem → 9×3000 + 3×3000 trim (Set) se ate=8; recuperação 0
  const ganhos = pe.premiosGanhosAteMes(cfg, serie, 8);
  assert.equal(ganhos, 9 * 3000 + 3 * 3000);
  const score = pe.premiosCalcularScorecard([cfg], { x: serie }, 8);
  assert.equal(score.linhas[0].acumPct, 1);
});

check('email: saudação + frase + Baker Tilly Para + Andrea/Carlos CC', () => {
  const cfg = { id: 'diogo', nome: 'Diogo', mensal: 3000, trim: 3000, comissao: false };
  const serie = Array.from({ length: 12 }, () => ({ vendas: 50, obj: 100, temVendas: true }));
  const modelo = pe.premiosCalcularQuadro([Object.assign({}, cfg, { id: 'diogo' })], { diogo: serie }, 8);
  // fix id in serie map
  const modelo2 = pe.premiosCalcularQuadro(
    [{ id: 'diogo', nome: 'Diogo Oliveira', mensal: 3000, trim: 3000, comissao: false }],
    { diogo: serie },
    8
  );
  const email = pe.peMontarEmail({
    modelo: modelo2,
    mesIdx: 8,
    ano: 2026,
    remetente: 'Carlos Castro',
    agora: new Date(2026, 8, 15, 15, 0, 0),
  });
  assert.ok(email.to.includes('dp_spbpo@bakertilly.com.br'));
  assert.ok(email.to.includes('keilla.nascimento@bakertilly.com.br'));
  assert.ok(email.to.includes('marcelo.dantas@bakertilly.com.br'));
  assert.ok(email.to.includes('; '), 'Para com ; (Outlook/.eml)');
  assert.ok(email.cc.includes('andrea.albuquerque@deltafoodsbrasil.com.br'));
  assert.ok(email.cc.includes('carlos.castro@deltafoodsbrasil.com.br'));
  assert.ok(email.cc.includes('; '), 'CC com ; (Outlook/.eml)');
  assert.equal(email.to, pe.PREMIOS_EMAIL_TO);
  assert.equal(email.cc, pe.PREMIOS_EMAIL_CC);
  assert.ok(email.subject.includes('Setembro'));
  assert.ok(email.html.includes('Boa tarde'));
  assert.ok(email.html.includes('Segue abaixo a apuração do prémio referente ao mês Setembro'));
  assert.ok(!email.html.includes('>segue abaixo'), 'frase com S maiúsculo');
  assert.ok(email.html.includes('padding-left:48px'), 'tab (~1) à frente da frase');
  assert.ok(email.html.includes('height:22px'), 'espaço antes da tabela');
  assert.ok(email.texto.includes('\tSegue abaixo'), 'texto plano com tab');
  assert.ok(email.html.includes('contabilização e pagamento'));
  assert.ok(email.html.includes('Obrigado'));
  assert.ok(email.html.includes('Carlos Castro'));
  assert.ok(email.filename.includes('2026-09'));
});

check('apuramento mensal: só endereços (sem Nome <email>), ; entre eles', () => {
  assert.equal(pe.PREMIOS_EMAIL_TO,
    'dp_spbpo@bakertilly.com.br; keilla.nascimento@bakertilly.com.br; marcelo.dantas@bakertilly.com.br');
  assert.equal(pe.PREMIOS_EMAIL_CC,
    'andrea.albuquerque@deltafoodsbrasil.com.br; carlos.castro@deltafoodsbrasil.com.br');
  assert.ok(!pe.PREMIOS_EMAIL_TO.includes('<'));
  assert.ok(!pe.PREMIOS_EMAIL_CC.includes('<'));
  assert.ok(!pe.PREMIOS_EMAIL_TO.includes(','));
  assert.ok(!pe.PREMIOS_EMAIL_CC.includes(','));
});

check('scorecard email: só tabela, sem saudação', () => {
  const js = fs.readFileSync(path.join(root, 'premios-equipa.js'), 'utf8');
  assert.ok(js.includes('peScorecardTabelaHtml'));
  assert.ok(js.includes('Scorecard: só a tabela'));
});

check('acumulado do ano: soma do Total a pagar até ao mês, comissão entra, futuro fica de fora', () => {
  const cfg = { id: 'massimo', nome: 'Massimo Bottello', mensal: 3000, trim: 3000, comissao: false };
  const serie = [
    { vendas: 100, obj: 200, temVendas: true },
    { vendas: 100, obj: 200, temVendas: true },
    { vendas: 700, obj: 200, temVendas: true },
  ];
  while (serie.length < 12) serie.push({ vendas: 0, obj: null, temVendas: false });
  serie[11] = { vendas: 500, obj: 100, temVendas: true };
  const ateMar = pe.premiosCalcularAcumulado([cfg], { massimo: serie }, 2);
  const linha = ateMar.linhas[0];
  assert.equal(linha.premio, 3000);
  assert.equal(linha.premioTrim, 3000);
  assert.equal(linha.recuperacaoTrim, 6000);
  assert.equal(linha.recuperacaoSem, 0);
  assert.equal(linha.recuperacaoAnual, 0);
  assert.equal(linha.comissao, 0);
  assert.equal(linha.total, 12000);
  assert.equal(linha.meses[0].pagar, 0);
  assert.equal(linha.meses[2].pagar, 12000);
  assert.equal(linha.meses[11].futuro, true);
  assert.equal(linha.total, linha.premio + linha.comissao + linha.premioTrim + linha.recuperacao);
  const somaMeses = linha.meses.reduce((s, m) => s + (m.futuro || !m.tem ? 0 : m.pagar), 0);
  assert.equal(somaMeses, linha.total);
  const ateDez = pe.premiosCalcularAcumulado([cfg], { massimo: serie }, 11);
  assert.ok(ateDez.linhas[0].total > linha.total, 'Dezembro entra quando o mês escolhido é Dezembro');
  assert.equal(ateDez.totais.total, ateDez.linhas[0].total);
  assert.equal(ateDez.mesAbertoIdx, null);
});

check('acumulado: mês corrente fica a zero até fechar (calendário de São Paulo)', () => {
  const cfg = { id: 'massimo', nome: 'Massimo Bottello', mensal: 3000, trim: 3000, comissao: false };
  const serie = [
    { vendas: 100, obj: 200, temVendas: true },
    { vendas: 100, obj: 200, temVendas: true },
    { vendas: 700, obj: 200, temVendas: true },
  ];
  while (serie.length < 12) serie.push({ vendas: 0, obj: null, temVendas: false });
  serie[11] = { vendas: 500, obj: 100, temVendas: true };
  const agoraDez = new Date('2026-12-18T15:00:00Z');
  const hoje = pe.premiosHojeAnoMes(agoraDez);
  assert.equal(hoje.ano, 2026);
  assert.equal(hoje.mesIdx, 11);
  const acum = pe.premiosCalcularAcumulado([cfg], { massimo: serie }, 11, { ano: 2026, agora: agoraDez });
  const linha = acum.linhas[0];
  assert.equal(acum.mesAbertoIdx, 11);
  assert.equal(linha.meses[11].aberto, true);
  assert.equal(linha.meses[11].pagar, 0);
  assert.equal(linha.meses[11].futuro, false);
  const ateNov = pe.premiosCalcularAcumulado([cfg], { massimo: serie }, 10);
  const comDez = pe.premiosCalcularAcumulado([cfg], { massimo: serie }, 11);
  assert.equal(linha.total, ateNov.linhas[0].total, 'Dezembro atingido não entra no acumulado enquanto está aberto');
  assert.ok(comDez.linhas[0].total > linha.total, 'o mesmo Dezembro entra depois de fechar');
  assert.equal(acum.totais.total, linha.total);
  const html = pe.peAcumuladoHtml(acum, 2026, '');
  assert.ok(html.includes('ainda está aberto e fica a zero'));
  assert.ok(html.includes('Novembro'));
  assert.ok(html.includes('0,00'));
  assert.ok(html.includes('pago depois do fecho'));
  const email = pe.peMontarEmailAcumulado({
    acum: acum,
    ano: 2026,
    remetente: 'Carlos Castro',
    agora: agoraDez,
  });
  assert.ok(email.subject.includes('Acumulado até Novembro 2026'));
  assert.ok(email.html.includes('fica a zero'));
  assert.ok(email.filename.includes('Premios_Equipa_Acumulado_2026-11'));
  assert.equal(email.folhas[1].rows[1][12], 0);
  const anoPassado = pe.premiosCalcularAcumulado([cfg], { massimo: serie }, 11, { ano: 2025, agora: agoraDez });
  assert.equal(anoPassado.mesAbertoIdx, null);
  assert.ok(anoPassado.linhas[0].total > 12000, 'Dezembro de um ano já encerrado entra no acumulado');
  const aindaNov = pe.premiosHojeAnoMes(new Date('2026-12-01T02:00:00Z'));
  assert.equal(aindaNov.ano, 2026);
  assert.equal(aindaNov.mesIdx, 10, '01:00 UTC de 1 Dez ainda é 30 Nov em São Paulo');
  const serieNov = serie.slice();
  serieNov[10] = { vendas: 500, obj: 100, temVendas: true };
  const ateDezEmNov = pe.premiosCalcularAcumulado(
    [cfg], { massimo: serieNov }, 11, { ano: 2026, agora: new Date('2026-12-01T02:00:00Z') }
  );
  assert.equal(ateDezEmNov.mesAbertoIdx, 10);
  assert.equal(ateDezEmNov.linhas[0].meses[10].aberto, true);
  assert.equal(ateDezEmNov.linhas[0].meses[10].pagar, 0);
  assert.equal(ateDezEmNov.linhas[0].meses[11].futuro, true);
  const ateSet = pe.premiosCalcularAcumulado([cfg], { massimo: serieNov }, 9);
  const comNov = pe.premiosCalcularAcumulado([cfg], { massimo: serieNov }, 10);
  assert.equal(ateDezEmNov.linhas[0].total, ateSet.linhas[0].total, 'Novembro atingido fica de fora enquanto ainda é Novembro');
  assert.ok(comNov.linhas[0].total > ateDezEmNov.linhas[0].total);
  const aindaDez = pe.premiosHojeAnoMes(new Date('2027-01-01T02:00:00Z'));
  assert.equal(aindaDez.ano, 2026);
  assert.equal(aindaDez.mesIdx, 11);
  const jaJan = pe.premiosHojeAnoMes(new Date('2027-01-01T15:00:00Z'));
  assert.equal(jaJan.ano, 2027);
  assert.equal(jaJan.mesIdx, 0);
  const dezFechado = pe.premiosCalcularAcumulado(
    [cfg], { massimo: serie }, 11, { ano: 2026, agora: new Date('2027-01-01T15:00:00Z') }
  );
  assert.equal(dezFechado.mesAbertoIdx, null);
  assert.ok(dezFechado.linhas[0].meses[11].pagar > 0);
  const serieJan = serie.slice();
  serieJan[0] = { vendas: 500, obj: 100, temVendas: true };
  const janAberto = pe.premiosCalcularAcumulado(
    [cfg], { massimo: serieJan }, 0, { ano: 2026, agora: new Date('2026-01-15T15:00:00Z') }
  );
  assert.equal(janAberto.mesAbertoIdx, 0);
  assert.equal(janAberto.linhas[0].total, 0);
  assert.equal(janAberto.linhas[0].meses[0].pagar, 0);
  assert.equal(janAberto.linhas[0].premio, 0);
});

check('acumulado: comissão 2,3% soma com o prémio; quem não tem comissão fica de fora', () => {
  const helcio = { id: 'helcio', nome: 'Hélcio Grégio', mensal: 1300, trim: 1600, comissao: true };
  const marcio = { id: 'marcio', nome: 'Marcio Gorga', mensal: 500, trim: 1000, comissao: false };
  const serieH = Array.from({ length: 12 }, () => ({ vendas: 0, obj: null, temVendas: false }));
  serieH[0] = { vendas: 92055, obj: 80000, temVendas: true };
  const serieM = Array.from({ length: 12 }, () => ({ vendas: 0, obj: null, temVendas: false }));
  serieM[0] = { vendas: 100, obj: 100, temVendas: true };
  const acum = pe.premiosCalcularAcumulado(
    [helcio, marcio],
    { helcio: serieH, marcio: serieM },
    0
  );
  const h = acum.linhas[0];
  const comissao = (92055 - 55000) * 0.023;
  assert.ok(Math.abs(h.comissao - comissao) < 0.001);
  assert.ok(Math.abs(h.total - (1300 + comissao)) < 0.001);
  assert.equal(acum.linhas[1].premio, 500);
  assert.equal(acum.linhas[1].comissao, 0);
  assert.equal(acum.linhas[1].total, 500);
  assert.ok(Math.abs(acum.totais.total - (h.total + 500)) < 0.001);
  const htmlAcum = pe.peAcumuladoHtml(acum, 2026, 'comissao');
  assert.ok(htmlAcum.includes('Hélcio'));
  assert.ok(!htmlAcum.includes('Marcio'), 'filtro comissão esconde quem não tem comissão');
  assert.ok(htmlAcum.includes('Limpar'));
  assert.ok(htmlAcum.includes('Filtro resumo'));
  const htmlTudo = pe.peAcumuladoHtml(acum, 2026, '');
  assert.ok(htmlTudo.includes('Marcio'));
  assert.ok(htmlTudo.includes('Acumulado por rubrica'));
  assert.ok(htmlTudo.includes('Total a pagar, mês a mês'));
  assert.ok(htmlTudo.includes('Janeiro'));
  const email = pe.peMontarEmailAcumulado({
    acum: acum,
    ano: 2026,
    remetente: 'Carlos Castro',
    agora: new Date(2026, 0, 15, 15, 0, 0),
  });
  assert.equal(email.to, pe.PREMIOS_EMAIL_TO);
  assert.equal(email.cc, pe.PREMIOS_EMAIL_CC);
  assert.ok(email.subject.includes('Acumulado até Janeiro 2026'));
  assert.ok(email.html.includes('Boa tarde'));
  assert.ok(email.html.includes('Segue abaixo o acumulado'));
  assert.ok(email.html.includes('padding-left:48px'));
  assert.ok(email.texto.includes('\tSegue abaixo'));
  assert.ok(email.filename.includes('Premios_Equipa_Acumulado_2026-01'));
  assert.equal(email.folhas.length, 2);
  assert.equal(email.folhas[0].rows[1][7], h.total);
});

check('acumulado: recuperação de semestre não é paga duas vezes', () => {
  const cfg = { id: 'diogo', nome: 'Diogo Oliveira', mensal: 3000, trim: 3000, comissao: false };
  const serie = Array.from({ length: 12 }, () => ({ vendas: 0, obj: 100, temVendas: true }));
  serie[5] = { vendas: 600, obj: 100, temVendas: true };
  const acum = pe.premiosCalcularAcumulado([cfg], { diogo: serie }, 5);
  const linha = acum.linhas[0];
  assert.equal(linha.recuperacaoTrim, 6000);
  assert.equal(linha.recuperacaoSem, 9000);
  assert.equal(linha.recuperacao, 15000);
  assert.equal(linha.premio, 3000);
  assert.equal(linha.premioTrim, 3000);
  assert.equal(linha.total, 3000 + 3000 + 15000);
  assert.equal(linha.total, linha.premio + linha.comissao + linha.premioTrim + linha.recuperacao);
  const ganhos = pe.premiosGanhosAteMes(cfg, serie, 5);
  assert.equal(linha.total, ganhos + linha.comissao);
});

check('UI: separador Acumulado do ano e cartão no apuramento mensal', () => {
  assert.ok(html.includes('id="pe-sub-acum"'));
  assert.ok(html.includes("showPremiosEquipaSub('acumulado')"));
  assert.ok(html.includes('Acumulado do ano'));
  assert.ok(html.includes('premios-equipa.js?v=2026-12-18-premios-mes-aberto'));
  const js = fs.readFileSync(path.join(root, 'premios-equipa.js'), 'utf8');
  assert.ok(js.includes('Acumulado (meses fechados)'));
  assert.ok(js.includes('premiosCalcularAcumulado'));
  assert.ok(js.includes("showPremiosEquipaSub(\\'acumulado\\')"));
  assert.ok(!js.includes('Total mês'));
  assert.ok(!js.includes('Total fecho'));
});

check('Cache SW / dfb-build alinhados', () => {
  assert.ok(html.includes('v2026-12-17-contrato-abre-cliente'));
  assert.ok(sw.includes('v2026-12-17-contrato-abre-cliente'));
  assert.ok(/<!--\s*dfb-build:[^>]*contrato-abre-cliente[^>]*-->/.test(html.slice(0, 400)));
});

if (!process.exitCode) console.log('\nTodos os testes Prémios Equipa passaram.');
