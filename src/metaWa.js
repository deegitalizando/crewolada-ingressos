const crypto = require('crypto');
const axios = require('axios');
const store = require('./store');

// ---------------------------------------------------------------------------
// Canal próprio da Crewolada com a API oficial do WhatsApp (Cloud API da Meta).
//
// A Crewolada não depende de nenhum outro sistema: a Meta entrega as mensagens
// do número da Crewolada direto em POST /api/meta/whatsapp (webhook só desta
// conta do WhatsApp, via override_callback_uri), e o robô responde chamando a
// Graph API com o token da própria Crewolada.
//
// Segredos (token e chave secreta do app) ficam só aqui: no db (campo do admin)
// ou nas variáveis META_WA_TOKEN / META_APP_SECRET. Nunca aparecem na tela.
// ---------------------------------------------------------------------------

const GRAPH = 'https://graph.facebook.com';
const VERSAO = process.env.META_GRAPH_VERSION || 'v21.0';
const baseUrl = () => (process.env.BASE_URL || 'https://crewolada.com').replace(/\/$/, '');
const digits = (s) => String(s || '').replace(/\D/g, '');

function getMeta(db) {
  const m = db.metaWa || {};
  return {
    phoneNumberId: digits(m.phoneNumberId || process.env.META_WA_PHONE_NUMBER_ID || ''),
    wabaId: digits(m.wabaId || process.env.META_WA_WABA_ID || ''),
    token: m.token || process.env.META_WA_TOKEN || '',
    appSecret: m.appSecret || process.env.META_APP_SECRET || '',
    verifyToken: m.verifyToken || '',
    webhookLigadoEm: m.webhookLigadoEm || null,
    ultimaMensagemEm: m.ultimaMensagemEm || null,
    ultimoErro: m.ultimoErro || null,
  };
}

/** Pronto para enviar? (número + token) */
const podeEnviar = (m) => Boolean(m.phoneNumberId && m.token);
/** Pronto para receber com segurança? (assinatura da Meta conferida) */
const podeReceber = (m) => Boolean(m.phoneNumberId && m.appSecret);

async function salvar(fn) {
  return store.withDb((db) => {
    db.metaWa = db.metaWa || {};
    return fn(db.metaWa);
  });
}

async function garantirVerifyToken() {
  return salvar((raw) => {
    if (!raw.verifyToken) raw.verifyToken = crypto.randomBytes(18).toString('hex');
    return raw.verifyToken;
  });
}

const auth = (m) => ({ headers: { Authorization: `Bearer ${m.token}` }, timeout: 20000 });
const erroMeta = (err) => {
  const e = err.response && err.response.data && err.response.data.error;
  if (typeof e === 'string') return e;
  return e ? `${e.message || 'erro'}${e.code ? ` (código ${e.code})` : ''}` : err.message;
};

// ---------------------------------------------------------------- envio

async function enviarTexto(m, to, text) {
  await axios.post(`${GRAPH}/${VERSAO}/${m.phoneNumberId}/messages`, {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: digits(to),
    type: 'text',
    text: { body: String(text).slice(0, 4096), preview_url: true },
  }, auth(m));
}

async function enviarModelo(m, to, nome, params) {
  await axios.post(`${GRAPH}/${VERSAO}/${m.phoneNumberId}/messages`, {
    messaging_product: 'whatsapp',
    to: digits(to),
    type: 'template',
    template: {
      name: nome,
      language: { code: 'pt_BR' },
      components: params.length ? [{ type: 'body', parameters: params.map((p) => ({ type: 'text', text: String(p) })) }] : [],
    },
  }, auth(m));
}

/** Marca a mensagem como lida e mostra "digitando…" para o cliente enquanto a resposta é preparada. */
async function digitando(m, messageId) {
  if (!podeEnviar(m) || !/^wamid\./.test(String(messageId || ''))) return;
  await axios.post(`${GRAPH}/${VERSAO}/${m.phoneNumberId}/messages`, {
    messaging_product: 'whatsapp', status: 'read', message_id: messageId, typing_indicator: { type: 'text' },
  }, auth(m)).catch(() => {});
}

// ---------------------------------------------------------------- modelos

