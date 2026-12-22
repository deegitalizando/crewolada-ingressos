const crypto = require('crypto');
const axios = require('axios');
const store = require('./store');
const { currentEvent, salesHeldBack, salesOpensAt, showLeft } = require('./event');
const instagram = require('./instagram');

// "ManyChat" of the @festacrewolada Instagram (Comunicação > Instagram,
// /admin/instagram; /manychat still redirects there). Events get here in 3 ways:
//   1. Meta webhook straight to POST /api/webhooks/instagram: comments, Direct and
//      stories answered on the spot; what no rule answers is forwarded to n8n (AI agent)
//   2. polling: the site reads the comments of the latest posts every 2 min
//   3. n8n asks the site what to answer:
//
//   Instagram (comment / Direct / story reply)
//     -> n8n "Crewolada - ManyChat Instagram" (Meta webhook)
//     -> POST /api/n8n/manychat  (this file: finds the rule, fills in the party info)
//     <- ready-made Graph API bodies: public reply to the comment + Direct message
//     -> n8n posts them to graph.instagram.com. No match in the Direct: n8n hands the
//        message to the AI agent (/bot) as before.
//
// Keywords are matched without accents/case. In comments and story replies a rule
// fires when the text CONTAINS a keyword (or on any comment, mode "qualquer"); in the
// Direct, by default, only when the whole message IS the keyword ("INGRESSO"), so normal
// conversations keep going to the AI agent (modoDm "contem" changes that per rule).

const MAX_REGRAS = 60;
const MAX_LOG = 300;
const MAX_VISTOS = 10000;
const VISTO_MS = 8 * 24 * 3600 * 1000; // comments older than 7 days are never answered
const UMA_VEZ_MS = 30 * 24 * 3600 * 1000; // rule option "once per person"
const MAX_ENVIOS_VARREDURA = 25; // the rest waits for the next check (2 min)
const MAX_TENTATIVAS = 3;
const COOLDOWN_MS = 10 * 60 * 1000; // same person + same rule in the Direct/story
const MAX_BOTOES = 3; // Instagram button template limit

const clean = (v, max) => String(v || '').replace(/\r/g, '').trim().slice(0, max);
const brl = (n) => 'R$ ' + Number(n).toFixed(2).replace('.', ',');
const norm = (s) => String(s || '')
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9@#\s]/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

const CANAIS = ['comentario', 'dm', 'story'];
const CANAL_LABEL = { comentario: 'Comentário em post/reels', dm: 'Direct', story: 'Resposta a story' };

// Ready on the first run: the most common questions about the party.
const REGRAS_PADRAO = [
  {
    nome: 'Ingressos (link de compra)',
    canais: ['comentario', 'dm', 'story'],
    modo: 'contem',
    palavras: ['ingresso', 'ingressos', 'eu quero', 'quero', 'link', 'comprar', 'valor', 'preco', 'quanto', 'lote', 'eu vou'],
    respostasComentario: [
      'Te mandei o link no Direct, {nome}! 🔥',
      'Corre no Direct que o link tá lá! 🎟️',
      'Enviado no seu Direct ✨ Te vejo na festa!',
    ],
    mensagem: 'Oi {nome}! 🎉 Aqui está tudo sobre a {evento}:\n\n📅 {data}{hora_txt}\n📍 {local}\n🎟️ {preco}\n\n{situacao}',
    botoes: [{ titulo: 'Comprar ingresso', url: '{link}' }, { titulo: 'Comunidade WhatsApp', url: '{comunidade}' }],
  },
  {
    nome: 'Data e local',
    canais: ['comentario', 'dm', 'story'],
    modo: 'contem',
    palavras: ['onde', 'local', 'endereco', 'quando', 'data', 'que dia', 'horario', 'que horas', 'mapa'],
    respostasComentario: ['Te mandei data e local no Direct! 📍', 'Olha o Direct, {nome}! Tá tudo lá 📅'],
    mensagem: 'Oi {nome}! A {evento} vai ser:\n\n📅 {data}{hora_txt}\n📍 {local}\n\n{situacao}',
    botoes: [{ titulo: 'Ver no mapa', url: '{mapa}' }, { titulo: 'Ingressos', url: '{link}' }],
  },
  {
    nome: 'Comunidade / lista de novidades',
    canais: ['comentario', 'dm', 'story'],
    modo: 'contem',
    palavras: ['lista', 'comunidade', 'grupo', 'whatsapp', 'zap', 'novidades', 'me avisa', 'avisa'],
    respostasComentario: ['Te mandei o link da comunidade no Direct! 💬'],
    mensagem: 'Oi {nome}! Entra na comunidade da Crewolada no WhatsApp: as novidades, lotes e próximas festas saem lá primeiro 👇',
    botoes: [{ titulo: 'Entrar na comunidade', url: '{comunidade}' }],
  },
  {
    nome: 'Meu ingresso (não recebi)',
    canais: ['comentario', 'dm'],
    modo: 'contem',
    palavras: ['meu ingresso', 'nao recebi', 'nao chegou', 'reenviar', 'qr code', 'qrcode'],
    respostasComentario: ['{nome}, te chamei no Direct pra resolver! 🙌'],
    mensagem: 'Oi {nome}! O ingresso chega no e-mail da compra (olha também o spam e promoções). Você também consegue ver e baixar seus ingressos a qualquer momento no link abaixo, ou pedir pelo nosso WhatsApp {whatsapp_label}.',
    botoes: [{ titulo: 'Meus ingressos', url: '{site}/meus-ingressos' }, { titulo: 'Falar no WhatsApp', url: '{whatsapp}' }],
  },
  {
    nome: 'Contratar a Crewolada',
    canais: ['comentario', 'dm'],
    modo: 'contem',
    palavras: ['contratar', 'orcamento', 'festa particular', 'aniversario', 'casamento', 'evento fechado', 'contrato'],
    respostasComentario: ['Te mandei os detalhes no Direct! 🎧'],
    mensagem: 'Oi {nome}! Quer levar a Crewolada para o seu evento (DJ ou festa completa)? Manda os detalhes pelo link abaixo que a equipe te responde 💜',
    botoes: [{ titulo: 'Pedir orçamento', url: '{site}/contato' }],
  },
];

function novaRegra(r) {
  return {
    id: crypto.randomUUID(),
    ativo: true,
    nome: '',
    canais: ['comentario'],
    modo: 'contem',
    modoDm: 'exata',
    umaVez: false,
    palavras: [],
    posts: [],
    respostasComentario: [],
    mensagem: '',
    botoes: [],
    disparos: 0,
    ultimoDisparo: null,
    criadoEm: new Date().toISOString(),
    ...r,
  };
}

