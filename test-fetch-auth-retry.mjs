/**
 * Garante que fetchComAuthRetry refresca JWT em 401 antes do 2.º pedido
 * (evita 401 em dist_equip_carga / lista_clientes com RLS Fase2).
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import vm from 'vm';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');

function extractFn(name) {
  const re = new RegExp('async function ' + name + '\\([\\s\\S]*?\\n\\}\\ntry \\{ window\\.' + name);
  const m = html.match(re);
  if (!m) throw new Error('não achei ' + name);
  return m[0].replace(/\ntry \{ window\.[^\n]+/, '');
}

const calls = [];
let tokens = ['EXPIRED', 'FRESH'];
let tokIdx = 0;
const sandbox = {
  SUPA_KEY: 'ANON',
  accessTokenAuth: () => tokens[Math.min(tokIdx, tokens.length - 1)],
  lerSessaoAuth: () => ({ access_token: 'EXPIRED', refresh_token: 'R' }),
  ensureAuthAccessToken: async () => {
    // simula: token ainda «expirado» até refresh
    return tokens[tokIdx];
  },
  refrescarSessaoAuth: async () => {
    tokIdx = 1;
    return { ok: true };
  },
  dataApiHeaders: () => ({
    apikey: 'ANON',
    Authorization: 'Bearer ' + sandbox.accessTokenAuth(),
  }),
  authBearerToken: () => sandbox.accessTokenAuth(),
  fetch: async (url, opts) => {
    const auth = String((opts && opts.headers && opts.headers.Authorization) || '');
    calls.push({ url: String(url), auth });
    if (auth.includes('EXPIRED')) {
      return { ok: false, status: 401, json: async () => ({ message: 'JWT expired' }) };
    }
    return { ok: true, status: 200, json: async () => [{ id: 1 }] };
  },
  console,
};
vm.createContext(sandbox);
vm.runInContext(extractFn('fetchComAuthRetry') + '\nthis.fetchComAuthRetry = fetchComAuthRetry;', sandbox);

const res = await sandbox.fetchComAuthRetry('https://example.test/rest/v1/dist_equip_carga?select=*', {
  cache: 'no-store',
});
if (!res.ok || res.status !== 200) {
  console.error('esperava 200 após refresh, veio', res.status);
  process.exit(1);
}
if (calls.length !== 2) {
  console.error('esperava 2 fetches (401+retry), veio', calls.length, calls);
  process.exit(1);
}
if (!calls[0].auth.includes('EXPIRED') || !calls[1].auth.includes('FRESH')) {
  console.error('tokens inesperados', calls);
  process.exit(1);
}
if (!html.includes('fetchComAuthRetry') || !html.includes('dist_equip_carga: sessão Auth')) {
  console.error('index.html sem aviso/uso de fetchComAuthRetry na carga Dist');
  process.exit(1);
}
console.log('ok fetchComAuthRetry');
