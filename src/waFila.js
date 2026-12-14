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
//   - one message at a time, every `intervaloSeg` (default 2 min, editable),
//     with random +/- `variacaoPct` so the rhythm is never mechanical;
//   - only inside the daily window (default 9h-21h Brasilia) and up to
//     `limiteDiario` messages a day; what doesn't fit waits for the next window;
//   - several different versions of each message: written by the admin with
//     "|||", or generated (AI through n8n, or local rewording as a fallback),
//     and never the same version twice in a row;
//   - never twice to the same number in the same send, never to who opted out
//     (SAIR, list in /admin/automacoes).
// Each queued item is one call to the n8n reminder webhook (WhatsApp + e-mail);
// people without WhatsApp get their e-mail at once, outside the queue.
// ---------------------------------------------------------------------------

const TZ = 'America/Sao_Paulo';
const TICK_MS = 15000;
const MAX_ITENS = 4000;

const DEFAULTS = {
  intervaloSeg: 120,
  variacaoPct: 20,
  janelaInicio: 9,
  janelaFim: 21,
  limiteDiario: 150,
  versoes: 5,
  iaAtiva: true,
  pausado: false,
  // Safety locks (anti-ban):
  limitePorHora: 25, // never more than this in any 60 minutes
  pausaACada: 15, // after this many messages in a row, a long break (0 = off)
  pausaMin: 10, // length of that break, in minutes (+/- variacaoPct)
  maxFalhas: 5, // this many failures in a row pauses the queue (webhook/number down)
  freqDias: 7, // a campaign never reaches who got another campaign in the last N days (0 = off)
};

const int = (v, min, max, d) => {
  const n = parseInt(v, 10);
  return Number.isInteger(n) ? Math.min(max, Math.max(min, n)) : d;
};

function getConfig(db) {
  const c = (db.waEnvio && db.waEnvio.config) || {};
  return {
    intervaloSeg: int(c.intervaloSeg, 30, 3600, DEFAULTS.intervaloSeg),
    variacaoPct: int(c.variacaoPct, 0, 60, DEFAULTS.variacaoPct),
    janelaInicio: int(c.janelaInicio, 0, 23, DEFAULTS.janelaInicio),
    janelaFim: int(c.janelaFim, 0, 24, DEFAULTS.janelaFim) % 24,
    limiteDiario: int(c.limiteDiario, 1, 2000, DEFAULTS.limiteDiario),
    versoes: int(c.versoes, 1, 10, DEFAULTS.versoes),
    iaAtiva: c.iaAtiva !== false,
    pausado: c.pausado === true,
    limitePorHora: int(c.limitePorHora, 1, 120, DEFAULTS.limitePorHora),
    pausaACada: int(c.pausaACada, 0, 500, DEFAULTS.pausaACada),
    pausaMin: int(c.pausaMin, 1, 180, DEFAULTS.pausaMin),
    maxFalhas: int(c.maxFalhas, 1, 50, DEFAULTS.maxFalhas),
    freqDias: int(c.freqDias, 0, 90, DEFAULTS.freqDias),
  };
}

function parseConfig(body, atual) {
  return {
    intervaloSeg: int(body.intervaloSeg, 30, 3600, atual.intervaloSeg),
    variacaoPct: int(body.variacaoPct, 0, 60, atual.variacaoPct),
    janelaInicio: int(body.janelaInicio, 0, 23, atual.janelaInicio),
    janelaFim: int(body.janelaFim, 0, 24, atual.janelaFim) % 24,
    limiteDiario: int(body.limiteDiario, 1, 2000, atual.limiteDiario),
    versoes: int(body.versoes, 1, 10, atual.versoes),
    iaAtiva: body.iaAtiva === 'on',
    pausado: atual.pausado,
    limitePorHora: int(body.limitePorHora, 1, 120, atual.limitePorHora),
    pausaACada: int(body.pausaACada, 0, 500, atual.pausaACada),
    pausaMin: int(body.pausaMin, 1, 180, atual.pausaMin),
    maxFalhas: int(body.maxFalhas, 1, 50, atual.maxFalhas),
    freqDias: int(body.freqDias, 0, 90, atual.freqDias),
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
    seq: Number(f.seq) || 0, // messages since the last long break
    falhasSeguidas: Number(f.falhasSeguidas) || 0,
    ultimoEnvio: f.ultimoEnvio && typeof f.ultimoEnvio === 'object' ? f.ultimoEnvio : {}, // number -> last campaign
    aviso: f.aviso || '',
  };
}

