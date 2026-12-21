const crypto = require('crypto');
const axios = require('axios');
const store = require('./store');
const { normalizePhone } = require('./n8n');
const { currentEvent, eventTemplateVars, EVENTS, orderEventId } = require('./event');

// ---------------------------------------------------------------------------
// Automacoes do WhatsApp (painel /admin/automacoes). O Instagram tem uma
// automacao unica, em /manychat (src/manychat.js) - nada de Instagram aqui,
// para o mesmo comentario nunca ser respondido duas vezes.
// WhatsApp (Evolution API, webhook "messages.upsert"):
//   - Mensagem recebida com palavra-chave -> resposta (texto e/ou midia).
//   - Disparos agendados com fila, intervalo aleatorio entre envios, janela de
//     horario, limite diario, variacoes de texto e descadastro ("SAIR").
//
// Os webhooks recebidos podem ser repassados para outra URL (ex: o n8n, que ja
// roda o agente de IA), assim um unico webhook cadastrado na Meta / Evolution
// atende as duas coisas. Tudo fica em db.automacoes (data/db.json).
// ---------------------------------------------------------------------------

const MAX_LOG = 500;
const MAX_TEXT = 2000;
const TICK_MS = 15000;
const TZ = 'America/Sao_Paulo';

const GATILHOS = {
  wa_mensagem: { canal: 'whatsapp', label: 'Mensagem no WhatsApp' },
};
const MODOS = { contem: 'Contém a palavra', exata: 'Mensagem exata', qualquer: 'Qualquer mensagem (resposta padrão)' };

const clean = (v, max = MAX_TEXT) => String(v == null ? '' : v).replace(/\r/g, '').trim().slice(0, max);
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const nowIso = () => new Date().toISOString();
const randInt = (min, max) => Math.floor(min + Math.random() * (Math.max(min, max) - min + 1));
const mask = (v) => (v ? `${'•'.repeat(6)}${String(v).slice(-4)}` : '');
const onlyDigits = (v) => String(v || '').replace(/\D/g, '');

// ---------------------------------------------------------------------------
// Estado
// ---------------------------------------------------------------------------

// "Anti-pattern" rhythm for bulk sends (see envioEmMassa).
function ritmoConfig(r = {}) {
  const n = (v, min, max, d) => { const x = parseInt(v, 10); return Number.isInteger(x) ? Math.min(max, Math.max(min, x)) : d; };
  const blocoMin = n(r.blocoMin, 2, 100, 8);
  const pausaMin = n(r.pausaMin, 1, 240, 10);
  return {
    ativo: r.ativo !== false,
    blocoMin,
    blocoMax: Math.max(blocoMin, n(r.blocoMax, 2, 200, 15)),
    pausaMin,
    pausaMax: Math.max(pausaMin, n(r.pausaMax, 1, 480, 25)),
  };
}

function getState(db) {
  const a = db.automacoes || {};
  const cfg = a.config || {};
  const wa = cfg.whatsapp || {};
  return {
    config: {
      whatsapp: {
        ativo: wa.ativo === true,
        evolutionUrl: (wa.evolutionUrl || process.env.EVOLUTION_API_URL || 'https://n8n-evolution-api.wmbyj1.easypanel.host').replace(/\/$/, ''),
        apiKey: wa.apiKey || process.env.EVOLUTION_API_KEY || '',
        instancia: wa.instancia || process.env.EVOLUTION_INSTANCE || 'Crewolada',
        webhookToken: wa.webhookToken || '',
        encaminharUrl: wa.encaminharUrl || '',
        encaminharModo: ['sempre', 'sem_regra'].includes(wa.encaminharModo) ? wa.encaminharModo : 'sempre',
        optoutPalavras: Array.isArray(wa.optoutPalavras) ? wa.optoutPalavras : ['sair', 'parar', 'descadastrar', 'stop'],
        optoutResposta: wa.optoutResposta != null ? wa.optoutResposta : 'Pronto! Você não vai mais receber nossas mensagens automáticas. Se mudar de ideia, é só mandar VOLTAR. 🖤',
        janelaInicio: Number.isInteger(wa.janelaInicio) ? wa.janelaInicio : 9,
        janelaFim: Number.isInteger(wa.janelaFim) ? wa.janelaFim : 21,
        limiteDiario: Number.isInteger(wa.limiteDiario) ? wa.limiteDiario : 200,
        ritmo: ritmoConfig(wa.ritmo),
      },
    },
    regras: Array.isArray(a.regras) ? a.regras : [],
    disparos: Array.isArray(a.disparos) ? a.disparos : [],
    contatos: a.contatos && typeof a.contatos === 'object' ? a.contatos : {},
    optout: Array.isArray(a.optout) ? a.optout : [],
    cooldown: a.cooldown && typeof a.cooldown === 'object' ? a.cooldown : {},
    enviosDia: a.enviosDia && typeof a.enviosDia === 'object' ? a.enviosDia : {},
    log: Array.isArray(a.log) ? a.log : [],
  };
}

// The resolved config (with .env fallbacks) is never written back: only the raw
// values the admin saved (db.automacoes.config, changed by the config routes) persist.
function saveState(db, state) {
  const raw = (db.automacoes && db.automacoes.config) || {};
  db.automacoes = { ...(db.automacoes || {}), ...state, config: raw }; // keeps pausaMassa
}

function rawConfig(db) {
  db.automacoes = db.automacoes || {};
  const raw = (db.automacoes.config = db.automacoes.config || {});
  raw.whatsapp = raw.whatsapp || {};
  return raw;
}

async function mutate(fn) {
  return store.withDb((db) => {
    const st = getState(db);
    const out = fn(st, db);
    saveState(db, st);
    return out;
  });
}

function pushLog(st, entry) {
  st.log.unshift({ id: crypto.randomUUID(), ts: nowIso(), ...entry });
  if (st.log.length > MAX_LOG) st.log.length = MAX_LOG;
}

async function log(entry) {
  try {
    await mutate((st) => pushLog(st, entry));
  } catch (err) {
    console.error('[automacoes] falha ao gravar log:', err.message);
  }
}

// ---------------------------------------------------------------------------
// Texto
// ---------------------------------------------------------------------------

function pickVariation(text) {
  const parts = String(text || '').split('|||').map((s) => s.trim()).filter(Boolean);
  if (!parts.length) return '';
  return parts[Math.floor(Math.random() * parts.length)];
}

function renderText(template, vars) {
  const base = { ...eventTemplateVars(currentEvent), ...vars };
  return pickVariation(template).replace(/{{\s*(\w+)\s*}}/g, (_, k) => (base[k] == null ? '' : String(base[k])));
}

