const axios = require('axios');

// Minimal Instagram Graph API client used by /admin/instagram (src/manychat.js).
// Works with both kinds of token:
//   IGAA...  Instagram Login (graph.instagram.com)  - instagram_business_basic,
//            instagram_business_manage_comments, instagram_business_manage_messages
//   EAA...   Facebook Login / Page token (graph.facebook.com) - instagram_basic,
//            instagram_manage_comments, instagram_manage_messages, pages_messaging
const VERSION = process.env.INSTAGRAM_GRAPH_VERSION || 'v25.0';

function hostFor(token) {
  if (process.env.INSTAGRAM_GRAPH_HOST) return process.env.INSTAGRAM_GRAPH_HOST.replace(/\/$/, ''); // tests / proxies
  return String(token || '').startsWith('EAA') ? 'https://graph.facebook.com' : 'https://graph.instagram.com';
}

function erroGraph(err) {
  const e = err && err.response && err.response.data && err.response.data.error;
  if (e) return `${e.message || 'erro'}${e.code ? ` (código ${e.code}${e.error_subcode ? '/' + e.error_subcode : ''})` : ''}`;
  // The login endpoint answers in another shape.
  const login = err && err.response && err.response.data && err.response.data.error_message;
  if (login) return login;
  return (err && err.message) || 'erro desconhecido';
}

const codigoErro = (err) => {
  const e = err && err.response && err.response.data && err.response.data.error;
  return (e && Number(e.code)) || null;
};

// What to do with a failed send:
//   temporario  network, Meta down or rate limit: try again later
//   permissao   token expired: waits for a new connection
//   definitivo  refused for this person/comment: trying again gives the same answer
function tipoErro(err) {
  if (!err || !err.response || err.response.status >= 500) return 'temporario';
  const c = codigoErro(err);
  if ([1, 2, 4, 17, 32, 80002, 613].includes(c)) return 'temporario';
  if (c === 190) return 'permissao';
  // 10 and 200 also mean "missing permission", except for the messaging-window and
  // "person unavailable" subcodes, which are about this person only.
  const sub = Number(err.response.data.error.error_subcode) || 0;
  if ((c === 10 || c === 200) && ![2534022, 1545041, 2018278].includes(sub)) return 'temporario';
  return 'definitivo';
}

// ---- "Conectar Instagram": Instagram Business Login (OAuth). The person clicks,
// allows, and Instagram sends a code back to redirectUri, traded here for a 60-day token.
const ESCOPOS = ['instagram_business_basic', 'instagram_business_manage_comments', 'instagram_business_manage_messages'];
const hostLogin = (padrao) => (process.env.INSTAGRAM_GRAPH_HOST || padrao).replace(/\/$/, '');

function urlLogin({ appId, redirectUri, state, trocarConta }) {
  const q = new URLSearchParams({ client_id: appId, redirect_uri: redirectUri, response_type: 'code', scope: ESCOPOS.join(','), state });
  if (trocarConta) q.set('force_reauth', 'true'); // asks for the login even if another account is signed in
  return `${hostLogin('https://www.instagram.com')}/oauth/authorize?${q}`;
}

