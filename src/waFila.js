const crypto = require('crypto');
const axios = require('axios');
const store = require('./store');
const { sendReminder, normalizePhone } = require('./n8n');
const { renderTemplate } = require('./templates');

// ---------------------------------------------------------------------------
// Fila protegida de WhatsApp: lembretes e campanhas de /admin/mensagens.
//
// What gets a WhatsApp number banned is a burst of identical messages to many
// people at a machine pace. So every mass send goes through this queue:
//   - one message at a time, after a random wait between `intervaloMinSeg` and
//     `intervaloMaxSeg` (default 1 to 4 min, editable), now and then longer, so
//     the rhythm is never mechanical;
//   - only inside the daily window (default 9h-21h Brasilia) and up to
//     `limiteDiario` messages a day; what doesn't fit waits for the next window;
//   - several different versions of each message: written by the admin with
//     "|||", or generated (AI through n8n, or local rewording as a fallback),
//     and never the same version twice in a row;
//   - never twice to the same number in the same send, never to who opted out
//     (SAIR, list in /admin/automacoes).
// The WhatsApp goes out through the mass-send chip on Evolution (src/automacoes.js,
// `envioEmMassa`), never through the official number: that gate also keeps at
// least 1 min between any two bulk messages, holds everything while the chip is
// disconnected and pauses after repeated failures. The e-mail of each item goes
// through the n8n reminder webhook; people without WhatsApp get it at once.
// ---------------------------------------------------------------------------

const TZ = 'America/Sao_Paulo';
const TICK_MS = 15000;
const MAX_ITENS = 4000;

const DEFAULTS = {
  intervaloMinSeg: 60,
  intervaloMaxSeg: 240,
  janelaInicio: 9,
  janelaFim: 21,
  limiteDiario: 150,
  versoes: 5,
  iaAtiva: true,
  linkOficial: true,
  pausado: false,
};

const int = (v, min, max, d) => {
  const n = parseInt(v, 10);
  return Number.isInteger(n) ? Math.min(max, Math.max(min, n)) : d;
};

// Random wait between min and max (seconds). intervaloSeg is the average, used
// for the panel's estimates.
function intervalo(minRaw, maxRaw, d) {
  const min = int(minRaw, 60, 3600, d.intervaloMinSeg);
  const max = Math.max(min, int(maxRaw, 60, 7200, d.intervaloMaxSeg));
  return { intervaloMinSeg: min, intervaloMaxSeg: max, intervaloSeg: Math.round((min + max) / 2) };
}

function getConfig(db) {
  const c = (db.waEnvio && db.waEnvio.config) || {};
  return {
    ...intervalo(c.intervaloMinSeg, c.intervaloMaxSeg, DEFAULTS),
    janelaInicio: int(c.janelaInicio, 0, 23, DEFAULTS.janelaInicio),
    janelaFim: int(c.janelaFim, 0, 24, DEFAULTS.janelaFim) % 24,
    limiteDiario: int(c.limiteDiario, 1, 2000, DEFAULTS.limiteDiario),
    versoes: int(c.versoes, 1, 10, DEFAULTS.versoes),
    iaAtiva: c.iaAtiva !== false,
    linkOficial: c.linkOficial !== false,
    pausado: c.pausado === true,
  };
}

function parseConfig(body, atual) {
  return {
    ...intervalo(body.intervaloMinSeg, body.intervaloMaxSeg, atual),
    janelaInicio: int(body.janelaInicio, 0, 23, atual.janelaInicio),
    janelaFim: int(body.janelaFim, 0, 24, atual.janelaFim) % 24,
    limiteDiario: int(body.limiteDiario, 1, 2000, atual.limiteDiario),
    versoes: int(body.versoes, 1, 10, atual.versoes),
    iaAtiva: body.iaAtiva === 'on',
    linkOficial: body.linkOficial === 'on',
    pausado: atual.pausado,
  };
}