function getMC(db) {
  const m = db.manychat || {};
  return {
    ativo: m.ativo !== false,
    // false = fill the reply only (n8n may still answer the comment publicly)
    responderComentario: m.responderComentario !== false,
    regras: Array.isArray(m.regras) ? m.regras : REGRAS_PADRAO.map(novaRegra),
    log: Array.isArray(m.log) ? m.log : [],
    vistos: m.vistos && typeof m.vistos === 'object' ? m.vistos : {},
    tentativas: m.tentativas && typeof m.tentativas === 'object' ? m.tentativas : {},
    // Instagram app + Meta webhook: { appId?, appSecret?, verifyToken, verificadoEm, encaminharUrl, ligadoEm, ultimoEventoEm, erro, erroEncaminhar }
    webhook: m.webhook && typeof m.webhook === 'object' ? m.webhook : {},
    // Instagram connection: { token?, tokenEm, id, idApp?, username, tokenEnvio?, verificarAuto, ultimaVarredura, erro }
    ig: m.ig && typeof m.ig === 'object' ? m.ig : {},
  };
}

// ---------------------------------------------------------------- variables

function variaveis(deps, pessoa = {}) {
  const ev = currentEvent;
  const site = deps.baseUrl;
  const link = ev.paths && ev.paths[0] ? `${site}/${ev.paths[0]}` : `${site}/ingressos`;
  const info = deps.infoVenda(); // { preco, restantes, esgotado }
  let situacao;
  if (ev.cancelledAt) {
    situacao = `⚠️ Esse evento foi cancelado. Motivo: ${(String(ev.cancelReason || 'não informado').replace(/[.\s]+$/, ''))}. Quem comprou recebe o reembolso integral em até 7 dias corridos.`;
  } else if (salesHeldBack(ev)) {
    situacao = `⏳ As vendas abrem ${deps.opensLabel(salesOpensAt(ev))}. Entra na comunidade pra ser avisado!`;
  } else if (!deps.salesOpenNow() || info.esgotado) {
    situacao = info.esgotado ? '🚫 Ingressos esgotados! Entra na comunidade pra saber das próximas.' : 'As vendas estão encerradas no momento.';
  } else {
    situacao = `✅ Vendas abertas! Pix ou cartão${showLeft(info.restantes, ev) ? ` · restam só ${info.restantes} ingressos` : ''}.`;
  }
  const primeiro = clean(pessoa.nome, 60).split(/\s+/)[0] || (pessoa.usuario ? '@' + clean(pessoa.usuario, 60).replace(/^@/, '') : '');
  return {
    nome: primeiro || 'tudo bem',
    usuario: pessoa.usuario ? '@' + clean(pessoa.usuario, 60).replace(/^@/, '') : '',
    evento: ev.name || 'Crewolada',
    data: ev.dateLabel || '',
    hora: ev.timeLabel || '',
    hora_txt: ev.timeLabel ? ` às ${ev.timeLabel}` : '',
    local: ev.venue || '',
    mapa: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(ev.venue || 'Crewolada')}`,
    preco: info.preco || 'valores no link',
    restantes: info.restantes != null ? String(info.restantes) : '',
    situacao,
    link,
    site,
    comunidade: deps.communityUrl,
    whatsapp: deps.whatsappTicketUrl,
    whatsapp_label: deps.whatsappLabel,
  };
}

const preencher = (tpl, vars) => String(tpl || '').replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));

// ---------------------------------------------------------------- matching

const shortcode = (s) => {
  const m = String(s || '').match(/instagram\.com\/(?:[^/]+\/)?(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/);
  return m ? m[1] : null;
};

function postConfere(regra, msg) {
  if (!regra.posts || !regra.posts.length) return true;
  const alvo = [String(msg.media_id || ''), shortcode(msg.permalink) || ''].filter(Boolean);
  return regra.posts.some((p) => {
    const sc = shortcode(p);
    return alvo.includes(sc || String(p).trim());
  });
}

function palavraConfere(regra, canal, texto) {
  const t = norm(texto);
  const modo = canal === 'dm' ? (regra.modoDm || 'exata') : regra.modo;
  if (modo === 'qualquer') return true;
  if (!t) return false;
  const padded = ` ${t} `;
  return regra.palavras.some((p) => {
    const k = norm(p);
    if (!k) return false;
    return modo === 'exata' ? t === k : padded.includes(` ${k} `);
  });
}

// Rules tied to specific posts win over the general ones, and a keyword wins over
// "any comment" (which only catches what is left); otherwise the panel order.
function encontrarRegra(regras, canal, msg) {
  const ativas = regras.filter((r) => r.ativo && r.canais.includes(canal));
  const peso = (r) => (r.posts.length ? 0 : 2) + (canal !== 'dm' && r.modo === 'qualquer' ? 1 : 0);
  const ordenadas = [...ativas].sort((a, z) => peso(a) - peso(z)); // stable sort
  return ordenadas.find((r) => postConfere(r, msg) && palavraConfere(r, canal, msg.texto)) || null;
}

function montarResposta(regra, canal, msg, deps, mc) {
  const vars = variaveis(deps, msg);
  const texto = preencher(regra.mensagem, vars).slice(0, 640);
  const botoes = (regra.botoes || [])
    .map((b) => ({ titulo: preencher(b.titulo, vars).slice(0, 20), url: preencher(b.url, vars) }))
    .filter((b) => b.titulo && /^https?:\/\//.test(b.url))
    .slice(0, MAX_BOTOES);
  const variantes = (regra.respostasComentario || []).filter(Boolean);
  const comentario = canal === 'comentario' && mc.responderComentario && variantes.length
    ? preencher(variantes[Math.floor(Math.random() * variantes.length)], vars).slice(0, 300)
    : null;

  // Graph API bodies ready for n8n (POST graph.instagram.com/vXX/me/messages).
  // A comment is answered with a "private reply" (recipient.comment_id).
  const recipient = canal === 'comentario' && msg.comment_id ? { comment_id: String(msg.comment_id) } : { id: String(msg.sender_id || '') };
  const message = texto
    ? (botoes.length
      ? { attachment: { type: 'template', payload: { template_type: 'button', text: texto, buttons: botoes.map((b) => ({ type: 'web_url', url: b.url, title: b.titulo })) } } }
      : { text: texto })
    : null;
  return {
    comentario,
    dm: texto ? { texto, botoes } : null,
    graph: {
      responderComentario: comentario && msg.comment_id ? { path: `/${msg.comment_id}/replies`, body: { message: comentario } } : null,
      enviarDm: message ? { path: '/me/messages', body: { recipient, message } } : null,
    },
  };
}

// Simulation for the panel: no counters, no log, no dedup.
function simular(db, deps, canal, texto, extras = {}) {
  const mc = getMC(db);
  const msg = { texto, nome: 'Maria Teste', usuario: 'maria.teste', comment_id: '1789', sender_id: '1234', ...extras };
  const regra = encontrarRegra(mc.regras, canal, msg);
  if (!regra) return { match: false };
  return { match: true, regra: { id: regra.id, nome: regra.nome }, ...montarResposta(regra, canal, msg, deps, mc) };
}

// ---------------------------------------------------------------- processing

const contaPropria = (mc) => String((mc.ig && mc.ig.username) || process.env.INSTAGRAM_USERNAME || 'festacrewolada').toLowerCase();

// Decides (and records) what to answer to one comment / Direct / story reply.
// A comment id is evaluated once: vistos['c:<id>'] > 0 answered, < 0 no rule matched
// (re-evaluated only by a manual "responder agora", e.g. after creating a new rule).
function processar(canal, msg, deps, { reavaliar = false } = {}) {
  return store.withDb((db) => {
    const mc = getMC(db);
    const agora = Date.now();
    const registrar = (extra) => {
      // A retried comment replaces its previous line.
      if (msg.comment_id) mc.log = mc.log.filter((l) => l.cid !== msg.comment_id);
      mc.log.unshift({ em: new Date(agora).toISOString(), canal, usuario: msg.usuario, texto: msg.texto.slice(0, 200), ...(msg.comment_id ? { cid: msg.comment_id } : {}), ...extra });
      mc.log.length = Math.min(mc.log.length, MAX_LOG);
    };
    const fim = (r) => { db.manychat = mc; return r; };
    if (!mc.ativo) return { ativo: false, match: false };
    // Our own comments/replies come back through the webhook: never answer them.
    if (msg.usuario && msg.usuario.toLowerCase() === contaPropria(mc)) return { ativo: true, match: false, motivo: 'conta_propria' };

    const chaveComentario = canal === 'comentario' && msg.comment_id ? 'c:' + msg.comment_id : null;
    const antes = chaveComentario ? mc.vistos[chaveComentario] : null;
    if (antes > 0 || (antes < 0 && !reavaliar)) return { ativo: true, match: false, motivo: 'repetido' };

    const regra = encontrarRegra(mc.regras, canal, msg);
    if (!regra) {
      if (chaveComentario) mc.vistos[chaveComentario] = -agora;
      if (canal !== 'dm' && !antes) registrar({ regra: null });
      return fim({ ativo: true, match: false });
    }
    // Meta retries webhooks and the same person may write several times.
    const chave = chaveComentario || `u:${msg.sender_id || msg.usuario}:${regra.id}`;
    const visto = mc.vistos[chave];
    if (!chaveComentario && visto && agora - visto < COOLDOWN_MS) {
      return { ativo: true, match: false, motivo: 'repetido', regra: { id: regra.id, nome: regra.nome } };
    }
    // "Once per person": the same person commenting again gets nothing new.
    const chavePessoa = regra.umaVez && (msg.usuario || msg.sender_id) ? `p:${String(msg.usuario || msg.sender_id).toLowerCase()}:${regra.id}` : null;
    if (chavePessoa && agora - (mc.vistos[chavePessoa] || 0) < UMA_VEZ_MS) {
      if (chaveComentario) mc.vistos[chaveComentario] = agora;
      return fim({ ativo: true, match: false, motivo: 'uma_vez', regra: { id: regra.id, nome: regra.nome } });
    }
    mc.vistos[chave] = agora;
    if (chavePessoa) mc.vistos[chavePessoa] = agora;
    for (const k of Object.keys(mc.vistos)) {
      if (agora - Math.abs(mc.vistos[k]) > (k.startsWith('p:') ? UMA_VEZ_MS : VISTO_MS)) delete mc.vistos[k];
    }
    const chaves = Object.keys(mc.vistos);
    if (chaves.length > MAX_VISTOS) chaves.sort((a, z) => Math.abs(mc.vistos[a]) - Math.abs(mc.vistos[z])).slice(0, chaves.length - MAX_VISTOS).forEach((k) => delete mc.vistos[k]);

    regra.disparos = (regra.disparos || 0) + 1;
    regra.ultimoDisparo = new Date(agora).toISOString();
    registrar({ regra: regra.nome });
    return fim({ ativo: true, match: true, regra: { id: regra.id, nome: regra.nome }, ...montarResposta(regra, canal, msg, deps, mc) });
  });
}

// Adds the result of the Graph API calls to the newest log line of that comment/message.
function anotarLog(msg, nota) {
  return store.withDb((db) => {
    const mc = getMC(db);
    const l = mc.log.find((x) => (msg.comment_id ? x.cid === msg.comment_id : x.usuario === msg.usuario && x.texto === msg.texto.slice(0, 200)));
    if (l) Object.assign(l, nota);
    db.manychat = mc;
  });
}

// The answer to a comment never left (rate limit, Meta down, missing permission):
// gives it back so the next check tries again. Up to MAX_TENTATIVAS, except with
// an expired token, which waits until the account is reconnected.
function devolverComentario(msg, regraId, contar) {
  return store.withDb((db) => {
    const mc = getMC(db);
    const k = 'c:' + msg.comment_id;
    const n = (mc.tentativas[k] || 0) + (contar ? 1 : 0);
    if (n >= MAX_TENTATIVAS) { delete mc.tentativas[k]; db.manychat = mc; return; }
    if (n) mc.tentativas[k] = n;
    const restantes = Object.keys(mc.tentativas);
    if (restantes.length > 500) delete mc.tentativas[restantes[0]];
    delete mc.vistos[k];
    delete mc.vistos[`p:${String(msg.usuario || msg.sender_id).toLowerCase()}:${regraId}`];
    const regra = mc.regras.find((r) => r.id === regraId);
    if (regra && regra.disparos > 0) regra.disparos--;
    db.manychat = mc;
  });
}

// Sends what processar() decided: Direct first, then the public "te mandei no Direct"
// (never promised in public when the Direct failed).
async function despachar(envio, r, msg) {
  const nota = {};
  let erro = null;
  let tipoErro = null;
  try {
    if (r.graph.enviarDm) {
      const { body } = r.graph.enviarDm;
      try {
        await envio.enviarMensagem(body);
      } catch (err) {
        // Buttons refused (code 100, invalid parameter): same message with the links in the text.
        if (!(r.dm.botoes.length && instagram.codigoErro(err) === 100)) throw err;
        const texto = [r.dm.texto, ...r.dm.botoes.map((b) => `${b.titulo}: ${b.url}`)].join('\n\n').slice(0, 1000);
        await envio.enviarMensagem({ recipient: body.recipient, message: { text: texto } });
      }
      nota.dm = 'enviado';
    }
  } catch (err) {
    erro = instagram.erroGraph(err);
    tipoErro = instagram.tipoErro(err);
    if (msg.comment_id && tipoErro !== 'definitivo') await devolverComentario(msg, r.regra.id, tipoErro === 'temporario');
  }
  if (!erro && r.graph.responderComentario && !msg.live) {
    try {
      await envio.responderComentario(msg.comment_id, r.graph.responderComentario.body.message);
      nota.comentario = 'respondido';
    } catch (err) {
      erro = instagram.erroGraph(err);
      tipoErro = instagram.tipoErro(err);
      // Only a public reply in this rule: nothing reached the person yet.
      if (!nota.dm && tipoErro !== 'definitivo') await devolverComentario(msg, r.regra.id, tipoErro === 'temporario');
    }
  }
  if (erro) nota.erro = erro;
  await anotarLog(msg, nota);
  return { ok: !erro, erro, tipoErro };
}

// ---------------------------------------------------------------- Instagram (direct mode)
// The site itself reads the comments of the latest posts through the Graph API and
// answers them (Direct first, then the public "te mandei no Direct"). Works without
// changing the Meta webhook or the n8n workflows; the Direct keywords still come via n8n.

const PRIVATE_REPLY_MS = 7 * 24 * 3600 * 1000; // Meta: private replies up to 7 days after the comment
const tokenAtual = (mc) => (mc.ig && mc.ig.token) || process.env.INSTAGRAM_ACCESS_TOKEN || '';
let varrendo = false;

const conectar = (token) => instagram.client(token).conta();

const contaEsperada = () => String(process.env.INSTAGRAM_USERNAME || 'festacrewolada').replace(/^@/, '').toLowerCase();

// Connected account + clients to read and to send. Throws when it is not the festa's.
async function abrirConexao() {
  const mc = getMC(store.load());
  const token = tokenAtual(mc);
  if (!token) throw new Error('Instagram não conectado.');
  let ig = mc.ig || {};
  // A connection saved for another account (e.g. a token that also manages other
  // Instagrams) is never used: it is dropped and the token must be generated again.
  const esperado = contaEsperada();
  if (ig.username && String(ig.username).toLowerCase() !== esperado) {
    const erro = `Conectado ao @${ig.username}, que não é o @${esperado}. Gere um token com acesso ao @${esperado} e conecte de novo.`;
    await store.withDb((db) => { const m = getMC(db); m.ig = { erro }; db.manychat = m; });
    throw new Error(erro);
  }
  if (!ig.id) {
    const conta = await conectar(token);
    ig = { ...ig, ...conta };
    await store.withDb((db) => { const m = getMC(db); m.ig = { ...(m.ig || {}), ...conta }; db.manychat = m; });
  }
  return { ig, leitura: instagram.client(token), envio: instagram.client(ig.tokenEnvio || token) };
}

// Rules point to posts by link, but webhooks only bring the media id: looks the link up.
const permalinks = new Map();
async function completarPermalink(msg) {
  if (!msg.media_id || msg.permalink) return msg;
  const precisa = getMC(store.load()).regras.some((r) => r.ativo && r.posts.some(shortcode));
  if (!precisa) return msg;
  if (!permalinks.has(msg.media_id)) {
    try {
      const { leitura } = await abrirConexao();
      if (permalinks.size > 500) permalinks.clear();
      permalinks.set(msg.media_id, (await leitura.midia(msg.media_id)).permalink || '');
    } catch (err) { return msg; }
  }
  return { ...msg, permalink: permalinks.get(msg.media_id) };
}

async function varrer(deps, { posts = 3, reavaliar = false } = {}) {
  if (varrendo) return { ok: false, erro: 'Já existe uma verificação em andamento.' };
  varrendo = true;
  const resumo = { ok: true, posts: 0, comentarios: 0, respondidos: 0, erros: [] };
  try {
    const mc = getMC(store.load());
    if (!tokenAtual(mc)) return { ok: false, erro: 'Instagram não conectado.' };
    if (!mc.ativo) return { ok: false, erro: 'Automação desligada.' };
    const { ig, leitura, envio } = await abrirConexao();
    const proprio = String(ig.username || '').toLowerCase();
    // The latest posts plus the older ones some active rule points to.
    const midias = await leitura.midias(ig.id, 50);
    const comRegra = mc.regras.filter((r) => r.ativo && r.posts.length && r.canais.includes('comentario'));
    const alvos = midias.filter((m, i) => i < posts || comRegra.some((r) => postConfere(r, { media_id: m.id, permalink: m.permalink })));
    let envios = 0;
    varredura: for (const m of alvos) {
      resumo.posts++;
      const comentarios = await leitura.comentarios(m.id);
      const vistos = getMC(store.load()).vistos;
      for (const c of comentarios.reverse()) { // oldest first
        const usuario = (c.from && c.from.username) || c.username || '';
        if (!usuario || usuario.toLowerCase() === proprio) continue;
        if (Date.now() - Date.parse(c.timestamp) > PRIVATE_REPLY_MS) continue;
        resumo.comentarios++;
        const antes = vistos['c:' + c.id];
        if (antes > 0 || (antes < 0 && !reavaliar)) continue;
        // Already answered by hand (or by another tool): mark and skip.
        const jaRespondido = ((c.replies && c.replies.data) || []).some((r) => String(r.username || '').toLowerCase() === proprio);
        if (jaRespondido) {
          await store.withDb((db) => { const mm = getMC(db); mm.vistos['c:' + c.id] = Date.now(); db.manychat = mm; });
          continue;
        }
        if (envios >= MAX_ENVIOS_VARREDURA) { resumo.pendentes = true; break varredura; }
        const msg = { texto: clean(c.text, 1000), usuario, nome: '', sender_id: (c.from && c.from.id) || '', comment_id: c.id, media_id: m.id, permalink: m.permalink || '' };
        const r = await processar('comentario', msg, deps, { reavaliar });
        if (!r.match) continue;
        envios++;
        const d = await despachar(envio, r, msg);
        if (d.ok) resumo.respondidos++;
        else resumo.erros.push(`@${usuario}: ${d.erro}`);
        // Rate limit, Meta down or missing permission: insisting now only makes it worse.
        if (d.tipoErro && d.tipoErro !== 'definitivo') break varredura;
      }
    }
    await store.withDb((db) => {
      const mm = getMC(db);
      mm.ig = { ...(mm.ig || {}), ultimaVarredura: new Date().toISOString(), erro: resumo.erros[0] || null };
      db.manychat = mm;
    });
    return resumo;
  } catch (err) {
    const erro = instagram.erroGraph(err);
    await store.withDb((db) => { const mm = getMC(db); mm.ig = { ...(mm.ig || {}), ultimaVarredura: new Date().toISOString(), erro }; db.manychat = mm; });
    return { ...resumo, ok: false, erro };
  } finally {
    varrendo = false;
  }
}

// ---------------------------------------------------------------- Meta webhook
// POST /api/webhooks/instagram. The app has a single callback URL, so whatever the
// rules do not answer goes on to n8n (the AI agent), as if Meta had called it.

const appId = (mc) => mc.webhook.appId || process.env.INSTAGRAM_APP_ID || '';
const segredoApp = (mc) => mc.webhook.appSecret || process.env.INSTAGRAM_APP_SECRET || '';

function assinaturaConfere(segredo, corpo, header) {
  if (!segredo || !corpo) return false;
  const esperado = Buffer.from('sha256=' + crypto.createHmac('sha256', segredo).update(corpo).digest('hex'));
  const recebido = Buffer.from(String(header || ''));
  return esperado.length === recebido.length && crypto.timingSafeEqual(esperado, recebido);
}

const anotarWebhook = (dados) => store.withDb((db) => { const mc = getMC(db); mc.webhook = { ...mc.webhook, ...dados }; db.manychat = mc; });

// Returns true when the comment is settled here (answered, or answered before).
async function tratarComentario(valor, live, conexao, deps) {
  const de = valor.from || {};
  // Replies inside a thread ("obrigada!") are conversation, not a new request.
  if (valor.parent_id) return false;
  const msg = await completarPermalink({
    texto: clean(valor.text, 1000),
    usuario: clean(de.username, 60),
    nome: '',
    sender_id: String(de.id || ''),
    comment_id: String(valor.comment_id || valor.id || ''),
    media_id: String((valor.media && valor.media.id) || ''),
    live,
  });
  if (!msg.comment_id || msg.sender_id === String(conexao.ig.id)) return false;
  const r = await processar('comentario', msg, deps);
  if (r.match) await despachar(conexao.envio, r, msg);
  return r.match || r.motivo === 'uma_vez';
}

async function tratarMensagem(ev, conexao, deps) {
  const m = ev.message;
  if (!m || m.is_echo || m.is_self || m.is_deleted || !ev.sender || !ev.sender.id) return false;
  const canal = m.reply_to && m.reply_to.story ? 'story' : 'dm';
  const msg = { texto: clean(m.text, 1000), usuario: '', nome: '', sender_id: String(ev.sender.id) };
  const mc = getMC(store.load());
  if (!mc.ativo || !encontrarRegra(mc.regras, canal, msg)) return false;
  // Meta may deliver the same message twice.
  if (m.mid) {
    const nova = await store.withDb((db) => {
      const mm = getMC(db);
      const k = 'm:' + crypto.createHash('sha1').update(m.mid).digest('hex').slice(0, 20);
      if (mm.vistos[k]) return false;
      mm.vistos[k] = Date.now();
      db.manychat = mm;
      return true;
    });
    if (!nova) return true;
  }
  const perfil = await conexao.envio.perfil(msg.sender_id).catch(() => ({}));
  msg.nome = clean(perfil.name, 80);
  msg.usuario = clean(perfil.username, 60);
  const r = await processar(canal, msg, deps);
  if (r.match) await despachar(conexao.envio, r, msg);
  return r.match;
}

async function receberWebhook(payload, corpo, assinatura, deps) {
  const mc = getMC(store.load());
  let conexao = null;
  let erro = null;
  if (mc.ativo) {
    try { conexao = await abrirConexao(); } catch (err) { erro = instagram.erroGraph(err); }
  }
  let tratados = 0;
  const resto = [];
  for (const entry of Array.isArray(payload.entry) ? payload.entry : []) {
    // The same Meta app may serve other Instagram accounts: never answer theirs.
    const nossa = conexao && [conexao.ig.id, conexao.ig.idApp].filter(Boolean).map(String).includes(String(entry.id));
    if (conexao && !nossa) erro = `Chegou um evento de outra conta do Instagram (ID ${clean(entry.id, 40)}); ele não foi respondido.`;
    const tentar = async (fn) => {
      if (!nossa) return false;
      try { return await fn(); } catch (err) { erro = instagram.erroGraph(err); console.error('[instagram] webhook:', erro); return false; }
    };
    const ehComentario = (campo) => campo === 'comments' || campo === 'live_comments';
    const sobra = { ...entry };
    let tinha = false;
    let sobrou = false;
    // Instagram Login brings field/value right on the entry; Facebook Login, inside changes[].
    if (entry.field) {
      tinha = true;
      if (ehComentario(entry.field) && await tentar(() => tratarComentario(entry.value || {}, entry.field === 'live_comments', conexao, deps))) tratados++;
      else sobrou = true;
    }
    for (const [lista, fn] of [
      ['changes', (c) => (ehComentario(c.field) ? tratarComentario(c.value || {}, c.field === 'live_comments', conexao, deps) : false)],
      ['messaging', (ev) => tratarMensagem(ev, conexao, deps)],
    ]) {
      if (!Array.isArray(entry[lista])) continue;
      sobra[lista] = [];
      for (const item of entry[lista]) {
        tinha = true;
        if (await tentar(() => fn(item))) tratados++;
        else { sobra[lista].push(item); sobrou = true; }
      }
    }
    if (sobrou || !tinha) resto.push(sobra);
  }
  const dados = { ultimoEventoEm: new Date().toISOString(), erro };
  if (resto.length && mc.webhook.encaminharUrl) {
    // Untouched events keep Meta's exact bytes and signature.
    const intacto = !tratados;
    try {
      await axios.post(mc.webhook.encaminharUrl, intacto ? corpo : JSON.stringify({ ...payload, entry: resto }), {
        headers: { 'Content-Type': 'application/json', ...(intacto && assinatura ? { 'X-Hub-Signature-256': assinatura } : {}) },
        timeout: 20000,
      });
      dados.erroEncaminhar = null;
    } catch (err) {
      dados.erroEncaminhar = err.response ? `o n8n respondeu ${err.response.status}` : err.message;
    }
  }
  await anotarWebhook(dados);
}

// Tokens from Instagram Login (IGAA...) last 60 days: renewed every week.
const RENOVAR_MS = 7 * 24 * 3600 * 1000;
async function renovarToken() {
  const { ig } = getMC(store.load());
  if (!ig.token || ig.token.startsWith('EAA')) return;
  const agora = Date.now();
  if (agora - Date.parse(ig.tokenEm || 0) < RENOVAR_MS || agora - Date.parse(ig.renovacaoEm || 0) < 24 * 3600 * 1000) return;
  let novo = null;
  try { novo = (await instagram.client(ig.token).renovar()).access_token; } catch (err) { console.error('[instagram] renovar token:', instagram.erroGraph(err)); }
  await store.withDb((db) => {
    const mc = getMC(db);
    if (mc.ig.token === ig.token) {
      const em = new Date(agora).toISOString();
      mc.ig = { ...mc.ig, renovacaoEm: em, ...(novo ? { token: novo, tokenEm: em } : {}) };
    }
    db.manychat = mc;
  });
}

// ---------------------------------------------------------------- routes

function lerRegra(body) {
  const lista = (v, max) => String(v || '').split(/[\n,]+/).map((s) => clean(s, max)).filter(Boolean);
  const canais = CANAIS.filter((c) => body['canal_' + c] === 'on');
  const botoes = [];
  for (let i = 0; i < MAX_BOTOES; i++) {
    const titulo = clean(body['botao_titulo_' + i], 20);
    const url = clean(body['botao_url_' + i], 500);
    if (titulo && url) botoes.push({ titulo, url });
  }
  return {
    nome: clean(body.nome, 80),
    ativo: body.ativo === 'on',
    canais: canais.length ? canais : ['comentario'],
    modo: ['contem', 'exata', 'qualquer'].includes(body.modo) ? body.modo : 'contem',
    modoDm: body.modoDm === 'contem' ? 'contem' : 'exata',
    umaVez: body.umaVez === 'on',
    palavras: lista(body.palavras, 60).slice(0, 40),
    posts: lista(body.posts, 200).slice(0, 30),
    respostasComentario: String(body.respostasComentario || '').split('\n').map((s) => clean(s, 300)).filter(Boolean).slice(0, 10),
    mensagem: clean(body.mensagem, 1000),
    botoes,
  };
}

function registerManychatRoutes(app, { requireAdminAuth, eventInfo, deps }) {
  const baseUrl = () => (process.env.BASE_URL || 'https://crewolada.com').replace(/\/$/, '');
  const urlRetorno = () => `${baseUrl()}/admin/instagram/retorno`; // registered in the Meta app
  const fullDeps = () => ({ ...deps, baseUrl: baseUrl() });
  const salvar = (fn) => store.withDb((db) => { const mc = getMC(db); fn(mc); db.manychat = mc; });

  // Old address (bookmarks, links in the README): same page, same query.
  app.get('/manychat', (req, res) => {
    const q = req.originalUrl.indexOf('?');
    res.redirect('/admin/instagram' + (q === -1 ? '' : req.originalUrl.slice(q)));
  });

  app.get('/admin/instagram', requireAdminAuth, async (req, res) => {
    // First visit: store the default rules (so their ids stay stable) and the verify token.
    const atual = store.load().manychat;
    if (!atual || !atual.webhook || !atual.webhook.verifyToken) {
      await salvar((mc) => { if (!mc.webhook.verifyToken) mc.webhook.verifyToken = crypto.randomBytes(18).toString('hex'); });
    }
    const db = store.load();
    const mc = getMC(db);
    res.render('admin_manychat', {
      eventInfo, mc, canais: CANAIS, canalLabel: CANAL_LABEL, maxBotoes: MAX_BOTOES,
      vars: variaveis(fullDeps(), { nome: 'Maria' }),
      endpoint: `${baseUrl()}/api/n8n/manychat`,
      secretConfigurado: Boolean(process.env.N8N_CALLBACK_SECRET),
      msg: req.query.msg || null,
      erro: clean(req.query.erro, 300),
      editar: req.query.editar || null,
      login: {
        pronto: Boolean(appId(mc) && segredoApp(mc)),
        appId: appId(mc),
        temSegredo: Boolean(segredoApp(mc)),
        retorno: urlRetorno(),
        conta: contaEsperada(),
      },
      webhook: {
        url: `${baseUrl()}/api/webhooks/instagram`,
        verifyToken: mc.webhook.verifyToken,
        temSegredo: Boolean(segredoApp(mc)),
        encaminharUrl: mc.webhook.encaminharUrl || '',
        ligadoEm: mc.webhook.ligadoEm || null,
        ultimoEventoEm: mc.webhook.ultimoEventoEm || null,
        erro: mc.webhook.erro || null,
        erroEncaminhar: mc.webhook.erroEncaminhar || null,
      },
      ig: {
        conectado: Boolean(tokenAtual(mc)),
        viaEnv: !mc.ig.token && Boolean(process.env.INSTAGRAM_ACCESS_TOKEN),
        username: mc.ig.username || '',
        verificarAuto: mc.ig.verificarAuto !== false,
        ultimaVarredura: mc.ig.ultimaVarredura || null,
        erro: mc.ig.erro || null,
        resumo: mc.ig.ultimoResumo || null,
        intervaloMin: Math.round(Math.max(60, Number(process.env.INSTAGRAM_POLL_SECONDS) || 120) / 60),
      },
    });
  });

  app.post('/manychat/geral', requireAdminAuth, async (req, res) => {
    await salvar((mc) => { mc.ativo = req.body.ativo === 'on'; mc.responderComentario = req.body.responderComentario === 'on'; });
    res.redirect('/admin/instagram?msg=salvo');
  });

  app.post('/manychat/regras', requireAdminAuth, async (req, res) => {
    const dados = lerRegra(req.body);
    // The Direct message is optional only in rules that just reply in public.
    const semResposta = !dados.mensagem && (!dados.respostasComentario.length || dados.canais.some((c) => c !== 'comentario'));
    const precisaPalavra = dados.modo !== 'qualquer' || dados.canais.includes('dm');
    if (!dados.nome || semResposta || (precisaPalavra && !dados.palavras.length)) {
      return res.redirect('/admin/instagram?msg=regra_incompleta#regras');
    }
    const id = clean(req.body.id, 40);
    let erro = null;
    await salvar((mc) => {
      const i = mc.regras.findIndex((r) => r.id === id);
      if (id && i !== -1) mc.regras[i] = { ...mc.regras[i], ...dados, atualizadoEm: new Date().toISOString() };
      else if (mc.regras.length >= MAX_REGRAS) erro = 'limite';
      else mc.regras.push(novaRegra(dados));
    });
    res.redirect(erro ? '/admin/instagram?msg=limite#regras' : '/admin/instagram?msg=salvo#regras');
  });

  app.post('/manychat/regras/:id/:acao', requireAdminAuth, async (req, res) => {
    const { id, acao } = req.params;
    await salvar((mc) => {
      const i = mc.regras.findIndex((r) => r.id === id);
      if (i === -1) return;
      if (acao === 'excluir') mc.regras.splice(i, 1);
      else if (acao === 'alternar') mc.regras[i].ativo = !mc.regras[i].ativo;
      else if (acao === 'subir' && i > 0) [mc.regras[i - 1], mc.regras[i]] = [mc.regras[i], mc.regras[i - 1]];
      else if (acao === 'descer' && i < mc.regras.length - 1) [mc.regras[i + 1], mc.regras[i]] = [mc.regras[i], mc.regras[i + 1]];
      else if (acao === 'zerar') { mc.regras[i].disparos = 0; mc.regras[i].ultimoDisparo = null; }
    });
    res.redirect('/admin/instagram?msg=salvo#regras');
  });

  app.post('/manychat/restaurar-padrao', requireAdminAuth, async (req, res) => {
    await salvar((mc) => {
      const existentes = new Set(mc.regras.map((r) => r.nome));
      REGRAS_PADRAO.filter((r) => !existentes.has(r.nome)).forEach((r) => mc.regras.push(novaRegra(r)));
    });
    res.redirect('/admin/instagram?msg=salvo#regras');
  });

  app.post('/manychat/log/limpar', requireAdminAuth, async (req, res) => {
    await salvar((mc) => { mc.log = []; });
    res.redirect('/admin/instagram?msg=salvo#log');
  });

  app.post('/manychat/testar', requireAdminAuth, (req, res) => {
    const canal = CANAIS.includes(req.body.canal) ? req.body.canal : 'comentario';
    const ref = clean(req.body.media_id, 300);
    const extras = shortcode(ref) ? { permalink: ref } : { media_id: ref };
    res.json(simular(store.load(), fullDeps(), canal, clean(req.body.texto, 500), extras));
  });

  // ---- Instagram connection (direct mode)
  const guardarResumo = (resumo) => store.withDb((db) => {
    const mc = getMC(db);
    mc.ig = { ...mc.ig, ultimoResumo: { em: new Date().toISOString(), ...resumo, erros: (resumo.erros || []).slice(0, 10) } };
    db.manychat = mc;
  });

  // Throws, keeping the current connection, when the account is not the festa's.
  async function guardarConexao(token) {
    const conta = await conectar(token);
    await store.withDb((db) => {
      const mc = getMC(db);
      mc.ig = { token, tokenEm: new Date().toISOString(), ...conta, verificarAuto: true, erro: null };
      db.manychat = mc;
    });
    // Meta already confirmed our address as the app's webhook: turns the events on too.
    if (getMC(store.load()).webhook.verificadoEm) {
      try {
        const { envio } = await abrirConexao();
        await envio.assinarWebhook();
        await anotarWebhook({ ligadoEm: new Date().toISOString(), erro: null });
      } catch (err) {
        await anotarWebhook({ erro: 'Conectado, mas o recebimento na hora não ligou: ' + instagram.erroGraph(err) });
      }
    }
    // Answers the comments already on the latest post, without holding the page.
    varrer(fullDeps(), { posts: 1, reavaliar: true }).then(guardarResumo).catch((err) => console.error('[instagram] varredura:', err.message));
  }

  app.post('/manychat/instagram/conectar', requireAdminAuth, async (req, res) => {
    const token = clean(req.body.token, 1000).replace(/\s+/g, '');
    if (!token) return res.redirect('/admin/instagram?msg=token_vazio#instagram');
    try {
      await guardarConexao(token);
    } catch (err) {
      return res.redirect('/admin/instagram?msg=token_invalido&erro=' + encodeURIComponent(instagram.erroGraph(err)) + '#instagram');
    }
    res.redirect('/admin/instagram?msg=conectado#instagram');
  });

  // ---- "Conectar Instagram" button: click, allow, done.
  app.post('/admin/instagram/app', requireAdminAuth, async (req, res) => {
    const id = clean(req.body.appId, 40).replace(/\D/g, '');
    const segredo = clean(req.body.appSecret, 200);
    if (!id || (!segredo && !segredoApp(getMC(store.load())))) return res.redirect('/admin/instagram?msg=app_incompleto#instagram');
    await salvar((mc) => { mc.webhook = { ...mc.webhook, appId: id, ...(segredo ? { appSecret: segredo } : {}) }; });
    res.redirect('/admin/instagram?msg=app_salvo#instagram');
  });

  const COOKIE_STATE = 'ig_state';
  app.post('/admin/instagram/entrar', requireAdminAuth, (req, res) => {
    const mc = getMC(store.load());
    if (!appId(mc) || !segredoApp(mc)) return res.redirect('/admin/instagram?msg=app_incompleto#instagram');
    const state = crypto.randomBytes(18).toString('hex');
    res.cookie(COOKIE_STATE, state, { httpOnly: true, sameSite: 'lax', maxAge: 15 * 60 * 1000, path: '/admin/instagram' });
    res.redirect(instagram.urlLogin({ appId: appId(mc), redirectUri: urlRetorno(), state, trocarConta: req.body.trocar === '1' }));
  });

  app.get('/admin/instagram/retorno', requireAdminAuth, async (req, res) => {
    const falhou = (texto) => res.redirect('/admin/instagram?msg=login_erro&erro=' + encodeURIComponent(texto) + '#instagram');
    const state = req.cookies[COOKIE_STATE];
    res.clearCookie(COOKIE_STATE, { path: '/admin/instagram' });
    // The answer must belong to the click made in this browser.
    if (!state || req.query.state !== state) return falhou(`O pedido expirou ou foi aberto em outro endereço. Entre no painel por ${baseUrl()} e clique em Conectar de novo.`);
    if (req.query.error) {
      return falhou(req.query.error === 'access_denied' ? 'A permissão não foi concedida no Instagram.' : clean(req.query.error_description || req.query.error, 200));
    }
    if (!req.query.code) return falhou('O Instagram não devolveu a autorização. Tente de novo.');
    try {
      const mc = getMC(store.load());
      const token = await instagram.trocarCodigo({ appId: appId(mc), appSecret: segredoApp(mc), redirectUri: urlRetorno(), code: clean(req.query.code, 1000) });
      await guardarConexao(token);
    } catch (err) {
      return falhou(instagram.erroGraph(err));
    }
    res.redirect('/admin/instagram?msg=conectado#instagram');
  });

  app.post('/manychat/instagram/desconectar', requireAdminAuth, async (req, res) => {
    await salvar((mc) => { mc.ig = {}; });
    res.redirect('/admin/instagram?msg=salvo#instagram');
  });

  app.post('/manychat/instagram/auto', requireAdminAuth, async (req, res) => {
    await salvar((mc) => { mc.ig = { ...mc.ig, verificarAuto: req.body.verificarAuto === 'on' }; });
    res.redirect('/admin/instagram?msg=salvo#instagram');
  });

  app.post('/manychat/instagram/varrer', requireAdminAuth, async (req, res) => {
    const posts = req.body.escopo === 'recentes' ? 5 : 1;
    await guardarResumo(await varrer(fullDeps(), { posts, reavaliar: true }));
    res.redirect('/admin/instagram?msg=varrido#instagram');
  });

  // Latest posts for the picker in the rule form.
  app.get('/admin/instagram/posts', requireAdminAuth, async (req, res) => {
    try {
      const { ig, leitura } = await abrirConexao();
      const posts = await leitura.midias(ig.id, 24);
      res.json({ posts: posts.map((p) => ({ link: p.permalink, legenda: clean(p.caption, 80), imagem: p.thumbnail_url || p.media_url || '', em: p.timestamp })) });
    } catch (err) {
      res.status(502).json({ error: instagram.erroGraph(err) });
    }
  });

  // ---- Meta webhook (instant answers, Direct and stories)
  app.post('/admin/instagram/webhook', requireAdminAuth, async (req, res) => {
    const segredo = clean(req.body.appSecret, 200);
    const url = clean(req.body.encaminharUrl, 500);
    if (url && !/^https?:\/\/\S+$/.test(url)) return res.redirect('/admin/instagram?msg=url_invalida#webhook');
    // Forwarding to ourselves would loop forever.
    if (url.includes('/api/webhooks/instagram')) return res.redirect('/admin/instagram?msg=url_invalida#webhook');
    await salvar((mc) => {
      mc.webhook = { ...mc.webhook, encaminharUrl: url, erroEncaminhar: null, ...(segredo ? { appSecret: segredo } : {}) };
    });
    res.redirect('/admin/instagram?msg=salvo#webhook');
  });

  app.post('/admin/instagram/webhook/assinar', requireAdminAuth, async (req, res) => {
    try {
      const { envio } = await abrirConexao();
      await envio.assinarWebhook();
      await anotarWebhook({ ligadoEm: new Date().toISOString(), erro: null });
      res.redirect('/admin/instagram?msg=webhook_ligado#webhook');
    } catch (err) {
      res.redirect('/admin/instagram?msg=webhook_erro&erro=' + encodeURIComponent(instagram.erroGraph(err)) + '#webhook');
    }
  });

  app.get('/api/webhooks/instagram', (req, res) => {
    const { verifyToken } = getMC(store.load()).webhook;
    if (req.query['hub.mode'] === 'subscribe' && verifyToken && req.query['hub.verify_token'] === verifyToken) {
      anotarWebhook({ verificadoEm: new Date().toISOString() }).catch((err) => console.error('[instagram] webhook:', err.message));
      return res.type('text/plain').send(String(req.query['hub.challenge'] || ''));
    }
    res.sendStatus(403);
  });

  app.post('/api/webhooks/instagram', (req, res) => {
    const assinatura = req.headers['x-hub-signature-256'];
    if (!assinaturaConfere(segredoApp(getMC(store.load())), req.rawBody, assinatura)) return res.sendStatus(403);
    res.sendStatus(200); // Meta expects a fast answer; the work goes on after it
    receberWebhook(req.body || {}, req.rawBody, assinatura, fullDeps())
      .catch((err) => console.error('[instagram] webhook:', err.message));
  });

  // New comments are checked every INSTAGRAM_POLL_SECONDS (default 2 min).
  const intervalo = Math.max(60, Number(process.env.INSTAGRAM_POLL_SECONDS) || 120) * 1000;
  const timer = setInterval(() => {
    renovarToken().catch((err) => console.error('[instagram] renovar token:', err.message));
    const mc = getMC(store.load());
    if (!mc.ativo || !tokenAtual(mc) || mc.ig.verificarAuto === false) return;
    varrer(fullDeps(), { posts: 3 }).catch((err) => console.error('[manychat] varredura:', err.message));
  }, intervalo);
  if (timer.unref) timer.unref();

  // Called by n8n for every comment / Direct / story reply on @festacrewolada.
  // Body: { tipo: comentario|dm|story, texto, usuario, nome, sender_id, comment_id, media_id, permalink }
  app.post('/api/n8n/manychat', async (req, res) => {
    const secret = process.env.N8N_CALLBACK_SECRET;
    if (secret && req.headers['x-callback-secret'] !== secret) return res.status(401).json({ error: 'unauthorized' });
    res.set('Cache-Control', 'no-store');
    const b = req.body || {};
    const canal = CANAIS.includes(b.tipo) ? b.tipo : null;
    if (!canal) return res.status(400).json({ error: 'tipo deve ser comentario, dm ou story' });
    const msg = {
      texto: clean(b.texto, 1000),
      usuario: clean(b.usuario, 60).replace(/^@/, ''),
      nome: clean(b.nome, 80),
      sender_id: clean(b.sender_id, 60),
      comment_id: clean(b.comment_id, 60),
      media_id: clean(b.media_id, 60),
      permalink: clean(b.permalink, 300),
    };
    const resultado = await processar(canal, await completarPermalink(msg), fullDeps());
    res.json(resultado);
  });

  // Rules as JSON (debug / other automations).
  app.get('/api/n8n/manychat/regras', (req, res) => {
    const secret = process.env.N8N_CALLBACK_SECRET;
    if (secret && req.headers['x-callback-secret'] !== secret) return res.status(401).json({ error: 'unauthorized' });
    const mc = getMC(store.load());
    res.json({ ativo: mc.ativo, regras: mc.regras.map(({ disparos, ultimoDisparo, ...r }) => r) });
  });
}

module.exports = { registerManychatRoutes, simular, encontrarRegra, norm, REGRAS_PADRAO, varrer, processar, receberWebhook, renovarToken };
