/**
 * Auth Supabase para toda a equipa.
 * Fluxo principal: email + código de acesso (password Auth) — sem email OTP
 * (o SMTP free do Supabase só deixa ~2 emails/hora; com 12+ pessoas não serve).
 * OTP/magic link mantém-se só como recurso avançado/legado.
 * Fase 2: RLS exige JWT + email em delta_equipa; anon deixa de ler/escrever.
 * Allowlist UI = UTILIZADOR_EMAILS; allowlist API = tabela delta_equipa (SQL).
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
  /** Email que já fez a 1.ª entrada com DF-… neste browser — dia-a-dia = email + PIN. */
  var AUTH_DEVICE_LS = 'dfb_auth_device_v1';
  /** Código DF-… deste PC (por email) — destrancado pelo PIN; sem pedir DF- outra vez. */
  var AUTH_SECRET_LS = 'dfb_auth_device_secret_v1';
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

  /**
   * opts.manterEmail — não apaga o email guardado (falha de refresh / rede).
   * opts.manterDevice — não apaga a marca «já entrou neste PC» (só «Outro utilizador»).
   */
  function limparSessaoAuth(opts) {
    var o = opts && typeof opts === 'object' ? opts : {};
    try { localStorage.removeItem(AUTH_SESSION_LS); } catch (_) {}
    if (!o.manterEmail) {
      try { localStorage.removeItem(AUTH_EMAIL_LS); } catch (_) {}
    }
    if (!o.manterDevice) {
      try { localStorage.removeItem(AUTH_DEVICE_LS); } catch (_) {}
      try { localStorage.removeItem(AUTH_SECRET_LS); } catch (_) {}
    }
  }

  function _authSecretPack() {
    try {
      var raw = localStorage.getItem(AUTH_SECRET_LS);
      if (!raw) return {};
      var o = JSON.parse(raw);
      return o && typeof o === 'object' ? o : {};
    } catch (_) {
      return {};
    }
  }

  function _authSecretEncode(pw) {
    var s = String(pw == null ? '' : pw);
    try {
      if (typeof btoa === 'function') {
        return btoa(unescape(encodeURIComponent(s)));
      }
    } catch (_) {}
    return s;
  }

  function _authSecretDecode(enc) {
    var s = String(enc == null ? '' : enc);
    try {
      if (typeof atob === 'function') {
        return decodeURIComponent(escape(atob(s)));
      }
    } catch (_) {}
    return s;
  }

  /**
   * Senha Auth derivada do PIN (hash SHA-256 já calculado).
   * Não é o PIN de 4 dígitos: é uma senha longa e estável, igual em qualquer PC.
   */
  function senhaAuthDoPinHash(pinHash) {
    var h = String(pinHash || '').trim().toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(h)) return '';
    return 'dfb-pin.' + h;
  }

  /**
   * Liga o PIN à conta Auth: a senha passa a ser a derivada do PIN.
   * Depois, email + PIN entra em qualquer PC, sem o código DF-….
   * pinHash = SHA-256 de pin|nome (o mesmo de hashPinUtilizador).
   */
  async function ligarAcessoAuthAoPin(email, pinHash, emailsMap) {
    var em = normEmailAuth(email);
    var derived = senhaAuthDoPinHash(pinHash);
    if (!em || !derived) return { ok: false, erro: 'PIN em falta.' };
    if (lerCodigoAcessoDispositivo(em) === derived) return { ok: true, already: true };
    var token = accessTokenAuth();
    if (!token) {
      try {
        var renov = await renovarSessaoComCodigoDispositivo(emailsMap);
        if (renov && renov.ok) token = accessTokenAuth();
      } catch (_) {}
    }
    if (!token) return { ok: false, erro: 'Sem sessão para ligar o PIN.' };
    var res = await fetch(authBaseUrl() + '/user', {
      method: 'PUT',
      headers: {
        apikey: anonKey(),
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ password: derived }),
    });
    if (!res.ok) {
      var errTxt = '';
      try { errTxt = await res.text(); } catch (_) {}
      return { ok: false, erro: traduzirErroAuth(errTxt || ('HTTP ' + res.status)) };
    }
    var login = await entrarComSenhaAuth(em, derived, emailsMap);
    if (!login || !login.ok) {
      return { ok: false, erro: (login && login.erro) || 'Não foi possível abrir sessão com o PIN.' };
    }
    gravarCodigoAcessoDispositivo(em, derived);
    return { ok: true };
  }

  /** Guarda o DF-… neste PC para este email (dia-a-dia só PIN). */
  function gravarCodigoAcessoDispositivo(email, codigo) {
    var em = normEmailAuth(email);
    var pw = String(codigo == null ? '' : codigo).trim();
    if (!em || !pw) return false;
    var all = _authSecretPack();
    all[em] = { v: 1, c: _authSecretEncode(pw), ts: Date.now() };
    try {
      localStorage.setItem(AUTH_SECRET_LS, JSON.stringify(all));
    } catch (_) {
      return false;
    }
    marcarDispositivoAuth(em);
    return true;
  }

  function lerCodigoAcessoDispositivo(email) {
    var em = normEmailAuth(email || emailAuthGuardado());
    if (!em) return '';
    var all = _authSecretPack();
    var row = all[em];
    if (!row || !row.c) return '';
    var pw = _authSecretDecode(row.c);
    return String(pw || '').trim();
  }

  function temCodigoAcessoDispositivo(email) {
    return !!lerCodigoAcessoDispositivo(email);
  }

  function emailAuthGuardado() {
    try {
      var em = normEmailAuth(localStorage.getItem(AUTH_EMAIL_LS) || '');
      if (em) return em;
    } catch (_) {}
    var s = lerSessaoAuth();
    return s && s.email ? normEmailAuth(s.email) : '';
  }

  function marcarDispositivoAuth(email) {
    var em = normEmailAuth(email);
    if (!em) return;
    try {
      localStorage.setItem(AUTH_EMAIL_LS, em);
      localStorage.setItem(AUTH_DEVICE_LS, JSON.stringify({ email: em, ts: Date.now() }));
    } catch (_) {}
  }

  function dispositivoAuthPronto(email) {
    var em = normEmailAuth(email || emailAuthGuardado());
    if (!em) return false;
    try {
      var raw = localStorage.getItem(AUTH_DEVICE_LS);
      if (!raw) return false;
      var d = JSON.parse(raw);
      return !!(d && normEmailAuth(d.email) === em);
    } catch (_) {
      return false;
    }
  }

  /** Preferir ecrã PIN: DF-… já ficou neste PC, ou há refresh token. */
  function preferirLoginComPin(email) {
    var em = normEmailAuth(email || emailAuthGuardado());
    if (!em) return false;
    if (temCodigoAcessoDispositivo(em)) {
      marcarDispositivoAuth(em);
      return true;
    }
    if (dispositivoAuthPronto(em)) return true;
    // Migração: versões antigas só guardavam o email — ainda assim é dia-a-dia com PIN.
    try {
      var saved = normEmailAuth(localStorage.getItem(AUTH_EMAIL_LS) || '');
      if (saved && saved === em) {
        marcarDispositivoAuth(em);
        return true;
      }
    } catch (_) {}
    var s = lerSessaoAuth();
    if (s && normEmailAuth(s.email || em) === em && (s.refresh_token || s.access_token)) {
      marcarDispositivoAuth(em);
      return true;
    }
    return false;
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

  /** Mensagens Auth do Supabase → português útil. */
  function traduzirErroAuth(msg) {
    var s = String(msg == null ? '' : msg).trim();
    var low = s.toLowerCase();
    if (!s) return 'Erro de autenticação.';
    if (low.indexOf('rate limit') >= 0 || low.indexOf('over_email_send_rate_limit') >= 0) {
      return 'Limite de emails do Supabase. Usa o código de acesso que a direcção te deu (não precisas de email).';
    }
    if (low.indexOf('invalid login') >= 0 || low.indexOf('invalid_credentials') >= 0
        || (low.indexOf('invalid') >= 0 && low.indexOf('password') >= 0)
        || low.indexOf('invalid email or password') >= 0) {
      return 'Email ou código de acesso incorrecto. Confirma com a direcção.';
    }
    if (low.indexOf('email not confirmed') >= 0) {
      return 'Email ainda não confirmado no Supabase. A direcção tem de criar/activar a conta.';
    }
    if (low.indexOf('invalid') >= 0 && (low.indexOf('token') >= 0 || low.indexOf('otp') >= 0)) {
      return 'Código inválido ou expirado.';
    }
    if (low.indexOf('otp_expired') >= 0 || low.indexOf('expired') >= 0) {
      return 'Código expirado.';
    }
    return s;
  }

  /**
   * Entrar com email + código de acesso (password Auth).
   * Sem envio de email — serve para a equipa toda no mesmo dia.
   */
  async function entrarComSenhaAuth(email, password, emailsMap) {
    var em = normEmailAuth(email);
    // Trim: espaços no copy-paste do DF-… fazem «invalid_credentials».
    var pw = String(password == null ? '' : password).trim();
    if (!em) return { ok: false, erro: 'Escreve o teu email.' };
    if (!pw) return { ok: false, erro: 'Escreve o código de acesso que a direcção te deu.' };
    if (!emailNaAllowlist(em, emailsMap)) {
      return { ok: false, erro: 'Este email não está na lista da equipa Delta Foods.' };
    }
    var key = anonKey();
    if (!key) return { ok: false, erro: 'Configuração Auth em falta.' };
    try { localStorage.setItem(AUTH_EMAIL_LS, em); } catch (_) {}
    var res = await fetch(authBaseUrl() + '/token?grant_type=password', {
      method: 'POST',
      headers: authApiHeaders(),
      body: JSON.stringify({ email: em, password: pw }),
    });
    var bodyText = '';
    try { bodyText = await res.text(); } catch (_) {}
    var body = null;
    try { body = bodyText ? JSON.parse(bodyText) : null; } catch (_) {}
    if (!res.ok || !body || !body.access_token) {
      var msg = (body && (body.msg || body.error_description || body.error || body.error_code)) || ('HTTP ' + res.status);
      return { ok: false, erro: traduzirErroAuth(msg) };
    }
    var sess = sessaoDeRespostaVerify(body, em);
    if (!sess) return { ok: false, erro: 'Resposta Auth inválida.' };
    if (emailsMap && sess.email && !emailNaAllowlist(sess.email, emailsMap)) {
      limparSessaoAuth();
      return { ok: false, erro: 'Este email não está na lista da equipa Delta Foods.' };
    }
    gravarSessaoAuth(sess);
    marcarDispositivoAuth(sess.email || em);
    return { ok: true, session: sess, email: sess.email || em };
  }

  /** Extrai código 6–8 dígitos de texto solto ou email colado. */
  function extrairCodigoOtpDeTexto(raw) {
    var txt = String(raw == null ? '' : raw).trim();
    if (!txt) return '';
    if (/^\d{6,8}$/.test(txt)) return txt;
    var marcado = txt.match(/(?:c[oó]digo|code|otp|token)[^\d]{0,24}(\d{6,8})\b/i);
    if (marcado) return marcado[1];
    // Evita apanhar anos / telefones longos: só um bloco isolado de 6–8 dígitos
    var blocos = txt.match(/(^|[^\d])(\d{6,8})([^\d]|$)/g);
    if (blocos && blocos.length === 1) {
      var so = blocos[0].match(/(\d{6,8})/);
      if (so) return so[1];
    }
    return '';
  }

  /** URL da app para onde o magic link deve voltar (localhost ou Pages). */
  function authRedirectUrl() {
    try {
      if (typeof location === 'undefined' || !location.href) return '';
      var u = new URL(location.href);
      u.hash = '';
      u.searchParams.delete('error');
      u.searchParams.delete('error_code');
      u.searchParams.delete('error_description');
      return u.toString();
    } catch (_) {
      return '';
    }
  }

  function sessaoDeRespostaVerify(body, emailFallback) {
    if (!body || !body.access_token) return null;
    var expiresAt = body.expires_at;
    if (!expiresAt && body.expires_in) {
      expiresAt = Math.floor(Date.now() / 1000) + Number(body.expires_in);
    }
    var em = normEmailAuth(
      emailFallback
      || (body.user && body.user.email)
      || ''
    );
    return {
      access_token: body.access_token,
      refresh_token: body.refresh_token || '',
      expires_at: expiresAt || 0,
      email: em,
      user: body.user || null,
      user_id: (body.user && body.user.id) || '',
    };
  }

  /**
   * Envia OTP por email (Supabase Auth). Só allowlist.
   * A app espera o código de 6 dígitos ({{ .Token }} no template Magic Link / Confirm signup).
   * Ainda aceita magic link colado como recurso avançado.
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
    var redirect = authRedirectUrl();
    var url = authBaseUrl() + '/otp';
    if (redirect) {
      url += (url.indexOf('?') >= 0 ? '&' : '?') + 'redirect_to=' + encodeURIComponent(redirect);
    }
    var res = await fetch(url, {
      method: 'POST',
      headers: authApiHeaders(),
      body: JSON.stringify({
        email: em,
        create_user: true,
        data: { app: 'delta-foods-equipamentos' },
        gotrue_meta_security: {},
      }),
    });
    var bodyText = '';
    try { bodyText = await res.text(); } catch (_) {}
    var body = null;
    try { body = bodyText ? JSON.parse(bodyText) : null; } catch (_) {}
    if (!res.ok) {
      var msg = (body && (body.msg || body.error_description || body.error || body.error_code)) || ('HTTP ' + res.status);
      return { ok: false, erro: traduzirErroAuth(msg) };
    }
    return { ok: true, email: em, redirect: redirect };
  }

  /**
   * Outlook / Defender envolve o link real em safelinks.protection.outlook.com/?url=…
   * Sem desembrulhar, o cola-link no localhost falha (não encontra token=).
   */
  function desembrulharSafeLinks(raw) {
    var txt = String(raw == null ? '' : raw).trim();
    if (!txt) return '';
    // Pode vir com espaços / quebras do copy-paste
    txt = txt.replace(/\s+/g, '');
    var guard = 0;
    while (guard < 5) {
      guard++;
      var m = txt.match(/https?:\/\/[^/\s]*safelinks\.protection\.outlook\.com\/?\?[^\s]*/i);
      if (!m) break;
      try {
        var su = new URL(m[0]);
        var inner = su.searchParams.get('url') || '';
        if (!inner) break;
        txt = decodeURIComponent(inner);
      } catch (_) {
        // Fallback manual: url=… até &data= / &reserved=
        var idx = txt.toLowerCase().indexOf('url=');
        if (idx < 0) break;
        var rest = txt.slice(idx + 4);
        var end = rest.search(/&(data|sdata|reserved)=/i);
        var enc = end >= 0 ? rest.slice(0, end) : rest;
        try { txt = decodeURIComponent(enc); } catch (_) { txt = enc; }
      }
    }
    return txt;
  }

  /** Extrai token/type de um magic link colado (URL completa, Safe Links ou query). */
  function extrairTokenDeLinkAuth(raw) {
    var txt = desembrulharSafeLinks(raw);
    if (!txt) return null;
    var candidate = txt;
    if (!/^https?:\/\//i.test(candidate) && /token=/.test(candidate)) {
      candidate = 'https://local.invalid/?' + candidate.replace(/^[^\?]*\?/, '');
    }
    // Às vezes o copy traz texto à volta — isola o URL supabase/verify
    if (!/token=/.test(candidate) && /https?:\/\//i.test(String(raw || ''))) {
      var m2 = String(raw).match(/https?:\/\/[^\s"'<>]+/i);
      if (m2) candidate = desembrulharSafeLinks(m2[0]);
    }
    if (!/^https?:\/\//i.test(candidate)) return null;
    try {
      var u = new URL(candidate);
      var token = u.searchParams.get('token') || u.searchParams.get('token_hash') || '';
      var type = u.searchParams.get('type') || 'magiclink';
      if (!token && u.hash) {
        var hp = new URLSearchParams(String(u.hash || '').replace(/^#/, ''));
        token = hp.get('access_token') || '';
        if (token) {
          return {
            kind: 'session_hash',
            access_token: token,
            refresh_token: hp.get('refresh_token') || '',
            expires_in: hp.get('expires_in') || '',
            expires_at: hp.get('expires_at') || '',
            type: hp.get('type') || type,
          };
        }
      }
      if (!token) return null;
      return { kind: 'otp', token: token, type: type };
    } catch (_) {
      return null;
    }
  }

  async function postVerifyAuth(bodyPayload) {
    var res = await fetch(authBaseUrl() + '/verify', {
      method: 'POST',
      headers: authApiHeaders(),
      body: JSON.stringify(bodyPayload),
    });
    var bodyText = '';
    try { bodyText = await res.text(); } catch (_) {}
    var body = null;
    try { body = bodyText ? JSON.parse(bodyText) : null; } catch (_) {}
    return { res: res, body: body };
  }

  function finalizarSessaoVerify(body, em, emailsMap) {
    var sess = sessaoDeRespostaVerify(body, em);
    if (!sess) return { ok: false, erro: 'Resposta Auth inválida.' };
    if (emailsMap && sess.email && !emailNaAllowlist(sess.email, emailsMap)) {
      limparSessaoAuth();
      return { ok: false, erro: 'Este email não está na lista da equipa Delta Foods.' };
    }
    gravarSessaoAuth(sess);
    marcarDispositivoAuth(sess.email || em);
    return { ok: true, session: sess, email: sess.email || em };
  }

  /**
   * Confirma código (6–8 dígitos) OU magic link colado (avançado).
   * Preferir sempre o código — evita Safe Links / floresta de URLs no Outlook.
   */
  async function verificarOtpEmailAuth(email, tokenOrLink, emailsMap) {
    var em = normEmailAuth(email);
    var raw = String(tokenOrLink == null ? '' : tokenOrLink).trim();
    if (!raw) return { ok: false, erro: 'Escreve o código de 6 dígitos do email.' };

    var codigo = extrairCodigoOtpDeTexto(raw);
    // Código manda sobre link se ambos vierem no mesmo texto.
    if (codigo) {
      if (!em) return { ok: false, erro: 'Email em falta.' };
      if (emailsMap && !emailNaAllowlist(em, emailsMap)) {
        return { ok: false, erro: 'Este email não está na lista da equipa Delta Foods.' };
      }
      var tipos = ['email', 'magiclink', 'signup'];
      var lastMsg = '';
      for (var i = 0; i < tipos.length; i++) {
        var attempt = await postVerifyAuth({ type: tipos[i], email: em, token: codigo });
        if (attempt.res.ok && attempt.body && attempt.body.access_token) {
          return finalizarSessaoVerify(attempt.body, em, emailsMap);
        }
        lastMsg = (attempt.body && (attempt.body.msg || attempt.body.error_description || attempt.body.error))
          || ('HTTP ' + attempt.res.status);
      }
      return { ok: false, erro: traduzirErroAuth(lastMsg) };
    }

    var fromLink = extrairTokenDeLinkAuth(raw);
    if (fromLink && fromLink.kind === 'session_hash' && fromLink.access_token) {
      var sessHash = {
        access_token: fromLink.access_token,
        refresh_token: fromLink.refresh_token || '',
        expires_at: Number(fromLink.expires_at) || (
          fromLink.expires_in
            ? Math.floor(Date.now() / 1000) + Number(fromLink.expires_in)
            : 0
        ),
        email: em,
        user: null,
        user_id: '',
      };
      if (em && emailsMap && !emailNaAllowlist(em, emailsMap)) {
        return { ok: false, erro: 'Este email não está na lista da equipa Delta Foods.' };
      }
      gravarSessaoAuth(sessHash);
      return { ok: true, session: sessHash, email: em };
    }

    if (fromLink && fromLink.kind === 'otp') {
      var first = await postVerifyAuth({
        type: fromLink.type || 'magiclink',
        token_hash: fromLink.token,
      });
      if (first.res.ok && first.body && first.body.access_token) {
        return finalizarSessaoVerify(first.body, em, emailsMap);
      }
      var second = await postVerifyAuth({
        type: fromLink.type || 'magiclink',
        token: fromLink.token,
        email: em || undefined,
      });
      if (second.res.ok && second.body && second.body.access_token) {
        return finalizarSessaoVerify(second.body, em, emailsMap);
      }
      var msgLink = (second.body && (second.body.msg || second.body.error_description || second.body.error))
        || (first.body && (first.body.msg || first.body.error_description || first.body.error))
        || ('HTTP ' + second.res.status);
      return { ok: false, erro: traduzirErroAuth(msgLink) };
    }

    return {
      ok: false,
      erro: 'Não reconheci um código de 6 dígitos. Confirma o email ou, em último caso, cola o link em «Opções avançadas».',
    };
  }

  /**
   * Depois do clique no magic link, o Supabase redirecciona para a app com
   * #access_token=… (ou ?code=). Consome e limpa a URL.
   */
  function consumirCallbackAuthUrl(loc, emailsMap) {
    var L = loc || (typeof location !== 'undefined' ? location : null);
    if (!L) return { ok: false, erro: 'sem location' };
    var hash = String(L.hash || '').replace(/^#/, '');
    var search = String(L.search || '').replace(/^\?/, '');
    var params = new URLSearchParams(hash || search);
    var err = params.get('error_description') || params.get('error');
    if (err) {
      return { ok: false, erro: decodeURIComponent(String(err).replace(/\+/g, ' ')) };
    }
    var access = params.get('access_token');
    var refresh = params.get('refresh_token') || '';
    var expiresIn = params.get('expires_in');
    var expiresAt = params.get('expires_at');
    if (access) {
      var emailHint = '';
      try {
        emailHint = localStorage.getItem(AUTH_EMAIL_LS) || '';
      } catch (_) {}
      // Preferir email do JWT se existir
      try {
        var parts = String(access).split('.');
        if (parts.length >= 2) {
          var json = parts[1].replace(/-/g, '+').replace(/_/g, '/');
          while (json.length % 4) json += '=';
          var payload = JSON.parse(
            typeof atob === 'function'
              ? atob(json)
              : Buffer.from(json, 'base64').toString('utf8')
          );
          if (payload && payload.email) emailHint = payload.email;
        }
      } catch (_) {}
      var em = normEmailAuth(emailHint);
      if (emailsMap && em && !emailNaAllowlist(em, emailsMap)) {
        return { ok: false, erro: 'Este email não está na lista da equipa Delta Foods.' };
      }
      var sess = {
        access_token: access,
        refresh_token: refresh,
        expires_at: Number(expiresAt) || (
          expiresIn ? Math.floor(Date.now() / 1000) + Number(expiresIn) : 0
        ),
        email: em,
        user: null,
        user_id: '',
      };
      gravarSessaoAuth(sess);
      if (em) marcarDispositivoAuth(em);
      try {
        if (typeof history !== 'undefined' && history.replaceState) {
          history.replaceState(null, '', L.pathname + (L.search || ''));
        }
      } catch (_) {}
      return { ok: true, session: sess, email: em };
    }
    return { ok: false, erro: 'sem token na URL' };
  }

  var _refreshSessaoInflight = null;

  async function refrescarSessaoAuth() {
    if (_refreshSessaoInflight) return _refreshSessaoInflight;
    _refreshSessaoInflight = refrescarSessaoAuthAgora().finally(function () {
      _refreshSessaoInflight = null;
    });
    return _refreshSessaoInflight;
  }

  async function refrescarSessaoAuthAgora() {
    var s = lerSessaoAuth();
    if (!s || !s.refresh_token) return { ok: false, erro: 'Sem refresh token.', hard: false };
    var res = await fetch(authBaseUrl() + '/token?grant_type=refresh_token', {
      method: 'POST',
      headers: authApiHeaders(),
      body: JSON.stringify({ refresh_token: s.refresh_token }),
    });
    var body = null;
    try { body = await res.json(); } catch (_) {}
    if (!res.ok || !body || !body.access_token) {
      var msg = (body && (body.msg || body.error_description || body.error || body.error_code)) || ('HTTP ' + res.status);
      var low = String(msg || '').toLowerCase();
      // Refresh inválido/revogado: tira tokens mas MANTÉM email + marca do dispositivo
      // (dia seguinte continua a ver email + PIN; DF-… só se o refresh morreu de vez).
      var hard = res.status === 400 || res.status === 401
        || low.indexOf('invalid') >= 0
        || low.indexOf('refresh_token_not_found') >= 0;
      if (hard) {
        try {
          if (s.email) localStorage.setItem(AUTH_EMAIL_LS, normEmailAuth(s.email));
        } catch (_) {}
        limparSessaoAuth({ manterEmail: true, manterDevice: true });
        return {
          ok: false,
          hard: true,
          erro: 'Sessão cloud expirou. Confirma o PIN e, se pedir, o código DF-… outra vez.',
        };
      }
      // Rede / 5xx: não apagar nada — próximo boot tenta de novo
      return { ok: false, hard: false, erro: 'Sem rede para renovar a sessão. Tenta outra vez.' };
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
    if (s.email) marcarDispositivoAuth(s.email);
    return { ok: true };
  }

  /**
   * JWT morto + DF-… já gravado neste PC → password grant silencioso.
   * Usado por ensureAuthAccessToken / NF / boletos sem pedir o código outra vez.
   */
  async function renovarSessaoComCodigoDispositivo(emailsMap) {
    if (accessTokenAuth()) return { ok: true, email: emailAuthGuardado() };
    var em = emailAuthGuardado();
    var secret = lerCodigoAcessoDispositivo(em);
    if (!em || !secret) {
      return { ok: false, erro: 'Sem código DF-… guardado neste PC.' };
    }
    return entrarComSenhaAuth(em, secret, emailsMap);
  }

  /**
   * Headers REST/Storage.
   * apikey = anon (exigido pelo gateway); Authorization = JWT da sessão.
   * Sem JWT: Authorization fica anon só se allowAnon !== false (transição).
   * Após RLS Fase 2, anon não passa nas tabelas — a app deve ter sessão.
   */
  function supaAuthHeaders(extra) {
    var key = anonKey();
    var opts = extra && typeof extra === 'object' ? extra : null;
    var allowAnon = !opts || opts.allowAnon !== false;
    var token = accessTokenAuth();
    if (!token && allowAnon) token = key;
    var h = {
      apikey: key,
      Authorization: 'Bearer ' + (token || key || ''),
    };
    if (opts) {
      Object.keys(opts).forEach(function (k) {
        if (k === 'allowAnon') return;
        h[k] = opts[k];
      });
    }
    return h;
  }

  /** true se há JWT utilizável para REST/Storage. */
  function temJwtAuth() {
    return !!accessTokenAuth();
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
    AUTH_DEVICE_LS: AUTH_DEVICE_LS,
    AUTH_SECRET_LS: AUTH_SECRET_LS,
    normEmailAuth: normEmailAuth,
    emailNaAllowlist: emailNaAllowlist,
    nomeLoginDeEmail: nomeLoginDeEmail,
    mapaEmailParaNomeLogin: mapaEmailParaNomeLogin,
    emailsAllowlist: emailsAllowlist,
    lerSessaoAuth: lerSessaoAuth,
    gravarSessaoAuth: gravarSessaoAuth,
    limparSessaoAuth: limparSessaoAuth,
    emailAuthGuardado: emailAuthGuardado,
    marcarDispositivoAuth: marcarDispositivoAuth,
    dispositivoAuthPronto: dispositivoAuthPronto,
    gravarCodigoAcessoDispositivo: gravarCodigoAcessoDispositivo,
    senhaAuthDoPinHash: senhaAuthDoPinHash,
    ligarAcessoAuthAoPin: ligarAcessoAuthAoPin,
    lerCodigoAcessoDispositivo: lerCodigoAcessoDispositivo,
    temCodigoAcessoDispositivo: temCodigoAcessoDispositivo,
    preferirLoginComPin: preferirLoginComPin,
    accessTokenAuth: accessTokenAuth,
    sessaoAuthValida: sessaoAuthValida,
    traduzirErroAuth: traduzirErroAuth,
    extrairCodigoOtpDeTexto: extrairCodigoOtpDeTexto,
    authRedirectUrl: authRedirectUrl,
    desembrulharSafeLinks: desembrulharSafeLinks,
    extrairTokenDeLinkAuth: extrairTokenDeLinkAuth,
    entrarComSenhaAuth: entrarComSenhaAuth,
    enviarOtpEmailAuth: enviarOtpEmailAuth,
    verificarOtpEmailAuth: verificarOtpEmailAuth,
    consumirCallbackAuthUrl: consumirCallbackAuthUrl,
    refrescarSessaoAuth: refrescarSessaoAuth,
    renovarSessaoComCodigoDispositivo: renovarSessaoComCodigoDispositivo,
    supaAuthHeaders: supaAuthHeaders,
    temJwtAuth: temJwtAuth,
    loginNomesDoDom: loginNomesDoDom,
  };
});