function firstName(nome) {
  return String(nome || '').trim().split(/\s+/)[0] || '';
}

function parsePalavras(raw) {
  return String(raw || '')
    .split(/[,\n;]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 50);
}

function matchesRule(rule, text) {
  const t = norm(text);
  if (rule.modo === 'qualquer') return true;
  return (rule.palavras || []).some((p) => {
    const k = norm(p);
    if (!k) return false;
    if (rule.modo === 'exata') return t === k || t.replace(/[!?.,]+$/, '') === k;
    return new RegExp(`(^|[^a-z0-9])${escapeRe(k)}($|[^a-z0-9])`).test(t);
  });
}

// The first active rule (in list order) that matches; catch-all rules only if nothing else does.
function findRule(regras, gatilho, text, { midiaId } = {}) {
  const candidates = regras.filter((r) => r.ativo && r.gatilho === gatilho && (!r.midiaId || !midiaId || r.midiaId === midiaId));
  return candidates.find((r) => r.modo !== 'qualquer' && matchesRule(r, text))
    || candidates.find((r) => r.modo === 'qualquer')
    || null;
}

// ---------------------------------------------------------------------------
// Clientes das APIs
// ---------------------------------------------------------------------------

function apiError(err) {
  const d = err.response && err.response.data;
  if (d && d.error) return d.error.message || JSON.stringify(d.error).slice(0, 300);
  if (d && (d.message || d.response)) return JSON.stringify(d.message || d.response).slice(0, 300);
  return err.message;
}

async function waRequest(wa, method, pathName, data) {
  if (!wa.evolutionUrl || !wa.apiKey || !wa.instancia) throw new Error('WhatsApp não configurado (URL, API key e instância da Evolution API).');
  const res = await axios({
    method,
    url: `${wa.evolutionUrl}/${pathName.replace(/^\//, '')}/${encodeURIComponent(wa.instancia)}`,
    headers: { apikey: wa.apiKey },
    data,
    timeout: 20000,
  });
  return res.data;
}