function getFila(db) {
  const f = db.waEnvio || {};
  return {
    config: f.config || {},
    itens: Array.isArray(f.itens) ? f.itens : [],
    lotes: Array.isArray(f.lotes) ? f.lotes : [],
    enviosDia: f.enviosDia && typeof f.enviosDia === 'object' ? f.enviosDia : {},
    proximoEnvioEm: f.proximoEnvioEm || null,
  };
}

const diaBrasilia = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d);
const horaBrasilia = (d = new Date()) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hour12: false }).format(d)) % 24;

function dentroDaJanela(cfg, d = new Date()) {
  const h = horaBrasilia(d);
  if (cfg.janelaInicio === cfg.janelaFim) return true;
  if (cfg.janelaInicio < cfg.janelaFim) return h >= cfg.janelaInicio && h < cfg.janelaFim;
  return h >= cfg.janelaInicio || h < cfg.janelaFim;
}

// ---------------------------------------------------------------------------
// Versoes da mensagem
// ---------------------------------------------------------------------------

const splitVersoes = (t) => String(t || '').split('|||').map((s) => s.trim()).filter(Boolean);

const SAUDACOES = ['Oi {{nome}}!', 'Olá, {{nome}}!', 'E aí, {{nome}}!', 'Oii {{nome}}, tudo bem?', '{{nome}}, tudo certo?', 'Fala, {{nome}}!'];
const FECHOS = ['', ' 🖤', ' 🎉', ' 🔥', ' ✨', ' 🙌'];
const TROCAS = [
  [/\bnão esqueça\b/gi, 'lembre'], [/\bnao esqueca\b/gi, 'lembre'],
  [/\bnos vemos\b/gi, 'te esperamos'], [/\bgaranta\b/gi, 'garante'],
  [/\bfaltam s[oó]\b/gi, 'faltam apenas'], [/\bamanh[aã] [eé] o grande dia\b/gi, 'amanhã é o dia'],
  [/\bhoje [eé] o dia\b/gi, 'chegou o dia'], [/\bpode vir chegando\b/gi, 'já pode vir'],
];
// No \b here: JS word boundaries are ASCII-only, so "Olá" never matched and a
// second greeting was stacked in front of the admin's own ("Oi Ana! Olá Ana, ...").
const SAUDACAO_RE = /^\s*(oi+|ol[aá]|e a[ií]|fala|hey|opa)(?=[\s,!.?]|$)[^!?.,\n]{0,30}[!?.,]?\s*/i;

// Local rewording used when the AI is off or unavailable: swaps the greeting,
// a few common phrases and the closing emoji, so versions still differ.
function versoesLocais(texto, n) {
  const base = String(texto || '').trim();
  if (!base) return [];
  const corpo = base.replace(SAUDACAO_RE, '');
  const temSaudacao = corpo !== base;
  const out = new Set([base]);
  for (let i = 0; out.size < n && i < n * 6; i++) {
    let t = corpo;
    TROCAS.forEach(([re, sub]) => {
      if ((i + sub.length) % 2 === 0) t = t.replace(re, (m) => (m[0] === m[0].toUpperCase() ? sub.charAt(0).toUpperCase() + sub.slice(1) : sub));
    });
    t = t.replace(/[\s🖤🎉🔥✨🙌]+$/u, '') + FECHOS[i % FECHOS.length];
    if (temSaudacao) t = `${SAUDACOES[i % SAUDACOES.length]} ${t.charAt(0).toUpperCase()}${t.slice(1)}`;
    out.add(t.trim());
  }
  return [...out].slice(0, n);
}

// AI versions through the n8n webhook "crewolada-variacoes" (same Gemini credential
// as the rest of the project). Expects { variacoes: [..] }; placeholders like
// {{nome}} must survive, otherwise that version is dropped.
async function versoesIa(texto, n) {
  const url = process.env.N8N_VARIACOES_WEBHOOK_URL || 'https://n8n-n8n.wmbyj1.easypanel.host/webhook/crewolada-variacoes';
  const { data } = await axios.post(url, { mensagem: texto, quantidade: n }, { timeout: 30000 });
  const lista = Array.isArray(data) ? data : (data && (data.variacoes || data.versoes)) || [];
  const vars = (String(texto).match(/{{\s*\w+\s*}}/g) || []).map((v) => v.replace(/\s/g, ''));
  return lista
    .map((v) => String(v || '').trim())
    .filter((v) => v.length > 5 && vars.every((p) => v.replace(/\s/g, '').includes(p)));
}