async function listarModelos(m) {
  const { data } = await axios.get(`${GRAPH}/${VERSAO}/${m.wabaId}/message_templates`, { ...auth(m), params: { fields: 'name,status,language', limit: 200 } });
  return data.data || [];
}

async function criarModelo(m, modelo) {
  await axios.post(`${GRAPH}/${VERSAO}/${m.wabaId}/message_templates`, {
    name: modelo.name,
    category: modelo.category,
    language: 'pt_BR',
    components: [{ type: 'BODY', text: modelo.body, example: { body_text: [modelo.example] } }],
  }, auth(m));
}

// ---------------------------------------------------------------- webhook

/** Liga o webhook só desta conta do WhatsApp neste site (não mexe no webhook geral do app). */
async function ligarWebhook(m) {
  const verifyToken = await garantirVerifyToken();
  await axios.post(`${GRAPH}/${VERSAO}/${m.wabaId}/subscribed_apps`, {
    override_callback_uri: `${baseUrl()}/api/meta/whatsapp`,
    verify_token: verifyToken,
  }, auth(m));
  await salvar((raw) => { raw.webhookLigadoEm = new Date().toISOString(); });
}

async function verWebhook(m) {
  const { data } = await axios.get(`${GRAPH}/${VERSAO}/${m.wabaId}/subscribed_apps`, auth(m));
  return (data.data || []).map((a) => ({
    app: (a.whatsapp_business_api_data && a.whatsapp_business_api_data.name) || '',
    url: a.override_callback_uri || '(webhook geral do app)',
  }));
}

function assinaturaOk(m, req) {
  const sig = String(req.headers['x-hub-signature-256'] || '');
  if (!req.rawBody || !m.appSecret) return false;
  const esperado = 'sha256=' + crypto.createHmac('sha256', m.appSecret).update(req.rawBody).digest('hex');
  return sig.length === esperado.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(esperado));
}

/** Converte o formato da Meta no evento que o robô entende. */
function eventosDe(m, body) {
  const out = [];
  for (const entry of body.entry || []) {
    for (const ch of entry.changes || []) {
      const v = ch.value || {};
      // Coexistência: o que a equipe responde pelo app WhatsApp Business no celular chega como eco.
      if (ch.field === 'smb_message_echoes' && Array.isArray(v.message_echoes)) {
        for (const e of v.message_echoes) {
          out.push({ event: 'echo', to: digits(e.to), text: (e.text && e.text.body) || '', messageId: e.id });
        }
        continue;
      }
      if (ch.field !== 'messages' || !v.messages) continue;
      if (m.phoneNumberId && v.metadata && digits(v.metadata.phone_number_id) !== m.phoneNumberId) continue;
      const nomes = Object.fromEntries((v.contacts || []).map((c) => [c.wa_id, c.profile && c.profile.name]));
      for (const msg of v.messages) {
        const text = (msg.text && msg.text.body)
          || (msg.button && msg.button.text)
          || (msg.interactive && ((msg.interactive.button_reply && msg.interactive.button_reply.title) || (msg.interactive.list_reply && msg.interactive.list_reply.title)))
          || (msg.image && msg.image.caption) || (msg.document && msg.document.caption) || '';
        out.push({
          event: 'message',
          from: digits(msg.from),
          name: nomes[msg.from] || null,
          text,
          type: msg.type,
          messageId: msg.id,
          timestamp: new Date(Number(msg.timestamp || 0) * 1000 || Date.now()).toISOString(),
        });
      }
    }
  }
  return out;
}

function registerMetaRoutes(app, { onMessage, onEcho }) {
  // Verificação do webhook pela Meta (feita quando ligamos o webhook da conta).
  app.get('/api/meta/whatsapp', (req, res) => {
    const m = getMeta(store.load());
    if (req.query['hub.mode'] === 'subscribe' && m.verifyToken && req.query['hub.verify_token'] === m.verifyToken) {
      return res.status(200).send(String(req.query['hub.challenge'] || ''));
    }
    return res.sendStatus(403);
  });

  app.post('/api/meta/whatsapp', (req, res) => {
    const m = getMeta(store.load());
    if (!podeReceber(m)) return res.status(503).json({ error: 'canal da Meta não configurado' });
    if (!assinaturaOk(m, req)) return res.status(401).json({ error: 'assinatura inválida' });
    res.sendStatus(200); // a Meta exige resposta rápida
    const eventos = eventosDe(m, req.body || {});
    if (!eventos.length) return;
    salvar((raw) => { raw.ultimaMensagemEm = new Date().toISOString(); }).catch(() => {});
    eventos.reduce((p, ev) => p.then(() => (ev.event === 'echo' ? (onEcho ? onEcho(ev) : null) : onMessage(ev))), Promise.resolve())
      .catch((err) => console.error('[meta] erro ao processar:', err.message));
  });
}

