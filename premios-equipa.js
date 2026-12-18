/**
 * Prémios Equipa de Vendas — Área Financeira (ao lado de Comissão de RC).
 * Racional: Excel «Apuramento Mensal Prémios_2026».
 * - Mensal: % (vendas÷obj) ≥ 100% → valor fixo por pessoa
 * - Hélcio / Daniela: se faturação ≥ 55k → (fat − 55k) × 2,3%
 * - Trimestre: se meta trim ≥ 100% → prémio trim + recuperação (tecto 3×mensal − já pago)
 * - Semestre (Jun/Dez): se meta sem ≥ 100% → recuperação 6×mensal − mensais − rec. trim já paga
 * - Anual (Dez): se meta ano ≥ 100% → recuperação 12×mensal − mensais − rec. trim/sem já pagas
 * - Acumulado do ano: soma do Total a pagar dos meses já fechados (o mês corrente fica a zero)
 * Sem DOM na parte de cálculo (browser + Node).
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  var g = root || (typeof globalThis !== 'undefined' ? globalThis : this);
  if (!g) return;
  Object.keys(api).forEach(function (k) { g[k] = api[k]; });
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this), function () {
  'use strict';

  var PREMIOS_LIMIAR_COMISSAO = 55000;
  var PREMIOS_TAXA_COMISSAO = 0.023;
  var PREMIOS_MESES = [
    'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
    'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
  ];
  // Apuramento mensal → Baker Tilly (DP) + Andrea/Carlos em CC.
  // Só o endereço (sem «Nome <email>») — o Outlook/ponte falha com o texto completo.
  // Separador ; (Outlook/.eml).
  var PREMIOS_EMAIL_TO = [
    'dp_spbpo@bakertilly.com.br',
    'keilla.nascimento@bakertilly.com.br',
    'marcelo.dantas@bakertilly.com.br',
  ].join('; ');
  var PREMIOS_EMAIL_CC = [
    'andrea.albuquerque@deltafoodsbrasil.com.br',
    'carlos.castro@deltafoodsbrasil.com.br',
  ].join('; ');

  /**
   * Pacotes 2026 (folha Premios por pessoa / Premios Equipa Vendas).
   * scope = chave para agregar vendas/objectivo no quadro.
   */
  var PREMIOS_EQUIPA_PESSOAS = [
    { id: 'marcio', nome: 'Marcio Gorga', mensal: 500, trim: 1000, comissao: false, scope: 'marcio' },
    { id: 'massimo', nome: 'Massimo Bottello', mensal: 3000, trim: 3000, comissao: false, scope: 'massimo' },
    { id: 'eduardo', nome: 'Eduardo Madeira', mensal: 3000, trim: 3000, comissao: false, scope: 'eduardo' },
    { id: 'diogo', nome: 'Diogo Oliveira', mensal: 3000, trim: 3000, comissao: false, scope: 'diogo' },
    { id: 'filipe', nome: 'Filipe Neves', mensal: 3000, trim: 3000, comissao: false, scope: 'filipe_equipa' },
    { id: 'helcio', nome: 'Hélcio Grégio', mensal: 1300, trim: 1600, comissao: true, scope: 'helcio' },
    { id: 'daniela', nome: 'Daniela Santos', mensal: 1300, trim: 1600, comissao: true, scope: 'daniela' },
    { id: 'paulo', nome: 'Paulo Fontes', mensal: 1650, trim: 2050, comissao: false, scope: 'paulo' },
  ];

  var _peMes = null;
  var _peAno = null;
  var _peGen = 0;
  var _peFiltroId = '';
  var _peVista = 'mensal'; // mensal | acumulado | scorecard
  var _peSeries = null;
  var _peModelo = null;
  var _peScore = null;
  var _peAcum = null;

  function premiosTectoTrim(mensal) {
    return (Number(mensal) || 0) * 3;
  }

  function premiosTectoSem(mensal) {
    return (Number(mensal) || 0) * 6;
  }

  function premiosTectoAnoMensal(mensal) {
    return (Number(mensal) || 0) * 12;
  }

  function premiosEhFechoTrim(mesIdx) {
    return ((mesIdx | 0) % 3) === 2;
  }

  function premiosEhFechoSem(mesIdx) {
    var mi = mesIdx | 0;
    return mi === 5 || mi === 11;
  }

  function premiosEhFechoAnual(mesIdx) {
    return (mesIdx | 0) === 11;
  }

  /** Cumprimento vendas/obj (1 = 100%); null se sem objectivo. */
  function premiosPctCumprimento(vendas, obj) {
    if (obj == null || !Number.isFinite(+obj) || +obj <= 0) return null;
    var v = Number.isFinite(+vendas) ? +vendas : 0;
    return v / (+obj);
  }

  /**
   * Variação vs objectivo (Excel / menu Vendas): (vendas − obj) / obj.
   * Ex.: −0.03 → «−3%» (abaixo); +0.186 → «+18,6%» (acima).
   */
  function premiosVarObjPct(vendas, obj) {
    if (obj == null || !Number.isFinite(+obj) || +obj <= 0) return null;
    var v = Number.isFinite(+vendas) ? +vendas : 0;
    return (v - (+obj)) / (+obj);
  }

  function premiosAtingiuMeta(pct) {
    return pct != null && Number.isFinite(+pct) && +pct >= 1;
  }

  /** Prémio mensal: vendas ≥ obj (var ≥ 0) → valor; senão 0. */
  function premiosValorMensal(pct, valorMensal) {
    if (!premiosAtingiuMeta(pct)) return 0;
    return Number(valorMensal) || 0;
  }

  /**
   * Comissão Hélcio/Daniela: max(0, faturação − 55.000) × 2,3%.
   * Exige faturação ≥ 55.000 (limiar inclusive para começar a contar o excedente).
   */
  function premiosComissaoExcedente(faturacao, limiar, taxa) {
    var lim = limiar == null ? PREMIOS_LIMIAR_COMISSAO : +limiar;
    var tx = taxa == null ? PREMIOS_TAXA_COMISSAO : +taxa;
    var fat = Number(faturacao);
    if (!Number.isFinite(fat) || fat < lim) return 0;
    return (fat - lim) * tx;
  }

  /**
   * Recuperação de período: se atingiu meta, tecto − mensais − já recuperado.
   * Só prémios mensais (não comissão).
   */
  function premiosRecuperacaoPeriodo(atingiu, premiosMensais, tecto, jaRecuperado) {
    if (!atingiu) return 0;
    var pago = 0;
    var lista = Array.isArray(premiosMensais) ? premiosMensais : [];
    for (var i = 0; i < lista.length; i++) pago += Number(lista[i]) || 0;
    var tec = Number(tecto) || 0;
    var ja = Number(jaRecuperado) || 0;
    var rec = tec - pago - ja;
    return rec > 0 ? rec : 0;
  }

  /** Compat: recuperação trim = período de 3 meses sem «já recuperado». */
  function premiosRecuperacaoTrim(atingiuTrim, premiosMensais, tecto) {
    return premiosRecuperacaoPeriodo(atingiuTrim, premiosMensais, tecto, 0);
  }

  function premiosValorTrim(atingiuTrim, valorTrim) {
    if (!atingiuTrim) return 0;
    return Number(valorTrim) || 0;
  }

  /**
   * Agrega vendas/obj/prémios mensais num intervalo [m0, m0+n).
   */
  function premiosAggPeriodo(serie, pessoa, m0, n) {
    var vendas = 0;
    var obj = 0;
    var temObj = false;
    var temVend = false;
    var premios = [];
    var mensal = pessoa && pessoa.mensal;
    for (var i = 0; i < n; i++) {
      var c = (serie && serie[m0 + i]) || {};
      if (c.temVendas) {
        temVend = true;
        vendas += Number(c.vendas) || 0;
      }
      if (c.obj != null && Number.isFinite(+c.obj) && +c.obj > 0) {
        temObj = true;
        obj += +c.obj;
      }
      premios.push(premiosValorMensal(premiosPctCumprimento(c.vendas, c.obj), mensal));
    }
    var pct = temObj ? premiosPctCumprimento(vendas, obj) : null;
    return {
      vendas: temVend ? vendas : null,
      obj: temObj ? obj : null,
      pct: pct,
      varPct: temObj ? premiosVarObjPct(vendas, obj) : null,
      atingiu: premiosAtingiuMeta(pct),
      premiosMensais: premios,
    };
  }

  /** Recuperação trim paga no mês de fecho (2/5/8/11); 0 noutros. */
  function premiosRecTrimNoFecho(pessoa, serie, fechoMes) {
    var mi = fechoMes | 0;
    if (!premiosEhFechoTrim(mi)) return 0;
    var t0 = Math.floor(mi / 3) * 3;
    var agg = premiosAggPeriodo(serie, pessoa, t0, 3);
    return premiosRecuperacaoPeriodo(agg.atingiu, agg.premiosMensais, premiosTectoTrim(pessoa.mensal), 0);
  }

  /**
   * Recuperação semestral no fecho (Jun=5 / Dez=11).
   * Desconta recuperações trim do semestre (incl. a do próprio mês).
   */
  function premiosRecSemNoFecho(pessoa, serie, fechoMes) {
    var mi = fechoMes | 0;
    if (!premiosEhFechoSem(mi)) return 0;
    var s0 = mi === 5 ? 0 : 6;
    var agg = premiosAggPeriodo(serie, pessoa, s0, 6);
    var ja = premiosRecTrimNoFecho(pessoa, serie, s0 + 2)
      + premiosRecTrimNoFecho(pessoa, serie, s0 + 5);
    return premiosRecuperacaoPeriodo(agg.atingiu, agg.premiosMensais, premiosTectoSem(pessoa.mensal), ja);
  }

  /**
   * Recuperação anual no fecho (Dez=11).
   * Desconta todas as rec. trim + sem do ano (incl. as do próprio Dez).
   */
  function premiosRecAnualNoFecho(pessoa, serie, fechoMes) {
    var mi = fechoMes | 0;
    if (!premiosEhFechoAnual(mi)) return 0;
    var agg = premiosAggPeriodo(serie, pessoa, 0, 12);
    var ja = premiosRecTrimNoFecho(pessoa, serie, 2)
      + premiosRecTrimNoFecho(pessoa, serie, 5)
      + premiosRecTrimNoFecho(pessoa, serie, 8)
      + premiosRecTrimNoFecho(pessoa, serie, 11)
      + premiosRecSemNoFecho(pessoa, serie, 5)
      + premiosRecSemNoFecho(pessoa, serie, 11);
    return premiosRecuperacaoPeriodo(agg.atingiu, agg.premiosMensais, premiosTectoAnoMensal(pessoa.mensal), ja);
  }

  /**
   * Calcula um mês + contexto trim/sem/ano para uma pessoa.
   * mesesSerie: array de 1..12 com { vendas, obj } (índice 0 = Jan).
   * mesIdx: 0–11 do mês seleccionado.
   */
  function premiosCalcularPessoaMes(cfg, mesesSerie, mesIdx) {
    var pessoa = cfg || {};
    var serie = Array.isArray(mesesSerie) ? mesesSerie : [];
    var mi = mesIdx | 0;
    var cell = serie[mi] || {};
    var vendas = cell.vendas;
    var obj = cell.obj;
    var temVendas = !!cell.temVendas;
    var pct = premiosPctCumprimento(vendas, obj);
    var varPct = premiosVarObjPct(vendas, obj);
    var premio = premiosValorMensal(pct, pessoa.mensal);
    var comissao = pessoa.comissao ? premiosComissaoExcedente(vendas) : 0;
    var totalMes = premio + comissao;

    var trimIdx = Math.floor(mi / 3); // 0..3
    var m0 = trimIdx * 3;
    var aggTrim = premiosAggPeriodo(serie, pessoa, m0, 3);
    var tecto = premiosTectoTrim(pessoa.mensal);
    var premioTrim = premiosValorTrim(aggTrim.atingiu, pessoa.trim);
    var recuperacaoTrim = premiosRecTrimNoFecho(pessoa, serie, mi);

    var semIdx = mi < 6 ? 0 : 1;
    var s0 = semIdx * 6;
    var aggSem = premiosAggPeriodo(serie, pessoa, s0, 6);
    var recuperacaoSem = premiosRecSemNoFecho(pessoa, serie, mi);

    var aggAno = premiosAggPeriodo(serie, pessoa, 0, 12);
    var recuperacaoAnual = premiosRecAnualNoFecho(pessoa, serie, mi);

    var ehFechoTrim = premiosEhFechoTrim(mi);
    var ehFechoSem = premiosEhFechoSem(mi);
    var ehFechoAnual = premiosEhFechoAnual(mi);
    var recuperacao = recuperacaoTrim + recuperacaoSem + recuperacaoAnual;
    var totalFecho = ehFechoTrim
      ? (premioTrim + recuperacao + totalMes)
      : null;

    return {
      id: pessoa.id,
      nome: pessoa.nome,
      mensalCfg: pessoa.mensal,
      trimCfg: pessoa.trim,
      comissaoCfg: !!pessoa.comissao,
      mesIdx: mi,
      vendas: temVendas ? (Number(vendas) || 0) : null,
      temVendas: temVendas,
      obj: obj != null && Number.isFinite(+obj) ? +obj : null,
      pct: pct,
      varPct: varPct,
      atingiu: premiosAtingiuMeta(pct),
      premio: premio,
      comissao: comissao,
      totalMes: totalMes,
      trimIdx: trimIdx,
      vendasTrim: aggTrim.vendas,
      objTrim: aggTrim.obj,
      pctTrim: aggTrim.pct,
      varPctTrim: aggTrim.varPct,
      atingiuTrim: aggTrim.atingiu,
      tecto: tecto,
      premioTrim: premioTrim,
      recuperacaoTrim: recuperacaoTrim,
      recuperacaoSem: recuperacaoSem,
      recuperacaoAnual: recuperacaoAnual,
      recuperacao: recuperacao,
      premiosMensaisTrim: aggTrim.premiosMensais,
      semIdx: semIdx,
      vendasSem: aggSem.vendas,
      objSem: aggSem.obj,
      pctSem: aggSem.pct,
      varPctSem: aggSem.varPct,
      atingiuSem: aggSem.atingiu,
      vendasAno: aggAno.vendas,
      objAno: aggAno.obj,
      pctAno: aggAno.pct,
      varPctAno: aggAno.varPct,
      atingiuAno: aggAno.atingiu,
      ehFechoTrim: ehFechoTrim,
      ehFechoSem: ehFechoSem,
      ehFechoAnual: ehFechoAnual,
      totalFecho: totalFecho,
    };
  }

  function premiosCalcularQuadro(pessoasCfg, seriesPorId, mesIdx) {
    var lista = Array.isArray(pessoasCfg) ? pessoasCfg : PREMIOS_EQUIPA_PESSOAS;
    var out = [];
    var totPremio = 0;
    var totComissao = 0;
    var totMes = 0;
    var totRec = 0;
    var totRecTrim = 0;
    var totRecSem = 0;
    var totRecAnual = 0;
    var totTrim = 0;
    var nAtingiu = 0;
    for (var i = 0; i < lista.length; i++) {
      var cfg = lista[i];
      var serie = (seriesPorId && seriesPorId[cfg.id]) || [];
      var row = premiosCalcularPessoaMes(cfg, serie, mesIdx);
      out.push(row);
      totPremio += row.premio;
      totComissao += row.comissao;
      totMes += row.totalMes;
      if (row.ehFechoTrim) {
        totRec += row.recuperacao;
        totRecTrim += row.recuperacaoTrim;
        totRecSem += row.recuperacaoSem;
        totRecAnual += row.recuperacaoAnual;
        totTrim += row.premioTrim;
      }
      if (row.atingiu) nAtingiu++;
    }
    return {
      mesIdx: mesIdx | 0,
      linhas: out,
      totais: {
        premio: totPremio,
        comissao: totComissao,
        totalMes: totMes,
        recuperacao: totRec,
        recuperacaoTrim: totRecTrim,
        recuperacaoSem: totRecSem,
        recuperacaoAnual: totRecAnual,
        premioTrim: totTrim,
        nAtingiu: nAtingiu,
        n: out.length,
      },
    };
  }

  // ── Agregação vendas/objectivo a partir do quadro ──────────────

  function peHost() {
    return (typeof window !== 'undefined') ? window : (typeof globalThis !== 'undefined' ? globalThis : {});
  }

  /** YYYY-MM → mês 1–12 (periodoComparacaoQuadro usa 1–12, NÃO 0–11). */
  function premiosYmParaMesAno(ym) {
    var s = String(ym || '');
    var y = parseInt(s.slice(0, 4), 10);
    var m = parseInt(s.slice(5, 7), 10);
    return { ano: y, mes: m };
  }

  function peSomarCanal(quadro, ym, empresa, canal, nomes, cods) {
    var h = peHost();
    var ma = premiosYmParaMesAno(ym);
    // periodoComparacaoQuadro(mes, ano) espera mês 1–12 (igual ao menu Vendas).
    var periodo = (typeof h.periodoComparacaoQuadro === 'function' && ma.mes >= 1 && ma.mes <= 12)
      ? h.periodoComparacaoQuadro(ma.mes, ma.ano)
      : { ym: ym, ymsSel: [ym] };
    var nomeMap = null;
    if (nomes && nomes.length) {
      nomeMap = {};
      for (var i = 0; i < nomes.length; i++) nomeMap[nomes[i]] = 1;
    }
    var met = (typeof h.metricasMenuCanal === 'function')
      ? h.metricasMenuCanal(quadro, periodo, empresa, canal, nomeMap, cods || null)
      : { n: 0, nTem: false };
    var obj = null;
    if (typeof h.objetivoPessoasNosMeses === 'function' && nomes && nomes.length) {
      obj = h.objetivoPessoasNosMeses(empresa, canal, nomes, [ym]);
    } else if (typeof h.objetivoCanalMes === 'function' && (!nomes || !nomes.length)) {
      obj = h.objetivoCanalMes(empresa, canal, ym);
    }
    return { vendas: met.n, temVendas: !!met.nTem, obj: obj };
  }

  function peMergeParts(parts) {
    var vendas = 0;
    var temVendas = false;
    var obj = 0;
    var temObj = false;
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      if (!p) continue;
      if (p.temVendas) { temVendas = true; vendas += Number(p.vendas) || 0; }
      if (p.obj != null && Number.isFinite(+p.obj)) { temObj = true; obj += +p.obj; }
    }
    return { vendas: temVendas ? vendas : 0, temVendas: temVendas, obj: temObj ? obj : null };
  }

  function peCodsHoreca(canal, nomes) {
    var h = peHost();
    var cods = {};
    if (typeof h.codsDoNomeHoreca !== 'function') return cods;
    var lista = Array.isArray(nomes) ? nomes : [nomes];
    for (var i = 0; i < lista.length; i++) {
      var c = h.codsDoNomeHoreca(canal, lista[i]) || {};
      var keys = Object.keys(c);
      for (var k = 0; k < keys.length; k++) cods[keys[k]] = 1;
    }
    return cods;
  }

  function peEquipaFilipe() {
    var h = peHost();
    if (typeof h.expandirVendedoresEscolha === 'function') {
      return h.expandirVendedoresEscolha(['Filipe Neves']);
    }
    return ['Filipe Neves', 'Daniela Santos', 'Paulo Fontes', 'Hélcio Grégio'];
  }

  /**
   * Vendas + objectivo de uma pessoa num mês (YYYY-MM), a partir do vendas_quadro.
   */
  function premiosVendasObjScope(quadro, ym, scope) {
    var h = peHost();
    var DFB = 'Delta Foods Brasil';
    var QB = 'Q Brasil';
    var parts = [];

    if (scope === 'marcio') {
      parts.push(peSomarCanal(quadro, ym, DFB, 'Lojas online', ['Marcio Gorga']));
      parts.push(peSomarCanal(quadro, ym, DFB, 'Site próprio', ['Marcio Gorga']));
      parts.push(peSomarCanal(quadro, ym, DFB, 'Institucional', ['Marcio Gorga']));
      parts.push(peSomarCanal(quadro, ym, QB, 'Restauração', ['Marcio Gorga']));
      return peMergeParts(parts);
    }
    if (scope === 'massimo') {
      var eqM = (typeof h.expandirVendedoresEscolha === 'function')
        ? h.expandirVendedoresEscolha(['Massimo Bottello'])
        : ['Massimo Bottello', 'Eduardo Madeira'];
      parts.push(peSomarCanal(quadro, ym, DFB, 'Distribuidores regionais', eqM));
      parts.push(peSomarCanal(quadro, ym, QB, 'Distribuidores regionais', eqM));
      // Objectivo Massimo = canal inteiro (não somar Eduardo)
      var o1 = typeof h.objetivoCanalMes === 'function' ? h.objetivoCanalMes(DFB, 'Distribuidores regionais', ym) : null;
      var o2 = typeof h.objetivoCanalMes === 'function' ? h.objetivoCanalMes(QB, 'Distribuidores regionais', ym) : null;
      var merged = peMergeParts(parts);
      var obj = 0;
      var temObj = false;
      if (o1 != null) { obj += +o1; temObj = true; }
      if (o2 != null) { obj += +o2; temObj = true; }
      merged.obj = temObj ? obj : null;
      return merged;
    }
    if (scope === 'eduardo') {
      return peSomarCanal(quadro, ym, DFB, 'Distribuidores regionais', ['Eduardo Madeira']);
    }
    if (scope === 'diogo') {
      parts.push(peSomarCanal(quadro, ym, DFB, 'Retalho moderno', ['Diogo Oliveira']));
      parts.push(peSomarCanal(quadro, ym, DFB, 'Distribuidores de retalho', ['Diogo Oliveira']));
      parts.push(peSomarCanal(quadro, ym, QB, 'Retalho moderno', ['Diogo Oliveira']));
      parts.push(peSomarCanal(quadro, ym, QB, 'Distribuidores de retalho', ['Diogo Oliveira']));
      return peMergeParts(parts);
    }
    if (scope === 'filipe_equipa') {
      var eq = peEquipaFilipe();
      var canaisH = ['Restauração', 'Institucional'];
      for (var i = 0; i < canaisH.length; i++) {
        var canal = canaisH[i];
        var cods = peCodsHoreca(canal, eq);
        var met = peSomarCanal(quadro, ym, DFB, canal, eq, cods);
        // Objectivo Filipe ele+equipa = canal Horeca completo
        if (typeof h.objetivoCanalHorecaMenu === 'function') {
          met.obj = h.objetivoCanalHorecaMenu(DFB, canal, ym);
        }
        parts.push(met);
      }
      return peMergeParts(parts);
    }
    if (scope === 'helcio' || scope === 'daniela' || scope === 'paulo') {
      var nome = scope === 'helcio' ? 'Hélcio Grégio'
        : (scope === 'daniela' ? 'Daniela Santos' : 'Paulo Fontes');
      var canais = ['Restauração', 'Institucional'];
      for (var j = 0; j < canais.length; j++) {
        var c2 = canais[j];
        var cods2 = peCodsHoreca(c2, [nome]);
        var met2 = peSomarCanal(quadro, ym, DFB, c2, [nome], cods2);
        if (typeof h.objetivoVendedorHorecaMenu === 'function') {
          met2.obj = h.objetivoVendedorHorecaMenu(DFB, c2, nome, ym);
        }
        parts.push(met2);
      }
      return peMergeParts(parts);
    }
    return { vendas: 0, temVendas: false, obj: null };
  }

  function premiosSerieAno(quadro, ano, pessoaCfg) {
    var serie = [];
    for (var m = 1; m <= 12; m++) {
      var ym = String(ano) + '-' + String(m).padStart(2, '0');
      var cell = premiosVendasObjScope(quadro, ym, pessoaCfg.scope);
      serie.push(cell);
    }
    return serie;
  }

  function premiosMontarSeries(quadro, ano) {
    var map = {};
    for (var i = 0; i < PREMIOS_EQUIPA_PESSOAS.length; i++) {
      var p = PREMIOS_EQUIPA_PESSOAS[i];
      map[p.id] = premiosSerieAno(quadro, ano, p);
    }
    return map;
  }

  /** Tecto anual de prémios (12×mensal + 4×trim). Comissão não entra. */
  function premiosTectoAnual(cfg) {
    return (Number(cfg.mensal) || 0) * 12 + (Number(cfg.trim) || 0) * 4;
  }

  /** Tecto de prémios de Jan até mesIdx (0–11), inclusive. */
  function premiosTectoAteMes(cfg, mesIdx) {
    var mi = mesIdx | 0;
    if (mi < 0) return 0;
    if (mi > 11) mi = 11;
    var nMes = mi + 1;
    var nTrim = 0;
    for (var m = 2; m <= mi; m += 3) nTrim++;
    return (Number(cfg.mensal) || 0) * nMes + (Number(cfg.trim) || 0) * nTrim;
  }

  /** Prémios ganhos (mensal + trim + recuperação; sem comissão) até mesIdx. */
  function premiosGanhosAteMes(cfg, serie, mesIdx) {
    var ganho = 0;
    var mi = mesIdx | 0;
    for (var m = 0; m <= mi; m++) {
      var row = premiosCalcularPessoaMes(cfg, serie, m);
      ganho += Number(row.premio) || 0;
      if (row.ehFechoTrim) {
        ganho += Number(row.premioTrim) || 0;
        ganho += Number(row.recuperacao) || 0;
      }
    }
    return ganho;
  }

  /** % prémio do mês: só o mensal ÷ valor mensal (0 ou 100%). */
  function premiosScoreMesPct(cfg, serie, mesIdx) {
    var row = premiosCalcularPessoaMes(cfg, serie, mesIdx);
    var tec = Number(cfg.mensal) || 0;
    if (tec <= 0) return null;
    return (Number(row.premio) || 0) / tec;
  }

  /**
   * Scorecard anual: só % — prémios ganhos ÷ tecto possível (comissões fora).
   * Colunas Jan…Dez + Acum. até ao mês seleccionado.
   */
  function premiosCalcularScorecard(pessoasCfg, seriesPorId, ateMesIdx) {
    var lista = Array.isArray(pessoasCfg) ? pessoasCfg : PREMIOS_EQUIPA_PESSOAS;
    var ate = ateMesIdx == null ? 11 : (ateMesIdx | 0);
    if (ate < 0) ate = 0;
    if (ate > 11) ate = 11;
    var out = [];
    for (var i = 0; i < lista.length; i++) {
      var cfg = lista[i];
      var serie = (seriesPorId && seriesPorId[cfg.id]) || [];
      var mesesPct = [];
      for (var m = 0; m < 12; m++) {
        mesesPct.push(m <= ate ? premiosScoreMesPct(cfg, serie, m) : null);
      }
      var ganhos = premiosGanhosAteMes(cfg, serie, ate);
      var tecto = premiosTectoAteMes(cfg, ate);
      var acumPct = tecto > 0 ? ganhos / tecto : null;
      out.push({
        id: cfg.id,
        nome: cfg.nome,
        mesesPct: mesesPct,
        ganhos: ganhos,
        tecto: tecto,
        acumPct: acumPct,
        tectoAno: premiosTectoAnual(cfg),
      });
    }
    out.sort(function (a, b) {
      var va = a.acumPct == null ? -1 : a.acumPct;
      var vb = b.acumPct == null ? -1 : b.acumPct;
      return vb - va;
    });
    return { ateMesIdx: ate, linhas: out };
  }

  /** Total a pagar de um mês: no fecho trim entra prémio trim. + recuperações. */
  function premiosTotalAPagarLinha(row) {
    if (!row) return 0;
    if (row.ehFechoTrim && row.totalFecho != null && Number.isFinite(+row.totalFecho)) return +row.totalFecho;
    var t = Number(row.totalMes);
    return Number.isFinite(t) ? t : 0;
  }

  function peAcumSomar(linhas) {
    var lista = Array.isArray(linhas) ? linhas : [];
    var meses = [];
    for (var m = 0; m < 12; m++) meses.push({ pagar: 0, tem: false });
    var t = {
      premio: 0,
      comissao: 0,
      premioTrim: 0,
      recuperacaoTrim: 0,
      recuperacaoSem: 0,
      recuperacaoAnual: 0,
      recuperacao: 0,
      total: 0,
      meses: meses,
    };
    for (var i = 0; i < lista.length; i++) {
      var r = lista[i];
      t.premio += Number(r.premio) || 0;
      t.comissao += Number(r.comissao) || 0;
      t.premioTrim += Number(r.premioTrim) || 0;
      t.recuperacaoTrim += Number(r.recuperacaoTrim) || 0;
      t.recuperacaoSem += Number(r.recuperacaoSem) || 0;
      t.recuperacaoAnual += Number(r.recuperacaoAnual) || 0;
      t.recuperacao += Number(r.recuperacao) || 0;
      t.total += Number(r.total) || 0;
      var ms = r.meses || [];
      for (var k = 0; k < 12; k++) {
        var cel = ms[k] || {};
        if (cel.tem) {
          t.meses[k].tem = true;
          t.meses[k].pagar += Number(cel.pagar) || 0;
        }
      }
    }
    return t;
  }

  /** Ano e mês (0–11) no calendário de São Paulo. O fecho do prémio segue esse mês. */
  function premiosHojeAnoMes(agora) {
    var d = agora || new Date();
    try {
      var fmt = new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/Sao_Paulo',
        year: 'numeric',
        month: 'numeric',
      });
      var parts = fmt.formatToParts(d);
      var ano = 0;
      var mes = 0;
      for (var i = 0; i < parts.length; i++) {
        if (parts[i].type === 'year') ano = parseInt(parts[i].value, 10);
        if (parts[i].type === 'month') mes = parseInt(parts[i].value, 10);
      }
      if (ano && mes >= 1 && mes <= 12) return { ano: ano, mesIdx: mes - 1 };
    } catch (e) { /* calendário local */ }
    return { ano: d.getFullYear(), mesIdx: d.getMonth() };
  }

  /**
   * Acumulado do ano até ateMesIdx (0–11), inclusive.
   * Só entram meses já fechados. O mês corrente (calendário de São Paulo) fica a zero:
   * o prémio só é pago depois do fecho, mesmo que a meta deste mês já esteja atingida.
   * Meses ainda não chegados e meses depois de ateMesIdx ficam de fora.
   * opts.ano + opts.agora definem qual é o mês aberto. Sem opts.ano, nenhum mês é zerado
   * (útil para um ano já encerrado quando o chamador não passa a data).
   */
  function premiosCalcularAcumulado(pessoasCfg, seriesPorId, ateMesIdx, opts) {
    var o = opts || {};
    var lista = Array.isArray(pessoasCfg) ? pessoasCfg : PREMIOS_EQUIPA_PESSOAS;
    var ate = ateMesIdx == null ? 11 : (ateMesIdx | 0);
    if (ate < 0) ate = 0;
    if (ate > 11) ate = 11;
    var ano = o.ano == null || o.ano === '' ? null : (o.ano | 0);
    var hoje = premiosHojeAnoMes(o.agora || new Date());
    var mesmoAno = ano != null && hoje.ano === ano;
    var abertoIdx = mesmoAno ? hoje.mesIdx : null;
    var mesAbertoIdx = (abertoIdx != null && abertoIdx >= 0 && abertoIdx <= ate) ? abertoIdx : null;
    var anoFuturo = ano != null && ano > hoje.ano;
    var linhas = [];
    for (var i = 0; i < lista.length; i++) {
      var cfg = lista[i];
      var serie = (seriesPorId && seriesPorId[cfg.id]) || [];
      var acc = {
        id: cfg.id,
        nome: cfg.nome,
        comissaoCfg: !!cfg.comissao,
        premio: 0,
        comissao: 0,
        premioTrim: 0,
        recuperacaoTrim: 0,
        recuperacaoSem: 0,
        recuperacaoAnual: 0,
        recuperacao: 0,
        total: 0,
        meses: [],
      };
      for (var m = 0; m < 12; m++) {
        if (m > ate || anoFuturo || (mesmoAno && abertoIdx != null && m > abertoIdx)) {
          acc.meses.push({ pagar: 0, tem: false, futuro: true, aberto: false });
          continue;
        }
        if (mesAbertoIdx != null && m === mesAbertoIdx) {
          acc.meses.push({ pagar: 0, tem: true, futuro: false, aberto: true });
          continue;
        }
        var row = premiosCalcularPessoaMes(cfg, serie, m);
        var pagar = premiosTotalAPagarLinha(row);
        var tem = !!(row.temVendas || (row.obj != null && Number.isFinite(+row.obj)) || pagar > 0);
        acc.meses.push({ pagar: pagar, tem: tem, futuro: false, aberto: false });
        acc.premio += Number(row.premio) || 0;
        acc.comissao += Number(row.comissao) || 0;
        if (row.ehFechoTrim) {
          acc.premioTrim += Number(row.premioTrim) || 0;
          acc.recuperacaoTrim += Number(row.recuperacaoTrim) || 0;
          acc.recuperacaoSem += Number(row.recuperacaoSem) || 0;
          acc.recuperacaoAnual += Number(row.recuperacaoAnual) || 0;
        }
        acc.total += pagar;
      }
      acc.recuperacao = acc.recuperacaoTrim + acc.recuperacaoSem + acc.recuperacaoAnual;
      linhas.push(acc);
    }
    return {
      ateMesIdx: ate,
      mesAbertoIdx: mesAbertoIdx,
      linhas: linhas,
      totais: peAcumSomar(linhas),
    };
  }

  // ── UI ────────────────────────────────────────────────────────

  function peEsc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function peRs(n) {
    if (n == null || !Number.isFinite(+n)) return '—';
    return (+n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }

  /** Formata variação vs obj: «+18,6%» / «−3%» (não base 100). */
  function peFmtVarObj(varPct) {
    if (varPct == null || !Number.isFinite(+varPct)) return '—';
    var p = (+varPct) * 100;
    var abs = Math.abs(p).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
    if (p > 0) return '+' + abs + '%';
    if (p < 0) return '−' + abs + '%';
    return '0%';
  }

  /** Aceita cumprimento (vendas/obj) ou já a variação; mostra sempre vs objectivo. */
  function pePct(cumprimentoOuVar, jaEVar) {
    if (cumprimentoOuVar == null || !Number.isFinite(+cumprimentoOuVar)) return '—';
    var v = jaEVar ? +cumprimentoOuVar : (+cumprimentoOuVar - 1);
    return peFmtVarObj(v);
  }

  function peFillMesAno() {
    var mesEl = document.getElementById('pe-mes');
    var anoEl = document.getElementById('pe-ano');
    if (!mesEl || !anoEl) return;
    var now = new Date();
    if (_peMes == null) _peMes = now.getMonth();
    if (_peAno == null) _peAno = now.getFullYear();
    if (!mesEl.options.length) {
      for (var i = 0; i < 12; i++) {
        var o = document.createElement('option');
        o.value = String(i);
        o.textContent = PREMIOS_MESES[i];
        mesEl.appendChild(o);
      }
    }
    if (!anoEl.options.length) {
      for (var y = now.getFullYear(); y >= 2025; y--) {
        var oy = document.createElement('option');
        oy.value = String(y);
        oy.textContent = String(y);
        anoEl.appendChild(oy);
      }
    }
    mesEl.value = String(_peMes);
    anoEl.value = String(_peAno);
  }

  function peFiltroLabel(id) {
    if (id === 'atingiu') return 'Atingiram meta';
    if (id === 'premio') return 'Prémios';
    if (id === 'comissao') return 'Comissões';
    if (id === 'trim') return 'Prémio trim.';
    if (id === 'rec') return 'Recuperação';
    if (id === 'rec-trim') return 'Rec. trim.';
    if (id === 'rec-sem') return 'Rec. semestral';
    if (id === 'rec-anual') return 'Rec. anual';
    return id || '';
  }

  function peSumCell(id, label, texto, numero, modo) {
    var filtrar = modo === 'filtro' && numero != null && Number(numero) !== 0;
    var nav = modo === 'nav';
    var ok = filtrar || nav;
    var estilo = ok ? ' style="cursor:pointer;"' : '';
    var onclick = '';
    if (nav) onclick = ' onclick="showPremiosEquipaSub(\'acumulado\')"';
    else if (filtrar) onclick = ' onclick="premiosEquipaFiltrarResumo(\'' + peEsc(id) + '\')"';
    var valorStyle = ok
      ? 'font-size:16px;font-weight:600;text-decoration:underline;'
      : 'font-size:16px;font-weight:600;';
    var title = nav ? ' title="Só meses já fechados. O mês corrente fica a zero até ao pagamento."' : '';
    return '<div class="pe-sum-cell"' + estilo + onclick + title + '>'
      + '<div style="font-size:11px;color:var(--muted,#6b7280);">' + peEsc(label) + '</div>'
      + '<div style="' + valorStyle + '">' + texto + '</div></div>';
  }

  function peBannerFiltro(filtro) {
    if (!filtro) return '';
    return '<div class="vq-banner" style="margin-bottom:10px;"><span>Filtro resumo: <strong>'
      + peEsc(peFiltroLabel(filtro)) + '</strong></span>'
      + '<button type="button" class="btn btn-secondary btn-sm" onclick="premiosEquipaFiltrarResumo(\'\')">Limpar</button></div>';
  }

  function peResumoHtml(modelo, acum) {
    var t = modelo.totais;
    var filtro = _peFiltroId;
    var atingTxt = t.nAtingiu + ' / ' + t.n;
    var html = '<div style="display:flex;flex-wrap:wrap;gap:16px;margin-bottom:14px;">'
      + peSumCell('atingiu', 'Atingiram meta', atingTxt, t.nAtingiu, 'filtro')
      + peSumCell('premio', 'Prémios mês', peRs(t.premio), t.premio, 'filtro')
      + peSumCell('comissao', 'Comissões 2,3%', peRs(t.comissao), t.comissao, 'filtro')
      + peSumCell('total', 'Total a pagar', peRs(t.totalMes), t.totalMes, 'texto');
    if (acum && acum.totais) {
      html += peSumCell('acumulado', 'Acumulado (meses fechados)', peRs(acum.totais.total), acum.totais.total, 'nav');
    }
    if (modelo.linhas[0] && modelo.linhas[0].ehFechoTrim) {
      html += peSumCell('trim', 'Prémio trim.', peRs(t.premioTrim), t.premioTrim, 'filtro')
        + peSumCell('rec', 'Recuperação', peRs(t.recuperacao), t.recuperacao, 'filtro');
      if (modelo.linhas[0].ehFechoSem) {
        html += peSumCell('rec-sem', 'Rec. semestral', peRs(t.recuperacaoSem), t.recuperacaoSem, 'filtro');
      }
      if (modelo.linhas[0].ehFechoAnual) {
        html += peSumCell('rec-anual', 'Rec. anual', peRs(t.recuperacaoAnual), t.recuperacaoAnual, 'filtro');
      }
    }
    html += '</div>';
    html += peBannerFiltro(filtro);
    return html;
  }

  function peLinhaPassaFiltro(row) {
    var f = _peFiltroId;
    if (!f) return true;
    if (f === 'atingiu') return !!row.atingiu;
    if (f === 'premio') return row.premio > 0;
    if (f === 'comissao') return row.comissao > 0;
    if (f === 'trim') return row.premioTrim > 0;
    if (f === 'rec') return row.recuperacao > 0;
    if (f === 'rec-sem') return row.recuperacaoSem > 0;
    if (f === 'rec-anual') return row.recuperacaoAnual > 0;
    return true;
  }

  function peFmtScorePct(pct) {
    if (pct == null || !Number.isFinite(+pct)) return '—';
    return ((+pct) * 100).toLocaleString('pt-BR', { maximumFractionDigits: 0 }) + '%';
  }

  function peTabelaHtml(modelo) {
    var fecho = modelo.linhas[0] && modelo.linhas[0].ehFechoTrim;
    // Sempre «Total a Pagar»: no mês normal = prémio+comissões; no fecho trim = totalFecho.
    var head = '<tr style="background:var(--bg-secondary);">'
      + '<th style="text-align:left;padding:8px 10px;">Vendedor</th>'
      + '<th style="text-align:right;padding:8px 10px;">Vendas</th>'
      + '<th style="text-align:right;padding:8px 10px;">Objectivo</th>'
      + '<th style="text-align:right;padding:8px 10px;">Var. obj. %</th>'
      + '<th style="text-align:right;padding:8px 10px;">Prémio</th>'
      + '<th style="text-align:right;padding:8px 10px;">Comissão</th>';
    var fechoSem = fecho && modelo.linhas[0].ehFechoSem;
    var fechoAnual = fecho && modelo.linhas[0].ehFechoAnual;
    if (fecho) {
      head += '<th style="text-align:right;padding:8px 10px;">Var. trim. %</th>'
        + '<th style="text-align:right;padding:8px 10px;">Prémio trim.</th>'
        + '<th style="text-align:right;padding:8px 10px;">Rec. trim.</th>';
      if (fechoSem) {
        head += '<th style="text-align:right;padding:8px 10px;">Var. sem. %</th>'
          + '<th style="text-align:right;padding:8px 10px;">Rec. sem.</th>';
      }
      if (fechoAnual) {
        head += '<th style="text-align:right;padding:8px 10px;">Var. ano %</th>'
          + '<th style="text-align:right;padding:8px 10px;">Rec. anual</th>';
      }
    }
    head += '<th style="text-align:right;padding:8px 10px;">Total a Pagar</th></tr>';
    var body = '';
    var linhas = modelo.linhas.filter(peLinhaPassaFiltro);
    for (var i = 0; i < linhas.length; i++) {
      var r = linhas[i];
      var pctCls = r.atingiu ? 'color:#166534;font-weight:600;' : (r.varPct != null ? 'color:#b45309;' : '');
      body += '<tr style="border-bottom:1px solid var(--border);">'
        + '<td style="padding:8px 10px;">' + peEsc(r.nome)
        + (r.comissaoCfg ? ' <span style="font-size:11px;color:var(--muted);">(+2,3%)</span>' : '')
        + (r.id === 'filipe' ? ' <span style="font-size:11px;color:var(--muted);">ele+equipa</span>' : '')
        + '</td>'
        + '<td style="padding:8px 10px;text-align:right;">' + (r.temVendas ? peRs(r.vendas) : '—') + '</td>'
        + '<td style="padding:8px 10px;text-align:right;">' + peRs(r.obj) + '</td>'
        + '<td style="padding:8px 10px;text-align:right;' + pctCls + '">' + peFmtVarObj(r.varPct) + '</td>'
        + '<td style="padding:8px 10px;text-align:right;font-weight:600;">' + peRs(r.premio) + '</td>'
        + '<td style="padding:8px 10px;text-align:right;">' + (r.comissaoCfg ? peRs(r.comissao) : '—') + '</td>';
      if (fecho) {
        var trimCls = r.atingiuTrim ? 'color:#166534;font-weight:600;' : (r.varPctTrim != null ? 'color:#b45309;' : '');
        body += '<td style="padding:8px 10px;text-align:right;' + trimCls + '">' + peFmtVarObj(r.varPctTrim) + '</td>'
          + '<td style="padding:8px 10px;text-align:right;">' + peRs(r.premioTrim) + '</td>'
          + '<td style="padding:8px 10px;text-align:right;">' + peRs(r.recuperacaoTrim) + '</td>';
        if (fechoSem) {
          var semCls = r.atingiuSem ? 'color:#166534;font-weight:600;' : (r.varPctSem != null ? 'color:#b45309;' : '');
          body += '<td style="padding:8px 10px;text-align:right;' + semCls + '">' + peFmtVarObj(r.varPctSem) + '</td>'
            + '<td style="padding:8px 10px;text-align:right;">' + peRs(r.recuperacaoSem) + '</td>';
        }
        if (fechoAnual) {
          var anoCls = r.atingiuAno ? 'color:#166534;font-weight:600;' : (r.varPctAno != null ? 'color:#b45309;' : '');
          body += '<td style="padding:8px 10px;text-align:right;' + anoCls + '">' + peFmtVarObj(r.varPctAno) + '</td>'
            + '<td style="padding:8px 10px;text-align:right;">' + peRs(r.recuperacaoAnual) + '</td>';
        }
        body += '<td style="padding:8px 10px;text-align:right;font-weight:700;">' + peRs(r.totalFecho) + '</td>';
      } else {
        body += '<td style="padding:8px 10px;text-align:right;font-weight:700;">' + peRs(r.totalMes) + '</td>';
      }
      body += '</tr>';
    }
    var nCols = fecho ? (10 + (fechoSem ? 2 : 0) + (fechoAnual ? 2 : 0)) : 7;
    if (!linhas.length) {
      body = '<tr><td colspan="' + nCols + '" style="padding:24px;text-align:center;color:var(--muted);">Nenhuma linha neste filtro.</td></tr>';
    }
    return '<div style="overflow:auto;"><table style="width:100%;border-collapse:collapse;font-size:13px;">'
      + '<thead>' + head + '</thead><tbody>' + body + '</tbody></table></div>';
  }

  function peScorecardTabelaHtml(score, opts) {
    var o = opts || {};
    var email = !!o.email;
    var td = email
      ? 'border:1px solid #d1d5db;padding:6px 8px;font-family:Calibri,Arial,sans-serif;font-size:12px;'
      : 'padding:8px 6px;';
    var th = email
      ? td + 'background:#c8102e;color:#ffffff;font-weight:700;'
      : 'background:var(--bg-secondary);padding:8px 6px;';
    var head = '<tr' + (email ? '' : ' style="background:var(--bg-secondary);"') + '>'
      + '<th style="' + (email ? th + 'text-align:left;' : th + 'text-align:left;position:sticky;left:0;background:var(--bg-secondary);') + '">Vendedor</th>';
    for (var m = 0; m < 12; m++) {
      head += '<th style="' + th + 'text-align:right;">' + peEsc(PREMIOS_MESES[m].slice(0, 3)) + '</th>';
    }
    head += '<th style="' + th + 'text-align:right;font-weight:700;">Acum.</th></tr>';
    var body = '';
    for (var i = 0; i < score.linhas.length; i++) {
      var r = score.linhas[i];
      body += '<tr' + (email ? '' : ' style="border-bottom:1px solid var(--border);"') + '>'
        + '<td style="' + td + (email ? 'text-align:left;' : 'position:sticky;left:0;background:var(--bg);font-weight:600;') + '">' + peEsc(r.nome) + '</td>';
      for (var j = 0; j < 12; j++) {
        var p = r.mesesPct[j];
        var cls = '';
        if (p != null) cls = p >= 1 ? 'color:#166534;font-weight:600;' : (p > 0 ? 'color:#166534;' : 'color:#b45309;');
        body += '<td style="' + td + 'text-align:right;' + cls + '">' + peFmtScorePct(p) + '</td>';
      }
      var aCls = r.acumPct != null && r.acumPct >= 0.5 ? 'color:#166534;font-weight:700;' : 'font-weight:700;';
      body += '<td style="' + td + 'text-align:right;' + aCls + '">' + peFmtScorePct(r.acumPct) + '</td></tr>';
    }
    var tableStyle = email
      ? 'border-collapse:collapse;border:1px solid #c8102e;margin:0;'
      : 'width:100%;border-collapse:collapse;font-size:12px;';
    return '<table cellpadding="0" cellspacing="0" style="' + tableStyle + '">'
      + '<thead>' + head + '</thead><tbody>' + body + '</tbody></table>';
  }

  function peScorecardHtml(score) {
    var ate = score.ateMesIdx | 0;
    var mesAte = PREMIOS_MESES[ate] || '';
    return '<p style="font-size:12px;color:var(--muted);margin:0 0 10px;line-height:1.45;">'
      + '% de prémios ganhos ÷ tecto possível (só prémios — comissões 2,3% fora). '
      + 'Acumulado até <strong>' + peEsc(mesAte) + '</strong>. Ordenado pelo acumulado.</p>'
      + '<div style="overflow:auto;">' + peScorecardTabelaHtml(score, { email: false }) + '</div>';
  }

  function peAcumPassa(row, filtro) {
    var f = filtro || '';
    if (!f) return true;
    if (f === 'premio') return (Number(row.premio) || 0) > 0;
    if (f === 'comissao') return (Number(row.comissao) || 0) > 0;
    if (f === 'trim') return (Number(row.premioTrim) || 0) > 0;
    if (f === 'rec-trim') return (Number(row.recuperacaoTrim) || 0) > 0;
    if (f === 'rec') return (Number(row.recuperacao) || 0) > 0;
    if (f === 'rec-sem') return (Number(row.recuperacaoSem) || 0) > 0;
    if (f === 'rec-anual') return (Number(row.recuperacaoAnual) || 0) > 0;
    return true;
  }

  function peAcumVisiveis(acum, filtro) {
    var linhas = (acum && acum.linhas) || [];
    var out = [];
    for (var i = 0; i < linhas.length; i++) {
      if (peAcumPassa(linhas[i], filtro)) out.push(linhas[i]);
    }
    return out;
  }

  function peNomeHtml(r, email) {
    var nome = peEsc(r.nome) + (r.id === 'filipe' ? (email ? ' (ele+equipa)' : ' <span style="font-size:11px;color:var(--muted,#6b7280);">ele+equipa</span>') : '');
    if (!email && r.comissaoCfg) {
      nome += ' <span style="font-size:11px;color:var(--muted,#6b7280);">(+2,3%)</span>';
    }
    return nome;
  }

  function peEstilosTabela(email) {
    if (email) {
      var td = 'border:1px solid #d1d5db;padding:6px 8px;font-family:Calibri,Arial,sans-serif;font-size:12px;';
      return {
        td: td,
        th: td + 'background:#c8102e;color:#ffffff;font-weight:700;',
        table: 'border-collapse:collapse;border:1px solid #c8102e;margin:0 0 16px;',
        tr: '',
        totalBg: 'font-weight:700;background:#f3f4f6;',
        sticky: '',
        corPos: '',
      };
    }
    return {
      td: 'padding:8px 8px;white-space:nowrap;',
      th: 'background:var(--bg-secondary,#f3f4f6);padding:8px 8px;white-space:nowrap;',
      table: 'width:100%;border-collapse:collapse;font-size:13px;',
      tr: 'border-bottom:1px solid var(--border,#e5e7eb);',
      totalBg: 'font-weight:700;background:var(--bg-secondary,#f3f4f6);',
      sticky: 'position:sticky;left:0;background:var(--bg,#fff);z-index:1;',
      corPos: 'color:#166534;',
    };
  }

  function peDinheiroCelula(n, st, extra) {
    var v = Number(n) || 0;
    var cor = v > 0 ? (st.corPos || '') : '';
    return '<td style="' + st.td + 'text-align:right;' + cor + (extra || '') + '">' + peRs(v) + '</td>';
  }

  function peAcumResumoHtml(acum, filtro) {
    var t = (acum && acum.totais) || {};
    var html = '<div style="display:flex;flex-wrap:wrap;gap:16px;margin-bottom:14px;">'
      + peSumCell('premio', 'Prémios mensais', peRs(t.premio), t.premio, 'filtro')
      + peSumCell('comissao', 'Comissões 2,3%', peRs(t.comissao), t.comissao, 'filtro')
      + peSumCell('trim', 'Prémios trim.', peRs(t.premioTrim), t.premioTrim, 'filtro')
      + peSumCell('rec-trim', 'Rec. trim.', peRs(t.recuperacaoTrim), t.recuperacaoTrim, 'filtro')
      + peSumCell('rec-sem', 'Rec. semestral', peRs(t.recuperacaoSem), t.recuperacaoSem, 'filtro')
      + peSumCell('rec-anual', 'Rec. anual', peRs(t.recuperacaoAnual), t.recuperacaoAnual, 'filtro')
      + peSumCell('total', 'Total acumulado', peRs(t.total), t.total, 'texto')
      + '</div>';
    html += peBannerFiltro(filtro);
    return html;
  }

  function peAcumTabelaRubricas(acum, opts) {
    var o = opts || {};
    var email = !!o.email;
    var st = peEstilosTabela(email);
    var vis = email ? ((acum && acum.linhas) || []) : peAcumVisiveis(acum, o.filtro);
    var tot = email ? ((acum && acum.totais) || peAcumSomar(vis)) : peAcumSomar(vis);
    var cols = ['Vendedor', 'Prémios mensais', 'Comissões', 'Prémio trim.', 'Rec. trim.', 'Rec. sem.', 'Rec. anual', 'Total acumulado'];
    var head = '<tr' + (email ? '' : ' style="background:var(--bg-secondary,#f3f4f6);"') + '>';
    for (var c = 0; c < cols.length; c++) {
      var align = c === 0 ? 'left' : 'right';
      var sticky = !email && c === 0 ? st.sticky + 'background:var(--bg-secondary,#f3f4f6);' : '';
      head += '<th style="' + st.th + 'text-align:' + align + ';' + sticky + '">' + peEsc(cols[c]) + '</th>';
    }
    head += '</tr>';
    var body = '';
    if (!vis.length) {
      body = '<tr><td colspan="' + cols.length + '" style="' + st.td + 'text-align:center;color:var(--muted,#6b7280);">Nenhuma linha neste filtro.</td></tr>';
    } else {
      for (var i = 0; i < vis.length; i++) {
        var r = vis[i];
        body += '<tr' + (st.tr ? ' style="' + st.tr + '"' : '') + '>'
          + '<td style="' + st.td + 'text-align:left;' + (email ? '' : st.sticky) + '">' + peNomeHtml(r, email) + '</td>'
          + peDinheiroCelula(r.premio, st)
          + (r.comissaoCfg
            ? peDinheiroCelula(r.comissao, st)
            : '<td style="' + st.td + 'text-align:right;color:var(--muted,#6b7280);">—</td>')
          + peDinheiroCelula(r.premioTrim, st)
          + peDinheiroCelula(r.recuperacaoTrim, st)
          + peDinheiroCelula(r.recuperacaoSem, st)
          + peDinheiroCelula(r.recuperacaoAnual, st)
          + peDinheiroCelula(r.total, st, 'font-weight:700;')
          + '</tr>';
      }
      body += '<tr style="' + st.totalBg + '">'
        + '<td style="' + st.td + 'text-align:left;' + (email ? '' : st.sticky + 'background:var(--bg-secondary,#f3f4f6);') + '">Total</td>'
        + peDinheiroCelula(tot.premio, st)
        + peDinheiroCelula(tot.comissao, st)
        + peDinheiroCelula(tot.premioTrim, st)
        + peDinheiroCelula(tot.recuperacaoTrim, st)
        + peDinheiroCelula(tot.recuperacaoSem, st)
        + peDinheiroCelula(tot.recuperacaoAnual, st)
        + peDinheiroCelula(tot.total, st, 'font-weight:700;')
        + '</tr>';
    }
    return '<table cellpadding="0" cellspacing="0" style="' + st.table + '"><thead>' + head + '</thead><tbody>' + body + '</tbody></table>';
  }

  function peMesCelulaTxt(cel) {
    if (!cel || cel.futuro || !cel.tem) return null;
    return Number(cel.pagar) || 0;
  }

  function peAcumTabelaMeses(acum, opts) {
    var o = opts || {};
    var email = !!o.email;
    var st = peEstilosTabela(email);
    var vis = email ? ((acum && acum.linhas) || []) : peAcumVisiveis(acum, o.filtro);
    var tot = email ? ((acum && acum.totais) || peAcumSomar(vis)) : peAcumSomar(vis);
    var nCols = 14;
    var head = '<tr' + (email ? '' : ' style="background:var(--bg-secondary,#f3f4f6);"') + '>'
      + '<th style="' + st.th + 'text-align:left;' + (email ? '' : st.sticky + 'background:var(--bg-secondary,#f3f4f6);') + '">Vendedor</th>';
    for (var hm = 0; hm < 12; hm++) {
      var cabAberto = vis.length && vis[0].meses[hm] && vis[0].meses[hm].aberto;
      var tit = cabAberto ? ' title="Mês aberto — fica a zero até fechar"' : '';
      head += '<th style="' + st.th + 'text-align:right;"' + tit + '>' + peEsc(PREMIOS_MESES[hm].slice(0, 3)) + '</th>';
    }
    head += '<th style="' + st.th + 'text-align:right;font-weight:700;">Acumulado</th></tr>';
    var body = '';
    if (!vis.length) {
      body = '<tr><td colspan="' + nCols + '" style="' + st.td + 'text-align:center;color:var(--muted,#6b7280);">Nenhuma linha neste filtro.</td></tr>';
    } else {
      for (var i = 0; i < vis.length; i++) {
        var r = vis[i];
        body += '<tr' + (st.tr ? ' style="' + st.tr + '"' : '') + '>'
          + '<td style="' + st.td + 'text-align:left;font-weight:600;' + (email ? '' : st.sticky) + '">' + peNomeHtml(r, email) + '</td>';
        for (var j = 0; j < 12; j++) {
          var celMes = r.meses[j] || {};
          var val = peMesCelulaTxt(celMes);
          if (val == null) {
            body += '<td style="' + st.td + 'text-align:right;color:var(--muted,#6b7280);">—</td>';
          } else if (celMes.aberto) {
            body += '<td style="' + st.td + 'text-align:right;color:var(--muted,#6b7280);" title="Mês aberto — pago depois do fecho">' + peRs(0) + '</td>';
          } else {
            body += peDinheiroCelula(val, st);
          }
        }
        body += peDinheiroCelula(r.total, st, 'font-weight:700;') + '</tr>';
      }
      body += '<tr style="' + st.totalBg + '">'
        + '<td style="' + st.td + 'text-align:left;' + (email ? '' : st.sticky + 'background:var(--bg-secondary,#f3f4f6);') + '">Total</td>';
      for (var k = 0; k < 12; k++) {
        var tm = tot.meses[k];
        var totAberto = vis[0] && vis[0].meses[k] && vis[0].meses[k].aberto;
        if (totAberto) {
          body += '<td style="' + st.td + 'text-align:right;color:var(--muted,#6b7280);" title="Mês aberto — pago depois do fecho">' + peRs(0) + '</td>';
        } else if (!tm || !tm.tem) {
          body += '<td style="' + st.td + 'text-align:right;color:var(--muted,#6b7280);">—</td>';
        } else {
          body += peDinheiroCelula(tm.pagar, st);
        }
      }
      body += peDinheiroCelula(tot.total, st, 'font-weight:700;') + '</tr>';
    }
    return '<table cellpadding="0" cellspacing="0" style="' + st.table + '"><thead>' + head + '</thead><tbody>' + body + '</tbody></table>';
  }

  function peAcumuladoHtml(acum, ano, filtro) {
    var f = filtro != null ? String(filtro) : _peFiltroId;
    var base = acum || { ateMesIdx: 11, linhas: [], totais: {} };
    var ate = base.ateMesIdx | 0;
    var mesAte = PREMIOS_MESES[ate] || '';
    var aberto = base.mesAbertoIdx == null ? null : (base.mesAbertoIdx | 0);
    var lead;
    if (aberto != null) {
      var nomeAberto = PREMIOS_MESES[aberto] || '';
      var fechados = aberto > 0
        ? ' O acumulado soma Janeiro a <strong>' + peEsc(PREMIOS_MESES[aberto - 1]) + '</strong> de ' + peEsc(ano) + '.'
        : ' Ainda não há mês fechado em ' + peEsc(ano) + '.';
      lead = '<p style="font-size:12px;color:var(--muted,#6b7280);margin:0 0 12px;line-height:1.45;">'
        + '<strong>' + peEsc(nomeAberto) + '</strong> ainda está aberto e fica a zero: o pagamento é depois do fecho, mesmo que a meta deste mês já esteja atingida.'
        + fechados + '</p>';
    } else {
      var extra = ate < 11
        ? ' Meses depois de ' + mesAte + ' não entram neste acumulado.'
        : '';
      lead = '<p style="font-size:12px;color:var(--muted,#6b7280);margin:0 0 12px;line-height:1.45;">'
        + 'Janeiro a <strong>' + peEsc(mesAte) + '</strong> de ' + peEsc(ano)
        + '. Meses já fechados. Cada mês é o Total a pagar desse apuramento (prémio + comissão + prémio trim. + recuperações).'
        + peEsc(extra) + '</p>';
    }
    return lead
      + peAcumResumoHtml(base, f)
      + '<h3 style="font-size:14px;font-weight:600;margin:4px 0 8px;">Acumulado por rubrica</h3>'
      + '<div style="overflow:auto;">' + peAcumTabelaRubricas(base, { email: false, filtro: f }) + '</div>'
      + '<h3 style="font-size:14px;font-weight:600;margin:18px 0 8px;">Total a pagar, mês a mês</h3>'
      + '<div style="overflow:auto;">' + peAcumTabelaMeses(base, { email: false, filtro: f }) + '</div>';
  }

  function peSaudacao(agora) {
    var d = agora || new Date();
    return d.getHours() < 12 ? 'Bom dia' : 'Boa tarde';
  }

  function peMontarEmail(opts) {
    var o = opts || {};
    var modelo = o.modelo || { linhas: [], totais: {} };
    var mesIdx = o.mesIdx | 0;
    var ano = o.ano | 0;
    var mesNome = PREMIOS_MESES[mesIdx] || '';
    var saudacao = peSaudacao(o.agora);
    var remetente = String(o.remetente || '').trim();
    var frase = 'Segue abaixo a apuração do prémio referente ao mês ' + mesNome
      + ' para a devida contabilização e pagamento.';
    var fecho = modelo.linhas[0] && modelo.linhas[0].ehFechoTrim;
    var fechoSem = fecho && modelo.linhas[0].ehFechoSem;
    var fechoAnual = fecho && modelo.linhas[0].ehFechoAnual;
    var td = 'border:1px solid #d1d5db;padding:6px 10px;font-family:Calibri,Arial,sans-serif;font-size:12px;';
    var th = td + 'background:#c8102e;color:#ffffff;font-weight:700;';
    var cols = ['Vendedor', 'Vendas', 'Objectivo', 'Var. obj. %', 'Prémio', 'Comissão'];
    if (fecho) cols = cols.concat(['Var. trim. %', 'Prémio trim.', 'Rec. trim.']);
    if (fechoSem) cols = cols.concat(['Var. sem. %', 'Rec. sem.']);
    if (fechoAnual) cols = cols.concat(['Var. ano %', 'Rec. anual']);
    cols.push('Total a Pagar');
    var textIdx = { 0: 1, 3: 1 };
    if (fecho) textIdx[6] = 1;
    if (fechoSem) textIdx[9] = 1;
    if (fechoAnual) textIdx[fechoSem ? 11 : 9] = 1;
    var head = cols.map(function (c, i) {
      return '<th style="' + th + 'text-align:' + (i === 0 ? 'left' : 'right') + ';">' + peEsc(c) + '</th>';
    }).join('');
    var body = '';
    var aoaHead = cols.slice();
    var aoaRows = [aoaHead];
    for (var i = 0; i < modelo.linhas.length; i++) {
      var r = modelo.linhas[i];
      var vals = [
        r.nome + (r.id === 'filipe' ? ' (ele+equipa)' : ''),
        r.temVendas ? r.vendas : null,
        r.obj,
        peFmtVarObj(r.varPct),
        r.premio,
        r.comissaoCfg ? r.comissao : null,
      ];
      if (fecho) {
        vals.push(peFmtVarObj(r.varPctTrim), r.premioTrim, r.recuperacaoTrim);
        if (fechoSem) vals.push(peFmtVarObj(r.varPctSem), r.recuperacaoSem);
        if (fechoAnual) vals.push(peFmtVarObj(r.varPctAno), r.recuperacaoAnual);
        vals.push(r.totalFecho);
      } else {
        vals.push(r.totalMes);
      }
      aoaRows.push(vals.map(function (v, idx) {
        if (textIdx[idx]) return v == null ? '' : String(v);
        return v == null || !Number.isFinite(+v) ? '' : +v;
      }));
      body += '<tr>';
      for (var c = 0; c < vals.length; c++) {
        var align = c === 0 ? 'left' : 'right';
        var txt;
        if (textIdx[c]) txt = peEsc(vals[c] == null ? '—' : vals[c]);
        else if (vals[c] == null || !Number.isFinite(+vals[c])) txt = '—';
        else txt = peEsc(peRs(vals[c]));
        body += '<td style="' + td + 'text-align:' + align + ';">' + txt + '</td>';
      }
      body += '</tr>';
    }
    var tot = modelo.totais || {};
    var totPagar = fecho
      ? (tot.totalMes || 0) + (tot.premioTrim || 0) + (tot.recuperacao || 0)
      : (tot.totalMes || 0);
    var totVals = ['Total', '', '', '', tot.premio, tot.comissao];
    if (fecho) totVals = totVals.concat(['', tot.premioTrim, tot.recuperacaoTrim]);
    if (fechoSem) totVals = totVals.concat(['', tot.recuperacaoSem]);
    if (fechoAnual) totVals = totVals.concat(['', tot.recuperacaoAnual]);
    totVals.push(totPagar);
    aoaRows.push(totVals.map(function (v, idx) {
      if (textIdx[idx] || idx === 0) return v == null ? '' : String(v);
      return v == null || !Number.isFinite(+v) ? '' : +v;
    }));
    body += '<tr style="font-weight:700;background:#f3f4f6;">';
    for (var t = 0; t < totVals.length; t++) {
      var ta = t === 0 ? 'left' : 'right';
      var tv = totVals[t];
      var tt = (textIdx[t] || t === 0 || tv === '') ? peEsc(tv === '' ? '' : String(tv))
        : peEsc(peRs(tv));
      body += '<td style="' + td + 'text-align:' + ta + ';">' + tt + '</td>';
    }
    body += '</tr>';
    var tabela = '<table cellpadding="0" cellspacing="0" style="border-collapse:collapse;border:1px solid #c8102e;margin:0;">'
      + '<thead><tr>' + head + '</tr></thead><tbody>' + body + '</tbody></table>';
    var html = '<!DOCTYPE html><html><head><meta charset="UTF-8"></head>'
      + '<body style="font-family:Calibri,Arial,sans-serif;font-size:14px;color:#111827;line-height:1.45;">'
      + '<div>' + peEsc(saudacao) + ',</div>'
      // Tab (~1×) à frente + espaço extra antes da tabela (Outlook HTML).
      + '<div style="margin-top:12px;padding-left:48px;">' + peEsc(frase) + '</div>'
      + '<div style="height:22px;line-height:22px;font-size:12px;">&nbsp;</div>'
      + tabela
      + '<div style="margin-top:16px;">Obrigado,'
      + (remetente ? '<br>' + peEsc(remetente) : '')
      + '</div></body></html>';
    var texto = [saudacao + ',', '', '\t' + frase, '', 'Obrigado,', remetente].filter(Boolean).join('\n');
    var mm = String(mesIdx + 1).padStart(2, '0');
    return {
      to: PREMIOS_EMAIL_TO,
      cc: PREMIOS_EMAIL_CC,
      subject: 'Prémios Equipa de Vendas — ' + mesNome + ' ' + ano,
      html: html,
      texto: texto,
      filename: 'Premios_Equipa_' + ano + '-' + mm + '.xlsx',
      folhas: [{
        name: 'Apuramento',
        tipos: cols.map(function (_, idx) {
          if (textIdx[idx]) return 'text';
          return 'rs';
        }),
        cols: cols.map(function (_, idx) { return { wch: idx === 0 ? 28 : 14 }; }),
        rows: aoaRows,
      }],
    };
  }

  function peMontarEmailAcumulado(opts) {
    var o = opts || {};
    var acum = o.acum || { linhas: [], totais: peAcumSomar([]), ateMesIdx: 11 };
    var ate = acum.ateMesIdx | 0;
    var ano = o.ano | 0;
    var mesNome = PREMIOS_MESES[ate] || '';
    var saudacao = peSaudacao(o.agora);
    var remetente = String(o.remetente || '').trim();
    var abertoMail = acum.mesAbertoIdx == null ? null : (acum.mesAbertoIdx | 0);
    var ultimoFechado = abertoMail == null ? ate : (abertoMail - 1);
    if (abertoMail != null) mesNome = ultimoFechado >= 0 ? (PREMIOS_MESES[ultimoFechado] || '') : '';
    var frase = abertoMail == null
      ? ('Segue abaixo o acumulado dos prémios de Janeiro a ' + (PREMIOS_MESES[ate] || '') + ' de ' + ano
        + ' para a devida contabilização e pagamento.')
      : ('Segue abaixo o acumulado dos prémios já pagos'
        + (ultimoFechado >= 0 ? (', de Janeiro a ' + mesNome + ' de ' + ano) : (' em ' + ano))
        + '. ' + (PREMIOS_MESES[abertoMail] || '') + ' ainda está aberto e fica a zero, porque o pagamento é depois do fecho.');
    var rubricas = peAcumTabelaRubricas(acum, { email: true });
    var mesesTbl = peAcumTabelaMeses(acum, { email: true });
    var html = '<!DOCTYPE html><html><head><meta charset="UTF-8"></head>'
      + '<body style="font-family:Calibri,Arial,sans-serif;font-size:14px;color:#111827;line-height:1.45;">'
      + '<div>' + peEsc(saudacao) + ',</div>'
      + '<div style="margin-top:12px;padding-left:48px;">' + peEsc(frase) + '</div>'
      + '<div style="height:22px;line-height:22px;font-size:12px;">&nbsp;</div>'
      + rubricas
      + '<div style="height:16px;line-height:16px;">&nbsp;</div>'
      + mesesTbl
      + '<div style="margin-top:16px;">Obrigado,'
      + (remetente ? '<br>' + peEsc(remetente) : '')
      + '</div></body></html>';
    var texto = [saudacao + ',', '', '\t' + frase, '', 'Obrigado,', remetente].filter(Boolean).join('\n');
    var linhas = acum.linhas || [];
    var tot = acum.totais || peAcumSomar(linhas);
    var colsR = ['Vendedor', 'Prémios mensais', 'Comissões', 'Prémio trim.', 'Rec. trim.', 'Rec. sem.', 'Rec. anual', 'Total acumulado'];
    var rowsR = [colsR];
    function nomeXl(r) {
      return r.nome + (r.id === 'filipe' ? ' (ele+equipa)' : '');
    }
    for (var i = 0; i < linhas.length; i++) {
      var r = linhas[i];
      rowsR.push([
        nomeXl(r),
        r.premio,
        r.comissaoCfg ? r.comissao : '',
        r.premioTrim,
        r.recuperacaoTrim,
        r.recuperacaoSem,
        r.recuperacaoAnual,
        r.total,
      ]);
    }
    rowsR.push(['Total', tot.premio, tot.comissao, tot.premioTrim, tot.recuperacaoTrim, tot.recuperacaoSem, tot.recuperacaoAnual, tot.total]);
    var colsM = ['Vendedor'].concat(PREMIOS_MESES.map(function (n) { return n.slice(0, 3); })).concat(['Acumulado']);
    var rowsM = [colsM];
    for (var j = 0; j < linhas.length; j++) {
      var row = linhas[j];
      var line = [nomeXl(row)];
      for (var m = 0; m < 12; m++) {
        var cel = row.meses[m] || {};
        line.push(cel.tem && !cel.futuro ? (Number(cel.pagar) || 0) : '');
      }
      line.push(row.total);
      rowsM.push(line);
    }
    var totM = ['Total'];
    for (var k = 0; k < 12; k++) {
      var tm = tot.meses[k];
      totM.push(tm && tm.tem ? tm.pagar : '');
    }
    totM.push(tot.total);
    rowsM.push(totM);
    function tiposDe(cols) {
      return cols.map(function (_, idx) { return idx === 0 ? 'text' : 'rs'; });
    }
    function larguras(cols) {
      return cols.map(function (_, idx) { return { wch: idx === 0 ? 28 : 14 }; });
    }
    var mm = ultimoFechado >= 0 ? String(ultimoFechado + 1).padStart(2, '0') : '';
    var assuntoAte = abertoMail != null && ultimoFechado < 0
      ? ('Acumulado ' + ano + ' — mês corrente em aberto')
      : ('Acumulado até ' + mesNome + ' ' + ano);
    return {
      to: PREMIOS_EMAIL_TO,
      cc: PREMIOS_EMAIL_CC,
      subject: 'Prémios Equipa de Vendas — ' + assuntoAte,
      html: html,
      texto: texto,
      filename: 'Premios_Equipa_Acumulado_' + ano + (mm ? '-' + mm : '') + '.xlsx',
      folhas: [
        { name: 'Acumulado', tipos: tiposDe(colsR), cols: larguras(colsR), rows: rowsR },
        { name: 'Mes a mes', tipos: tiposDe(colsM), cols: larguras(colsM), rows: rowsM },
      ],
    };
  }

  function peBlobXlsx(folhas) {
    var XLSX = (typeof window !== 'undefined' && window.XLSX) ? window.XLSX : null;
    if (!XLSX || !XLSX.utils) throw new Error('Excel indisponível');
    var wb = XLSX.utils.book_new();
    var lista = folhas || [];
    for (var i = 0; i < lista.length; i++) {
      var f = lista[i];
      var ws = XLSX.utils.aoa_to_sheet(f.rows || []);
      if (f.cols) ws['!cols'] = f.cols;
      if (f.tipos && ws['!ref']) {
        var range = XLSX.utils.decode_range(ws['!ref']);
        for (var R = range.s.r + 1; R <= range.e.r; R++) {
          for (var C = range.s.c; C <= range.e.c && C < f.tipos.length; C++) {
            if (f.tipos[C] !== 'rs') continue;
            var addr = XLSX.utils.encode_cell({ r: R, c: C });
            var cell = ws[addr];
            if (!cell || typeof cell.v !== 'number') continue;
            cell.z = '"R$"#,##0.00';
          }
        }
      }
      if (ws['!ref']) ws['!autofilter'] = { ref: ws['!ref'] };
      XLSX.utils.book_append_sheet(wb, ws, f.name || ('Folha' + (i + 1)));
    }
    var out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    return new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }

  function peScorecardFolha(score, ano) {
    var head = ['Vendedor'].concat(PREMIOS_MESES.map(function (n) { return n.slice(0, 3); })).concat(['Acum. %']);
    var rows = [head];
    for (var i = 0; i < score.linhas.length; i++) {
      var r = score.linhas[i];
      var line = [r.nome];
      for (var m = 0; m < 12; m++) {
        var p = r.mesesPct[m];
        line.push(p == null ? '' : Math.round(p * 100) / 100);
      }
      line.push(r.acumPct == null ? '' : Math.round(r.acumPct * 1000) / 1000);
      rows.push(line);
    }
    return {
      name: 'Scorecard ' + ano,
      tipos: head.map(function (_, i) { return i === 0 ? 'text' : 'pct'; }),
      cols: head.map(function (_, i) { return { wch: i === 0 ? 22 : 8 }; }),
      rows: rows,
    };
  }

  async function premiosEquipaExportarEmail() {
    var btn = typeof document !== 'undefined' ? document.getElementById('pe-btn-email') : null;
    if (btn) btn.disabled = true;
    try {
      if (!_peModelo || !_peSeries) {
        if (typeof toast === 'function') toast('Aguarda o quadro carregar.', 'warn');
        return;
      }
      var remetente = typeof getUtilizadorAtual === 'function' ? String(getUtilizadorAtual() || '').trim() : '';
      var email;
      var folhas;
      if (_peVista === 'acumulado' && _peAcum) {
        email = peMontarEmailAcumulado({
          acum: _peAcum,
          ano: _peAno,
          remetente: remetente,
          agora: new Date(),
        });
        folhas = email.folhas.slice();
      } else if (_peVista === 'scorecard' && _peScore) {
        // Scorecard: só a tabela (sem saudação / fecho).
        email = {
          to: '',
          cc: '',
          subject: 'Scorecard Prémios Equipa — ' + _peAno,
          html: '<!DOCTYPE html><html><head><meta charset="UTF-8"></head>'
            + '<body style="font-family:Calibri,Arial,sans-serif;font-size:14px;color:#111827;">'
            + peScorecardTabelaHtml(_peScore, { email: true })
            + '</body></html>',
          texto: '',
          filename: 'Premios_Scorecard_' + _peAno + '.xlsx',
        };
        folhas = [peScorecardFolha(_peScore, _peAno)];
      } else {
        email = peMontarEmail({
          modelo: _peModelo,
          mesIdx: _peMes,
          ano: _peAno,
          remetente: remetente,
          agora: new Date(),
        });
        folhas = email.folhas.slice();
      }
      if (typeof toast === 'function') toast('A gerar Excel…');
      if (typeof ensureXLSX === 'function') await ensureXLSX();
      var blob = peBlobXlsx(folhas);
      // Idêntico à Comissão de RC: outlookAbrirRascunho global (ponte serve.ps1).
      if (typeof outlookAbrirRascunho !== 'function') {
        if (typeof triggerBlobDownload === 'function') triggerBlobDownload(blob, email.filename);
        if (typeof toast === 'function') toast('Excel descarregado. O Outlook não está disponível neste ecrã.', 'warn');
        return;
      }
      await outlookAbrirRascunho({
        to: email.to,
        cc: email.cc,
        subject: email.subject,
        html: email.html,
        attachments: [{
          blob: blob,
          filename: email.filename,
          mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        }],
        draftName: email.filename.replace(/\.xlsx$/i, '') + '.eml',
        toastMsg: '📧 Outlook aberto com a tabela no corpo e o Excel em anexo.',
        mailtoFallback: {
          body: email.texto,
          toastMsg: '📧 Outlook a abrir. Anexa o Excel descarregado ao email.',
        },
        ccExact: true,
      });
    } catch (e) {
      console.error('premiosEquipaExportarEmail', e);
      if (typeof toast === 'function') toast('Erro ao exportar: ' + (e && e.message ? e.message : e), 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  function showPremiosEquipaSub(sub) {
    _peVista = sub === 'scorecard' ? 'scorecard' : (sub === 'acumulado' ? 'acumulado' : 'mensal');
    _peFiltroId = '';
    var mesWrap = document.getElementById('pe-mes-wrap');
    if (mesWrap) mesWrap.style.display = '';
    document.getElementById('pe-sub-mensal')?.classList.toggle('active', _peVista === 'mensal');
    document.getElementById('pe-sub-acum')?.classList.toggle('active', _peVista === 'acumulado');
    document.getElementById('pe-sub-score')?.classList.toggle('active', _peVista === 'scorecard');
    var lead = document.getElementById('pe-lead');
    if (lead) {
      if (_peVista === 'scorecard') {
        lead.textContent = '% de prémios ganhos face ao tecto possível (mensal + trim.). Comissões 2,3% não entram. Útil para ranking nas áreas comerciais.';
      } else if (_peVista === 'acumulado') {
        lead.textContent = 'Soma do que já foi pago, só nos meses fechados. O mês corrente fica a zero até fechar, mesmo que a meta já esteja atingida. Inclui prémio, comissão 2,3%, prémio trim. e recuperações.';
      } else {
        lead.textContent = 'Apuramento automático (vendas ÷ objectivo). Meta ≥ 100%. Hélcio e Daniela: 2,3% acima de R$ 55.000. Recuperação: trim (3 meses), semestre (6) e anual (12).';
      }
    }
    renderPremiosEquipa();
  }

  async function renderPremiosEquipa() {
    var host = document.getElementById('pe-host');
    if (!host) return;
    peFillMesAno();
    var mesEl = document.getElementById('pe-mes');
    var anoEl = document.getElementById('pe-ano');
    _peMes = mesEl ? parseInt(mesEl.value, 10) : 0;
    _peAno = anoEl ? parseInt(anoEl.value, 10) : new Date().getFullYear();
    var gen = ++_peGen;
    host.innerHTML = '<div style="color:var(--muted);font-size:13px;padding:12px 0;">A calcular prémios…</div>';

    var h = peHost();
    var quadro = null;
    try {
      if (typeof h.lerVendasQuadroPersistida === 'function') {
        quadro = await h.lerVendasQuadroPersistida();
      }
    } catch (e) {
      console.warn('premios lerVendasQuadro', e);
    }
    if (gen !== _peGen) return;

    if (!quadro || !quadro.meses) {
      host.innerHTML = '<div style="color:var(--muted);font-size:13px;padding:24px 0;text-align:center;">'
        + 'Sem quadro de vendas. Carrega o Excel SAP em <strong>Dados → Vendas</strong> e publica o quadro.</div>';
      return;
    }

    var series = premiosMontarSeries(quadro, _peAno);
    _peSeries = series;
    _peModelo = premiosCalcularQuadro(PREMIOS_EQUIPA_PESSOAS, series, _peMes);
    _peScore = premiosCalcularScorecard(PREMIOS_EQUIPA_PESSOAS, series, _peMes);
    _peAcum = premiosCalcularAcumulado(PREMIOS_EQUIPA_PESSOAS, series, _peMes, {
      ano: _peAno,
      agora: new Date(),
    });

    if (_peVista === 'scorecard') {
      host.innerHTML = peScorecardHtml(_peScore);
      return;
    }
    if (_peVista === 'acumulado') {
      host.innerHTML = peAcumuladoHtml(_peAcum, _peAno);
      return;
    }

    var mesNome = PREMIOS_MESES[_peMes] || '';
    var lead = '<p style="font-size:12px;color:var(--muted);margin:0 0 12px;line-height:1.45;">'
      + peEsc(mesNome) + ' ' + peEsc(_peAno)
      + ' — meta mensal ≥ 100%. Hélcio e Daniela: comissão 2,3% sobre o excedente acima de R$ 55.000. '
      + 'Fecho trim (Mar/Jun/Set/Dez): prémio trim. + rec. dos 3 meses. '
      + 'Fecho semestre (Jun/Dez): rec. dos 6 meses. Fecho anual (Dez): rec. dos 12 meses '
      + '(sem pagar duas vezes o que já foi recuperado).</p>';

    host.innerHTML = lead + peResumoHtml(_peModelo, _peAcum) + peTabelaHtml(_peModelo);
  }

  function premiosEquipaFiltrarResumo(id) {
    _peFiltroId = id || '';
    renderPremiosEquipa();
  }

  function premiosEquipaOnPeriodoChange() {
    var mesEl = document.getElementById('pe-mes');
    var anoEl = document.getElementById('pe-ano');
    if (mesEl) _peMes = parseInt(mesEl.value, 10);
    if (anoEl) _peAno = parseInt(anoEl.value, 10);
    _peFiltroId = '';
    renderPremiosEquipa();
  }

  return {
    PREMIOS_LIMIAR_COMISSAO: PREMIOS_LIMIAR_COMISSAO,
    PREMIOS_TAXA_COMISSAO: PREMIOS_TAXA_COMISSAO,
    PREMIOS_EQUIPA_PESSOAS: PREMIOS_EQUIPA_PESSOAS,
    PREMIOS_MESES: PREMIOS_MESES,
    PREMIOS_EMAIL_TO: PREMIOS_EMAIL_TO,
    PREMIOS_EMAIL_CC: PREMIOS_EMAIL_CC,
    premiosTectoTrim: premiosTectoTrim,
    premiosTectoSem: premiosTectoSem,
    premiosTectoAnoMensal: premiosTectoAnoMensal,
    premiosTectoAnual: premiosTectoAnual,
    premiosTectoAteMes: premiosTectoAteMes,
    premiosGanhosAteMes: premiosGanhosAteMes,
    premiosPctCumprimento: premiosPctCumprimento,
    premiosVarObjPct: premiosVarObjPct,
    premiosYmParaMesAno: premiosYmParaMesAno,
    peFmtVarObj: peFmtVarObj,
    peFmtScorePct: peFmtScorePct,
    premiosAtingiuMeta: premiosAtingiuMeta,
    premiosValorMensal: premiosValorMensal,
    premiosComissaoExcedente: premiosComissaoExcedente,
    premiosRecuperacaoPeriodo: premiosRecuperacaoPeriodo,
    premiosRecuperacaoTrim: premiosRecuperacaoTrim,
    premiosRecTrimNoFecho: premiosRecTrimNoFecho,
    premiosRecSemNoFecho: premiosRecSemNoFecho,
    premiosRecAnualNoFecho: premiosRecAnualNoFecho,
    premiosAggPeriodo: premiosAggPeriodo,
    premiosValorTrim: premiosValorTrim,
    premiosCalcularPessoaMes: premiosCalcularPessoaMes,
    premiosCalcularQuadro: premiosCalcularQuadro,
    premiosCalcularScorecard: premiosCalcularScorecard,
    premiosCalcularAcumulado: premiosCalcularAcumulado,
    premiosHojeAnoMes: premiosHojeAnoMes,
    premiosTotalAPagarLinha: premiosTotalAPagarLinha,
    peAcumuladoHtml: peAcumuladoHtml,
    peResumoHtml: peResumoHtml,
    peTabelaHtml: peTabelaHtml,
    peMontarEmailAcumulado: peMontarEmailAcumulado,
    premiosVendasObjScope: premiosVendasObjScope,
    premiosSerieAno: premiosSerieAno,
    premiosMontarSeries: premiosMontarSeries,
    peMontarEmail: peMontarEmail,
    renderPremiosEquipa: renderPremiosEquipa,
    showPremiosEquipaSub: showPremiosEquipaSub,
    premiosEquipaFiltrarResumo: premiosEquipaFiltrarResumo,
    premiosEquipaOnPeriodoChange: premiosEquipaOnPeriodoChange,
    premiosEquipaExportarEmail: premiosEquipaExportarEmail,
  };
});