// The versions for one send: the admin's own (|||) first, completed up to
// `versoes` by the AI, or by local rewording if the AI fails.
async function gerarVersoes(template, cfg) {
  const proprias = splitVersoes(duplasChaves(template));
  if (!proprias.length) return [];
  if (proprias.length >= cfg.versoes) return proprias;
  let extras = [];
  if (cfg.iaAtiva) {
    try {
      extras = await versoesIa(proprias[0], cfg.versoes - proprias.length);
    } catch (err) {
      console.error('[waFila] variacoes por IA indisponiveis, usando reescrita local:', err.message);
    }
  }
  if (proprias.length + extras.length < cfg.versoes) {
    extras = extras.concat(versoesLocais(proprias[0], cfg.versoes + 1).slice(1));
  }
  // A rewording that lost a placeholder ({{nome}}, {{link}}...) is dropped: the
  // local one can eat a short line whole along with the greeting.
  const vars = (String(proprias[0]).match(/{{\s*\w+\s*}}/g) || []).map((v) => v.replace(/\s/g, ''));
  extras = extras.filter((v) => vars.every((p) => v.replace(/\s/g, '').includes(p)));
  return [...new Set([...proprias, ...extras])].slice(0, Math.max(cfg.versoes, proprias.length));
}

// ---------------------------------------------------------------------------
// Fila
// ---------------------------------------------------------------------------

let nextWakeAt = 0;
let running = false;
let motivoEspera = '';
let ultimaVerificacao = 0;
const horaMinBrasilia = (ms) => new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(new Date(ms));
const wake = () => { nextWakeAt = 0; };

function optoutSet(db) {
  return new Set(((db.automacoes && db.automacoes.optout) || []).map(String));
}

// destinatarios: [{ nome, whatsapp, email, vars? }]. Returns { fila, emailSo, ignorados }.
// "{nome}" (one brace, easy to type) works the same as "{{nome}}".
const duplasChaves = (t) => String(t || '').replace(/(^|[^{]){\s*(\w+)\s*}(?!})/g, '$1{{$2}}');
// "ISAAC ESTEVAM DA SILVA" -> "Isaac": a message reads as personal only with the first name.
function primeiroNome(nome) {
  const p = String(nome || '').trim().split(/\s+/)[0] || '';
  return p ? p.charAt(0).toUpperCase() + p.slice(1).toLowerCase() : '';
}