// Got another campaign within the last `freqDias` days?
function recebeuRecente(f, cfg, numero, agora = Date.now()) {
  if (!cfg.freqDias) return false;
  const t = Date.parse(f.ultimoEnvio[numero] || '');
  return Number.isFinite(t) && agora - t < cfg.freqDias * 86400000;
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
  const proprias = splitVersoes(template);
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
  return [...new Set([...proprias, ...extras])].slice(0, Math.max(cfg.versoes, proprias.length));
}

// ---------------------------------------------------------------------------
// Fila
// ---------------------------------------------------------------------------

let nextWakeAt = 0;
let running = false;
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

// canal: 'ambos' (WhatsApp + e-mail through the reminder webhook; people with no
// WhatsApp get the e-mail at once) or 'whatsapp' (WhatsApp only, e-mail left out).
async function enfileirar({ origem, titulo, template, destinatarios, varsBase = {}, canal = 'ambos' }) {
  const cfg = getConfig(store.load());
  const versoes = await gerarVersoes(template, cfg);
  if (!versoes.length) return { fila: 0, emailSo: 0, ignorados: 0, recentes: 0 };
  const soWhatsapp = canal === 'whatsapp';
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
    let recentes = 0;
    const agora = new Date().toISOString();
    const pendentes = new Set(db.waEnvio.itens.filter((i) => i.status === 'pendente' && i.origem === 'campanha').map((i) => i.whatsapp));
    destinatarios.forEach((d) => {
      const digits = String(d.whatsapp || '').replace(/\D/g, '');
      if (digits.length < 10) {
        if (d.email && !soWhatsapp) emailSo.push({ ...d, mensagem: render(d) });
        return;
      }
      const numero = normalizePhone(digits);
      if (vistos.has(numero)) return;
      vistos.add(numero);
      if (optout.has(numero)) { ignorados += 1; return; }
      // Campaigns: not to who got (or is about to get) another campaign recently.
      if (origem === 'campanha' && (recebeuRecente(db.waEnvio, cfg, numero) || (cfg.freqDias && pendentes.has(numero)))) { recentes += 1; return; }
      db.waEnvio.itens.push({
        id: crypto.randomUUID(), loteId, origem, nome: d.nome || '', whatsapp: numero, email: soWhatsapp ? '' : (d.email || ''),
        mensagem: render(d), status: 'pendente', criadoEm: agora,
      });
      fila += 1;
    });
    if (fila) {
      db.waEnvio.lotes.unshift({ id: loteId, origem, titulo, canal, total: fila, versoes, criadoEm: agora });
      db.waEnvio.lotes = db.waEnvio.lotes.slice(0, 50);
    }
    // Old finished items go first when the list gets long.
    if (db.waEnvio.itens.length > MAX_ITENS) {
      const pend = db.waEnvio.itens.filter((i) => i.status === 'pendente');
      const feitos = db.waEnvio.itens.filter((i) => i.status !== 'pendente').slice(-Math.max(0, MAX_ITENS - pend.length));
      db.waEnvio.itens = [...feitos, ...pend];
    }
    return { fila, ignorados, recentes };
  });

  // No WhatsApp on file: the e-mail can go right away (it is not what gets numbers banned).
  for (const d of emailSo) {
    try {
      await sendReminder({ nome: d.nome, whatsapp: '', email: d.email, mensagem: d.mensagem });
    } catch (err) {
      console.error(`[waFila] falha no e-mail para ${d.email}:`, err.message);
    }
  }
  wake();
  return { ...result, emailSo: emailSo.length };
}

