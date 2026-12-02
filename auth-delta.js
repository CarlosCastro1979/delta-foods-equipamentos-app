/**
 * Fase 1 — Auth Supabase (email OTP) para toda a equipa.
 * Allowlist = emails conhecidos (vendedores, financeiros, AT, masters, RC).
 * Sem JWT de sessão a UI não abre; a API ainda pode usar anon até a Fase 2 (RLS).
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  var g = root || (typeof globalThis !== 'undefined' ? globalThis : this);
  if (!g) return;
  Object.keys(api).forEach(function (k) { g[k] = api[k]; });
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this), function () {
  'use strict';

  var AUTH_SESSION_LS = 'dfb_supa_auth_session_v1';
  var AUTH_EMAIL_LS = 'dfb_supa_auth_email_v1';
  var SUPA_REF = 'qnscwppgljobelplgbkp';
  var DEFAULT_AUTH_BASE = 'https://' + SUPA_REF + '.supabase.co/auth/v1';

  function normEmailAuth(s) {
    return String(s == null ? '' : s).trim().toLowerCase();
  }

  function authGlobal() {
    if (typeof globalThis !== 'undefined') return globalThis;
    if (typeof window !== 'undefined') return window;
    return {};
  }

  function authBaseUrl() {
    var g = authGlobal();
    if (g.DELTA_SUPA_AUTH_URL) return String(g.DELTA_SUPA_AUTH_URL);
    return DEFAULT_AUTH_BASE;
  }

  function anonKey() {
    if (typeof SUPA_KEY === 'string' && SUPA_KEY) return SUPA_KEY;
    var g = authGlobal();
    if (g.SUPA_KEY) return String(g.SUPA_KEY);
    return '';
  }

  /** Mapa email → nome de login (Title Case da lista). */
  function mapaEmailParaNomeLogin(emailsMap, loginNomes) {
    var out = Object.create(null);
    var map = emailsMap || {};
    var nomes = Array.isArray(loginNomes) ? loginNomes : [];
    var byNorm = Object.create(null);
    for (var i = 0; i < nomes.length; i++) {
      var n = nomes[i];
      var key = typeof normNomeUtilizador === 'function'
        ? normNomeUtilizador(n)
        : String(n || '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
      if (key) byNorm[key] = n;
    }
    Object.keys(map).forEach(function (k) {
      var em = normEmailAuth(map[k]);
      if (!em) return;
      var login = byNorm[k] || null;
      if (!login) {
        // chave já é UPPER; tenta Title Case simples
        login = String(k || '').toLowerCase().replace(/\b\w/g, function (c) { return c.toUpperCase(); });
        if (k === 'HELCIO GREGIO' || k === 'HELIO GREGIO') login = 'Hélcio Grégio';
        if (k === 'ALVARO MESQUITA') login = 'Álvaro Mesquita';
      }
      out[em] = login;
    });
    return out;
  }

  function emailsAllowlist(emailsMap) {
    var set = Object.create(null);
    var map = emailsMap || {};
    Object.keys(map).forEach(function (k) {
      var em = normEmailAuth(map[k]);
      if (em) set[em] = true;
    });
    return set;
  }

  function emailNaAllowlist(email, emailsMap) {
    var em = normEmailAuth(email);
    if (!em) return false;
    return !!emailsAllowlist(emailsMap)[em];
  }

  function nomeLoginDeEmail(email, emailsMap, loginNomes) {
    var em = normEmailAuth(email);
    if (!em) return '';
    var mapa = mapaEmailParaNomeLogin(emailsMap, loginNomes);
    return mapa[em] || '';
  }

  function lerSessaoAuth() {
    try {
      var raw = localStorage.getItem(AUTH_SESSION_LS);
      if (!raw) return null;
      var s = JSON.parse(raw);
      if (!s || !s.access_token) return null;
      return s;
    } catch (_) {
      return null;
    }
  }

  function gravarSessaoAuth(session) {
    if (!session || !session.access_token) {
      try { localStorage.removeItem(AUTH_SESSION_LS); } catch (_) {}
      return;
    }
    try {
      localStorage.setItem(AUTH_SESSION_LS, JSON.stringify({
        access_token: session.access_token,
        refresh_token: session.refresh_token || '',
        expires_at: session.expires_at || 0,
        email: normEmailAuth(session.email || (session.user && session.user.email) || ''),
        user_id: (session.user && session.user.id) || session.user_id || '',
      }));
    } catch (_) {}
  }

  function limparSessaoAuth() {
    try { localStorage.removeItem(AUTH_SESSION_LS); } catch (_) {}
    try { localStorage.removeItem(AUTH_EMAIL_LS); } catch (_) {}
  }

  function accessTokenAuth() {
    var s = lerSessaoAuth();
    if (!s || !s.access_token) return '';
    var exp = Number(s.expires_at) || 0;
    if (exp && exp * 1000 < Date.now() - 5000) return '';
    return s.access_token;
  }

  function sessaoAuthValida() {
    return !!accessTokenAuth();
  }

  function authApiHeaders() {
    var key = anonKey();
    return {
      apikey: key,
      Authorization: 'Bearer ' + key,
      'Content-Type': 'application/json',
    };
  }

  /**
   * Envia OTP por email (Supabase Auth). Só allowlist.
   * create_user:true — 1.ª vez cria o user Auth.
   */
  async function enviarOtpEmailAuth(email, emailsMap) {
    var em = normEmailAuth(email);
    if (!em) return { ok: false, erro: 'Escreve o teu email.' };
    if (!emailNaAllowlist(em, emailsMap)) {
      return { ok: false, erro: 'Este email não está na lista da equipa Delta Foods.' };
    }
    var key = anonKey();
    if (!key) return { ok: false, erro: 'Configuração Auth em falta.' };
    try {
      localStorage.setItem(AUTH_EMAIL_LS, em);
    } catch (_) {}
    var res = await fetch(authBaseUrl() + '/otp', {
      method: 'POST',
      headers: authApiHeaders(),
      body: JSON.stringify({
        email: em,
        create_user: true,
        data: { app: 'delta-foods-equipamentos' },
      }),
    });
    var bodyText = '';
    try { bodyText = await res.text(); } catch (_) {}
    var body = null;
    try { body = bodyText ? JSON.parse(bodyText) : null; } catch (_) {}
    if (!res.ok) {
      var msg = (body && (body.msg || body.error_description || body.error)) || ('HTTP ' + res.status);
      return { ok: false, erro: String(msg) };
    }
    return { ok: true, email: em };
  }

  /** Confirma o código de 6–8 dígitos do email. */
  async function verificarOtpEmailAuth(email, token, emailsMap) {
    var em = normEmailAuth(email);
    var code = String(token == null ? '' : token).trim();
    if (!em) return { ok: false, erro: 'Email em falta.' };
    if (!emailNaAllowlist(em, emailsMap)) {
      return { ok: false, erro: 'Este email não está na lista da equipa Delta Foods.' };
    }
    if (!/^\d{6,8}$/.test(code)) {
      return { ok: false, erro: 'Introduz o código que recebeste no email (6 a 8 dígitos).' };
    }
    var res = await fetch(authBaseUrl() + '/verify', {
      method: 'POST',
      headers: authApiHeaders(),
      body: JSON.stringify({ type: 'email', email: em, token: code }),
    });
    var bodyText = '';
    try { bodyText = await res.text(); } catch (_) {}
    var body = null;
    try { body = bodyText ? JSON.parse(bodyText) : null; } catch (_) {}
    if (!res.ok || !body || !body.access_token) {
      var msg = (body && (body.msg || body.error_description || body.error)) || ('HTTP ' + res.status);
      return { ok: false, erro: String(msg) };
    }
    var expiresAt = body.expires_at;
    if (!expiresAt && body.expires_in) {
      expiresAt = Math.floor(Date.now() / 1000) + Number(body.expires_in);
    }
    var session = {
      access_token: body.access_token,
      refresh_token: body.refresh_token || '',
      expires_at: expiresAt || 0,
      email: em,
      user: body.user || null,
      user_id: (body.user && body.user.id) || '',
    };
    gravarSessaoAuth(session);
    return { ok: true, session: session, email: em };
  }

  async function refrescarSessaoAuth() {
    var s = lerSessaoAuth();
    if (!s || !s.refresh_token) return { ok: false, erro: 'Sem refresh token.' };
    var res = await fetch(authBaseUrl() + '/token?grant_type=refresh_token', {
      method: 'POST',
      headers: authApiHeaders(),
      body: JSON.stringify({ refresh_token: s.refresh_token }),
    });
    var body = null;
    try { body = await res.json(); } catch (_) {}
    if (!res.ok || !body || !body.access_token) {
      limparSessaoAuth();
      return { ok: false, erro: 'Sessão expirada. Volta a entrar com o email.' };
    }
    var expiresAt = body.expires_at;
    if (!expiresAt && body.expires_in) {
      expiresAt = Math.floor(Date.now() / 1000) + Number(body.expires_in);
    }
    gravarSessaoAuth({
      access_token: body.access_token,
      refresh_token: body.refresh_token || s.refresh_token,
      expires_at: expiresAt || 0,
      email: s.email,
      user: body.user || null,
      user_id: (body.user && body.user.id) || s.user_id,
    });
    return { ok: true };
  }

  /**
   * Headers REST/Storage.
   * Fase 1: se há JWT, usa-o no Authorization (apikey continua anon).
   * Sem sessão → anon (comportamento antigo), para não partir cargas a meio.
   */
  function supaAuthHeaders(extra) {
    var key = anonKey();
    var token = accessTokenAuth() || key;
    var h = {
      apikey: key,
      Authorization: 'Bearer ' + token,
    };
    if (extra && typeof extra === 'object') {
      Object.keys(extra).forEach(function (k) { h[k] = extra[k]; });
    }
    return h;
  }

  function loginNomesDoDom(doc) {
    var d = doc || (typeof document !== 'undefined' ? document : null);
    if (!d) return [];
    var sel = d.getElementById('login-select');
    if (!sel) return [];
    var out = [];
    for (var i = 0; i < sel.options.length; i++) {
      var v = String(sel.options[i].value || '').trim();
      if (v) out.push(v);
    }
    return out;
  }

  return {
    AUTH_SESSION_LS: AUTH_SESSION_LS,
    AUTH_EMAIL_LS: AUTH_EMAIL_LS,
    normEmailAuth: normEmailAuth,
    emailNaAllowlist: emailNaAllowlist,
    nomeLoginDeEmail: nomeLoginDeEmail,
    mapaEmailParaNomeLogin: mapaEmailParaNomeLogin,
    emailsAllowlist: emailsAllowlist,
    lerSessaoAuth: lerSessaoAuth,
    gravarSessaoAuth: gravarSessaoAuth,
    limparSessaoAuth: limparSessaoAuth,
    accessTokenAuth: accessTokenAuth,
    sessaoAuthValida: sessaoAuthValida,
    enviarOtpEmailAuth: enviarOtpEmailAuth,
    verificarOtpEmailAuth: verificarOtpEmailAuth,
    refrescarSessaoAuth: refrescarSessaoAuth,
    supaAuthHeaders: supaAuthHeaders,
    loginNomesDoDom: loginNomesDoDom,
  };
});