// imediato: a send the admin started by hand. Its items go before what is already
// waiting and the first one goes out in seconds (no start-of-day delay).
async function enfileirar({ origem, titulo, template, destinatarios, varsBase = {}, imediato = false }) {
  const cfg = getConfig(store.load());
  const versoes = await gerarVersoes(template, cfg);
  if (!versoes.length) return { fila: 0, emailSo: 0, ignorados: 0, loteId: null };
  const loteId = crypto.randomUUID();
  const ordem = versoes.map((_, i) => i).sort(() => Math.random() - 0.5);
  let k = 0;
  const render = (d) => renderTemplate(
    duplasChaves(versoes[ordem[k++ % ordem.length]]),
    { ...varsBase, ...(d.vars || {}), nome: primeiroNome(d.nome), nomeCompleto: d.nome || '' },
  ).replace(/\s+([!?,.])/g, '$1').replace(/,([!?.])/g, '$1');

  const emailSo = [];
  const result = await store.withDb((db) => {
    db.waEnvio = getFila(db);
    const optout = optoutSet(db);
    const vistos = new Set();
    let fila = 0;
    let ignorados = 0;
    const agora = new Date().toISOString();
    require('./automacoes').embaralhar(destinatarios).forEach((d) => {
      const digits = String(d.whatsapp || '').replace(/\D/g, '');
      if (digits.length < 10) {
        if (d.email) emailSo.push({ ...d, mensagem: render(d) });
        return;
      }
      const numero = normalizePhone(digits);
      if (vistos.has(numero)) return;
      vistos.add(numero);
      if (optout.has(numero)) { ignorados += 1; return; }
      db.waEnvio.itens.push({
        id: crypto.randomUUID(), loteId, nome: d.nome || '', whatsapp: numero, email: d.email || '',
        mensagem: render(d), status: 'pendente', criadoEm: agora, ...(imediato ? { prioridade: true } : {}),
      });
      fila += 1;
    });
    db.waEnvio.lotes.unshift({ id: loteId, origem, titulo, total: fila, versoes, criadoEm: agora });
    if (imediato && fila) db.waEnvio.proximoEnvioEm = null;
    db.waEnvio.lotes = db.waEnvio.lotes.slice(0, 50);
    // Old finished items go first when the list gets long.
    if (db.waEnvio.itens.length > MAX_ITENS) {
      const pend = db.waEnvio.itens.filter((i) => i.status === 'pendente');
      const feitos = db.waEnvio.itens.filter((i) => i.status !== 'pendente').slice(-Math.max(0, MAX_ITENS - pend.length));
      db.waEnvio.itens = [...feitos, ...pend];
    }
    return { fila, ignorados };
  });

  // No WhatsApp on file: the e-mail can go right away (it is not what gets numbers banned).
  for (const d of emailSo) {
    try {
      await sendReminder({ nome: d.nome, whatsapp: '', email: d.email, mensagem: d.mensagem });
    } catch (err) {
      console.error(`[waFila] falha no e-mail para ${d.email}:`, err.message);
    }
  }
  if (imediato && result.fila) await require('./automacoes').liberarMassa();
  wake();
  return { ...result, emailSo: emailSo.length, loteId };
}

// Cancels what is still waiting in one send, leaving the rest of the queue alone.
// For a survey send, whoever had not got it yet is unmarked, so a new survey
// send can reach them again (src/pesquisa.js keeps that list).
async function cancelarLote(loteId) {
  let cancelados = 0;
  await store.withDb((db) => {
    db.waEnvio = getFila(db);
    const lote = db.waEnvio.lotes.find((l) => l.id === loteId);
    const tirar = new Set();
    db.waEnvio.itens.forEach((i) => {
      if (i.loteId !== loteId || i.status !== 'pendente') return;
      i.status = 'cancelado';
      cancelados += 1;
      const d = String(i.whatsapp || '').replace(/\D/g, '');
      if (d) tirar.add(`f:${d.length > 11 && d.startsWith('55') ? d.slice(2) : d}`);
      if (i.email) tirar.add(`e:${String(i.email).trim().toLowerCase()}`);
    });
    if (lote && lote.origem === 'pesquisa' && db.pesquisaEnvio && Array.isArray(db.pesquisaEnvio.enviados)) {
      db.pesquisaEnvio.enviados = db.pesquisaEnvio.enviados.filter((k) => !tirar.has(k));
    }
  });
  wake();
  return cancelados;
}

// Uneven on purpose: any value between min and max, and about 1 in 8 times a
// longer break (up to twice the max), like a person who stopped for a moment.
function proximaEspera(cfg) {
  const min = cfg.intervaloMinSeg * 1000;
  const max = cfg.intervaloMaxSeg * 1000;
  if (Math.random() < 0.125) return Math.round(max + Math.random() * max);
  return Math.round(min + Math.random() * (max - min));
}