// ---------------------------------------------------------------- "Conectar WhatsApp" (Cadastro incorporado)
// A pessoa entra com o Facebook, escolhe o número (ou lê o QR code do app WhatsApp Business, coexistência)
// e a Meta devolve um código temporário. Aqui trocamos o código pelo token permanente, guardamos tudo e
// ligamos o webhook só desta conta. Variáveis do servidor: META_APP_ID, META_APP_SECRET, META_ES_CONFIG_ID.

const conectarConfig = () => (process.env.META_APP_ID && process.env.META_ES_CONFIG_ID && process.env.META_APP_SECRET
  ? { appId: process.env.META_APP_ID, configId: process.env.META_ES_CONFIG_ID }
  : null);

async function trocarCodigo(code) {
  const { data } = await axios.get(`${GRAPH}/${VERSAO}/oauth/access_token`, {
    params: { client_id: process.env.META_APP_ID, client_secret: process.env.META_APP_SECRET, code },
    timeout: 20000,
  });
  if (!data || !data.access_token) throw new Error('A Meta não liberou o acesso. Tente conectar de novo.');
  return data.access_token;
}

async function registrarNumero(phoneId, token) {
  const pin = String(crypto.randomInt(100000, 1000000));
  await axios.post(`${GRAPH}/${VERSAO}/${phoneId}/register`, { messaging_product: 'whatsapp', pin }, { headers: { Authorization: `Bearer ${token}` }, timeout: 20000 })
    .catch((err) => console.warn('[meta] register:', erroMeta(err))); // já registrado / coexistência: não é erro
}

async function concluirConexao({ code, phoneId, wabaId, coexistencia }) {
  phoneId = digits(phoneId);
  wabaId = digits(wabaId);
  if (!/^\d{6,}$/.test(phoneId) || !/^\d{6,}$/.test(wabaId)) throw new Error('A Meta não informou o número. Tente de novo.');
  const token = await trocarCodigo(code);
  if (!coexistencia) await registrarNumero(phoneId, token);
  await salvar((raw) => { raw.phoneNumberId = phoneId; raw.wabaId = wabaId; raw.token = token; raw.conectadoEm = new Date().toISOString(); });
  const m = getMeta(store.load());
  await ligarWebhook(m);
  const { data } = await axios.get(`${GRAPH}/${VERSAO}/${phoneId}`, { ...auth(m), params: { fields: 'display_phone_number,verified_name' } }).catch(() => ({ data: {} }));
  return { numero: data.display_phone_number || '', nome: data.verified_name || '' };
}

function resumo(db) {
  const m = getMeta(db);
  return {
    phoneNumberId: m.phoneNumberId,
    wabaId: m.wabaId,
    temToken: Boolean(m.token),
    tokenNoEnv: Boolean(!(db.metaWa || {}).token && process.env.META_WA_TOKEN),
    temSecret: Boolean(m.appSecret),
    secretNoEnv: Boolean(!(db.metaWa || {}).appSecret && process.env.META_APP_SECRET),
    pronto: podeEnviar(m) && podeReceber(m),
    webhookLigadoEm: m.webhookLigadoEm,
    ultimaMensagemEm: m.ultimaMensagemEm,
    urlWebhook: `${baseUrl()}/api/meta/whatsapp`,
    conectar: conectarConfig(),
    faltando: ['META_APP_ID', 'META_APP_SECRET', 'META_ES_CONFIG_ID'].filter((k) => !process.env[k]),
  };
}

module.exports = {
  conectarConfig, concluirConexao,
  getMeta, podeEnviar, podeReceber, salvar, enviarTexto, digitando, enviarModelo, listarModelos, criarModelo,
  ligarWebhook, verWebhook, registerMetaRoutes, resumo, erroMeta, _internals: { eventosDe, assinaturaOk },
};