async function trocarCodigo({ appId, appSecret, redirectUri, code }) {
  const r = await axios.post(
    `${hostLogin('https://api.instagram.com')}/oauth/access_token`,
    new URLSearchParams({ client_id: appId, client_secret: appSecret, grant_type: 'authorization_code', redirect_uri: redirectUri, code: String(code).replace(/#_$/, '') }),
    { timeout: 20000 },
  );
  const curto = (Array.isArray(r.data.data) ? r.data.data[0] : r.data) || {};
  if (!curto.access_token) throw new Error('O Instagram não liberou o acesso. Tente conectar de novo.');
  // Each permission can be switched off on the Instagram screen.
  const dadas = String(curto.permissions || '');
  if (dadas && ESCOPOS.some((e) => !dadas.includes(e))) {
    throw new Error('Faltou permitir comentários ou mensagens. Conecte de novo e deixe todas as opções ligadas.');
  }
  const longo = await axios.get(`${hostLogin('https://graph.instagram.com')}/access_token`, {
    params: { grant_type: 'ig_exchange_token', client_secret: appSecret, access_token: curto.access_token },
    timeout: 20000,
  });
  if (!longo.data.access_token) throw new Error('O Instagram não devolveu o acesso de 60 dias. Tente conectar de novo.');
  return longo.data.access_token;
}

function client(token) {
  const base = `${hostFor(token)}/${VERSION}`;
  const get = async (path, params = {}) => (await axios.get(base + path, { params: { ...params, access_token: token }, timeout: 20000 })).data;
  const post = async (path, body) => (await axios.post(base + path, body, { params: { access_token: token }, timeout: 20000 })).data;

  return {
    host: hostFor(token),

    // { id, username } of the Instagram professional account behind the token.
    // Only the festa's own account is accepted (INSTAGRAM_USERNAME, default
    // festacrewolada): a token that also manages other Instagram accounts must
    // never connect to one of those and answer its comments with the party info.
    async conta() {
      const esperado = String(process.env.INSTAGRAM_USERNAME || 'festacrewolada').replace(/^@/, '').toLowerCase();
      const confere = (u) => String(u || '').toLowerCase() === esperado;
      if (!String(token || '').startsWith('EAA')) {
        const me = await get('/me', { fields: 'user_id,username' });
        if (!confere(me.username)) throw new Error(`Este token é do Instagram @${me.username}, não do @${esperado}. Gere o token logado no @${esperado}.`);
        return { id: String(me.user_id || me.id), idApp: String(me.id || ''), username: me.username };
      }
      const pages = await get('/me/accounts', { fields: 'name,access_token,instagram_business_account{id,username}', limit: 100 });
      const comIg = (pages.data || []).filter((p) => p.instagram_business_account);
      const pg = comIg.find((p) => confere(p.instagram_business_account.username));
      if (!pg && comIg.length) {
        throw new Error(`Este token não dá acesso ao @${esperado} (só a: ${comIg.map((p) => '@' + p.instagram_business_account.username).join(', ')}). Gere de novo e marque a página e o Instagram da Crewolada.`);
      }
      // Messages and replies go out with the page token (user tokens cannot send them).
      if (pg) return { id: pg.instagram_business_account.id, username: pg.instagram_business_account.username, tokenEnvio: pg.access_token };
      // Page token: /me is the page itself.
      const me = await get('/me', { fields: 'instagram_business_account{id,username}' });
      if (me.instagram_business_account && !confere(me.instagram_business_account.username)) {
        throw new Error(`Este token é do Instagram @${me.instagram_business_account.username}, não do @${esperado}.`);
      }
      if (me.instagram_business_account) return { id: me.instagram_business_account.id, username: me.instagram_business_account.username };
      throw new Error('O token não tem acesso a nenhuma conta comercial do Instagram.');
    },

    // Public profile of another professional (business/creator) account, seen
    // through our own account (Business Discovery). Personal accounts are not
    // visible: the API answers with an error.
    async perfilPublico(igId, username) {
      const u = String(username || '').replace(/^@/, '').replace(/[^a-zA-Z0-9._]/g, '');
      const r = await get(`/${igId}`, { fields: `business_discovery.username(${u}){username,name,profile_picture_url}` });
      return r.business_discovery || null;
    },

    async midias(igId, limit = 5) {
      const r = await get(`/${igId}/media`, { fields: 'id,caption,permalink,timestamp,media_type,media_url,thumbnail_url', limit });
      return r.data || [];
    },

    midia: (mediaId) => get(`/${mediaId}`, { fields: 'id,permalink' }),

    // Name and @ of someone who wrote in the Direct.
    perfil: (id) => get(`/${id}`, { fields: 'name,username' }),

    // Long-lived Instagram Login token: +60 days (only after its first 24 h).
    renovar: async () => (await axios.get(`${hostFor(token)}/refresh_access_token`, { params: { grant_type: 'ig_refresh_token', access_token: token }, timeout: 20000 })).data,

    // Turns on this account's events for the token's app, keeping the ones already on.
    async assinarWebhook() {
      const campos = String(token || '').startsWith('EAA')
        ? ['feed', 'messages'] // Page subscription; the Instagram fields are chosen in the app panel
        : ['comments', 'live_comments', 'messages'];
      const atual = await get('/me/subscribed_apps');
      const ja = (atual.data || []).flatMap((a) => a.subscribed_fields || []);
      const todos = [...new Set([...ja, ...campos])].join(',');
      return (await axios.post(`${base}/me/subscribed_apps`, null, { params: { subscribed_fields: todos, access_token: token }, timeout: 20000 })).data;
    },

    // Top-level comments of a post (all pages, newest first, up to `max`).
    async comentarios(mediaId, max = 500) {
      const out = [];
      let r = await get(`/${mediaId}/comments`, { fields: 'id,text,timestamp,username,from{id,username},replies{username}', limit: 50 });
      while (r) {
        out.push(...(r.data || []));
        const next = r.paging && r.paging.next;
        if (!next || out.length >= max) break;
        r = (await axios.get(next, { timeout: 20000 })).data;
      }
      return out.slice(0, max);
    },

    responderComentario: (commentId, message) => post(`/${commentId}/replies`, { message }),
    enviarMensagem: (body) => post('/me/messages', body),
  };
}

module.exports = { client, urlLogin, trocarCodigo, erroGraph, codigoErro, tipoErro, hostFor };