function proximaEspera(cfg) {
  const base = cfg.intervaloSeg * 1000;
  const delta = base * (cfg.variacaoPct / 100);
  return Math.round(base - delta + Math.random() * 2 * delta);
}

async function tick() {
  if (running || Date.now() < nextWakeAt) return;
  running = true;
  try {
    const db = store.load();
    const cfg = getConfig(db);
    const f = getFila(db);
    const item = f.itens.find((i) => i.status === 'pendente');
    const agora = Date.now();
    if (!item || cfg.pausado) { nextWakeAt = agora + 10 * 60000; return; }
    const quando = Date.parse(f.proximoEnvioEm || 0) || 0;
    if (quando > agora) { nextWakeAt = quando; return; }
    if (!dentroDaJanela(cfg)) { nextWakeAt = agora + 5 * 60000; return; }
    const hoje = diaBrasilia();
    if ((f.enviosDia[hoje] || 0) >= cfg.limiteDiario) { nextWakeAt = agora + 30 * 60000; return; }
    // Hourly cap: wait until the oldest send of the last hour leaves the window.
    const ultimaHora = f.itens
      .filter((i) => i.status === 'enviado' && Date.parse(i.enviadoEm || 0) > agora - 3600000)
      .map((i) => Date.parse(i.enviadoEm)).sort((a, b) => a - b);
    if (ultimaHora.length >= cfg.limitePorHora) {
      nextWakeAt = ultimaHora[ultimaHora.length - cfg.limitePorHora] + 3600000 + 5000;
      return;
    }

    let status = 'enviado';
    let erro = '';
    if (optoutSet(db).has(item.whatsapp) || (item.origem === 'campanha' && recebeuRecente(f, cfg, item.whatsapp))) {
      status = 'ignorado';
    } else {
      try {
        await sendReminder({ nome: item.nome, whatsapp: item.whatsapp, email: item.email, mensagem: item.mensagem });
      } catch (err) {
        status = 'falha';
        erro = err.message;
      }
    }
    let espera = status === 'ignorado' ? 1000 : proximaEspera(cfg);
    await store.withDb((d) => {
      d.waEnvio = getFila(d);
      const w = d.waEnvio;
      const x = w.itens.find((i) => i.id === item.id);
      const agoraIso = new Date().toISOString();
      if (x) { x.status = status; x.enviadoEm = agoraIso; if (erro) x.erro = erro; }
      if (status === 'enviado') {
        w.enviosDia[hoje] = (w.enviosDia[hoje] || 0) + 1;
        w.falhasSeguidas = 0;
        if (item.origem === 'campanha') w.ultimoEnvio[item.whatsapp] = agoraIso;
        // Long break every `pausaACada` messages: a human never sends 100 in a row.
        w.seq += 1;
        if (cfg.pausaACada && w.seq >= cfg.pausaACada) {
          w.seq = 0;
          const base = cfg.pausaMin * 60000;
          espera = Math.round(base * (1 - cfg.variacaoPct / 100 + Math.random() * 2 * (cfg.variacaoPct / 100)));
        }
      }
      if (status === 'falha') {
        w.falhasSeguidas += 1;
        if (w.falhasSeguidas >= cfg.maxFalhas) {
          w.config = { ...getConfig(d), pausado: true };
          w.aviso = `Fila pausada automaticamente: ${w.falhasSeguidas} falhas seguidas (último erro: ${erro}). Confira o n8n / Evolution API e clique em Retomar.`;
        }
      }
      const corte = diaBrasilia(new Date(Date.now() - 7 * 86400000));
      Object.keys(w.enviosDia).forEach((k) => { if (k < corte) delete w.enviosDia[k]; });
      const corteFreq = Date.now() - 90 * 86400000;
      Object.keys(w.ultimoEnvio).forEach((k) => { if (!(Date.parse(w.ultimoEnvio[k]) > corteFreq)) delete w.ultimoEnvio[k]; });
      w.proximoEnvioEm = new Date(Date.now() + espera).toISOString();
    });
    nextWakeAt = Date.now() + espera;
  } catch (err) {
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
  // Real pace: interval, long breaks and the hourly cap.
  const ciclo = cfg.pausaACada ? cfg.pausaACada * cfg.intervaloSeg + cfg.pausaMin * 60 : 0;
  const porHoraRitmo = ciclo ? (3600 * cfg.pausaACada) / ciclo : 3600 / cfg.intervaloSeg;
  const porHora = Math.min(cfg.limitePorHora, porHoraRitmo);
  const horas = ((cfg.janelaFim - cfg.janelaInicio + 24) % 24) || 24;
  const porDia = Math.min(cfg.limiteDiario, Math.floor(horas * porHora));
  const umaHora = Date.now() - 3600000;
  return {
    cfg,
    pendentes,
    enviadosHoje: hoje,
    falhas: f.itens.filter((i) => i.status === 'falha').length,
    proximoEnvioEm: f.proximoEnvioEm,
    duracaoMin: Math.round((pendentes / Math.max(porHora, 0.1)) * 60),
    porHora: Math.floor(porHora),
    enviadosUltimaHora: f.itens.filter((i) => i.status === 'enviado' && Date.parse(i.enviadoEm || 0) > umaHora).length,
    aviso: f.aviso,
    porDia,
    dias: porDia ? Math.ceil(pendentes / porDia) : 0,
    lotes: f.lotes.slice(0, 10).map((l) => {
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
    res.redirect('/admin/mensagens?saved=1#whatsapp');
  });

  app.post('/api/admin/whatsapp-envio/:acao', requireAdminAuth, async (req, res) => {
    const { acao } = req.params;
    await store.withDb((db) => {
      db.waEnvio = getFila(db);
      const cfg = getConfig(db);
      if (acao === 'pausar') db.waEnvio.config = { ...cfg, pausado: true };
      if (acao === 'retomar') { db.waEnvio.config = { ...cfg, pausado: false }; db.waEnvio.falhasSeguidas = 0; db.waEnvio.aviso = ''; }
      if (acao === 'cancelar') db.waEnvio.itens.forEach((i) => { if (i.status === 'pendente') i.status = 'cancelado'; });
      if (acao === 'reenviar-falhas') db.waEnvio.itens.forEach((i) => { if (i.status === 'falha') { i.status = 'pendente'; delete i.erro; } });
    });
    wake();
    res.redirect('/admin/mensagens?saved=1#whatsapp');
  });

  // Test: one message, right now, to the admin's own number (WhatsApp only).
  app.post('/api/admin/whatsapp-envio/teste', requireAdminAuth, async (req, res) => {
    const volta = (k, msg) => res.redirect(`/admin/mensagens?${k}=${encodeURIComponent(msg)}#whatsapp`);
    const numero = String(req.body.numeroTeste || '').replace(/\D/g, '');
    const texto = splitVersoes(req.body.mensagem)[0];
    if (numero.length < 10) return volta('waErro', 'Número de teste inválido (use DDD + número).');
    if (!texto) return volta('waErro', 'Escreva a mensagem antes de testar.');
    const mensagem = renderTemplate(duplasChaves(texto), { nome: 'Teste', nomeCompleto: 'Teste', link: process.env.BASE_URL || 'https://crewolada.com' });
    try {
      await sendReminder({ nome: 'Teste', whatsapp: numero, email: '', mensagem });
      return volta('waOk', `Teste enviado para ${numero}. Se não chegar em 1-2 min, confira o workflow de lembretes no n8n.`);
    } catch (err) {
      return volta('waErro', `O teste falhou: ${err.message}`);
    }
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
  enfileirar, startWaFilaScheduler, registerWaFilaRoutes, resumo, getConfig, getFila, recebeuRecente,
  _internals: { versoesLocais, gerarVersoes, dentroDaJanela, proximaEspera },
};