async function tick() {
  if (running || Date.now() < nextWakeAt) return;
  running = true;
  try {
    const db = store.load();
    const cfg = getConfig(db);
    const f = getFila(db);
    // Sends started by hand (e.g. the survey) jump ahead of what was already waiting.
    const item = f.itens.find((i) => i.status === 'pendente' && i.prioridade) || f.itens.find((i) => i.status === 'pendente');
    const agora = Date.now();
    ultimaVerificacao = agora;
    // Every reason to hold the queue is shown in the panel, so a stopped queue always says why.
    if (!item) { motivoEspera = ''; nextWakeAt = agora + 10 * 60000; return; }
    if (cfg.pausado) { motivoEspera = 'fila pausada no painel (clique em "Retomar envios")'; nextWakeAt = agora + 60000; return; }
    const quando = Date.parse(f.proximoEnvioEm || 0) || 0;
    if (quando > agora) { motivoEspera = `intervalo entre mensagens (próxima às ${horaMinBrasilia(quando)})`; nextWakeAt = quando; return; }
    if (!dentroDaJanela(cfg)) { motivoEspera = `fora do horário de envio (das ${cfg.janelaInicio}h às ${cfg.janelaFim}h)`; nextWakeAt = agora + 5 * 60000; return; }
    const hoje = diaBrasilia();
    const limiteHoje = require('./automacoes').limiteDoDia(cfg.limiteDiario, hoje);
    if ((f.enviosDia[hoje] || 0) >= limiteHoje) { motivoEspera = `limite do dia atingido (${limiteHoje} mensagens); continua amanhã`; nextWakeAt = agora + 30 * 60000; return; }

    let status = 'enviado';
    let erro = '';
    if (optoutSet(db).has(item.whatsapp)) {
      status = 'ignorado';
    } else {
      const automacoes = require('./automacoes');
      const texto = item.mensagem + (cfg.linkOficial ? automacoes.rodapeOficialTexto() : '');
      const r = await automacoes.envioEmMassa(item.whatsapp, texto);
      if (r.aguardar) {
        // Chip offline, paused or too soon after another bulk message: the item
        // stays in the queue untouched (not marked as failed).
        motivoEspera = r.motivo;
        nextWakeAt = Date.now() + r.aguardar;
        return;
      }
      motivoEspera = '';
      if (!r.ok) { status = 'falha'; erro = r.erro; }
      // The e-mail goes once, whether or not the WhatsApp got through.
      if (item.email && !item.emailEnviado) {
        sendReminder({ nome: item.nome, whatsapp: '', email: item.email, mensagem: item.mensagem })
          .catch((err) => console.error(`[waFila] falha no e-mail para ${item.email}:`, err.message));
      }
    }
    const espera = status === 'ignorado' ? 1000 : proximaEspera(cfg);
    await store.withDb((d) => {
      d.waEnvio = getFila(d);
      const x = d.waEnvio.itens.find((i) => i.id === item.id);
      if (x) { x.status = status; x.enviadoEm = new Date().toISOString(); if (erro) x.erro = erro; if (x.email && status !== 'ignorado') x.emailEnviado = true; }
      if (status === 'enviado') d.waEnvio.enviosDia[hoje] = (d.waEnvio.enviosDia[hoje] || 0) + 1;
      const corte = diaBrasilia(new Date(Date.now() - 7 * 86400000));
      Object.keys(d.waEnvio.enviosDia).forEach((k) => { if (k < corte) delete d.waEnvio.enviosDia[k]; });
      d.waEnvio.proximoEnvioEm = new Date(Date.now() + espera).toISOString();
    });
    nextWakeAt = Date.now() + espera;
  } catch (err) {
    motivoEspera = `erro no envio: ${String(err.message || err).slice(0, 160)}`;
    console.error('[waFila] erro no envio:', err.message);
    nextWakeAt = Date.now() + 60000;
  } finally {
    running = false;
  }
}

function startWaFilaScheduler() {
  setInterval(() => { tick(); }, TICK_MS).unref();
  setTimeout(() => { tick(); }, 5000).unref();
}