function mediaTypeFromUrl(url) {
  const ext = String(url).split('?')[0].toLowerCase().split('.').pop();
  if (['mp4', 'mov', '3gp'].includes(ext)) return 'video';
  if (['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(ext)) return 'image';
  return 'document';
}

const wa = {
  state: (c) => waRequest(c, 'get', 'instance/connectionState'),
  // `delay` (ms): Evolution shows "digitando..." for that long before sending.
  sendText: (c, number, text, delay) => waRequest(c, 'post', 'message/sendText', { number, text, ...(delay ? { delay } : {}) }),
  sendMedia: (c, number, mediaUrl, caption, delay) => {
    const mediatype = mediaTypeFromUrl(mediaUrl);
    const fileName = String(mediaUrl).split('?')[0].split('/').pop() || 'arquivo';
    return waRequest(c, 'post', 'message/sendMedia', { number, mediatype, media: mediaUrl, caption: caption || '', fileName, ...(delay ? { delay } : {}) });
  },
};

async function waSend(c, number, text, mediaUrl, delay) {
  if (mediaUrl) return wa.sendMedia(c, number, mediaUrl, text, delay);
  return wa.sendText(c, number, text, delay);
}

// ---------------------------------------------------------------------------
// Chip de disparos (Evolution API)
//
// The official number (Meta Cloud API) answers people; mass sends go out through
// a separate chip connected here by QR Code. Everything that sends in bulk over
// Evolution (the "Disparos" tab and the /admin/mensagens queue) passes through
// `envioEmMassa`, which enforces, for all of them together:
//   - the chip must be connected ("open"); otherwise nothing is sent nor marked
//     as failed: the queue just waits for the chip to come back;
//   - at least MIN_GAP_MS between any two bulk messages, even when two queues
//     are running at the same time;
//   - after MAX_FALHAS_SEGUIDAS failures in a row, every bulk send pauses itself
//     (a chip being blocked shows up exactly like this).
// With the anti-pattern rhythm on (default), on top of that:
//   - the gap after each message is random and uneven: usually 1-2 min, sometimes
//     2-4 min, now and then 4-8 min;
//   - after a random block of messages (8-15 by default) it takes a long break
//     (10-25 min by default), with a new block size each time;
//   - the first message of each day goes out 5-40 min after the window opens;
//   - the daily limit is 80-100% of the configured one, different each day;
//   - "digitando..." shows for a few seconds before each message.
// The rhythm state lives in db.automacoes.ritmoEstado, so a restart keeps it.
// ---------------------------------------------------------------------------

const MIN_GAP_MS = 60000;
const MAX_FALHAS_SEGUIDAS = 3;
let ultimoEnvioMassa = 0;
const rand = (min, max) => min + Math.random() * (max - min);
const diaHoje = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());

// Same number all day, different each day (0..1).
function fracaoDoDia(dia) {
  const h = crypto.createHash('sha256').update(`crew-${dia}`).digest();
  return h.readUInt32BE(0) / 0xffffffff;
}
function limiteDoDia(limite, dia = diaHoje()) {
  const r = getState(store.load()).config.whatsapp.ritmo;
  if (!r.ativo) return limite;
  return Math.max(1, Math.floor(limite * (0.8 + 0.2 * fracaoDoDia(dia))));
}

function proximoIntervaloMs() {
  const x = Math.random();
  if (x < 0.6) return rand(60, 120) * 1000;
  if (x < 0.9) return rand(120, 240) * 1000;
  return rand(240, 480) * 1000;
}

const horaMin = (ms) => new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(new Date(ms));
let falhasSeguidas = 0;
let estadoCache = { em: 0, estado: '' };

async function estadoEvolution(c, { fresco = false } = {}) {
  if (!c.evolutionUrl || !c.apiKey || !c.instancia) return 'sem_config';
  if (!fresco && Date.now() - estadoCache.em < 60000 && estadoCache.inst === c.instancia) return estadoCache.estado;
  let estado;
  try {
    const r = await wa.state(c);
    estado = (r.instance && r.instance.state) || r.state || 'desconhecido';
  } catch (err) {
    estado = err.response && err.response.status === 404 ? 'inexistente' : 'erro';
  }
  estadoCache = { em: Date.now(), estado, inst: c.instancia };
  return estado;
}

// Number of the official WhatsApp (Meta), where replies to a mass send should go.
function linkOficial() {
  const n = normalizePhone(onlyDigits(process.env.BUSINESS_WHATSAPP_NUMBER || '2139557816'));
  return `https://wa.me/${n}`;
}
const rodapeOficialTexto = () => `\n\nDúvidas? Fale com a Crew no nosso WhatsApp oficial: ${linkOficial()}`;

/**
 * One bulk message through the chip. Returns:
 *   { ok: true }                      sent
 *   { ok: false, erro }               failed (counts towards the auto-pause)
 *   { aguardar: ms, motivo }          not sent and not a failure: try again later
 */
async function envioEmMassa(numero, texto, mediaUrl) {
  const c = getState(store.load()).config.whatsapp;
  const pausa = (store.load().automacoes || {}).pausaMassa;
  if (pausa) return { aguardar: 5 * 60000, motivo: `pausado: ${pausa.motivo}` };
  const espera = ultimoEnvioMassa + MIN_GAP_MS - Date.now();
  if (espera > 0) return { aguardar: espera, motivo: 'intervalo mínimo' };
  const ritmo = c.ritmo;
  if (ritmo.ativo) {
    const hoje = diaHoje();
    const r = await store.withDb((db) => {
      db.automacoes = db.automacoes || {};
      const e = (db.automacoes.ritmoEstado = db.automacoes.ritmoEstado || {});
      if (e.dia !== hoje) {
        // New day: the first message goes out at a different time each day.
        e.dia = hoje;
        e.liberadoEm = Date.now() + rand(5, 40) * 60000;
        e.motivo = 'começo do dia em horário variado';
      }
      return { ...e };
    });
    if (Date.now() < (r.liberadoEm || 0)) return { aguardar: r.liberadoEm - Date.now(), motivo: `${r.motivo || 'ritmo variado'} (volta às ${horaMin(r.liberadoEm)})` };
  }
  const estado = await estadoEvolution(c);
  if (estado !== 'open') {
    // Say what the Evolution API answered, so "disconnected" vs "unreachable" vs "instance missing" is clear.
    const detalhe = { sem_config: 'não configurado', inexistente: 'desconectado: a instância não existe na Evolution, crie e leia o QR Code em Automações › Conexões', erro: 'sem resposta: a Evolution API não respondeu (servidor fora do ar, URL ou API key errada)' }[estado]
      || `desconectado (estado "${estado}"): leia o QR Code de novo em Automações › Conexões`;
    return { aguardar: estado === 'erro' ? 60000 : 5 * 60000, motivo: `chip de disparos ${detalhe}` };
  }
  ultimoEnvioMassa = Date.now();
  try {
    // "digitando..." for a few seconds, a bit longer for longer texts.
    const digitando = ritmo.ativo ? Math.round(rand(1500, 4000) + Math.min(String(texto).length * 25, 4000)) : 0;
    await waSend(c, numero, texto, mediaUrl, digitando);
    falhasSeguidas = 0;
    if (ritmo.ativo) {
      await store.withDb((db) => {
        const e = db.automacoes.ritmoEstado;
        e.enviadosBloco = (e.enviadosBloco || 0) + 1;
        if (!e.tamanhoBloco) e.tamanhoBloco = Math.round(rand(ritmo.blocoMin, ritmo.blocoMax));
        if (e.enviadosBloco >= e.tamanhoBloco) {
          e.liberadoEm = Date.now() + rand(ritmo.pausaMin, ritmo.pausaMax) * 60000;
          e.motivo = `pausa depois de ${e.enviadosBloco} mensagens`;
          e.enviadosBloco = 0;
          e.tamanhoBloco = Math.round(rand(ritmo.blocoMin, ritmo.blocoMax));
        } else {
          e.liberadoEm = Date.now() + proximoIntervaloMs();
          e.motivo = 'intervalo variado';
        }
      });
    }
    return { ok: true };
  } catch (err) {
    const erro = apiError(err);
    falhasSeguidas += 1;
    estadoCache.em = 0; // check the connection again before the next one
    if (falhasSeguidas >= MAX_FALHAS_SEGUIDAS) {
      await pausarMassa(`${falhasSeguidas} falhas seguidas (última: ${erro.slice(0, 120)})`);
    }
    return { ok: false, erro };
  }
}

// The admin started or resumed a send by hand: it should go out now, not after
// the start-of-day delay, a leftover pause or a cached "disconnected" state.
// The minimum gap between two bulk messages still holds.
async function liberarMassa() {
  falhasSeguidas = 0;
  estadoCache.em = 0;
  await store.withDb((db) => {
    db.automacoes = db.automacoes || {};
    delete db.automacoes.pausaMassa;
    const e = (db.automacoes.ritmoEstado = db.automacoes.ritmoEstado || {});
    e.dia = diaHoje();
    e.liberadoEm = 0;
    e.motivo = '';
  });
}

async function pausarMassa(motivo) {
  await store.withDb((db) => {
    db.automacoes = db.automacoes || {};
    db.automacoes.pausaMassa = { motivo, em: nowIso() };
  });
  console.warn(`[automacoes] envios em massa pausados: ${motivo}`);
}


// Creates the instance when it doesn't exist yet and returns its QR Code.
async function qrEvolution(c, webhookUrl) {
  let r;
  try {
    r = await waRequest(c, 'get', 'instance/connect');
  } catch (err) {
    if (!(err.response && err.response.status === 404)) throw err;
    const { data } = await axios.post(`${c.evolutionUrl}/instance/create`, {
      instanceName: c.instancia,
      qrcode: true,
      integration: 'WHATSAPP-BAILEYS',
      rejectCall: true,
      groupsIgnore: true,
      webhook: { url: webhookUrl, enabled: true, byEvents: false, base64: false, events: ['MESSAGES_UPSERT'] },
    }, { headers: { apikey: c.apiKey }, timeout: 30000 });
    r = data.qrcode || data;
  }
  estadoCache.em = 0;
  return { base64: r.base64 || '', pairingCode: r.pairingCode || '', estado: r.instance && r.instance.state };
}

// WhatsApp's new addressing (@lid) hides the phone: a chat can arrive as
// "147661177016489@lid" instead of "5521...@s.whatsapp.net". Evolution keeps the
// real number in key.remoteJidAlt; this finds it from the chat's messages.
// Returns '' when it can't (Evolution not configured, unknown chat).
const lidCache = new Map();
function pareceLid(digits) {
  const d = String(digits || '').replace(/\D/g, '');
  return d.length >= 14 || (d.length >= 12 && !d.startsWith(process.env.DEFAULT_COUNTRY_CODE || '55'));
}
async function telefoneDoLid(lid) {
  const id = String(lid || '').replace(/@.*/, '').replace(/\D/g, '');
  if (!id) return '';
  if (lidCache.has(id)) return lidCache.get(id);
  const cfg = getState(store.load()).config.whatsapp;
  if (!cfg.evolutionUrl || !cfg.apiKey || !cfg.instancia) return '';
  try {
    const r = await waRequest(cfg, 'post', 'chat/findMessages', { where: { key: { remoteJid: `${id}@lid` } }, page: 1, offset: 10 });
    const recs = Array.isArray(r) ? r : (r && r.messages && (r.messages.records || r.messages)) || [];
    for (const m of recs) {
      const k = (m && m.key) || {};
      const alt = [k.remoteJidAlt, k.senderPn, k.participantAlt].find((x) => String(x || '').endsWith('@s.whatsapp.net'));
      if (alt) {
        const tel = alt.split('@')[0];
        lidCache.set(id, tel);
        return tel;
      }
    }
  } catch (err) {
    console.error('[automacoes] nao consegui achar o telefone do @lid:', apiError(err));
  }
  return '';
}

// ---------------------------------------------------------------------------
// Encaminhamento (repasse do webhook bruto para o n8n ou outro sistema)
// ---------------------------------------------------------------------------

function forward(url, rawBody, headers) {
  if (!url) return;
  const pass = {};
  ['content-type', 'x-hub-signature', 'x-hub-signature-256', 'apikey'].forEach((h) => {
    if (headers[h]) pass[h] = headers[h];
  });
  pass['x-crewolada-forward'] = '1';
  axios.post(url, rawBody, { headers: pass, timeout: 15000, transformRequest: [(d) => d] })
    .catch((err) => console.error('[automacoes] falha ao encaminhar webhook:', err.message));
}

// ---------------------------------------------------------------------------
// Processamento dos eventos recebidos
// ---------------------------------------------------------------------------

// Meta and Evolution retry deliveries; the same comment/message is handled once.
const seen = new Map();
function firstTime(id) {
  if (!id) return true;
  if (seen.has(id)) return false;
  seen.set(id, Date.now());
  if (seen.size > 5000) {
    const cut = Date.now() - 6 * 3600000;
    for (const [k, t] of seen) if (t < cut || seen.size > 4000) seen.delete(k);
  }
  return true;
}

// Reserves the rule for this contact (cooldown) in one atomic step, so two
// quick comments can't both fire before the first one is saved.
async function claimCooldown(rule, contato) {
  const minutos = Number(rule.cooldownMin || 0);
  return mutate((st) => {
    const key = `${rule.id}:${contato}`;
    const last = st.cooldown[key] ? Date.parse(st.cooldown[key]) : 0;
    if (minutos > 0 && last && Date.now() - last < minutos * 60000) return false;
    st.cooldown[key] = nowIso();
    const r = st.regras.find((x) => x.id === rule.id);
    if (r) {
      r.disparos = (r.disparos || 0) + 1;
      r.ultimoDisparo = nowIso();
    }
    // Keeps the map small: entries older than 30 days no longer block anything useful.
    const cut = Date.now() - 30 * 86400000;
    Object.keys(st.cooldown).forEach((k) => { if (Date.parse(st.cooldown[k]) < cut) delete st.cooldown[k]; });
    return true;
  });
}

async function rememberContact(canal, id, dados) {
  await mutate((st) => {
    const key = `${canal}:${id}`;
    const prev = st.contatos[key] || { canal, id, primeiroContato: nowIso(), mensagens: 0 };
    st.contatos[key] = { ...prev, ...Object.fromEntries(Object.entries(dados).filter(([, v]) => v)), ultimoContato: nowIso(), mensagens: (prev.mensagens || 0) + 1 };
  });
}

function waText(message) {
  if (!message) return '';
  return message.conversation
    || (message.extendedTextMessage && message.extendedTextMessage.text)
    || (message.imageMessage && message.imageMessage.caption)
    || (message.videoMessage && message.videoMessage.caption)
    || (message.buttonsResponseMessage && message.buttonsResponseMessage.selectedDisplayText)
    || (message.listResponseMessage && message.listResponseMessage.title)
    || '';
}

async function processWhatsapp(body) {
  const event = String(body.event || '').toLowerCase().replace('_', '.');
  if (event && event !== 'messages.upsert') return false;
  const items = Array.isArray(body.data) ? body.data : [body.data || {}];
  const st = getState(store.load());
  const cfg = st.config.whatsapp;
  if (!cfg.ativo) return false;
  let respondeu = false;
  for (const data of items) {
    const key = data.key || {};
    let jid = String(key.remoteJid || '');
    // Newer WhatsApp addressing (@lid) hides the number; Evolution sends it alongside.
    if (jid.endsWith('@lid')) jid = String(key.senderPn || key.remoteJidAlt || key.participantPn || '');
    if (jid && !jid.includes('@')) jid += '@s.whatsapp.net';
    if (!jid || key.fromMe || !jid.endsWith('@s.whatsapp.net')) continue; // groups, status, own messages
    if (!firstTime(`wa:${key.id}`)) continue;
    const numero = jid.split('@')[0];
    const nome = data.pushName || '';
    const text = waText(data.message);
    await rememberContact('whatsapp', numero, { nome });
    if (!text) continue;

    const t = norm(text);
    if (cfg.optoutPalavras.map(norm).includes(t)) {
      await mutate((s) => { if (!s.optout.includes(numero)) s.optout.push(numero); });
      if (cfg.optoutResposta) {
        try { await wa.sendText(cfg, numero, cfg.optoutResposta); } catch (err) { /* logged below */ }
      }
      await log({ canal: 'whatsapp', tipo: 'descadastro', contato: numero, nome, texto: text, ok: true });
      respondeu = true;
      continue;
    }
    if (t === 'voltar' && st.optout.includes(numero)) {
      await mutate((s) => { s.optout = s.optout.filter((n) => n !== numero); });
      await log({ canal: 'whatsapp', tipo: 'recadastro', contato: numero, nome, texto: text, ok: true });
    }

    const rule = findRule(st.regras, 'wa_mensagem', text);
    if (!rule) continue;
    respondeu = true;
    if (!(await claimCooldown(rule, numero))) continue;
    const resposta = renderText(rule.respostaPrivada || rule.respostaPublica, { nome, primeiroNome: firstName(nome) });
    try {
      await waSend(cfg, numero, resposta, rule.midiaUrl);
      await log({ canal: 'whatsapp', tipo: 'resposta', regra: rule.nome, contato: numero, nome, texto: text, resposta, ok: true });
    } catch (err) {
      await log({ canal: 'whatsapp', tipo: 'resposta', regra: rule.nome, contato: numero, nome, texto: text, resposta, ok: false, erro: apiError(err) });
    }
  }
  return respondeu;
}

// ---------------------------------------------------------------------------
// Agendador: disparos de WhatsApp
// ---------------------------------------------------------------------------

function horaBrasilia(d = new Date()) {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hour12: false }).format(d)) % 24;
}
function diaBrasilia(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d);
}
function dentroDaJanela(cfg, d = new Date()) {
  const h = horaBrasilia(d);
  if (cfg.janelaInicio === cfg.janelaFim) return true;
  if (cfg.janelaInicio < cfg.janelaFim) return h >= cfg.janelaInicio && h < cfg.janelaFim;
  return h >= cfg.janelaInicio || h < cfg.janelaFim;
}

