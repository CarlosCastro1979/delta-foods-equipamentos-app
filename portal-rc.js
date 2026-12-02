/**
 * Portal RC — acesso privado às vendas e NF dos clientes de cada RC.
 * Masters (ADMINS) entram em qualquer RC; cada RC só no seu.
 */
(function (root) {
  'use strict';

  /** Nomes de login (Title Case). O mapa comissao_rc guarda UPPER; nomesRcIguais faz o match. */
  var RC_USERS = [
    'Emanuel Valle',
    'Fabricio Bertasini',
    'Fabricio Fernandes',
    'Jacson',
    'Jocinei Neves',
    'Ricardo Miranda',
    'Álvaro Mesquita',
  ];

  function normNomeLogin(n) {
    return String(n == null ? '' : n)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toUpperCase();
  }

  function isRcUser(nome) {
    var a = normNomeLogin(nome);
    if (!a) return false;
    for (var i = 0; i < RC_USERS.length; i++) {
      if (normNomeLogin(RC_USERS[i]) === a) return true;
    }
    return false;
  }

  function rcLoginCanonico(nome) {
    var a = normNomeLogin(nome);
    for (var i = 0; i < RC_USERS.length; i++) {
      if (normNomeLogin(RC_USERS[i]) === a) return RC_USERS[i];
    }
    return '';
  }

  function _nomesIguais(a, b) {
    if (typeof root.nomesRcIguais === 'function') return root.nomesRcIguais(a, b);
    return normNomeLogin(a) === normNomeLogin(b);
  }

  function _normCod(cod) {
    if (typeof root.normCodRc === 'function') return root.normCodRc(cod);
    var s = String(cod == null ? '' : cod).trim();
    if (!s) return '';
    return s.replace(/^0+/, '') || s;
  }

  function _mapaBase(mapa) {
    if (typeof root.normalizarMapaComissaoRc === 'function') {
      return root.normalizarMapaComissaoRc(mapa);
    }
    return mapa && typeof mapa === 'object' ? mapa : { rcs: [] };
  }

  function rcDoMapa(mapa, nome) {
    var base = _mapaBase(mapa);
    var rcs = Array.isArray(base.rcs) ? base.rcs : [];
    for (var i = 0; i < rcs.length; i++) {
      if (_nomesIguais(rcs[i].nome, nome)) return rcs[i];
    }
    return null;
  }

  /** Objecto cod → 1 com os clientes do RC no mapa. */
  function codigosClientesDoRc(mapa, nome) {
    var out = Object.create(null);
    var rc = rcDoMapa(mapa, nome);
    if (!rc) return out;
    var clientes = Array.isArray(rc.clientes) ? rc.clientes : [];
    for (var i = 0; i < clientes.length; i++) {
      var k = _normCod(clientes[i] && clientes[i].cod);
      if (k) out[k] = 1;
    }
    return out;
  }

  function notaCods(nota) {
    var out = [];
    if (nota && nota.cod != null && String(nota.cod).trim()) out.push(String(nota.cod));
    if (nota && Array.isArray(nota.codigos)) {
      for (var i = 0; i < nota.codigos.length; i++) {
        var c = nota.codigos[i];
        if (c != null && String(c).trim()) out.push(String(c));
      }
    }
    return out;
  }

  function notaPertenceAoRc(nota, codSet) {
    if (!nota || !codSet) return false;
    var list = notaCods(nota);
    for (var i = 0; i < list.length; i++) {
      var k = _normCod(list[i]);
      if (k && codSet[k]) return true;
    }
    return false;
  }

  function filtrarNotasDoRc(notas, codSet) {
    var src = Array.isArray(notas) ? notas : [];
    var out = [];
    for (var i = 0; i < src.length; i++) {
      if (notaPertenceAoRc(src[i], codSet)) out.push(src[i]);
    }
    return out;
  }

  function temVendaRc(valor) {
    var n = Number(valor);
    return Number.isFinite(n) && n !== 0;
  }

  /**
   * Linhas de vendas do mês para um RC (reusa calcularComissaoRc).
   * Devolve { clientes, faturacao, nClientes, comissao } ou vazio.
   * Por omissão só clientes com faturação ≠ 0.
   */
  function linhasVendasRcMes(mapa, mes, nome, opts) {
    var vazio = { clientes: [], faturacao: 0, nClientes: 0, comissao: 0 };
    if (typeof root.calcularComissaoRc !== 'function') return vazio;
    var calc = root.calcularComissaoRc(mapa, mes);
    var linhas = (calc && calc.linhas) || [];
    var soComVenda = !(opts && opts.incluirZeros);
    for (var i = 0; i < linhas.length; i++) {
      if (_nomesIguais(linhas[i].nome, nome)) {
        var clientes = (linhas[i].clientes || []).slice();
        if (soComVenda) {
          clientes = clientes.filter(function (c) { return temVendaRc(c && c.faturacao); });
        }
        var fatCents = 0;
        for (var j = 0; j < clientes.length; j++) {
          fatCents += Math.round((Number(clientes[j].faturacao) || 0) * 100);
        }
        return {
          clientes: clientes,
          faturacao: fatCents / 100,
          nClientes: clientes.length,
          comissao: Number(linhas[i].comissao) || 0,
        };
      }
    }
    return vazio;
  }

  var MESES_CURTO_RC = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

  /**
   * Quadro anual: clientes (linhas) × meses (colunas).
   * Só entra cliente com alguma venda ≠ 0 no ano; só entram meses com alguma venda do RC.
   */
  function quadroVendasRcAno(mapa, store, nome, ano) {
    var y = parseInt(ano, 10);
    if (!Number.isFinite(y)) y = new Date().getFullYear();
    var rc = rcDoMapa(mapa, nome);
    var clientesMapa = rc && Array.isArray(rc.clientes) ? rc.clientes : [];
    var mesesStore = (store && store.meses) || {};
    var ymsAll = [];
    var m;
    for (m = 1; m <= 12; m++) {
      ymsAll.push(y + '-' + (m < 10 ? '0' : '') + m);
    }
    var porCod = {};
    var totaisMes = {};
    var i;
    var j;
    for (i = 0; i < clientesMapa.length; i++) {
      var cli = clientesMapa[i];
      var cod = _normCod(cli && cli.cod);
      if (!cod) continue;
      porCod[cod] = {
        cod: cod,
        nome: (cli && cli.nome) || '',
        porMes: {},
        totalCents: 0,
      };
    }
    for (i = 0; i < ymsAll.length; i++) {
      var ym = ymsAll[i];
      var mes = mesesStore[ym] || { clientes: {} };
      var linhas = linhasVendasRcMes(mapa, mes, nome, { incluirZeros: true });
      var lista = linhas.clientes || [];
      for (j = 0; j < lista.length; j++) {
        var c = lista[j];
        var k = _normCod(c && c.cod);
        if (!k) continue;
        if (!porCod[k]) {
          porCod[k] = { cod: k, nome: (c && c.nome) || '', porMes: {}, totalCents: 0 };
        }
        var fat = Number(c.faturacao) || 0;
        if (!temVendaRc(fat)) continue;
        porCod[k].porMes[ym] = fat;
        if (c.nome) porCod[k].nome = c.nome;
        porCod[k].totalCents += Math.round(fat * 100);
        totaisMes[ym] = (totaisMes[ym] || 0) + Math.round(fat * 100);
      }
    }
    var meses = ymsAll.filter(function (ym) { return temVendaRc((totaisMes[ym] || 0) / 100); });
    var clientes = Object.keys(porCod).map(function (k) { return porCod[k]; })
      .filter(function (c) { return c.totalCents !== 0; })
      .map(function (c) {
        return {
          cod: c.cod,
          nome: c.nome,
          porMes: c.porMes,
          total: c.totalCents / 100,
        };
      })
      .sort(function (a, b) {
        if (b.total !== a.total) return b.total - a.total;
        return String(a.nome || '').localeCompare(String(b.nome || ''), 'pt') || String(a.cod).localeCompare(String(b.cod));
      });
    var totalGeralCents = 0;
    for (i = 0; i < meses.length; i++) totalGeralCents += (totaisMes[meses[i]] || 0);
    var totais = {};
    for (i = 0; i < meses.length; i++) totais[meses[i]] = (totaisMes[meses[i]] || 0) / 100;
    return {
      ano: y,
      meses: meses,
      rotulos: meses.map(function (ym) {
        var mm = parseInt(String(ym).slice(5, 7), 10);
        return MESES_CURTO_RC[mm - 1] || ym;
      }),
      clientes: clientes,
      totaisMes: totais,
      total: totalGeralCents / 100,
    };
  }

  /** Filtra dívidas (scDividasData) pelos códigos do RC. */
  function filtrarDividasDoRc(dividasData, codSet, opts) {
    var data = dividasData && typeof dividasData === 'object' ? dividasData : {};
    var out = [];
    var byCod = (opts && opts.byCod) || null;
    var keys = Object.keys(data);
    for (var i = 0; i < keys.length; i++) {
      var codRaw = keys[i];
      var k = _normCod(codRaw);
      if (!k || !codSet || !codSet[k]) continue;
      var div = data[codRaw];
      var saldoTotal = opts && typeof opts.saldoTotal === 'function' ? opts.saldoTotal(div) : Number(div && div.saldoTotal) || 0;
      var saldoVencido = opts && typeof opts.saldoVencido === 'function' ? opts.saldoVencido(div) : Number(div && div.saldoVencido) || 0;
      var vencido120 = opts && typeof opts.vencido120 === 'function' ? opts.vencido120(div) : Number(div && div.vencido120) || 0;
      if (opts && typeof opts.valorNaoZero === 'function') {
        if (!opts.valorNaoZero(saldoTotal) && !opts.valorNaoZero(saldoVencido) && !opts.valorNaoZero(vencido120)) continue;
      } else if (!temVendaRc(saldoTotal) && !temVendaRc(saldoVencido) && !temVendaRc(vencido120)) {
        continue;
      }
      var cli = byCod && (byCod.get ? byCod.get(k) : byCod[k]);
      out.push({
        cod: (cli && cli.cod) || k,
        nome: (cli && cli.nome) || (div && div.nome) || '—',
        vendedor: (div && div.vendedor) || (cli && cli.vendedor) || '—',
        saldoTotal: saldoTotal,
        saldoVencido: saldoVencido,
        vencido120: vencido120,
      });
    }
    out.sort(function (a, b) {
      return (b.saldoVencido - a.saldoVencido) || (b.saldoTotal - a.saldoTotal)
        || String(a.nome).localeCompare(String(b.nome), 'pt');
    });
    return out;
  }

  function podeAcederPortalRc(nome, isAdminFn) {
    if (typeof isAdminFn === 'function' ? isAdminFn() : false) return true;
    return isRcUser(nome);
  }

  /** Admin pode escolher qualquer RC; RC só o próprio. */
  function podeVerRc(nomeLogin, rcAlvo, isAdminFn) {
    if (typeof isAdminFn === 'function' && isAdminFn()) return true;
    if (!isRcUser(nomeLogin)) return false;
    return _nomesIguais(rcLoginCanonico(nomeLogin) || nomeLogin, rcAlvo);
  }

  /**
   * Clientes do mapa do RC enriquecidos com CNPJ/vendedor da lista SAP.
   * listaSap: array de { cod, nome, cnpj, vendedor } ou Map cod→cli.
   */
  function listaClientesDoRc(mapa, nome, listaSap) {
    var rc = rcDoMapa(mapa, nome);
    var clientes = rc && Array.isArray(rc.clientes) ? rc.clientes : [];
    var byCod = Object.create(null);
    if (listaSap && typeof listaSap.get === 'function') {
      listaSap.forEach(function (cli, k) {
        var key = _normCod(k) || _normCod(cli && cli.cod);
        if (key) byCod[key] = cli;
      });
    } else if (Array.isArray(listaSap)) {
      for (var i = 0; i < listaSap.length; i++) {
        var cli = listaSap[i];
        var key = _normCod(cli && cli.cod);
        if (key && !byCod[key]) byCod[key] = cli;
      }
    } else if (listaSap && typeof listaSap === 'object') {
      Object.keys(listaSap).forEach(function (k) {
        var key = _normCod(k);
        if (key) byCod[key] = listaSap[k];
      });
    }
    var out = [];
    for (var j = 0; j < clientes.length; j++) {
      var c = clientes[j] || {};
      var cod = _normCod(c.cod);
      if (!cod) continue;
      var sap = byCod[cod] || null;
      out.push({
        cod: cod,
        nome: (sap && sap.nome) || c.nome || '',
        cnpj: (sap && (sap.cnpj || sap.Cnpj || sap.CNPJ)) || '',
        vendedor: (sap && sap.vendedor) || '',
      });
    }
    out.sort(function (a, b) {
      return String(a.nome || '').localeCompare(String(b.nome || ''), 'pt')
        || String(a.cod).localeCompare(String(b.cod));
    });
    return out;
  }

  var INVEST_TIPOS_SEED = [
    'Produto degustação',
    'Invs Trade',
    'Campanha Equipa Comerciais',
  ];

  var INVEST_PAGAMENTO = [
    'Abatimento em Boleto',
    'Produto bonificado',
  ];

  function normalizarTiposInvestimento(extra) {
    var seen = Object.create(null);
    var out = [];
    function add(nome) {
      var n = String(nome || '').replace(/\s+/g, ' ').trim();
      if (!n) return;
      var k = n.toUpperCase();
      if (seen[k]) return;
      seen[k] = 1;
      out.push(n);
    }
    INVEST_TIPOS_SEED.forEach(add);
    (Array.isArray(extra) ? extra : []).forEach(add);
    out.sort(function (a, b) { return a.localeCompare(b, 'pt'); });
    return out;
  }

  /**
   * Monta o pedido de email de aprovação de investimento.
   * Para = Carlos; CC = comercial do cliente (se houver email).
   */
  function novoIdInvestimentoRc() {
    return 'inv_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }

  function normalizarPedidoInvestimentoRc(raw) {
    var o = raw && typeof raw === 'object' ? raw : {};
    var valor = o.valor;
    if (valor === '' || valor == null) valor = null;
    else {
      valor = Number(valor);
      if (!Number.isFinite(valor)) valor = null;
    }
    var pago = o.pago === true || o.pago === 'pago' || o.pago === 'sim' || o.pago === 1;
    return {
      id: String(o.id || novoIdInvestimentoRc()),
      rcNome: String(o.rcNome || '').trim(),
      cod: _normCod(o.cod),
      clienteNome: String(o.clienteNome || '').trim(),
      cnpj: String(o.cnpj || '').trim(),
      tipo: String(o.tipo || '').trim(),
      detalhe: String(o.detalhe || '').trim(),
      pagamento: String(o.pagamento || '').trim(),
      vendedor: String(o.vendedor || '').trim(),
      criadoEm: String(o.criadoEm || new Date().toISOString()),
      criadoPor: String(o.criadoPor || '').trim(),
      valor: valor,
      pago: !!pago,
      atualizadoEm: String(o.atualizadoEm || o.criadoEm || new Date().toISOString()),
    };
  }

  function normalizarListaPedidosInvestimentoRc(raw) {
    var arr = [];
    if (Array.isArray(raw)) arr = raw;
    else if (raw && Array.isArray(raw.pedidos)) arr = raw.pedidos;
    var out = [];
    for (var i = 0; i < arr.length; i++) out.push(normalizarPedidoInvestimentoRc(arr[i]));
    out.sort(function (a, b) {
      return String(b.criadoEm || '').localeCompare(String(a.criadoEm || ''));
    });
    return out;
  }

  function filtrarPedidosInvestimentoDoRc(pedidos, rcNome) {
    var lista = normalizarListaPedidosInvestimentoRc(pedidos);
    if (!rcNome) return lista;
    return lista.filter(function (p) { return _nomesIguais(p.rcNome, rcNome); });
  }

  function resumoContaInvestimentoRc(pedidos) {
    var lista = normalizarListaPedidosInvestimentoRc(pedidos);
    var totalCents = 0;
    var pagoCents = 0;
    var abertoCents = 0;
    var nPago = 0;
    var nAberto = 0;
    for (var i = 0; i < lista.length; i++) {
      var v = lista[i].valor;
      if (v == null || !Number.isFinite(Number(v))) continue;
      var cents = Math.round(Number(v) * 100);
      totalCents += cents;
      if (lista[i].pago) { pagoCents += cents; nPago++; }
      else { abertoCents += cents; nAberto++; }
    }
    return {
      n: lista.length,
      nComValor: nPago + nAberto,
      nPago: nPago,
      nAberto: nAberto,
      total: totalCents / 100,
      pago: pagoCents / 100,
      aberto: abertoCents / 100,
    };
  }

  function montarPedidoInvestimentoRc(opts) {
    var o = opts || {};
    var rc = String(o.rcNome || '').trim();
    var cod = _normCod(o.cod);
    var cliente = String(o.clienteNome || '').trim();
    var cnpj = String(o.cnpj || '').trim();
    var tipo = String(o.tipo || '').trim();
    var detalhe = String(o.detalhe || '').trim();
    var pagamento = String(o.pagamento || '').trim();
    var vendedor = String(o.vendedor || '').trim();
    var vendedorEmail = String(o.vendedorEmail || '').trim();
    var to = String(o.to || 'carlos.castro@deltafoodsbrasil.com.br').trim();
    var erros = [];
    if (!cod) erros.push('Escolhe o cliente.');
    if (!tipo) erros.push('Escolhe o tipo de investimento.');
    if (!detalhe) erros.push('Escreve o que deve ser dado.');
    if (!pagamento || INVEST_PAGAMENTO.indexOf(pagamento) < 0) {
      erros.push('Escolhe a forma de pagamento.');
    }
    var subject = 'Aprovação de investimento — ' + (cliente || cod || 'cliente')
      + (tipo ? (' — ' + tipo) : '');
    var linhas = [
      'Olá Carlos,',
      '',
      'Peço aprovação do seguinte investimento:',
      '',
      'RC: ' + (rc || '—'),
      'Cliente: ' + (cod || '—') + (cliente ? (' — ' + cliente) : ''),
      'CNPJ: ' + (cnpj || '—'),
      'Comercial: ' + (vendedor || '—'),
      'Tipo: ' + (tipo || '—'),
      'Forma de pagamento: ' + (pagamento || '—'),
      '',
      'Pedido:',
      detalhe || '—',
      '',
      'Obrigado.',
    ];
    var cc = [];
    if (vendedorEmail) cc.push(vendedorEmail);
    return {
      ok: erros.length === 0,
      erros: erros,
      to: to,
      cc: cc,
      subject: subject,
      body: linhas.join('\n'),
      meta: {
        rc: rc,
        cod: cod,
        cliente: cliente,
        cnpj: cnpj,
        tipo: tipo,
        pagamento: pagamento,
        vendedor: vendedor,
      },
    };
  }

  var api = {
    RC_USERS: RC_USERS,
    isRcUser: isRcUser,
    rcLoginCanonico: rcLoginCanonico,
    rcDoMapa: rcDoMapa,
    codigosClientesDoRc: codigosClientesDoRc,
    notaPertenceAoRc: notaPertenceAoRc,
    filtrarNotasDoRc: filtrarNotasDoRc,
    linhasVendasRcMes: linhasVendasRcMes,
    temVendaRc: temVendaRc,
    quadroVendasRcAno: quadroVendasRcAno,
    filtrarDividasDoRc: filtrarDividasDoRc,
    listaClientesDoRc: listaClientesDoRc,
    INVEST_TIPOS_SEED: INVEST_TIPOS_SEED,
    INVEST_PAGAMENTO: INVEST_PAGAMENTO,
    normalizarTiposInvestimento: normalizarTiposInvestimento,
    montarPedidoInvestimentoRc: montarPedidoInvestimentoRc,
    novoIdInvestimentoRc: novoIdInvestimentoRc,
    normalizarPedidoInvestimentoRc: normalizarPedidoInvestimentoRc,
    normalizarListaPedidosInvestimentoRc: normalizarListaPedidosInvestimentoRc,
    filtrarPedidosInvestimentoDoRc: filtrarPedidosInvestimentoDoRc,
    resumoContaInvestimentoRc: resumoContaInvestimentoRc,
    podeAcederPortalRc: podeAcederPortalRc,
    podeVerRc: podeVerRc,
    normNomeLoginRc: normNomeLogin,
    MESES_CURTO_RC: MESES_CURTO_RC,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PortalRc = api;
  root.RC_USERS = RC_USERS;
  root.isRcUser = isRcUser;
  root.rcLoginCanonico = rcLoginCanonico;
  root.codigosClientesDoRc = codigosClientesDoRc;
  root.filtrarNotasDoRc = filtrarNotasDoRc;
  root.linhasVendasRcMes = linhasVendasRcMes;
  root.quadroVendasRcAno = quadroVendasRcAno;
  root.filtrarDividasDoRc = filtrarDividasDoRc;
  root.listaClientesDoRc = listaClientesDoRc;
  root.temVendaRc = temVendaRc;
  root.normalizarTiposInvestimento = normalizarTiposInvestimento;
  root.montarPedidoInvestimentoRc = montarPedidoInvestimentoRc;
  root.normalizarPedidoInvestimentoRc = normalizarPedidoInvestimentoRc;
  root.normalizarListaPedidosInvestimentoRc = normalizarListaPedidosInvestimentoRc;
  root.filtrarPedidosInvestimentoDoRc = filtrarPedidosInvestimentoDoRc;
  root.resumoContaInvestimentoRc = resumoContaInvestimentoRc;
  root.INVEST_TIPOS_SEED = INVEST_TIPOS_SEED;
  root.INVEST_PAGAMENTO = INVEST_PAGAMENTO;
  root.notaPertenceAoRc = notaPertenceAoRc;
  root.podeVerRc = podeVerRc;
})(typeof globalThis !== 'undefined' ? globalThis : this);
