/**
 * Marcação de férias.
 * DG: Carlos. A linha directa pode coincidir entre si, menos Carlos com a Andrea.
 * O Dir. Comercial entra em 2027 e não marca férias nesse ano (só conta a partir de 2028).
 * Dentro de cada equipa (Andrea, Horeca, Distribuidores, AT) só 1 pessoa de cada vez.
 * O pedido já bloqueia o dia — não espera pela aprovação final.
 * RH (Andrea e Daniela Kucinski) carregam o saldo, com quem e quando.
 * Carlos é master: vê tudo, aprova no lugar de qualquer chefe e regista o histórico de qualquer pessoa.
 */
(function (root) {
  'use strict';

  var FERIAS_OCUPA = { pendente_chefe: 1, pendente_rh: 1, pendente_dg: 1, aprovado: 1 };

  var FERIAS_GRUPOS = {
    andrea: 'Equipa da Andrea',
    horeca: 'Horeca',
    dist: 'Distribuidores',
    at: 'Área Técnica',
  };

  var FERIAS_PESSOAS = [
    { id: 'carlos', nome: 'Carlos Castro', email: 'carlos.castro@deltafoodsbrasil.com.br', chefeId: null, grupo: null, dg: true, master: true, uteis: true, aliases: ['CARLOS CASTRO'] },
    { id: 'andrea', nome: 'Andrea Albuquerque', email: 'andrea.albuquerque@deltafoodsbrasil.com.br', chefeId: 'carlos', grupo: 'andrea', rh: true, aliases: ['ANDREA ALBUQUERQUE'] },
    { id: 'daniela-k', nome: 'Daniela Kucinski', email: 'daniela.kucinski@deltafoodsbrasil.com.br', chefeId: 'andrea', grupo: 'andrea', rh: true, aliases: ['DANIELA KUCINSKI', 'DANIELA KUCINSKY'] },
    { id: 'christian', nome: 'Christian Souza', email: 'christian.souza@deltafoodsbrasil.com.br', chefeId: 'andrea', grupo: 'andrea', aliases: ['CHRISTIAN SOUZA'] },
    { id: 'filipe', nome: 'Filipe Neves', email: 'filipe.neves@deltafoodsbrasil.com.br', chefeId: 'carlos', grupo: 'horeca', aliases: ['FILIPE NEVES'] },
    { id: 'paulo', nome: 'Paulo Fontes', email: 'paulo.fontes@deltafoodsbrasil.com.br', chefeId: 'filipe', grupo: 'horeca', aliases: ['PAULO FONTES'] },
    { id: 'daniela-s', nome: 'Daniela Silva', email: 'daniela.silva@deltafoodsbrasil.com.br', chefeId: 'filipe', grupo: 'horeca', aliases: ['DANIELA SILVA', 'DANIELA SANTOS'] },
    { id: 'helcio', nome: 'Hélcio Grégio', email: 'helcio.gregio@deltafoodsbrasil.com.br', chefeId: 'filipe', grupo: 'horeca', aliases: ['HELCIO GREGIO', 'HELIO GREGIO'] },
    { id: 'massimo', nome: 'Massimo Bottello', email: 'massimo.bottello@deltafoodsbrasil.com.br', chefeId: 'carlos', grupo: 'dist', aliases: ['MASSIMO BOTTELLO'] },
    { id: 'eduardo', nome: 'Eduardo Madeira', email: 'eduardo.madeira@deltafoodsbrasil.com.br', chefeId: 'massimo', grupo: 'dist', aliases: ['EDUARDO MADEIRA', 'EDUARDO MOREIRA'] },
    { id: 'diogo', nome: 'Diogo Oliveira', email: 'diogo.oliveira@deltafoodsbrasil.com.br', chefeId: 'carlos', grupo: null, aliases: ['DIOGO OLIVEIRA'] },
    { id: 'marcio', nome: 'Marcio Gorga', email: 'marcio.gorga@deltafoodsbrasil.com.br', chefeId: 'carlos', grupo: null, aliases: ['MARCIO GORGA'] },
    { id: 'marcelo', nome: 'Marcelo', email: 'marcelo@deltafoodsbrasil.com.br', chefeId: 'carlos', grupo: 'at', aliases: ['MARCELO'] },
    { id: 'ricardo', nome: 'Ricardo Vicente Silva', email: 'ricardo.vicentesilva@deltafoodsbrasil.com.br', chefeId: 'marcelo', grupo: 'at', aliases: ['RICARDO VICENTE SILVA', 'RICARDO'] },
    { id: 'fernando', nome: 'Fernando', email: 'fernando@deltafoodsbrasil.com.br', chefeId: 'marcelo', grupo: 'at', aliases: ['FERNANDO'] },
  ];

  var _ferias = { saldos: {}, pedidos: [] };
  var _feriasLeuRemoto = false;
  var _feriasTab = 'equipa';
  var _feriasFiltro = '';
  var _feriasSaveTimer = null;
  var _feriasDraftTimer = null;
  var _feriasSaldoDraft = {};
  var _feriasBusy = false;
  var _feriasRecusaId = '';
  var _feriasCal = '';
  var _feriasCalDia = '';

  function feriasNorm(s) {
    if (typeof normNomeUtilizador === 'function') return normNomeUtilizador(s);
    var n = String(s || '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
    if (n === 'EDUARDO MOREIRA') n = 'EDUARDO MADEIRA';
    return n;
  }

  function feriasPessoa(id) {
    for (var i = 0; i < FERIAS_PESSOAS.length; i++) {
      if (FERIAS_PESSOAS[i].id === id) return FERIAS_PESSOAS[i];
    }
    return null;
  }

  function feriasPessoaPorNome(nome) {
    var n = feriasNorm(nome);
    if (!n) return null;
    for (var i = 0; i < FERIAS_PESSOAS.length; i++) {
      var p = FERIAS_PESSOAS[i];
      for (var a = 0; a < p.aliases.length; a++) {
        if (p.aliases[a] === n) return p;
      }
    }
    return null;
  }

  function feriasParse(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
    if (!m) return null;
    var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    if (d.getFullYear() !== Number(m[1]) || d.getMonth() !== Number(m[2]) - 1 || d.getDate() !== Number(m[3])) return null;
    return d;
  }

  function feriasIso(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function feriasAddDays(d, n) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  }

  function feriasFmt(iso) {
    var d = feriasParse(iso);
    if (!d) return '';
    return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
  }

  function feriasDias(inicio, fim) {
    var a = feriasParse(inicio);
    var b = feriasParse(fim);
    if (!a || !b || b < a) return 0;
    return Math.round((b.getTime() - a.getTime()) / 86400000) + 1;
  }

  function feriasListaDiasEmpresa(store) {
    var list = store && store.diasEmpresa;
    if (!Array.isArray(list)) return [];
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      var iso = typeof item === 'string' ? item : (item && item.iso);
      if (!feriasParse(iso)) continue;
      out.push({ iso: iso, por: (item && item.por) || '', em: (item && item.em) || '' });
    }
    out.sort(function (a, b) { return a.iso < b.iso ? -1 : (a.iso > b.iso ? 1 : 0); });
    return out;
  }

  function feriasEhDiaEmpresa(store, iso) {
    var list = feriasListaDiasEmpresa(store);
    for (var i = 0; i < list.length; i++) if (list[i].iso === iso) return true;
    return false;
  }

  /** Carlos: dias úteis (sem fim de semana, feriado ou dia dado pela empresa). Os outros: dias corridos. */
  function feriasContaDias(pessoa, inicio, fim, store) {
    if (!pessoa || !pessoa.uteis) return feriasDias(inicio, fim);
    var a = feriasParse(inicio);
    var b = feriasParse(fim);
    if (!a || !b || b < a) return 0;
    var n = 0;
    for (var d = new Date(a.getTime()); d <= b; d = feriasAddDays(d, 1)) {
      var wd = d.getDay();
      if (wd === 0 || wd === 6) continue;
      var iso = feriasIso(d);
      if (feriasFeriado(iso) || feriasEhDiaEmpresa(store, iso)) continue;
      n++;
    }
    return n;
  }

  function feriasHoje() {
    try {
      var fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });
      var parts = fmt.formatToParts(new Date());
      var y = '', m = '', d = '';
      parts.forEach(function (p) {
        if (p.type === 'year') y = p.value;
        if (p.type === 'month') m = p.value;
        if (p.type === 'day') d = p.value;
      });
      if (y && m && d) return y + '-' + m + '-' + d;
    } catch (_) {}
    return feriasIso(new Date());
  }

  function feriasPascoa(ano) {
    var a = ano % 19;
    var b = Math.floor(ano / 100);
    var c = ano % 100;
    var d = Math.floor(b / 4);
    var e = b % 4;
    var f = Math.floor((b + 8) / 25);
    var g = Math.floor((b - f + 1) / 3);
    var h = (19 * a + b - d - g + 15) % 30;
    var i = Math.floor(c / 4);
    var k = c % 4;
    var l = (32 + 2 * e + 2 * i - h - k) % 7;
    var m = Math.floor((a + 11 * h + 22 * l) / 451);
    var month = Math.floor((h + l - 7 * m + 114) / 31);
    var day = ((h + l - 7 * m + 114) % 31) + 1;
    return { month: month, day: day };
  }

  function feriasFeriadosAno(ano) {
    var lista = [
      { iso: ano + '-01-01', nome: 'Confraternização Universal' },
      { iso: ano + '-04-21', nome: 'Tiradentes' },
      { iso: ano + '-05-01', nome: 'Dia do Trabalho' },
      { iso: ano + '-07-09', nome: 'Revolução Constitucionalista (SP)' },
      { iso: ano + '-09-07', nome: 'Independência' },
      { iso: ano + '-10-12', nome: 'Nossa Senhora Aparecida' },
      { iso: ano + '-11-02', nome: 'Finados' },
      { iso: ano + '-11-15', nome: 'Proclamação da República' },
      { iso: ano + '-11-20', nome: 'Consciência Negra' },
      { iso: ano + '-12-25', nome: 'Natal' },
    ];
    var p = feriasPascoa(ano);
    var pascoa = new Date(ano, p.month - 1, p.day);
    lista.push({ iso: feriasIso(feriasAddDays(pascoa, -48)), nome: 'Carnaval' });
    lista.push({ iso: feriasIso(feriasAddDays(pascoa, -47)), nome: 'Carnaval' });
    lista.push({ iso: feriasIso(feriasAddDays(pascoa, -2)), nome: 'Sexta-feira Santa' });
    lista.push({ iso: feriasIso(feriasAddDays(pascoa, 60)), nome: 'Corpus Christi' });
    return lista;
  }

  function feriasFeriado(iso) {
    var d = feriasParse(iso);
    if (!d) return null;
    var lista = feriasFeriadosAno(d.getFullYear());
    for (var i = 0; i < lista.length; i++) {
      if (lista[i].iso === iso) return lista[i];
    }
    return null;
  }

  function feriasMotivoInicio(iso, hoje) {
    var d = feriasParse(iso);
    if (!d) return 'Data de início inválida.';
    if (hoje && iso < hoje) return 'A data de início já passou.';
    var wd = d.getDay();
    if (wd === 4) return 'As férias não podem começar à quinta-feira.';
    if (wd === 5) return 'As férias não podem começar à sexta-feira.';
    if (wd === 0) return 'As férias não podem começar ao domingo.';
    var d1 = feriasAddDays(d, 1);
    var d2 = feriasAddDays(d, 2);
    var bloqueio = feriasBloqueioAntecedencia(d1) || feriasBloqueioAntecedencia(d2);
    if (bloqueio) {
      return 'As férias não podem começar a ' + feriasFmt(iso) + ': é um dos dois dias antes de ' + bloqueio + '.';
    }
    return '';
  }

  function feriasBloqueioAntecedencia(d) {
    if (d.getDay() === 0) return 'domingo (' + feriasFmt(feriasIso(d)) + ')';
    var fer = feriasFeriado(feriasIso(d));
    if (fer) return fer.nome + ' (' + feriasFmt(fer.iso) + ')';
    return '';
  }

  function feriasSobrepoe(a1, a2, b1, b2) {
    return a1 <= b2 && b1 <= a2;
  }

  function feriasOcupa(p) {
    return !!(p && FERIAS_OCUPA[p.status]);
  }

  function feriasContagemMes(store, ids, ano, mes) {
    var primeiro = feriasIso(new Date(ano, mes - 1, 1));
    var ultimo = feriasIso(new Date(ano, mes, 0));
    var idSet = {};
    (ids || []).forEach(function (id) { idSet[id] = 1; });
    var out = {};
    var pedidos = (store && store.pedidos) || [];
    for (var i = 0; i < pedidos.length; i++) {
      var p = pedidos[i];
      if (!idSet[p.pessoaId] || !feriasOcupa(p)) continue;
      if (!feriasParse(p.inicio) || !feriasParse(p.fim) || p.fim < primeiro || p.inicio > ultimo) continue;
      var cursor = p.inicio < primeiro ? primeiro : p.inicio;
      var fim = p.fim > ultimo ? ultimo : p.fim;
      var d = feriasParse(cursor);
      var ate = feriasParse(fim);
      for (; d <= ate; d = feriasAddDays(d, 1)) {
        var iso = feriasIso(d);
        if (!out[iso]) out[iso] = [];
        if (out[iso].indexOf(p.pessoaId) < 0) out[iso].push(p.pessoaId);
      }
    }
    return out;
  }

  function feriasPeriodosActivos(store, pessoaId, ignorarId) {
    var out = [];
    var pedidos = (store && store.pedidos) || [];
    for (var i = 0; i < pedidos.length; i++) {
      var p = pedidos[i];
      if (p.pessoaId !== pessoaId || p.id === ignorarId || !feriasOcupa(p)) continue;
      var dias = feriasContaDias(feriasPessoa(p.pessoaId), p.inicio, p.fim, store);
      if (dias > 0) out.push(dias);
    }
    return out;
  }

  function feriasDiasUsados(store, pessoaId, ignorarId) {
    return feriasPeriodosActivos(store, pessoaId, ignorarId).reduce(function (s, n) { return s + n; }, 0);
  }

  function feriasSaldoDias(store, pessoaId) {
    var s = store && store.saldos && store.saldos[pessoaId];
    if (!s || s.dias == null || s.dias === '') return null;
    var n = Number(s.dias);
    if (!isFinite(n) || n < 0) return null;
    return n;
  }

  function feriasSaldoEfectivo(store, pessoa) {
    var n = feriasSaldoDias(store, pessoa && pessoa.id);
    if (n == null && pessoa && pessoa.uteis) return 30;
    return n;
  }

  function feriasValidarFracao(periodos, saldoTotal) {
    if (periodos.length > 3) return 'As férias só podem ser divididas em até 3 períodos.';
    var minimo = Math.min(5, saldoTotal);
    for (var i = 0; i < periodos.length; i++) {
      if (periodos[i] < minimo) {
        return minimo >= 5
          ? 'Cada período tem de ter pelo menos 5 dias.'
          : 'O período tem de usar os dias que ainda tens.';
      }
    }
    if (saldoTotal >= 14) {
      var tem14 = periodos.some(function (n) { return n >= 14; });
      var usado = periodos.reduce(function (a, b) { return a + b; }, 0);
      var resta = saldoTotal - usado;
      if (!tem14 && resta < 14) {
        return 'Um dos períodos tem de ter pelo menos 14 dias. Alarga este período ou deixa 14 dias livres para marcar depois.';
      }
    }
    return '';
  }

  /** O Dir. Comercial só entra em 2027 e nesse ano ainda não tem férias. */
  function feriasDirComercialConta(ano) {
    return Number(ano) >= 2028;
  }

  function feriasParDg(a, b) {
    if (!a || !b) return false;
    var ids = [a.id, b.id].sort().join('|');
    return ids === 'andrea|carlos';
  }

  function feriasConflito(store, pessoa, inicio, fim, ignorarId) {
    if (!pessoa) return null;
    var pedidos = (store && store.pedidos) || [];
    for (var i = 0; i < pedidos.length; i++) {
      var p = pedidos[i];
      if (!feriasOcupa(p) || p.id === ignorarId) continue;
      var outro = feriasPessoa(p.pessoaId);
      if (!outro || outro.id === pessoa.id) continue;
      var mesmoGrupo = !!(pessoa.grupo && outro.grupo === pessoa.grupo);
      var parDg = feriasParDg(pessoa, outro);
      if (!mesmoGrupo && !parDg) continue;
      if (feriasSobrepoe(inicio, fim, p.inicio, p.fim)) return { pedido: p, pessoa: outro, parDg: parDg };
    }
    return null;
  }

  function feriasEstadoInicial(pessoa) {
    if (!pessoa) return 'pendente_rh';
    if (pessoa.dg || pessoa.master || !pessoa.chefeId) return 'aprovado';
    if (pessoa.chefeId === 'carlos') return 'pendente_rh';
    return 'pendente_chefe';
  }

  function feriasEstaPendente(st) {
    return st === 'pendente_chefe' || st === 'pendente_rh' || st === 'pendente_dg';
  }

  function feriasValidarPedido(store, pessoaId, inicio, fim, opts) {
    opts = opts || {};
    var pessoa = feriasPessoa(pessoaId);
    if (!pessoa) return { ok: false, erro: 'Pessoa fora da equipa de férias.' };
    var a = feriasParse(inicio);
    var b = feriasParse(fim);
    if (!a) return { ok: false, erro: 'Indica a data de início.' };
    if (!b) return { ok: false, erro: 'Indica a data de fim.' };
    if (b < a) return { ok: false, erro: 'A data de fim é anterior ao início.' };
    var hoje = opts.hoje || feriasHoje();
    var historico = !!opts.historico;
    if (!pessoa.uteis && !historico) {
      var motivo = feriasMotivoInicio(inicio, hoje);
      if (motivo) return { ok: false, erro: motivo };
    }
    var dias = feriasContaDias(pessoa, inicio, fim, store);
    if (pessoa.uteis && dias < 1) return { ok: false, erro: 'Este período não tem dias úteis.' };
    if (!historico) {
      var saldo = feriasSaldoEfectivo(store, pessoa);
      if (saldo == null) return { ok: false, erro: 'O RH ainda não carregou os teus dias de férias.' };
      var usados = feriasDiasUsados(store, pessoaId, opts.ignorarId);
      if (dias > saldo - usados) {
        var resta = Math.max(0, saldo - usados);
        var unidade = pessoa.uteis ? 'dias úteis' : 'dias';
        return { ok: false, erro: 'São ' + dias + ' ' + unidade + ' e tens ' + resta + ' disponíveis.' };
      }
      if (!pessoa.uteis) {
        var periodos = feriasPeriodosActivos(store, pessoaId, opts.ignorarId).concat([dias]);
        var fracao = feriasValidarFracao(periodos, saldo);
        if (fracao) return { ok: false, erro: fracao };
      }
    }
    var pedidos = (store && store.pedidos) || [];
    for (var i = 0; i < pedidos.length; i++) {
      var p = pedidos[i];
      if (p.pessoaId !== pessoaId || p.id === opts.ignorarId || !feriasOcupa(p)) continue;
      if (feriasSobrepoe(inicio, fim, p.inicio, p.fim)) {
        return { ok: false, erro: 'Já tens férias marcadas nesses dias.' };
      }
    }
    var conflito = historico ? null : feriasConflito(store, pessoa, inicio, fim, opts.ignorarId);
    if (conflito) {
      var quando = feriasFmt(conflito.pedido.inicio) + ' a ' + feriasFmt(conflito.pedido.fim);
      return { ok: false, erro: conflito.pessoa.nome + ' já marcou ' + quando + '.' };
    }
    return { ok: true, dias: dias, status: feriasEstadoInicial(pessoa) };
  }

  function feriasPodeVer(eu, outro) {
    if (!eu || !outro) return false;
    if (eu.master || eu.dg) return true;
    if (eu.id === outro.id) return true;
    if (eu.chefeId && outro.id === eu.chefeId) return true;
    if (eu.grupo && outro.grupo === eu.grupo) return true;
    return false;
  }

  function feriasPodeEditarSaldo(eu) {
    return !!(eu && (eu.rh || eu.master || eu.dg));
  }

  /** O administrador lança no mapa férias já gozadas, de qualquer pessoa. */
  function feriasPodeRegistarHistorico(eu) {
    return !!(eu && (eu.master || eu.dg));
  }

  function feriasPodeDecidir(eu, pedido) {
    if (!eu || !pedido || pedido.pessoaId === eu.id) return false;
    if (pedido.status === 'pendente_chefe') {
      var quem = feriasPessoa(pedido.pessoaId);
      return !!(quem && quem.chefeId === eu.id);
    }
    if (pedido.status === 'pendente_rh') return !!eu.rh;
    if (pedido.status === 'pendente_dg') return !!(eu.dg || eu.master);
    return false;
  }

  function feriasPodeCancelar(eu, pedido) {
    if (!eu || !pedido) return false;
    if (feriasEstaPendente(pedido.status)) return pedido.pessoaId === eu.id || !!(eu.master || eu.dg);
    if (pedido.status === 'aprovado') return !!(eu.master || eu.dg || eu.rh);
    return false;
  }

  function feriasAplicarDecisao(pedido, eu, acao, nota, quando) {
    if (!pedido || !eu) return { ok: false, erro: 'Pedido em falta.' };
    var agora = quando || new Date().toISOString();
    if (acao === 'cancelar') {
      if (!feriasPodeCancelar(eu, pedido)) return { ok: false, erro: 'Não podes cancelar este pedido.' };
      pedido.status = 'cancelado';
      pedido.canceladoPor = eu.nome;
      pedido.canceladoEm = agora;
      return { ok: true };
    }
    if (!feriasPodeDecidir(eu, pedido)) return { ok: false, erro: 'Este pedido não está à tua espera.' };
    if (acao === 'recusar') {
      var texto = String(nota || '').trim();
      if (!texto) return { ok: false, erro: 'Escreve o comentário para a pessoa.' };
      pedido.status = 'recusado';
      pedido.recusadoPor = eu.nome;
      pedido.recusadoEm = agora;
      pedido.recusaNota = texto;
      return { ok: true };
    }
    if (acao === 'aprovar') {
      if (pedido.status === 'pendente_chefe') {
        pedido.chefePor = eu.nome;
        pedido.chefeEm = agora;
        pedido.status = 'pendente_rh';
        return { ok: true };
      }
      if (pedido.status === 'pendente_rh') {
        pedido.rhPor = eu.nome;
        pedido.rhEm = agora;
        pedido.status = 'pendente_dg';
        return { ok: true };
      }
      if (pedido.status === 'pendente_dg') {
        pedido.status = 'aprovado';
        pedido.dgPor = eu.nome;
        pedido.dgEm = agora;
        return { ok: true };
      }
    }
    return { ok: false, erro: 'Decisão inválida.' };
  }

  function feriasEstadoLabel(st) {
    if (st === 'pendente_chefe') return 'À espera do chefe';
    if (st === 'pendente_rh') return 'À espera do RH';
    if (st === 'pendente_dg') return 'À espera do DG';
    if (st === 'aprovado') return 'Aprovado';
    if (st === 'recusado') return 'Recusado';
    if (st === 'cancelado') return 'Cancelado';
    return st || '';
  }

  function feriasEsc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function feriasEu() {
    var nome = (typeof getUtilizadorAtual === 'function') ? getUtilizadorAtual() : '';
    return feriasPessoaPorNome(nome);
  }

  function feriasStoreId() {
    return 'ferias';
  }

  function feriasCacheLer() {
    try {
      var raw = localStorage.getItem('dfb_ferias');
      if (!raw) return null;
      var pack = JSON.parse(raw);
      if (!pack || typeof pack !== 'object') return null;
      pack.saldos = pack.saldos || {};
      pack.pedidos = Array.isArray(pack.pedidos) ? pack.pedidos : [];
      return pack;
    } catch (_) { return null; }
  }

  function feriasCacheGravar(pack) {
    try { localStorage.setItem('dfb_ferias', JSON.stringify(pack)); } catch (_) {}
  }

  function feriasNormalizar(data) {
    var pack = data && typeof data === 'object' ? data : {};
    pack.saldos = pack.saldos && typeof pack.saldos === 'object' ? pack.saldos : {};
    pack.pedidos = Array.isArray(pack.pedidos) ? pack.pedidos : [];
    pack.diasEmpresa = feriasListaDiasEmpresa(pack);
    pack.pedidos.forEach(function (p) {
      if (p && p.status === 'pendente_dg' && !p.rhPor) p.status = 'pendente_rh';
    });
    return pack;
  }

  async function feriasCarregar() {
    var remotoOk = false;
    try {
      if (typeof LISTA_CLIENTES_SUPA_URL === 'string' && typeof fetch === 'function') {
        var headers = (typeof registosReadHeaders === 'function') ? registosReadHeaders() : { Accept: 'application/json' };
        var res = await fetch(LISTA_CLIENTES_SUPA_URL + '?id=eq.' + encodeURIComponent(feriasStoreId()) + '&select=data,atualizado_em', { headers: headers });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        var rows = await res.json();
        var row = Array.isArray(rows) && rows.length ? rows[0] : null;
        _ferias = feriasNormalizar(row && row.data);
        _feriasLeuRemoto = true;
        remotoOk = true;
        feriasCacheGravar(_ferias);
      }
    } catch (e) {
      var cache = feriasCacheLer();
      if (cache) _ferias = cache;
      _ferias.aviso = 'Não consegui ler as férias na nuvem. A mostrar a última cópia deste aparelho.';
      try { console.warn('feriasCarregar', e); } catch (_) {}
    }
    if (!remotoOk && !_ferias.aviso) {
      var local = feriasCacheLer();
      if (local) _ferias = local;
    }
    _ferias.saldos = _ferias.saldos || {};
    _ferias.pedidos = _ferias.pedidos || [];
    _ferias.diasEmpresa = feriasListaDiasEmpresa(_ferias);
    return _ferias;
  }

  async function feriasGravar(pack) {
    if (!_feriasLeuRemoto) {
      throw new Error('Não consegui ler as férias gravadas. Não gravei, para não apagar o que já está na nuvem.');
    }
    var body = { id: feriasStoreId(), data: { saldos: pack.saldos || {}, pedidos: pack.pedidos || [], diasEmpresa: feriasListaDiasEmpresa(pack) }, atualizado_em: new Date().toISOString() };
    var headers = (typeof HEADERS !== 'undefined')
      ? Object.assign({}, HEADERS, { Prefer: 'resolution=merge-duplicates,return=minimal' })
      : { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' };
    var res = await fetch(LISTA_CLIENTES_SUPA_URL, { method: 'POST', headers: headers, body: JSON.stringify(body) });
    if (!res.ok) throw new Error('Não gravei as férias (HTTP ' + res.status + ').');
    feriasCacheGravar(body.data);
    pack.aviso = '';
  }

  async function feriasMutar(mut) {
    if (_feriasBusy) return { ok: false, erro: 'A gravar a alteração anterior.' };
    _feriasBusy = true;
    try {
      await feriasCarregar();
      var r = mut(_ferias);
      if (!r || r.ok === false) return r || { ok: false, erro: 'Não gravei.' };
      await feriasGravar(_ferias);
      feriasRender();
      return r;
    } catch (e) {
      return { ok: false, erro: e && e.message ? e.message : String(e) };
    } finally {
      _feriasBusy = false;
    }
  }

  function feriasSeccoes(eu) {
    if (eu.master || eu.dg) {
      return [
        { titulo: 'Equipa da Andrea', ids: ['andrea', 'daniela-k', 'christian'] },
        { titulo: 'Horeca', ids: ['filipe', 'paulo', 'daniela-s', 'helcio'] },
        { titulo: 'Distribuidores', ids: ['massimo', 'eduardo'] },
        { titulo: 'Área Técnica', ids: ['marcelo', 'ricardo', 'fernando'] },
        { titulo: 'Sem equipa', ids: ['carlos', 'diogo', 'marcio'] },
      ];
    }
    var ids = [];
    FERIAS_PESSOAS.forEach(function (p) { if (feriasPodeVer(eu, p)) ids.push(p.id); });
    return [{ titulo: eu.grupo ? (FERIAS_GRUPOS[eu.grupo] || '') : '', ids: ids }];
  }

  function feriasPedidosPessoa(id) {
    return (_ferias.pedidos || []).filter(function (p) { return p.pessoaId === id; })
      .slice().sort(function (a, b) { return String(a.inicio).localeCompare(String(b.inicio)); });
  }

  function feriasVisiveisLista(eu) {
    var ids = {};
    feriasSeccoes(eu).forEach(function (s) { s.ids.forEach(function (id) { ids[id] = 1; }); });
    var rows = [];
    (_ferias.pedidos || []).forEach(function (p) {
      if (!ids[p.pessoaId]) return;
      if (!feriasOcupa(p) && p.status !== 'recusado' && p.status !== 'cancelado') return;
      rows.push(p);
    });
    return rows;
  }

  function feriasFiltraRows(eu, rows) {
    var hoje = feriasHoje();
    if (_feriasFiltro === 'agora') {
      return rows.filter(function (p) { return p.status === 'aprovado' && p.inicio <= hoje && p.fim >= hoje; });
    }
    if (_feriasFiltro === 'marcadas') return rows.filter(function (p) { return p.status === 'aprovado'; });
    if (_feriasFiltro === 'espera') return rows.filter(function (p) { return feriasEstaPendente(p.status); });
    return rows.filter(function (p) { return feriasOcupa(p); });
  }

  function feriasConta(rows, tipo) {
    var hoje = feriasHoje();
    if (tipo === 'agora') return rows.filter(function (p) { return p.status === 'aprovado' && p.inicio <= hoje && p.fim >= hoje; }).length;
    if (tipo === 'marcadas') return rows.filter(function (p) { return p.status === 'aprovado'; }).length;
    if (tipo === 'espera') return rows.filter(function (p) { return feriasEstaPendente(p.status); }).length;
    return rows.length;
  }

  function feriasNum(tipo, n, label) {
    if (!n) return '<div class="ferias-kpi"><span class="ferias-num is-zero">0</span><span>' + label + '</span></div>';
    var on = _feriasFiltro === tipo ? ' on' : '';
    return '<button type="button" class="ferias-kpi ferias-num' + on + '" onclick="feriasFiltrar(\'' + tipo + '\')"><span>' + n + '</span><span>' + label + '</span></button>';
  }

  function feriasHtmlPedido(p, eu) {
    var quem = feriasPessoa(p.pessoaId);
    var nome = quem ? quem.nome : p.pessoaId;
    var accoes = '';
    if (feriasPodeDecidir(eu, p)) {
      accoes += '<button type="button" class="btn btn-primary btn-sm" onclick="feriasDecidir(\'' + p.id + '\',\'aprovar\')">Aprovar</button>';
      accoes += '<button type="button" class="btn btn-secondary btn-sm" onclick="feriasPedirRecusa(\'' + p.id + '\')">Recusar</button>';
    }
    if (feriasPodeCancelar(eu, p)) {
      accoes += '<button type="button" class="btn btn-secondary btn-sm" onclick="feriasDecidir(\'' + p.id + '\',\'cancelar\')">Cancelar</button>';
    }
    var extra = '';
    if (_feriasRecusaId === p.id) {
      extra = '<div class="ferias-recusa"><textarea id="ferias-recusa-nota" rows="3" maxlength="1000" placeholder="Comentário"></textarea><button type="button" class="btn btn-primary btn-sm" onclick="feriasDecidir(\'' + p.id + '\',\'recusar\')">Recusar</button></div>';
    }
    var nota = p.recusaNota
      ? ('<div class="ferias-nota">' + feriasEsc((p.recusadoPor ? (p.recusadoPor + ': ') : '') + p.recusaNota) + '</div>')
      : '';
    return '<div class="ferias-row">' +
      '<div><strong>' + feriasEsc(nome) + '</strong> · ' + feriasFmt(p.inicio) + ' a ' + feriasFmt(p.fim) +
      ' · ' + feriasContaDias(quem, p.inicio, p.fim, _ferias) + (quem && quem.uteis ? ' dias úteis' : ' dias') + '</div>' +
      '<span class="ferias-tag st-' + feriasEsc(p.status) + '">' + feriasEsc(feriasEstadoLabel(p.status)) + '</span>' +
      (p.historico ? '<span class="ferias-tag st-hist">Histórico</span>' : '') +
      (accoes ? '<div class="ferias-accoes">' + accoes + '</div>' : '') +
      extra + nota +
      '</div>';
  }

  function feriasRender() {
    var rootEl = document.getElementById('ferias-root');
    if (!rootEl) return;
    feriasCss();
    var eu = feriasEu();
    if (!eu) {
      rootEl.innerHTML = '<p>A marcação de férias é da equipa Delta.</p>';
      return;
    }
    var esperaN = (_ferias.pedidos || []).filter(function (p) { return feriasPodeDecidir(eu, p); }).length;
    var tabs = [
      { id: 'equipa', label: 'Equipa' },
      { id: 'calendario', label: 'Calendário' },
      { id: 'pedir', label: 'Pedir' },
    ];
    if (FERIAS_PESSOAS.some(function (p) { return p.chefeId === eu.id; }) || eu.rh || eu.dg || eu.master) {
      tabs.push({ id: 'aprovar', label: 'Aprovar' + (esperaN ? ' (' + esperaN + ')' : '') });
    }
    if (feriasPodeRegistarHistorico(eu)) tabs.push({ id: 'registar', label: 'Registar' });
    if (feriasPodeEditarSaldo(eu)) tabs.push({ id: 'saldos', label: 'Saldos' });
    if (!tabs.some(function (t) { return t.id === _feriasTab; })) _feriasTab = 'equipa';

    var aviso = _ferias.aviso ? '<div class="ferias-aviso">' + feriasEsc(_ferias.aviso) + '</div>' : '';
    var html = '<div class="ferias-head"><button type="button" class="btn btn-secondary btn-sm" onclick="voltarHome()">← Canais</button>' +
      '<h2>Marcação de férias</h2></div>' + aviso +
      '<div class="ferias-tabs">' + tabs.map(function (t) {
        return '<button type="button" class="' + (_feriasTab === t.id ? 'on' : '') + '" onclick="feriasTab(\'' + t.id + '\')">' + feriasEsc(t.label) + '</button>';
      }).join('') + '</div>';

    if (_feriasTab === 'equipa') html += feriasHtmlEquipa(eu);
    else if (_feriasTab === 'calendario') html += feriasHtmlCalendario(eu);
    else if (_feriasTab === 'pedir') html += feriasHtmlPedir(eu);
    else if (_feriasTab === 'aprovar') html += feriasHtmlAprovar(eu);
    else if (_feriasTab === 'registar') html += feriasHtmlRegistar(eu);
    else if (_feriasTab === 'saldos') html += feriasHtmlSaldos(eu);
    rootEl.innerHTML = html;
  }

  function feriasHtmlEquipa(eu) {
    var todas = feriasVisiveisLista(eu).filter(feriasOcupa);
    var html = '<div class="ferias-kpis">' +
      feriasNum('agora', feriasConta(todas, 'agora'), 'De férias hoje') +
      feriasNum('marcadas', feriasConta(todas, 'marcadas'), 'Aprovadas') +
      feriasNum('espera', feriasConta(todas, 'espera'), 'À espera') +
      '</div>';
    if (_feriasFiltro) {
      var nomeFiltro = _feriasFiltro === 'agora' ? 'de férias hoje' : (_feriasFiltro === 'marcadas' ? 'aprovadas' : 'à espera');
      html += '<div class="ferias-banner">Filtro: ' + nomeFiltro + ' <button type="button" onclick="feriasFiltrar(\'\')">Limpar</button></div>';
    }
    html += '<div class="ferias-tools"><button type="button" class="btn btn-secondary btn-sm" onclick="feriasExportar()">Excel</button></div>';
    var rows = feriasFiltraRows(eu, todas);
    var porId = {};
    rows.forEach(function (p) {
      if (!porId[p.pessoaId]) porId[p.pessoaId] = [];
      porId[p.pessoaId].push(p);
    });
    feriasSeccoes(eu).forEach(function (sec) {
      var bloco = '';
      sec.ids.forEach(function (id) {
        var p = feriasPessoa(id);
        if (!p || !feriasPodeVer(eu, p)) return;
        var lista = porId[id] || [];
        if (_feriasFiltro && !lista.length) return;
        var chefe = p.chefeId ? feriasPessoa(p.chefeId) : null;
        bloco += '<article class="ferias-pessoa"><header><strong>' + feriasEsc(p.nome) + '</strong>';
        bloco += '<span>' + (chefe ? ('Chefe: ' + feriasEsc(chefe.nome)) : '') + '</span></header>';
        if (!lista.length) bloco += '<p class="ferias-vazio">Sem férias marcadas.</p>';
        lista.forEach(function (ped) { bloco += feriasHtmlPedido(ped, eu); });
        bloco += '</article>';
      });
      if (_feriasFiltro && !bloco) return;
      html += '<section class="ferias-sec">' + (sec.titulo ? ('<h3>' + feriasEsc(sec.titulo) + '</h3>') : '') + bloco + '</section>';
    });
    return html;
  }

  function feriasHtmlPedir(eu) {
    var draft = {};
    try { draft = JSON.parse(localStorage.getItem('dfb_ferias_rascunho') || '{}') || {}; } catch (_) {}
    var saldo = feriasSaldoEfectivo(_ferias, eu);
    var usados = feriasDiasUsados(_ferias, eu.id);
    var unidade = eu.uteis ? 'dias úteis' : 'dias';
    var saldoTxt = saldo == null ? '' : (Math.max(0, saldo - usados) + ' ' + unidade);
    var html = '<section class="ferias-sec">' + (saldoTxt ? ('<p>' + feriasEsc(saldoTxt) + '</p>') : '') +
      '<div class="ferias-form"><label>Início<input type="date" id="ferias-ini" value="' + feriasEsc(draft.ini || '') + '" oninput="feriasRascunho()"></label>' +
      '<label>Fim<input type="date" id="ferias-fim" value="' + feriasEsc(draft.fim || '') + '" oninput="feriasRascunho()"></label>' +
      '<button type="button" class="btn btn-primary" onclick="feriasEnviar()">Pedir</button></div>' +
      '<p id="ferias-previsao" class="ferias-nota"></p><p id="ferias-draft-ind" class="ferias-nota"></p></section>';
    var meus = feriasPedidosPessoa(eu.id).filter(function (p) { return p.status !== 'cancelado'; });
    html += '<section class="ferias-sec"><h3>Os teus pedidos</h3>';
    if (!meus.length) html += '<p class="ferias-vazio">Ainda não pediste férias.</p>';
    meus.forEach(function (p) { html += feriasHtmlPedido(p, eu); });
    html += '</section>';
    setTimeout(feriasPrever, 0);
    return html;
  }

  function feriasHistLer() {
    var pessoaEl = document.getElementById('ferias-hist-pessoa');
    var ini = document.getElementById('ferias-hist-ini');
    var fim = document.getElementById('ferias-hist-fim');
    if (pessoaEl || ini || fim) {
      return {
        pessoa: pessoaEl ? pessoaEl.value : '',
        ini: ini ? ini.value : '',
        fim: fim ? fim.value : '',
      };
    }
    try { return JSON.parse(localStorage.getItem('dfb_ferias_hist') || '{}') || {}; } catch (_) { return {}; }
  }

  function feriasHistGuardar(obj) {
    try { localStorage.setItem('dfb_ferias_hist', JSON.stringify(obj || {})); } catch (_) {}
  }

  function feriasHtmlRegistar(eu) {
    if (!feriasPodeRegistarHistorico(eu)) return '';
    var draft = {};
    try { draft = JSON.parse(localStorage.getItem('dfb_ferias_hist') || '{}') || {}; } catch (_) {}
    var pessoaId = feriasPessoa(draft.pessoa) ? draft.pessoa : FERIAS_PESSOAS[0].id;
    var pessoa = feriasPessoa(pessoaId);
    var saldo = feriasSaldoDias(_ferias, pessoaId);
    var usados = feriasDiasUsados(_ferias, pessoaId);
    var unidade = pessoa.uteis ? 'dias úteis' : 'dias';
    var saldoTxt = saldo == null ? 'sem saldo' : (usados + ' usados de ' + saldo + ' ' + unidade);
    var opts = FERIAS_PESSOAS.map(function (p) {
      var g = p.grupo ? (FERIAS_GRUPOS[p.grupo] || '') : 'Sem equipa';
      return '<option value="' + feriasEsc(p.id) + '"' + (p.id === pessoaId ? ' selected' : '') + '>' + feriasEsc(p.nome + ' · ' + g) + '</option>';
    }).join('');
    var html = '<section class="ferias-sec"><p class="ferias-nota">Lança as férias já gozadas de qualquer pessoa, por exemplo todo o ano de 2026. Ficam aprovadas no mapa, mesmo que a data já tenha passado.</p>' +
      '<div class="ferias-form">' +
      '<label>Pessoa<select id="ferias-hist-pessoa" onchange="feriasHistPessoa()">' + opts + '</select></label>' +
      '<label>Início<input type="date" id="ferias-hist-ini" value="' + feriasEsc(draft.ini || '') + '" oninput="feriasHistRascunho()"></label>' +
      '<label>Fim<input type="date" id="ferias-hist-fim" value="' + feriasEsc(draft.fim || '') + '" oninput="feriasHistRascunho()"></label>' +
      '<button type="button" class="btn btn-primary" onclick="feriasRegistarHistorico()">Registar no mapa</button></div>' +
      '<p id="ferias-hist-previsao" class="ferias-nota"></p><p id="ferias-hist-draft" class="ferias-nota"></p>' +
      '<label class="ferias-saldo"><span><strong>Dias de férias</strong><small>' + feriasEsc(pessoa.nome + ' · ' + saldoTxt) + '</small></span>' +
      '<input type="number" min="0" max="60" step="1" inputmode="numeric" value="' + feriasEsc(saldo == null ? '' : String(saldo)) + '" oninput="feriasSaldoEdit(\'' + pessoa.id + '\', this.value)"></label>' +
      '<p id="ferias-save-ind" class="ferias-nota"></p></section>';
    var lista = feriasPedidosPessoa(pessoaId).filter(function (p) { return feriasOcupa(p) || p.status === 'cancelado'; });
    html += '<section class="ferias-sec"><h3>Já no mapa</h3>';
    if (!lista.length) html += '<p class="ferias-vazio">Esta pessoa ainda não tem férias no mapa.</p>';
    lista.forEach(function (p) { html += feriasHtmlPedido(p, eu); });
    html += '</section>';
    setTimeout(feriasHistPrever, 0);
    return html;
  }

  function feriasHtmlAprovar(eu) {
    var fila = (_ferias.pedidos || []).filter(function (p) { return feriasPodeDecidir(eu, p); });
    if (!fila.length) return '<p class="ferias-vazio">Nada à tua espera.</p>';
    return fila.map(function (p) { return feriasHtmlPedido(p, eu); }).join('');
  }

  function feriasHtmlDiasEmpresa() {
    var lista = feriasListaDiasEmpresa(_ferias);
    var html = '<section class="ferias-sec"><h3>Dias da empresa</h3><div class="ferias-form">' +
      '<input type="date" id="ferias-dia-empresa">' +
      '<button type="button" class="btn btn-primary btn-sm" onclick="feriasDiaEmpresaAdicionar()">Adicionar</button></div><div class="ferias-dias">';
    if (!lista.length) html += '<p class="ferias-vazio">Nenhum dia marcado.</p>';
    lista.forEach(function (d) {
      html += '<button type="button" class="ferias-dia" onclick="feriasDiaEmpresaRemover(\'' + d.iso + '\')">' + feriasFmt(d.iso) + ' ×</button>';
    });
    html += '</div></section>';
    return html;
  }

  function feriasHtmlSaldos(eu) {
    if (!feriasPodeEditarSaldo(eu)) return '';
    var html = feriasHtmlDiasEmpresa();
    html += '<p class="ferias-nota"><span id="ferias-save-ind"></span></p>';
    html += '<div class="ferias-saldo-table">';
    FERIAS_PESSOAS.forEach(function (p) {
      var saldo = feriasSaldoDias(_ferias, p.id);
      var usados = feriasDiasUsados(_ferias, p.id);
      var hist = (_ferias.saldos[p.id] && _ferias.saldos[p.id].historico && _ferias.saldos[p.id].historico[0]) || null;
      var quando = hist ? (feriasEsc(hist.por) + ' · ' + feriasEsc(feriasFmtHora(hist.em))) : '';
      var mostrado = Object.prototype.hasOwnProperty.call(_feriasSaldoDraft, p.id) ? _feriasSaldoDraft[p.id] : (saldo == null ? (p.uteis ? '30' : '') : String(saldo));
      var eq = p.uteis ? 'úteis' : (p.grupo ? (FERIAS_GRUPOS[p.grupo] || '') : '');
      var detalhe = [eq, 'usados ' + usados, quando].filter(Boolean).join(' · ');
      html += '<label class="ferias-saldo"><span><strong>' + feriasEsc(p.nome) + '</strong><small>' + feriasEsc(detalhe) + '</small></span>' +
        '<input type="number" min="0" max="60" step="1" inputmode="numeric" value="' + feriasEsc(mostrado) + '" oninput="feriasSaldoEdit(\'' + p.id + '\', this.value)"></label>';
    });
    html += '</div>';
    return html;
  }

  function feriasFmtHora(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    var dd = String(d.getDate()).padStart(2, '0');
    var mm = String(d.getMonth() + 1).padStart(2, '0');
    var hh = String(d.getHours()).padStart(2, '0');
    var mi = String(d.getMinutes()).padStart(2, '0');
    return dd + '/' + mm + '/' + d.getFullYear() + ' ' + hh + ':' + mi;
  }

  function feriasCss() {
    if (document.getElementById('ferias-css')) return;
    var s = document.createElement('style');
    s.id = 'ferias-css';
    s.textContent = [
      '.ferias-head{display:flex;gap:12px;align-items:flex-start;margin-bottom:14px;}',
      '.ferias-head h2{margin:0;font-size:18px;}',
      '.ferias-head p{margin:4px 0 0;font-size:13px;color:var(--muted);}',
      '.ferias-tabs{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;}',
      '.ferias-tabs button{min-height:44px;padding:8px 14px;border-radius:999px;border:1px solid var(--border);background:var(--surface);font:inherit;cursor:pointer;}',
      '.ferias-tabs button.on{background:var(--accent);color:#fff;border-color:var(--accent);}',
      '.ferias-kpis{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;}',
      '.ferias-kpi{flex:1 1 140px;text-align:left;border:1px solid var(--border);background:var(--surface);border-radius:12px;padding:10px 12px;font:inherit;}',
      '.ferias-kpi span:first-child{display:block;font-size:22px;font-weight:700;}',
      '.ferias-kpi span:last-child{font-size:12px;color:var(--muted);}',
      'button.ferias-num{cursor:pointer;} button.ferias-num span:first-child{text-decoration:underline;}',
      'button.ferias-num.on{border-color:var(--accent);background:var(--accent-soft,#eff6ff);}',
      '.ferias-num.is-zero{color:var(--muted);cursor:default;}',
      '.ferias-banner{display:flex;gap:8px;align-items:center;margin:8px 0;font-size:13px;}',
      '.ferias-banner button{min-height:36px;}',
      '.ferias-sec{margin:14px 0;} .ferias-sec h3{margin:0 0 4px;font-size:15px;}',
      '.ferias-nota,.ferias-vazio{color:var(--muted);font-size:13px;margin:4px 0 8px;}',
      '.ferias-pessoa{border:1px solid var(--border);border-radius:12px;padding:10px 12px;margin:8px 0;background:var(--surface);}',
      '.ferias-pessoa header{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:13px;color:var(--muted);}',
      '.ferias-pessoa header strong{color:var(--text);font-size:14px;}',
      '.ferias-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:8px 0;border-top:1px solid var(--border);font-size:13px;}',
      '.ferias-tag{border-radius:999px;padding:2px 8px;font-size:12px;font-weight:600;}',
      '.st-aprovado{background:#dcfce7;color:#166534;} .st-pendente_chefe,.st-pendente_rh,.st-pendente_dg{background:#fef3c7;color:#92400e;}',
      '.st-recusado{background:#fee2e2;color:#991b1b;} .st-cancelado{background:#f1f5f9;color:#475569;} .st-hist{background:#e0e7ff;color:#3730a3;}',
      '.ferias-accoes,.ferias-form,.ferias-recusa{display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end;}',
      '.ferias-form label{display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--muted);}',
      '.ferias-form input,.ferias-form select,.ferias-cal-nav select,.ferias-recusa input,.ferias-recusa textarea,.ferias-saldo input{min-height:44px;font-size:16px;padding:8px 10px;border:1px solid var(--border);border-radius:8px;font-family:inherit;background:var(--surface,#fff);}',
      '.ferias-recusa{width:100%;} .ferias-recusa textarea{width:100%;min-height:88px;resize:vertical;}',
      '.ferias-aviso{background:#fff7ed;border:1px solid #fed7aa;color:#9a3412;border-radius:10px;padding:8px 10px;font-size:13px;margin-bottom:10px;}',
      '.ferias-saldo{display:flex;justify-content:space-between;gap:12px;align-items:center;padding:8px 0;border-bottom:1px solid var(--border);}',
      '.ferias-saldo small{display:block;color:var(--muted);font-size:12px;}',
      '.ferias-saldo input{width:88px;}',
      '.ferias-dias{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px;}',
      '.ferias-dia{min-height:36px;padding:6px 10px;border-radius:999px;border:1px solid var(--border);background:var(--surface);font:inherit;cursor:pointer;}',
      '.ferias-tools{margin:6px 0 10px;}',
      '.ferias-cal-nav{display:flex;align-items:center;gap:10px;margin-bottom:8px;}',
      '.ferias-cal-nav button{min-height:44px;min-width:44px;}',
      '.ferias-cal-nav strong{font-size:16px;}',
      '.ferias-cal-scroll{overflow-x:auto;-webkit-overflow-scrolling:touch;}',
      '.ferias-cal table{border-collapse:collapse;font-size:11px;}',
      '.ferias-cal th,.ferias-cal td{border:1px solid var(--border);padding:0;text-align:center;height:28px;min-width:28px;width:28px;background:var(--surface,#fff);}',
      '.ferias-cal th.nome{position:sticky;left:0;z-index:2;text-align:left;min-width:168px;width:168px;max-width:220px;padding:2px 8px;font-size:12px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
      '.ferias-cal tr.sec th.nome{font-size:11px;font-weight:700;color:var(--muted);background:var(--bg,#f8fafc);}',
      '.ferias-cal tr.g-andrea th.nome{box-shadow:inset 3px 0 0 #3b82f6;}',
      '.ferias-cal tr.g-horeca th.nome{box-shadow:inset 3px 0 0 #16a34a;}',
      '.ferias-cal tr.g-dist th.nome{box-shadow:inset 3px 0 0 #ea580c;}',
      '.ferias-cal tr.g-at th.nome{box-shadow:inset 3px 0 0 #7c3aed;}',
      '.ferias-cal tr.g-none th.nome{box-shadow:inset 3px 0 0 #64748b;}',
      '.ferias-cal td.fds,.ferias-cal th.fds{background:#f1f5f9;}',
      '.ferias-cal td.c-andrea{background:#60a5fa;}',
      '.ferias-cal td.c-horeca{background:#4ade80;}',
      '.ferias-cal td.c-dist{background:#fb923c;}',
      '.ferias-cal td.c-at{background:#c084fc;}',
      '.ferias-cal td.c-none{background:#94a3b8;}',
      '.ferias-cal th.marca{color:#9a3412;}',
      '.ferias-cal th.hoje,.ferias-cal td.hoje{box-shadow:inset 0 -2px 0 var(--accent);}',
      '.ferias-cal th.sel,.ferias-cal td.sel{box-shadow:inset 0 0 0 2px var(--accent);}',
      '.ferias-cal th.multi{background:#fecaca;}',
      '.ferias-cal td.pend{background-image:repeating-linear-gradient(135deg,transparent,transparent 3px,rgba(255,255,255,.6) 3px,rgba(255,255,255,.6) 6px);}',
      '.ferias-cal button.ferias-cal-n{border:0;background:transparent;font:inherit;font-weight:700;cursor:pointer;width:100%;height:100%;min-height:28px;padding:0;text-decoration:underline;}',
      '.ferias-cal button.ferias-cal-n.multi{color:#991b1b;}',
    ].join('');
    document.head.appendChild(s);
  }

  var FERIAS_MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

  function feriasCalActual() {
    if (/^\d{4}-\d{2}$/.test(_feriasCal)) return _feriasCal;
    return String(feriasHoje()).slice(0, 7);
  }

  function feriasCalIr(valor) {
    if (!/^\d{4}-\d{2}$/.test(String(valor || ''))) return;
    _feriasCal = valor;
    _feriasCalDia = '';
    feriasRender();
  }

  function feriasCalMover(delta) {
    var partes = feriasCalActual().split('-');
    var d = new Date(Number(partes[0]), Number(partes[1]) - 1 + (delta || 0), 1);
    _feriasCal = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
    _feriasCalDia = '';
    feriasRender();
  }

  function feriasCalDia(iso) {
    _feriasCalDia = (_feriasCalDia === iso) ? '' : (iso || '');
    feriasRender();
  }

  function feriasNomeEquipa(id) {
    var p = feriasPessoa(id);
    if (!p) return id;
    var g = p.grupo ? (FERIAS_GRUPOS[p.grupo] || '') : '';
    return g ? (p.nome + ' (' + g + ')') : p.nome;
  }

  function feriasPedidoNoDia(pessoaId, iso) {
    var pedidos = _ferias.pedidos || [];
    for (var i = 0; i < pedidos.length; i++) {
      var p = pedidos[i];
      if (p.pessoaId === pessoaId && feriasOcupa(p) && p.inicio <= iso && iso <= p.fim) return p;
    }
    return null;
  }

  function feriasHtmlCalendario(eu) {
    var chave = feriasCalActual();
    var partes = chave.split('-');
    var ano = Number(partes[0]);
    var mes = Number(partes[1]);
    var nDias = new Date(ano, mes, 0).getDate();
    var hoje = feriasHoje();
    var seccoes = feriasSeccoes(eu);
    var ids = [];
    seccoes.forEach(function (s) { s.ids.forEach(function (id) { ids.push(id); }); });
    var mapa = feriasContagemMes(_ferias, ids, ano, mes);
    var anos = '';
    for (var y = 2025; y <= 2028; y++) {
      anos += '<option value="' + y + '"' + (y === ano ? ' selected' : '') + '>' + y + '</option>';
    }
    var mesesOpt = '';
    for (var mi = 0; mi < 12; mi++) {
      mesesOpt += '<option value="' + String(mi + 1).padStart(2, '0') + '"' + (mi + 1 === mes ? ' selected' : '') + '>' + FERIAS_MESES[mi] + '</option>';
    }
    var html = '<div class="ferias-cal"><div class="ferias-cal-nav">' +
      '<button type="button" class="btn btn-secondary btn-sm" onclick="feriasCalMover(-1)" aria-label="Mês anterior">‹</button>' +
      '<select aria-label="Mês" onchange="feriasCalIr(\'' + ano + '-' + '\' + this.value)">' + mesesOpt + '</select>' +
      '<select aria-label="Ano" onchange="feriasCalIr(this.value + \'-' + String(mes).padStart(2, '0') + '\')">' + anos + '</select>' +
      '<button type="button" class="btn btn-secondary btn-sm" onclick="feriasCalMover(1)" aria-label="Mês seguinte">›</button>' +
      '</div>';
    if (_feriasCalDia && mapa[_feriasCalDia]) {
      var quemDia = mapa[_feriasCalDia].map(feriasNomeEquipa).join(', ');
      html += '<div class="ferias-banner">' + feriasEsc(feriasFmt(_feriasCalDia) + ': ' + quemDia) +
        ' <button type="button" onclick="feriasCalDia(\'\')">Limpar</button></div>';
    }
    html += '<div class="ferias-cal-scroll"><table><thead><tr><th class="nome"></th>';
    var dias = [];
    for (var dia = 1; dia <= nDias; dia++) {
      var iso = ano + '-' + String(mes).padStart(2, '0') + '-' + String(dia).padStart(2, '0');
      dias.push(iso);
      var d = feriasParse(iso);
      var cls = [];
      if (d && (d.getDay() === 0 || d.getDay() === 6)) cls.push('fds');
      var fer = feriasFeriado(iso);
      var emp = feriasEhDiaEmpresa(_ferias, iso);
      var titulo = [];
      if (fer) { cls.push('marca'); titulo.push(fer.nome); }
      if (emp) { cls.push('marca'); titulo.push('Dia da empresa'); }
      if (iso === hoje) cls.push('hoje');
      if (iso === _feriasCalDia) cls.push('sel');
      var n = (mapa[iso] || []).length;
      if (n > 1) cls.push('multi');
      var dentro = n > 0
        ? '<button type="button" class="ferias-cal-n' + (n > 1 ? ' multi' : '') + '" onclick="feriasCalDia(\'' + iso + '\')">' + dia + '</button>'
        : String(dia);
      html += '<th class="' + cls.join(' ') + '"' + (titulo.length ? ' title="' + feriasEsc(titulo.join(' · ')) + '"' : '') + '>' + dentro + '</th>';
    }
    html += '</tr><tr><th class="nome">Juntos</th>';
    dias.forEach(function (iso) {
      var n = (mapa[iso] || []).length;
      var d = feriasParse(iso);
      var cls = [];
      if (d && (d.getDay() === 0 || d.getDay() === 6)) cls.push('fds');
      if (iso === _feriasCalDia) cls.push('sel');
      if (n > 1) cls.push('multi');
      var dentro = n > 0
        ? '<button type="button" class="ferias-cal-n' + (n > 1 ? ' multi' : '') + '" onclick="feriasCalDia(\'' + iso + '\')">' + n + '</button>'
        : '—';
      html += '<th class="' + cls.join(' ') + '">' + dentro + '</th>';
    });
    html += '</tr></thead><tbody>';
    seccoes.forEach(function (sec) {
      if (sec.titulo) {
        html += '<tr class="sec"><th class="nome">' + feriasEsc(sec.titulo) + '</th><td colspan="' + nDias + '"></td></tr>';
      }
      sec.ids.forEach(function (id) {
        var pessoa = feriasPessoa(id);
        if (!pessoa) return;
        html += '<tr class="g-' + (pessoa.grupo || 'none') + '"><th class="nome">' + feriasEsc(pessoa.nome) + '</th>';
        dias.forEach(function (iso) {
          var ped = feriasPedidoNoDia(id, iso);
          var d = feriasParse(iso);
          var cls = [];
          if (d && (d.getDay() === 0 || d.getDay() === 6)) cls.push('fds');
          if (iso === _feriasCalDia) cls.push('sel');
          if (ped) {
            cls.push('c-' + (pessoa.grupo || 'none'));
            if (ped.status !== 'aprovado') cls.push('pend');
          }
          var titulo = ped ? (feriasFmt(ped.inicio) + '–' + feriasFmt(ped.fim) + ' · ' + feriasEstadoLabel(ped.status)) : '';
          html += '<td class="' + cls.join(' ') + '"' + (titulo ? ' title="' + feriasEsc(titulo) + '"' : '') + '></td>';
        });
        html += '</tr>';
      });
    });
    html += '</tbody></table></div></div>';
    return html;
  }

  function feriasTab(id) {
    _feriasTab = id;
    feriasRender();
  }

  function feriasFiltrar(tipo) {
    _feriasFiltro = (_feriasFiltro === tipo) ? '' : (tipo || '');
    _feriasTab = 'equipa';
    feriasRender();
  }

  function feriasRascunho() {
    var ini = document.getElementById('ferias-ini');
    var fim = document.getElementById('ferias-fim');
    try {
      localStorage.setItem('dfb_ferias_rascunho', JSON.stringify({ ini: ini ? ini.value : '', fim: fim ? fim.value : '' }));
    } catch (_) {}
    feriasPrever();
    clearTimeout(_feriasDraftTimer);
    _feriasDraftTimer = setTimeout(function () {
      var ind = document.getElementById('ferias-draft-ind');
      if (!ind) return;
      ind.textContent = 'Rascunho guardado';
      setTimeout(function () { if (ind) ind.textContent = ''; }, 1500);
    }, 800);
  }

  function feriasPrever() {
    var el = document.getElementById('ferias-previsao');
    var ini = document.getElementById('ferias-ini');
    var fim = document.getElementById('ferias-fim');
    if (!el || !ini || !fim || (!ini.value && !fim.value)) return;
    var eu = feriasEu();
    if (!eu) return;
    if (!ini.value || !fim.value) { el.textContent = ''; return; }
    var r = feriasValidarPedido(_ferias, eu.id, ini.value, fim.value, { hoje: feriasHoje() });
    el.textContent = r.ok ? (r.dias + (eu.uteis ? ' dias úteis' : ' dias')) : r.erro;
  }

  async function feriasEnviar() {
    var eu = feriasEu();
    var ini = document.getElementById('ferias-ini');
    var fim = document.getElementById('ferias-fim');
    if (!eu || !ini || !fim) return;
    var r = await feriasMutar(function (store) {
      var v = feriasValidarPedido(store, eu.id, ini.value, fim.value, { hoje: feriasHoje() });
      if (!v.ok) return v;
      var agora = new Date().toISOString();
      var pedido = {
        id: 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        pessoaId: eu.id,
        inicio: ini.value,
        fim: fim.value,
        dias: v.dias,
        status: v.status,
        criadoEm: agora,
        criadoPor: eu.nome,
      };
      if (v.status === 'aprovado') {
        pedido.dgPor = eu.nome;
        pedido.dgEm = agora;
      }
      store.pedidos.push(pedido);
      return { ok: true, status: v.status };
    });
    if (!r || r.ok === false) {
      if (typeof toast === 'function') toast((r && r.erro) || 'Não pedi as férias.', 'error');
      var prev = document.getElementById('ferias-previsao');
      if (prev && r && r.erro) prev.textContent = r.erro;
      return;
    }
    try { localStorage.removeItem('dfb_ferias_rascunho'); } catch (_) {}
    if (typeof toast === 'function') {
      toast(r.status === 'aprovado'
        ? 'Férias gravadas.'
        : 'Pedido enviado.');
    }
  }

  async function feriasDecidir(id, acao) {
    var eu = feriasEu();
    if (!eu) return;
    if (acao === 'cancelar' && typeof confirm === 'function' && !confirm('Cancelar estas férias?')) return;
    var nota = '';
    if (acao === 'recusar') {
      var inp = document.getElementById('ferias-recusa-nota');
      nota = inp ? inp.value : '';
    }
    var r = await feriasMutar(function (store) {
      var pedido = (store.pedidos || []).filter(function (p) { return p.id === id; })[0];
      if (!pedido) return { ok: false, erro: 'Pedido já não está na lista.' };
      return feriasAplicarDecisao(pedido, eu, acao, nota);
    });
    _feriasRecusaId = '';
    if (!r || r.ok === false) {
      if (typeof toast === 'function') toast((r && r.erro) || 'Não gravei a decisão.', 'error');
      return;
    }
    if (typeof toast === 'function') toast(acao === 'aprovar' ? 'Aprovado.' : (acao === 'recusar' ? 'Recusado.' : 'Cancelado.'));
  }

  function feriasPedirRecusa(id) {
    _feriasRecusaId = id;
    _feriasTab = 'aprovar';
    feriasRender();
  }

  async function feriasDiaEmpresaAdicionar() {
    var eu = feriasEu();
    var inp = document.getElementById('ferias-dia-empresa');
    var iso = inp ? inp.value : '';
    if (!eu || !feriasParse(iso)) return;
    var r = await feriasMutar(function (store) {
      if (!feriasPodeEditarSaldo(eu)) return { ok: false, erro: 'Só o RH pode marcar estes dias.' };
      store.diasEmpresa = feriasListaDiasEmpresa(store);
      if (store.diasEmpresa.some(function (d) { return d.iso === iso; })) return { ok: true };
      store.diasEmpresa.push({ iso: iso, por: eu.nome, em: new Date().toISOString() });
      store.diasEmpresa.sort(function (a, b) { return a.iso < b.iso ? -1 : (a.iso > b.iso ? 1 : 0); });
      return { ok: true };
    });
    if (!r || r.ok === false) {
      if (typeof toast === 'function') toast((r && r.erro) || 'Não gravei o dia.', 'error');
    }
  }

  async function feriasDiaEmpresaRemover(iso) {
    var eu = feriasEu();
    if (!eu || !iso) return;
    var r = await feriasMutar(function (store) {
      if (!feriasPodeEditarSaldo(eu)) return { ok: false, erro: 'Só o RH pode marcar estes dias.' };
      store.diasEmpresa = feriasListaDiasEmpresa(store).filter(function (d) { return d.iso !== iso; });
      return { ok: true };
    });
    if (!r || r.ok === false) {
      if (typeof toast === 'function') toast((r && r.erro) || 'Não retirei o dia.', 'error');
    }
  }

  function feriasHistRascunho() {
    feriasHistGuardar(feriasHistLer());
    feriasHistPrever();
    clearTimeout(_feriasDraftTimer);
    _feriasDraftTimer = setTimeout(function () {
      var ind = document.getElementById('ferias-hist-draft');
      if (!ind) return;
      ind.textContent = 'Rascunho guardado';
      setTimeout(function () { if (ind) ind.textContent = ''; }, 1500);
    }, 800);
  }

  function feriasHistPessoa() {
    var atual = feriasHistLer();
    feriasHistGuardar({ pessoa: atual.pessoa, ini: atual.ini, fim: atual.fim });
    feriasRender();
  }

  function feriasHistPrever() {
    var el = document.getElementById('ferias-hist-previsao');
    var pessoaEl = document.getElementById('ferias-hist-pessoa');
    var ini = document.getElementById('ferias-hist-ini');
    var fim = document.getElementById('ferias-hist-fim');
    if (!el || !pessoaEl || !ini || !fim) return;
    if (!ini.value || !fim.value) { el.textContent = ''; return; }
    var pessoa = feriasPessoa(pessoaEl.value);
    var r = feriasValidarPedido(_ferias, pessoaEl.value, ini.value, fim.value, { hoje: feriasHoje(), historico: true });
    var unidade = pessoa && pessoa.uteis ? ' dias úteis' : ' dias';
    el.textContent = r.ok ? (r.dias + unidade + '. Fica no mapa como histórico aprovado.') : r.erro;
  }

  async function feriasRegistarHistorico() {
    var eu = feriasEu();
    var form = feriasHistLer();
    if (!eu || !form.pessoa) return;
    feriasHistGuardar(form);
    var r = await feriasMutar(function (store) {
      if (!feriasPodeRegistarHistorico(eu)) return { ok: false, erro: 'Só o administrador regista o histórico.' };
      var v = feriasValidarPedido(store, form.pessoa, form.ini, form.fim, { hoje: feriasHoje(), historico: true });
      if (!v.ok) return v;
      var agora = new Date().toISOString();
      store.pedidos.push({
        id: 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        pessoaId: form.pessoa,
        inicio: form.ini,
        fim: form.fim,
        dias: v.dias,
        status: 'aprovado',
        historico: true,
        criadoEm: agora,
        criadoPor: eu.nome,
        dgPor: eu.nome,
        dgEm: agora,
      });
      return { ok: true, dias: v.dias };
    });
    if (!r || r.ok === false) {
      if (typeof toast === 'function') toast((r && r.erro) || 'Não registei as férias.', 'error');
      var prev = document.getElementById('ferias-hist-previsao');
      if (prev && r && r.erro) prev.textContent = r.erro;
      return;
    }
    feriasHistGuardar({ pessoa: form.pessoa, ini: '', fim: '' });
    if (typeof toast === 'function') toast('Férias registadas no mapa.');
  }

  function feriasSaldoEdit(id, valor) {
    var hist = feriasHistLer();
    if (hist && (hist.pessoa || hist.ini || hist.fim)) feriasHistGuardar(hist);
    _feriasSaldoDraft[id] = valor;
    var ind = document.getElementById('ferias-save-ind');
    if (ind) ind.textContent = 'A gravar…';
    clearTimeout(_feriasSaveTimer);
    _feriasSaveTimer = setTimeout(function () { feriasSaldoCommit(); }, 1000);
  }

  async function feriasSaldoCommit() {
    _feriasSaveTimer = null;
    var eu = feriasEu();
    var draft = _feriasSaldoDraft;
    _feriasSaldoDraft = {};
    var chaves = Object.keys(draft);
    if (!eu || !chaves.length) return;
    var r = await feriasMutar(function (store) {
      if (!feriasPodeEditarSaldo(eu)) return { ok: false, erro: 'Só o RH e o DG carregam os dias.' };
      var mudou = false;
      for (var i = 0; i < chaves.length; i++) {
        var id = chaves[i];
        var bruto = String(draft[id] == null ? '' : draft[id]).trim();
        if (bruto === '') continue;
        var n = Number(bruto);
        if (!isFinite(n) || n < 0 || Math.round(n) !== n) return { ok: false, erro: 'Indica um número inteiro de dias.' };
        var actual = feriasSaldoDias(store, id);
        if (actual === n) continue;
        var anterior = store.saldos[id] && store.saldos[id].historico ? store.saldos[id].historico : [];
        store.saldos[id] = {
          dias: n,
          historico: [{ dias: n, anterior: actual, por: eu.nome, em: new Date().toISOString() }].concat(anterior).slice(0, 20),
        };
        mudou = true;
      }
      return { ok: true, mudou: mudou };
    });
    var ind = document.getElementById('ferias-save-ind');
    if (!r || r.ok === false) {
      _feriasSaldoDraft = Object.assign(draft, _feriasSaldoDraft);
      if (ind) ind.textContent = (r && r.erro) || 'Não gravei.';
      if (typeof toast === 'function') toast((r && r.erro) || 'Não gravei o saldo.', 'error');
      return;
    }
    if (ind) {
      ind.textContent = r.mudou ? 'Guardado' : '';
      if (r.mudou) setTimeout(function () { if (ind.textContent === 'Guardado') ind.textContent = ''; }, 2000);
    }
  }

  function feriasFlush() {
    if (_feriasSaveTimer) {
      clearTimeout(_feriasSaveTimer);
      _feriasSaveTimer = null;
      feriasSaldoCommit();
    }
  }

  function feriasLinhasExport(eu) {
    var rows = feriasFiltraRows(eu, feriasVisiveisLista(eu).filter(feriasOcupa));
    return rows.map(function (p) {
      var quem = feriasPessoa(p.pessoaId);
      return [
        quem ? quem.nome : p.pessoaId,
        quem && quem.grupo ? (FERIAS_GRUPOS[quem.grupo] || '') : '',
        feriasFmt(p.inicio),
        feriasFmt(p.fim),
        feriasContaDias(quem, p.inicio, p.fim, _ferias),
        feriasEstadoLabel(p.status),
      ];
    });
  }

  function feriasExportar() {
    var eu = feriasEu();
    if (!eu) return;
    var linhas = feriasLinhasExport(eu);
    if (!linhas.length) {
      if (typeof toast === 'function') toast('Não há linhas para exportar com este filtro.', 'warn');
      return;
    }
    if (typeof writeXlsxDownload !== 'function') {
      if (typeof toast === 'function') toast('O Excel não está disponível neste ecrã.', 'error');
      return;
    }
    var header = ['Pessoa', 'Equipa', 'Início', 'Fim', 'Dias', 'Estado'];
    writeXlsxDownload([header].concat(linhas), 'Férias', 'Ferias.xlsx', [{ wch: 24 }, { wch: 22 }, { wch: 12 }, { wch: 12 }, { wch: 8 }, { wch: 20 }]);
    if (typeof toast === 'function') {
      toast(_feriasFiltro ? ('Exportado: ' + linhas.length + ' (filtrado)') : ('Exportado: ' + linhas.length));
    }
  }

  async function feriasAbrir() {
    var rootEl = document.getElementById('ferias-root');
    if (rootEl) rootEl.innerHTML = '<p class="ferias-nota">A ler as férias…</p>';
    await feriasCarregar();
    feriasRender();
  }

  var api = {
    pessoas: FERIAS_PESSOAS,
    grupos: FERIAS_GRUPOS,
    pessoa: feriasPessoa,
    pessoaPorNome: feriasPessoaPorNome,
    pascoa: feriasPascoa,
    feriadosAno: feriasFeriadosAno,
    motivoInicio: feriasMotivoInicio,
    dias: feriasDias,
    contaDias: feriasContaDias,
    validarPedido: feriasValidarPedido,
    podeVer: feriasPodeVer,
    podeEditarSaldo: feriasPodeEditarSaldo,
    podeRegistarHistorico: feriasPodeRegistarHistorico,
    podeDecidir: feriasPodeDecidir,
    estadoInicial: feriasEstadoInicial,
    aplicarDecisao: feriasAplicarDecisao,
    conflito: feriasConflito,
    dirComercialConta: feriasDirComercialConta,
    contagemMes: feriasContagemMes,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;

  root.feriasPessoaPorNome = feriasPessoaPorNome;
  root.feriasAbrir = feriasAbrir;
  root.feriasTab = feriasTab;
  root.feriasCalMover = feriasCalMover;
  root.feriasCalIr = feriasCalIr;
  root.feriasHistRascunho = feriasHistRascunho;
  root.feriasHistPessoa = feriasHistPessoa;
  root.feriasRegistarHistorico = feriasRegistarHistorico;
  root.feriasCalDia = feriasCalDia;
  root.feriasFiltrar = feriasFiltrar;
  root.feriasRascunho = feriasRascunho;
  root.feriasEnviar = feriasEnviar;
  root.feriasDecidir = feriasDecidir;
  root.feriasPedirRecusa = feriasPedirRecusa;
  root.feriasSaldoEdit = feriasSaldoEdit;
  root.feriasDiaEmpresaAdicionar = feriasDiaEmpresaAdicionar;
  root.feriasDiaEmpresaRemover = feriasDiaEmpresaRemover;
  root.feriasFlush = feriasFlush;
  root.feriasExportar = feriasExportar;
  root.Ferias = api;
})(typeof window !== 'undefined' ? window : globalThis);