// Status for the panel: counts, today's sends and when the queue should end.
function resumo(db) {
  const cfg = getConfig(db);
  const f = getFila(db);
  const pendentes = f.itens.filter((i) => i.status === 'pendente').length;
  const hoje = f.enviosDia[diaBrasilia()] || 0;
  const porDia = Math.min(cfg.limiteDiario, Math.floor((((cfg.janelaFim - cfg.janelaInicio + 24) % 24 || 24) * 3600) / cfg.intervaloSeg));
  return {
    cfg,
    pendentes,
    enviadosHoje: hoje,
    falhas: f.itens.filter((i) => i.status === 'falha').length,
    proximoEnvioEm: f.proximoEnvioEm,
    motivoEspera: pendentes ? motivoEspera : '',
    // When the queue last looked for something to send (0 = not since the server started).
    ultimaVerificacao: ultimaVerificacao ? new Date(ultimaVerificacao).toISOString() : null,
    pausaMassa: (db.automacoes || {}).pausaMassa || null,
    duracaoMin: Math.round((pendentes * cfg.intervaloSeg) / 60),
    porDia,
    dias: porDia ? Math.ceil(pendentes / porDia) : 0,
    lotes: f.lotes.slice(0, 20).map((l) => {
      const its = f.itens.filter((i) => i.loteId === l.id);
      return { ...l, enviados: its.filter((i) => i.status === 'enviado').length, pendentes: its.filter((i) => i.status === 'pendente').length, falhas: its.filter((i) => i.status === 'falha').length };
    }),
  };
}

function registerWaFilaRoutes(app, { requireAdminAuth }) {
  app.post('/api/admin/whatsapp-envio/config', requireAdminAuth, async (req, res) => {
    await store.withDb((db) => {
      db.waEnvio = getFila(db);
      db.waEnvio.config = parseConfig(req.body, getConfig(db));
    });
    wake();
    res.redirect('/admin/mensagens?saved=1#protecao');
  });

  app.post('/api/admin/whatsapp-envio/lote/:id/cancelar', requireAdminAuth, async (req, res) => {
    await cancelarLote(req.params.id);
    const volta = req.body.volta === 'pesquisa' ? '/admin/pesquisa?envioOk=' + encodeURIComponent('Envio cancelado: quem ainda não tinha recebido saiu da fila.') + '#enviar' : '/admin/mensagens?saved=1#protecao';
    res.redirect(volta);
  });

  app.post('/api/admin/whatsapp-envio/:acao', requireAdminAuth, async (req, res) => {
    const { acao } = req.params;
    await store.withDb((db) => {
      db.waEnvio = getFila(db);
      const cfg = getConfig(db);
      if (acao === 'pausar') db.waEnvio.config = { ...cfg, pausado: true };
      if (acao === 'retomar') { db.waEnvio.config = { ...cfg, pausado: false }; db.waEnvio.proximoEnvioEm = null; }
      if (acao === 'cancelar') db.waEnvio.itens.forEach((i) => { if (i.status === 'pendente') i.status = 'cancelado'; });
      if (acao === 'reenviar-falhas') db.waEnvio.itens.forEach((i) => { if (i.status === 'falha') { i.status = 'pendente'; delete i.erro; } });
    });
    // Resuming by hand means "send now": no start-of-day delay or leftover auto-pause.
    if (acao === 'retomar') await require('./automacoes').liberarMassa();
    wake();
    res.redirect(req.body.volta === 'pesquisa' ? '/admin/pesquisa#enviar' : '/admin/mensagens?saved=1#protecao');
  });

  // "Gerar versões" button next to each message box.
  app.post('/api/admin/mensagens/versoes', requireAdminAuth, async (req, res) => {
    const texto = splitVersoes(req.body.mensagem)[0];
    if (!texto) return res.status(400).json({ error: 'Escreva a mensagem primeiro.' });
    const cfg = getConfig(store.load());
    const versoes = await gerarVersoes(texto, { ...cfg, versoes: Math.max(cfg.versoes, 2) });
    res.json({ versoes });
  });
}

module.exports = {
  acordar: wake,
  enfileirar, cancelarLote, startWaFilaScheduler, registerWaFilaRoutes, resumo, getConfig,
  _internals: { versoesLocais, gerarVersoes, dentroDaJanela, proximaEspera, tick },
};
