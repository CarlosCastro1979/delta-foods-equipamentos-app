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

  /**
   * Linhas de vendas do mês para um RC (reusa calcularComissaoRc).
   * Devolve { clientes, faturacao, nClientes, comissao } ou vazio.
   */
  function linhasVendasRcMes(mapa, mes, nome) {
    var vazio = { clientes: [], faturacao: 0, nClientes: 0, comissao: 0 };
    if (typeof root.calcularComissaoRc !== 'function') return vazio;
    var calc = root.calcularComissaoRc(mapa, mes);
    var linhas = (calc && calc.linhas) || [];
    for (var i = 0; i < linhas.length; i++) {
      if (_nomesIguais(linhas[i].nome, nome)) {
        return {
          clientes: linhas[i].clientes || [],
          faturacao: Number(linhas[i].faturacao) || 0,
          nClientes: Number(linhas[i].nClientes) || 0,
          comissao: Number(linhas[i].comissao) || 0,
        };
      }
    }
    return vazio;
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

  var api = {
    RC_USERS: RC_USERS,
    isRcUser: isRcUser,
    rcLoginCanonico: rcLoginCanonico,
    rcDoMapa: rcDoMapa,
    codigosClientesDoRc: codigosClientesDoRc,
    notaPertenceAoRc: notaPertenceAoRc,
    filtrarNotasDoRc: filtrarNotasDoRc,
    linhasVendasRcMes: linhasVendasRcMes,
    podeAcederPortalRc: podeAcederPortalRc,
    podeVerRc: podeVerRc,
    normNomeLoginRc: normNomeLogin,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PortalRc = api;
  root.RC_USERS = RC_USERS;
  root.isRcUser = isRcUser;
  root.rcLoginCanonico = rcLoginCanonico;
  root.codigosClientesDoRc = codigosClientesDoRc;
  root.filtrarNotasDoRc = filtrarNotasDoRc;
  root.linhasVendasRcMes = linhasVendasRcMes;
  root.notaPertenceAoRc = notaPertenceAoRc;
  root.podeVerRc = podeVerRc;
})(typeof globalThis !== 'undefined' ? globalThis : this);