let nextWakeAt = 0;
let running = false;
function wake() { nextWakeAt = 0; }

async function processDisparos(st) {
  const cfg = st.config.whatsapp;
  if (!cfg.ativo) return Infinity;
  let next = Infinity;
  const agora = Date.now();
  const hoje = diaBrasilia();
  for (const d of st.disparos) {
    if (!['agendado', 'enviando'].includes(d.status)) continue;
    const quando = Math.max(Date.parse(d.agendadoPara) || 0, Date.parse(d.proximoEnvioEm || 0) || 0);
    if (quando > agora) { next = Math.min(next, quando); continue; }
    if (!dentroDaJanela(cfg)) { next = Math.min(next, agora + 5 * 60000); continue; }
    if ((st.enviosDia[hoje] || 0) >= limiteDoDia(cfg.limiteDiario, hoje)) { next = Math.min(next, agora + 30 * 60000); continue; }

    const item = (d.fila || []).find((f) => f.status === 'pendente');
    if (!item) {
      await mutate((s) => {
        const x = s.disparos.find((y) => y.id === d.id);
        if (x) { x.status = 'concluido'; x.concluidoEm = nowIso(); }
      });
      continue;
    }

    let status = 'enviado';
    let erro = '';
    if (st.optout.includes(item.numero)) {
      status = 'descadastrado';
    } else {
      let texto = renderText(d.mensagem, { nome: item.nome || '', primeiroNome: firstName(item.nome) });
      if (d.rodapeOficial) texto += rodapeOficialTexto();
      if (d.rodapeSair) texto += '\n\n_Para não receber mais, responda SAIR._';
      const r = await envioEmMassa(item.numero, texto, d.midiaUrl);
      if (r.aguardar) {
        // Not sent, not a failure: the chip is offline, paused or it is too soon.
        if (d.aviso !== r.motivo) await mutate((s) => { const x = s.disparos.find((y) => y.id === d.id); if (x) x.aviso = r.motivo; });
        next = Math.min(next, Date.now() + r.aguardar);
        break; // one bulk message at a time, for every send together
      }
      if (!r.ok) { status = 'falha'; erro = r.erro; }
    }
    const espera = randInt(d.intervaloMin, d.intervaloMax) * 1000;
    await mutate((s) => {
      const x = s.disparos.find((y) => y.id === d.id);
      if (!x) return;
      delete x.aviso;
      const f = (x.fila || []).find((y) => y.numero === item.numero && y.status === 'pendente');
      if (f) { f.status = status; f.em = nowIso(); if (erro) f.erro = erro; }
      if (x.status === 'agendado') { x.status = 'enviando'; x.iniciadoEm = nowIso(); }
      x.enviados = (x.fila || []).filter((y) => y.status === 'enviado').length;
      x.falhas = (x.fila || []).filter((y) => y.status === 'falha').length;
      x.proximoEnvioEm = new Date(Date.now() + espera).toISOString();
      if (status === 'enviado') s.enviosDia[hoje] = (s.enviosDia[hoje] || 0) + 1;
      Object.keys(s.enviosDia).forEach((k) => { if (k < diaBrasilia(new Date(Date.now() - 7 * 86400000))) delete s.enviosDia[k]; });
      if (status === 'falha') pushLog(s, { canal: 'whatsapp', tipo: 'disparo', regra: x.nome, contato: item.numero, nome: item.nome, ok: false, erro });
    });
    next = Math.min(next, Date.now() + espera);
    if (status !== 'descadastrado') break; // the next disparo waits its turn
  }
  return next;
}

async function tick() {
  if (running || Date.now() < nextWakeAt) return;
  running = true;
  try {
    const next = await processDisparos(getState(store.load()));
    nextWakeAt = next === Infinity ? Date.now() + 10 * 60000 : next;
  } catch (err) {
    console.error('[automacoes] erro no agendador:', err.message);
    nextWakeAt = Date.now() + 60000;
  } finally {
    running = false;
  }
}

function startAutomacoesScheduler() {
  setInterval(() => { tick(); }, TICK_MS).unref();
  setTimeout(() => { tick(); }, 3000).unref();
}

// ---------------------------------------------------------------------------
// Publico dos disparos
// ---------------------------------------------------------------------------

function parseLista(raw) {
  const out = [];
  String(raw || '').split('\n').forEach((line) => {
    const digits = onlyDigits(line);
    if (digits.length < 10) return;
    const nome = line.replace(/[+\d()\-.\s]{8,}/g, ' ').replace(/[;,|\t]+/g, ' ').trim();
    out.push({ numero: normalizePhone(digits), nome });
  });
  return out;
}

// Random order: never the list's own order (alphabetical, by purchase...).
function embaralhar(lista) {
  const a = [...lista];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

function montarPublico(db, st, { origem, evento, lista }) {
  const map = new Map();
  const add = (numero, nome) => {
    const n = onlyDigits(numero);
    if (n.length < 12 || map.has(n)) return;
    map.set(n, { numero: n, nome: clean(nome, 80) });
  };
  if (origem === 'lista') parseLista(lista).forEach((c) => add(c.numero, c.nome));
  if (origem === 'compradores' || origem === 'todos') {
    Object.values(db.orders || {}).forEach((o) => {
      if (o.status !== 'paid' || o.loteName === 'Lote Teste' || !o.buyerPhone) return;
      if (evento && evento !== 'todos' && orderEventId(o) !== evento) return;
      add(normalizePhone(o.buyerPhone), o.buyerName);
    });
  }
  if (origem === 'contatos' || origem === 'todos') {
    Object.values(st.contatos).forEach((c) => { if (c.canal === 'whatsapp') add(c.id, c.nome); });
  }
  return [...map.values()].filter((c) => !st.optout.includes(c.numero));
}

// ---------------------------------------------------------------------------
// Rotas
// ---------------------------------------------------------------------------

function registerAutomacoesRoutes(app, { requireAdminAuth, eventInfo, parseDatetimeLocalAsBrasilia, formatDatetimeBrasiliaDisplay }) {
  const baseUrl = () => (process.env.BASE_URL || 'https://crewolada.com').replace(/\/$/, '');
  const fmt = (iso) => (iso ? formatDatetimeBrasiliaDisplay(iso) : '');
  const back = (res, aba, msg, extra = '') => res.redirect(`/admin/automacoes?aba=${aba}${msg ? `&msg=${encodeURIComponent(msg)}` : ''}${extra}`);

  // Generates the secrets the webhooks need the first time the page is opened.
  async function ensureTokens() {
    const st = getState(store.load());
    if (st.config.whatsapp.webhookToken) return;
    await mutate((s, db) => {
      const raw = rawConfig(db);
      if (!s.config.whatsapp.webhookToken) raw.whatsapp.webhookToken = crypto.randomBytes(16).toString('hex');
    });
  }

  app.get('/admin/automacoes', requireAdminAuth, async (req, res) => {
    await ensureTokens();
    const db = store.load();
    const st = getState(db);
    const aba = ['inicio', 'regras', 'disparos', 'varredura', 'contatos', 'historico', 'config'].includes(req.query.aba) ? req.query.aba : 'inicio';
    const dia = Date.now() - 86400000;
    const log24 = st.log.filter((l) => Date.parse(l.ts) >= dia);
    const contatosLista = Object.values(st.contatos).sort((a, b) => String(b.ultimoContato).localeCompare(String(a.ultimoContato)));
    const editar = st.regras.find((r) => r.id === req.query.editar) || null;
    res.render('admin_automacoes', {
      eventInfo,
      aba,
      msg: req.query.msg || null,
      erro: req.query.erro || null,
      st,
      waCfg: { ...st.config.whatsapp, apiKeyMask: mask(st.config.whatsapp.apiKey) },
      webhooks: {
        whatsapp: `${baseUrl()}/api/webhooks/whatsapp?token=${st.config.whatsapp.webhookToken}`,
      },
      kpis: {
        regrasAtivas: st.regras.filter((r) => r.ativo).length,
        respostas24: log24.filter((l) => l.ok && ['resposta', 'resposta_direct', 'resposta_comentario', 'direct_comentario'].includes(l.tipo)).length,
        erros24: log24.filter((l) => !l.ok).length,
        disparosAtivos: st.disparos.filter((d) => ['agendado', 'enviando', 'pausado'].includes(d.status)).length,
        enviadosHoje: st.enviosDia[diaBrasilia()] || 0,
        contatosWa: contatosLista.filter((c) => c.canal === 'whatsapp').length,
      },
      editar,
      evo: {
        estado: ['inicio', 'disparos', 'config'].includes(aba) ? await estadoEvolution(st.config.whatsapp) : '',
        pausa: (db.automacoes || {}).pausaMassa || null,
        ritmoEstado: (db.automacoes || {}).ritmoEstado || null,
        limiteHoje: limiteDoDia(st.config.whatsapp.limiteDiario),
        linkOficial: linkOficial(),
      },
      central: require('./centralBot').resumo(db),
      ademicon: { leads: require('./ademicon').leads(db).slice(0, 50), INTERESSES: require('./ademicon').INTERESSES, consultor: require('./ademicon').numeroConsultor() },
      varredura: require('./varreduraWa').getVarredura(db),
      filaCfg: require('./waFila').getConfig(db),
      contatosLista: contatosLista.slice(0, 300),
      eventos: EVENTS.filter((e) => !e.hidden).map((e) => ({ id: e.id, name: e.name, dateLabel: e.dateLabel })),
      currentEventId: currentEvent.id,
      GATILHOS,
      MODOS,
      fmt,
      simulacao: req.query.sim ? (() => {
        const g = GATILHOS[req.query.simGatilho] ? req.query.simGatilho : 'wa_mensagem';
        const r = findRule(st.regras, g, String(req.query.sim));
        return { texto: String(req.query.sim), gatilho: g, regra: r, resposta: r ? renderText(r.respostaPrivada || r.respostaPublica, { nome: 'Maria Silva', primeiroNome: 'Maria', usuario: '@maria' }) : '', publica: r && r.respostaPublica && g === 'ig_comentario' ? renderText(r.respostaPublica, { nome: 'maria', usuario: '@maria' }) : '' };
      })() : null,
    });
  });

  // ---- configuracao ----
  app.post('/admin/automacoes/config/whatsapp', requireAdminAuth, async (req, res) => {
    const b = req.body;
    const hora = (v, d) => { const n = parseInt(v, 10); return Number.isInteger(n) && n >= 0 && n <= 24 ? n % 24 : d; };
    await mutate((st, db) => {
      const raw = rawConfig(db);
      const cur = raw.whatsapp;
      const next = {
        ...cur,
        ativo: b.ativo === 'on',
        evolutionUrl: /^https?:\/\//.test(clean(b.evolutionUrl, 300)) ? clean(b.evolutionUrl, 300).replace(/\/$/, '') : '',
        instancia: clean(b.instancia, 80),
        encaminharUrl: /^https?:\/\//.test(clean(b.encaminharUrl, 300)) ? clean(b.encaminharUrl, 300) : '',
        encaminharModo: b.encaminharModo === 'sem_regra' ? 'sem_regra' : 'sempre',
        optoutPalavras: parsePalavras(b.optoutPalavras),
        optoutResposta: clean(b.optoutResposta, 500),
        janelaInicio: hora(b.janelaInicio, 9),
        janelaFim: hora(b.janelaFim, 21),
        limiteDiario: Math.max(1, Math.min(5000, parseInt(b.limiteDiario, 10) || 200)),
      };
      if (clean(b.apiKey, 300)) next.apiKey = clean(b.apiKey, 300);
      if (b.novoToken === 'on') next.webhookToken = crypto.randomBytes(16).toString('hex');
      raw.whatsapp = next;
    });
    wake();
    back(res, 'config', 'WhatsApp salvo.');
  });

  app.post('/admin/automacoes/testar/:canal', requireAdminAuth, async (req, res) => {
    const st = getState(store.load());
    try {
      const r = await wa.state(st.config.whatsapp);
      const state = (r.instance && r.instance.state) || r.state || JSON.stringify(r).slice(0, 80);
      if (req.body.numero) {
        const numero = normalizePhone(req.body.numero);
        await wa.sendText(st.config.whatsapp, numero, clean(req.body.texto, 500) || 'Teste das automações da Crewolada ✅');
        return back(res, 'config', `WhatsApp: instância ${state}. Mensagem de teste enviada para ${numero}.`);
      }
      return back(res, 'config', `WhatsApp: instância ${state}${state === 'open' ? ' (conectada)' : ' — escaneie o QR Code na Evolution API'}.`);
    } catch (err) {
      return res.redirect(`/admin/automacoes?aba=config&erro=${encodeURIComponent(`Falha no teste: ${apiError(err)}`)}`);
    }
  });

  // ---- chip de disparos (Evolution): QR Code, estado, pausa geral ----
  app.get('/admin/automacoes/evolution/estado', requireAdminAuth, async (req, res) => {
    const c = getState(store.load()).config.whatsapp;
    res.json({ estado: await estadoEvolution(c, { fresco: true }), instancia: c.instancia });
  });

  app.post('/admin/automacoes/evolution/qr', requireAdminAuth, async (req, res) => {
    const c = getState(store.load()).config.whatsapp;
    if (!c.evolutionUrl || !c.apiKey || !c.instancia) return res.status(400).json({ error: 'Preencha e salve URL, API key e instância da Evolution primeiro.' });
    try {
      const estado = await estadoEvolution(c, { fresco: true });
      if (estado === 'open') return res.json({ estado: 'open' });
      const webhookUrl = `${baseUrl()}/api/webhooks/whatsapp?token=${c.webhookToken}`;
      res.json(await qrEvolution(c, webhookUrl));
    } catch (err) {
      res.status(400).json({ error: apiError(err) });
    }
  });

  app.post('/admin/automacoes/evolution/desconectar', requireAdminAuth, async (req, res) => {
    const c = getState(store.load()).config.whatsapp;
    try {
      await waRequest(c, 'delete', 'instance/logout');
      estadoCache.em = 0;
      back(res, 'config', 'Chip de disparos desconectado.');
    } catch (err) {
      res.redirect(`/admin/automacoes?aba=config&erro=${encodeURIComponent(`Não consegui desconectar: ${apiError(err)}`)}`);
    }
  });

  app.post('/admin/automacoes/evolution/liberar', requireAdminAuth, async (req, res) => {
    await liberarMassa();
    wake();
    try { require('./waFila').acordar(); } catch (e) { /* queue not loaded */ }
    back(res, String(req.body.aba || 'disparos').replace(/[^a-z]/g, ''), 'Envios em massa liberados.');
  });

  app.post('/admin/automacoes/ritmo', requireAdminAuth, async (req, res) => {
    const b = req.body;
    await mutate((st, db) => {
      rawConfig(db).whatsapp.ritmo = ritmoConfig({ ativo: b.ativo === 'on', blocoMin: b.blocoMin, blocoMax: b.blocoMax, pausaMin: b.pausaMin, pausaMax: b.pausaMax });
    });
    back(res, 'disparos', 'Ritmo salvo.');
  });

  // ---- regras ----
  app.post('/admin/automacoes/regras', requireAdminAuth, async (req, res) => {
    const b = req.body;
    const gatilho = GATILHOS[b.gatilho] ? b.gatilho : 'wa_mensagem';
    const modo = MODOS[b.modo] ? b.modo : 'contem';
    const regra = {
      nome: clean(b.nome, 80) || 'Regra sem nome',
      gatilho,
      canal: GATILHOS[gatilho].canal,
      modo,
      palavras: parsePalavras(b.palavras),
      midiaId: gatilho === 'ig_comentario' ? clean(b.midiaId, 40).replace(/\D/g, '') : '',
      respostaPublica: gatilho === 'ig_comentario' ? clean(b.respostaPublica) : '',
      respostaPrivada: clean(b.respostaPrivada),
      midiaUrl: gatilho === 'wa_mensagem' && /^https?:\/\//.test(clean(b.midiaUrl, 500)) ? clean(b.midiaUrl, 500) : '',
      cooldownMin: Math.max(0, Math.min(43200, parseInt(b.cooldownMin, 10) || 0)),
      ativo: b.ativo === 'on',
    };
    if (modo !== 'qualquer' && !regra.palavras.length) return res.redirect(`/admin/automacoes?aba=regras&erro=${encodeURIComponent('Informe ao menos uma palavra-chave (ou escolha "Qualquer mensagem").')}`);
    if (!regra.respostaPrivada && !regra.respostaPublica) return res.redirect(`/admin/automacoes?aba=regras&erro=${encodeURIComponent('Escreva a resposta da regra.')}`);
    const id = clean(b.id, 40);
    await mutate((st) => {
      const i = st.regras.findIndex((r) => r.id === id);
      if (id && i !== -1) st.regras[i] = { ...st.regras[i], ...regra, atualizadoEm: nowIso() };
      else st.regras.push({ id: crypto.randomUUID(), ...regra, disparos: 0, criadoEm: nowIso() });
    });
    back(res, 'regras', id ? 'Regra atualizada.' : 'Regra criada.');
  });

  app.post('/admin/automacoes/regras/:id/:acao', requireAdminAuth, async (req, res) => {
    const { id, acao } = req.params;
    await mutate((st) => {
      const i = st.regras.findIndex((r) => r.id === id);
      if (i === -1) return;
      if (acao === 'alternar') st.regras[i].ativo = !st.regras[i].ativo;
      else if (acao === 'excluir') st.regras.splice(i, 1);
      else if (acao === 'subir' && i > 0) [st.regras[i - 1], st.regras[i]] = [st.regras[i], st.regras[i - 1]];
      else if (acao === 'descer' && i < st.regras.length - 1) [st.regras[i + 1], st.regras[i]] = [st.regras[i], st.regras[i + 1]];
      else if (acao === 'duplicar') st.regras.splice(i + 1, 0, { ...st.regras[i], id: crypto.randomUUID(), nome: `${st.regras[i].nome} (cópia)`, ativo: false, disparos: 0, criadoEm: nowIso() });
    });
    back(res, 'regras', acao === 'excluir' ? 'Regra excluída.' : '');
  });

  // ---- disparos de WhatsApp ----
  app.post('/admin/automacoes/disparos/previa', requireAdminAuth, (req, res) => {
    const db = store.load();
    const st = getState(db);
    const publico = montarPublico(db, st, { origem: req.body.origem, evento: req.body.evento, lista: req.body.lista });
    res.json({ total: publico.length, exemplo: publico.slice(0, 5).map((c) => `${c.nome || 'Sem nome'} · +${c.numero}`) });
  });

  app.post('/admin/automacoes/disparos', requireAdminAuth, async (req, res) => {
    const b = req.body;
    const mensagem = clean(b.mensagem, 4000);
    if (!mensagem) return res.redirect(`/admin/automacoes?aba=disparos&erro=${encodeURIComponent('Escreva a mensagem do disparo.')}`);
    const origem = ['lista', 'compradores', 'contatos', 'todos'].includes(b.origem) ? b.origem : 'lista';
    const intervaloMin = Math.max(60, Math.min(3600, parseInt(b.intervaloMin, 10) || 90));
    const intervaloMax = Math.max(intervaloMin, Math.min(3600, parseInt(b.intervaloMax, 10) || 240));
    const agendadoPara = b.agendadoPara ? parseDatetimeLocalAsBrasilia(b.agendadoPara) : nowIso();
    const result = await mutate((st, db) => {
      const fila = embaralhar(montarPublico(db, st, { origem, evento: b.evento, lista: b.lista })).map((c) => ({ ...c, status: 'pendente' }));
      if (!fila.length) return { erro: 'Nenhum contato com WhatsApp válido nesse público.' };
      st.disparos.unshift({
        id: crypto.randomUUID(),
        nome: clean(b.nome, 80) || `Disparo ${new Date().toLocaleDateString('pt-BR', { timeZone: TZ })}`,
        mensagem,
        midiaUrl: /^https?:\/\//.test(clean(b.midiaUrl, 500)) ? clean(b.midiaUrl, 500) : '',
        origem,
        evento: origem === 'compradores' || origem === 'todos' ? clean(b.evento, 60) : '',
        rodapeSair: b.rodapeSair === 'on',
        rodapeOficial: b.rodapeOficial === 'on',
        intervaloMin,
        intervaloMax,
        agendadoPara,
        status: 'agendado',
        total: fila.length,
        enviados: 0,
        falhas: 0,
        fila,
        criadoEm: nowIso(),
      });
      if (st.disparos.length > 100) st.disparos.length = 100;
      return { total: fila.length };
    });
    if (result.erro) return res.redirect(`/admin/automacoes?aba=disparos&erro=${encodeURIComponent(result.erro)}`);
    wake();
    back(res, 'disparos', `Disparo agendado para ${result.total} contatos.`);
  });

  app.post('/admin/automacoes/disparos/:id/:acao', requireAdminAuth, async (req, res) => {
    const { id, acao } = req.params;
    await mutate((st) => {
      const i = st.disparos.findIndex((d) => d.id === id);
      if (i === -1) return;
      const d = st.disparos[i];
      if (acao === 'pausar' && ['agendado', 'enviando'].includes(d.status)) { d.statusAntes = d.status; d.status = 'pausado'; }
      else if (acao === 'retomar' && d.status === 'pausado') { d.status = d.statusAntes || 'agendado'; d.proximoEnvioEm = nowIso(); }
      else if (acao === 'cancelar' && !['concluido', 'cancelado'].includes(d.status)) { d.status = 'cancelado'; d.canceladoEm = nowIso(); }
      else if (acao === 'reenviar_falhas') {
        (d.fila || []).forEach((f) => { if (f.status === 'falha') { f.status = 'pendente'; delete f.erro; } });
        d.status = 'enviando';
        d.proximoEnvioEm = nowIso();
      } else if (acao === 'excluir' && !['enviando'].includes(d.status)) st.disparos.splice(i, 1);
    });
    wake();
    back(res, 'disparos', '');
  });

  // ---- contatos, descadastros e historico ----
  app.post('/admin/automacoes/optout', requireAdminAuth, async (req, res) => {
    const numero = onlyDigits(req.body.numero);
    if (numero.length >= 10) {
      const n = normalizePhone(numero);
      await mutate((st) => {
        if (req.body.acao === 'remover') st.optout = st.optout.filter((x) => x !== n);
        else if (!st.optout.includes(n)) st.optout.push(n);
      });
    }
    back(res, 'contatos', '');
  });

  app.get('/admin/automacoes/contatos.csv', requireAdminAuth, (req, res) => {
    const st = getState(store.load());
    const cell = (v) => { let s = String(v == null ? '' : v); if (/^[=+\-@]/.test(s)) s = `'${s}`; return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const rows = [['Canal', 'ID/Número', 'Nome', 'Primeiro contato', 'Último contato', 'Mensagens', 'Descadastrado'].join(';')];
    Object.values(st.contatos).forEach((c) => rows.push([c.canal, c.id, c.nome || c.usuario || '', fmt(c.primeiroContato), fmt(c.ultimoContato), c.mensagens || 0, st.optout.includes(c.id) ? 'sim' : ''].map(cell).join(';')));
    res.set('Content-Type', 'text/csv; charset=utf-8');
    res.set('Content-Disposition', 'attachment; filename="contatos-automacoes.csv"');
    res.send(`﻿${rows.join('\n')}`);
  });

  app.post('/admin/automacoes/historico/limpar', requireAdminAuth, async (req, res) => {
    await mutate((st) => { st.log = []; });
    back(res, 'historico', 'Histórico limpo.');
  });

  // ---- webhook publico (Evolution API) ----
  app.post('/api/webhooks/whatsapp', (req, res) => {
    const st = getState(store.load());
    const cfg = st.config.whatsapp;
    const token = String(req.query.token || req.headers['x-webhook-token'] || '');
    if (!cfg.webhookToken || token.length !== cfg.webhookToken.length
      || !crypto.timingSafeEqual(Buffer.from(token), Buffer.from(cfg.webhookToken))) return res.sendStatus(401);
    const raw = req.rawBody || Buffer.from(JSON.stringify(req.body || {}));
    res.sendStatus(200);
    processWhatsapp(req.body || {})
      .then((respondeu) => { if (cfg.encaminharUrl && (cfg.encaminharModo === 'sempre' || !respondeu)) forward(cfg.encaminharUrl, raw, req.headers); })
      .catch((err) => console.error('[automacoes] erro no webhook do WhatsApp:', err.message));
  });
}

module.exports = {
  registerAutomacoesRoutes,
  startAutomacoesScheduler,
  // shared with the WhatsApp sweep (src/varreduraWa.js)
  getState, waRequest, waText, apiError, renderText, firstName, telefoneDoLid, pareceLid,
  // shared bulk-send gate (src/waFila.js)
  envioEmMassa, liberarMassa, rodapeOficialTexto, MIN_GAP_MS, limiteDoDia, embaralhar,
  // exported for tests
  _internals: { matchesRule, findRule, parseLista, renderText, dentroDaJanela, norm },
};
