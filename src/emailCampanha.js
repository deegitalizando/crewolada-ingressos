const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const axios = require('axios');
const store = require('./store');
const { currentEvent } = require('./event');
const publico = require('./publico');

// ---------------------------------------------------------------------------
// Campanha por e-mail (/admin/mensagens, aba E-mail): a good-looking HTML
// e-mail (event flyer, date/place, "buy" button) sent to the audience picked
// with the filters of src/publico.js (source, event, state, period).
// Deduplicated by e-mail, never to who unsubscribed (link at the bottom of
// every e-mail). Can start now or at a scheduled time.
//
// The e-mail itself is sent by the n8n webhook "crewolada-email-campanha"
// (Gmail node in HTML mode), one at a time, with safety locks so Gmail doesn't
// flag the account: interval with random variation, sending hours, hourly and
// daily caps, a long break every N e-mails, auto-pause after failures in a row
// and a minimum number of days between two campaigns to the same person.
// ---------------------------------------------------------------------------

const TICK_MS = 5000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const baseUrl = () => (process.env.BASE_URL || 'https://crewolada.com').replace(/\/$/, '');
const webhookUrl = () => process.env.N8N_EMAIL_CAMPANHA_WEBHOOK_URL || 'https://n8n-n8n.wmbyj1.easypanel.host/webhook/crewolada-email-campanha';
const diaBrasilia = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(d);
const int = (v, min, max, d) => { const n = parseInt(v, 10); return Number.isInteger(n) ? Math.min(max, Math.max(min, n)) : d; };

function getEC(db) {
  const e = db.emailCampanha || {};
  const c = e.config || {};
  return {
    config: lerConfig(c, CFG_PADRAO),
    segredo: e.segredo || '',
    optout: Array.isArray(e.optout) ? e.optout : [],
    envios: Array.isArray(e.envios) ? e.envios : [],
    enviosDia: e.enviosDia && typeof e.enviosDia === 'object' ? e.enviosDia : {},
    proximoEnvioEm: e.proximoEnvioEm || null,
    seq: Number(e.seq) || 0,
    horaEnvios: Array.isArray(e.horaEnvios) ? e.horaEnvios : [], // ms of the sends of the last hour
    ultimoEnvio: e.ultimoEnvio && typeof e.ultimoEnvio === 'object' ? e.ultimoEnvio : {}, // email -> last campaign
  };
}

const CFG_PADRAO = { intervaloSeg: 10, limiteDiario: 450, limitePorHora: 120, janelaInicio: 8, janelaFim: 22, pausaACada: 50, pausaMin: 5, maxFalhas: 5, freqDias: 3 };
function lerConfig(c, d) {
  return {
    intervaloSeg: int(c.intervaloSeg, 5, 600, d.intervaloSeg),
    limiteDiario: int(c.limiteDiario, 1, 5000, d.limiteDiario),
    limitePorHora: int(c.limitePorHora, 1, 1000, d.limitePorHora),
    janelaInicio: int(c.janelaInicio, 0, 23, d.janelaInicio),
    janelaFim: int(c.janelaFim, 0, 24, d.janelaFim) % 24,
    pausaACada: int(c.pausaACada, 0, 2000, d.pausaACada),
    pausaMin: int(c.pausaMin, 1, 180, d.pausaMin),
    maxFalhas: int(c.maxFalhas, 1, 50, d.maxFalhas),
    freqDias: int(c.freqDias, 0, 90, d.freqDias),
  };
}
const horaBrasilia = (d = new Date()) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', hour12: false }).format(d)) % 24;
function dentroDaJanela(cfg, d = new Date()) {
  const h = horaBrasilia(d);
  if (cfg.janelaInicio === cfg.janelaFim) return true;
  if (cfg.janelaInicio < cfg.janelaFim) return h >= cfg.janelaInicio && h < cfg.janelaFim;
  return h >= cfg.janelaInicio || h < cfg.janelaFim;
}
function recebeuRecente(ec, email, agora = Date.now()) {
  if (!ec.config.freqDias) return false;
  const t = Date.parse(ec.ultimoEnvio[email] || '');
  return Number.isFinite(t) && agora - t < ec.config.freqDias * 86400000;
}

async function mutate(fn) {
  return store.withDb((db) => {
    const ec = getEC(db);
    if (!ec.segredo) ec.segredo = crypto.randomBytes(24).toString('hex');
    const out = fn(ec, db);
    db.emailCampanha = ec;
    return out;
  });
}

// ---------------------------------------------------------------- contacts

const TODAS_FONTES = Object.keys(publico.FONTES);

// The audience of an e-mail campaign: everyone matching the filters who has an
// e-mail and didn't unsubscribe. Returns [{ email, nome, origem }].
function contatosFiltrados(db, filtrosRaw) {
  const filtros = { ...publico.normalizarFiltros(filtrosRaw, { fontesPadrao: TODAS_FONTES }), canal: 'email' };
  const optout = new Set(getEC(db).optout);
  const vistos = new Set();
  return publico.montarPublico(db, filtros)
    .filter((p) => p.email && !optout.has(p.email) && !vistos.has(p.email) && vistos.add(p.email))
    .map((p) => ({ email: p.email, nome: p.nome, origem: p.origens[0] || '' }));
}
// Everyone with an e-mail, from every part of the site.
const todosContatos = (db) => contatosFiltrados(db, { fontes: TODAS_FONTES });

// ---------------------------------------------------------------- e-mail

function flyerPadrao(ev = currentEvent) {
  if (ev.flyer) return /^https?:/.test(ev.flyer) ? ev.flyer : baseUrl() + ev.flyer;
  return baseUrl() + (ev.theme === 'reveillon' ? '/img/flyer-pre-reveillon.jpg' : '/img/flyer.png');
}
function linkPadrao(ev = currentEvent) {
  return ev.paths && ev.paths[0] ? `${baseUrl()}/${ev.paths[0]}` : `${baseUrl()}/ingressos`;
}

function padroes() {
  const ev = currentEvent;
  return {
    assunto: `🔥 ${ev.name}: ${ev.dateLabel}${ev.timeLabel ? ` às ${ev.timeLabel}` : ''}`,
    titulo: ev.name,
    texto: `Oi {{nome}}! 🖤\n\nA próxima Crewolada já tem data: ${ev.dateLabel}${ev.timeLabel ? `, às ${ev.timeLabel}` : ''}, no ${String(ev.venue || '').split(' - ')[0]}. Uma noite de Black Music Cristã, louvor e muita celebração com a nossa família.\n\nOs ingressos já estão à venda no site, no Pix ou no cartão. Garanta o seu antes que o lote vire!`,
    flyerUrl: flyerPadrao(ev),
    botaoTexto: 'Garantir meu ingresso',
    botaoUrl: linkPadrao(ev),
  };
}

function tokenSair(segredo, email) {
  return crypto.createHmac('sha256', segredo || 'x').update(String(email).toLowerCase()).digest('hex').slice(0, 24);
}

function montarHtml(c, { nome, email, segredo }) {
  const ev = currentEvent;
  const primeiro = String(nome || '').trim().split(/\s+/)[0] || '';
  const texto = String(c.texto || '').replace(/{{\s*nome\s*}}/g, primeiro).replace(/{{\s*\w+\s*}}/g, '').trim();
  const paragrafos = texto.split(/\n{2,}/).map((p) => `<p style="margin:0 0 16px;font-size:16px;line-height:1.6;color:#f5f0e6">${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
  const sair = `${baseUrl()}/email/sair?e=${encodeURIComponent(email)}&t=${tokenSair(segredo, email)}`;
  const linha = (rotulo, valor) => (valor ? `<tr><td style="padding:6px 0;color:#a8a29a;font-size:13px;width:70px">${rotulo}</td><td style="padding:6px 0;color:#f5f0e6;font-size:15px;font-weight:700">${esc(valor)}</td></tr>` : '');
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(c.assunto)}</title></head>
<body style="margin:0;padding:0;background:#000">
<div style="display:none;max-height:0;overflow:hidden">${esc(texto.slice(0, 120))}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#000"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#121212;border:1px solid #3a2e14;border-radius:14px;overflow:hidden;font-family:Segoe UI,Helvetica,Arial,sans-serif">
  <tr><td align="center" style="padding:22px 20px 14px"><img src="${baseUrl()}/img/logo.jpg" width="64" height="64" alt="Crewolada" style="border-radius:50%;display:block"></td></tr>
  ${c.flyerUrl ? `<tr><td style="padding:0 20px"><a href="${esc(c.botaoUrl)}"><img src="${esc(c.flyerUrl)}" width="520" alt="${esc(c.titulo)}" style="width:100%;max-width:520px;height:auto;display:block;border-radius:10px;border:0"></a></td></tr>` : ''}
  <tr><td style="padding:24px 28px 4px">
    <h1 style="margin:0 0 16px;font-size:24px;line-height:1.25;color:#f4b942;text-transform:uppercase;letter-spacing:.03em">${esc(c.titulo)}</h1>
    ${paragrafos}
  </td></tr>
  <tr><td style="padding:0 28px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#1a1a1a;border-radius:10px;padding:10px 16px">
      ${linha('Data', `${ev.dateLabel}${ev.timeLabel ? ` · ${ev.timeLabel}` : ''}`)}${linha('Local', ev.venue)}
    </table>
  </td></tr>
  ${c.botaoUrl ? `<tr><td align="center" style="padding:26px 28px 8px"><a href="${esc(c.botaoUrl)}" style="display:inline-block;background:#f4b942;color:#1a1200;text-decoration:none;font-weight:800;font-size:16px;text-transform:uppercase;letter-spacing:.03em;padding:16px 30px;border-radius:10px">${esc(c.botaoTexto || 'Garantir meu ingresso')}</a></td></tr>` : ''}
  <tr><td align="center" style="padding:10px 28px 26px;color:#a8a29a;font-size:13px">Pix ou cartão · ingresso com QR Code no e-mail e no WhatsApp</td></tr>
  <tr><td style="padding:16px 28px;border-top:1px solid #2a2a2a;color:#77716a;font-size:12px;line-height:1.5" align="center">
    Você recebeu este e-mail porque participou ou se cadastrou em algo da Crewolada.<br>
    <a href="https://instagram.com/festacrewolada" style="color:#a8a29a">Instagram</a> · <a href="${baseUrl()}" style="color:#a8a29a">crewolada.com</a> · <a href="${sair}" style="color:#a8a29a">Não quero mais receber e-mails</a>
  </td></tr>
</table></td></tr></table></body></html>`;
}

function montarTexto(c, { nome, email, segredo }) {
  const primeiro = String(nome || '').trim().split(/\s+/)[0] || '';
  return `${String(c.texto || '').replace(/{{\s*nome\s*}}/g, primeiro)}\n\n${c.botaoTexto}: ${c.botaoUrl}\n\nPara não receber mais: ${baseUrl()}/email/sair?e=${encodeURIComponent(email)}&t=${tokenSair(segredo, email)}`;
}

async function enviarEmail(conteudo, { email, nome }, segredo) {
  const { data } = await axios.post(webhookUrl(), {
    email, nome, assunto: conteudo.assunto,
    html: montarHtml(conteudo, { nome, email, segredo }),
    texto: montarTexto(conteudo, { nome, email, segredo }),
  }, { timeout: 30000 });
  if (data && data.ok === false) throw new Error(data.erro || 'n8n recusou o envio');
}

// ---------------------------------------------------------------- queue

let nextWakeAt = 0;
let running = false;

// Builds the queue of a campaign when it starts (a scheduled one gets the
// audience as it is at that moment).
function iniciarEnvio(e, ec, db) {
  const agora = Date.now();
  let recentes = 0;
  e.fila = contatosFiltrados(db, e.filtros || {}).filter((c) => {
    if (recebeuRecente(ec, c.email, agora)) { recentes += 1; return false; }
    return true;
  }).map((c) => ({ ...c, status: 'pendente' }));
  e.total = e.fila.length;
  e.recentes = recentes;
  e.status = 'enviando';
  e.iniciadoEm = new Date().toISOString();
}

async function tick() {
  if (running || Date.now() < nextWakeAt) return;
  running = true;
  try {
    let db = store.load();
    let ec = getEC(db);
    // A scheduled campaign whose time has come starts when no other is sending.
    if (!ec.envios.some((e) => e.status === 'enviando')) {
      const devido = ec.envios.filter((e) => e.status === 'agendado' && Date.parse(e.agendadoPara) <= Date.now())
        .sort((a, b) => Date.parse(a.agendadoPara) - Date.parse(b.agendadoPara))[0];
      if (devido) {
        await mutate((x, d) => { const e = x.envios.find((y) => y.id === devido.id); if (e && e.status === 'agendado') iniciarEnvio(e, x, d); });
        db = store.load();
        ec = getEC(db);
      }
    }
    const envio = ec.envios.find((e) => e.status === 'enviando' && (e.fila || []).some((f) => f.status === 'pendente'));
    if (!envio) {
      const terminou = ec.envios.find((e) => e.status === 'enviando');
      if (terminou) await mutate((x) => { const e = x.envios.find((y) => y.id === terminou.id); if (e) { e.status = 'concluido'; e.concluidoEm = new Date().toISOString(); } });
      nextWakeAt = Date.now() + 30000;
      return;
    }
    const cfg = ec.config;
    const agora = Date.now();
    const quando = Date.parse(ec.proximoEnvioEm || 0) || 0;
    if (quando > agora) { nextWakeAt = quando; return; }
    if (!dentroDaJanela(cfg)) { nextWakeAt = agora + 5 * 60000; return; }
    const hoje = diaBrasilia();
    if ((ec.enviosDia[hoje] || 0) >= cfg.limiteDiario) { nextWakeAt = agora + 30 * 60000; return; }
    const ultimaHora = ec.horaEnvios.filter((t) => t > agora - 3600000).sort((a, b) => a - b);
    if (ultimaHora.length >= cfg.limitePorHora) { nextWakeAt = ultimaHora[ultimaHora.length - cfg.limitePorHora] + 3600000 + 5000; return; }

    const item = envio.fila.find((f) => f.status === 'pendente');
    let status = 'enviado';
    let erro = '';
    if (ec.optout.includes(item.email)) status = 'saiu';
    else if (recebeuRecente(ec, item.email, agora)) status = 'recente';
    else {
      try { await enviarEmail(envio.conteudo, item, ec.segredo); } catch (err) { status = 'falha'; erro = (err.response && err.response.status ? `HTTP ${err.response.status} ` : '') + err.message; }
    }
    let espera = status === 'enviado' || status === 'falha' ? cfg.intervaloSeg * 1000 * (0.8 + Math.random() * 0.4) : 500;
    await mutate((x) => {
      const e = x.envios.find((y) => y.id === envio.id);
      if (!e) return;
      const f = e.fila.find((y) => y.email === item.email && y.status === 'pendente');
      if (f) { f.status = status; if (erro) f.erro = erro; }
      e.enviados = e.fila.filter((y) => y.status === 'enviado').length;
      e.falhas = e.fila.filter((y) => y.status === 'falha').length;
      if (status === 'enviado') {
        const t = Date.now();
        x.enviosDia[hoje] = (x.enviosDia[hoje] || 0) + 1;
        x.horaEnvios = x.horaEnvios.filter((h) => h > t - 3600000).concat(t);
        x.ultimoEnvio[item.email] = new Date(t).toISOString();
        x.seq += 1;
        if (x.config.pausaACada && x.seq >= x.config.pausaACada) {
          x.seq = 0;
          espera = x.config.pausaMin * 60000 * (0.8 + Math.random() * 0.4);
        }
      }
      const corte = diaBrasilia(new Date(Date.now() - 7 * 86400000));
      Object.keys(x.enviosDia).forEach((k) => { if (k < corte) delete x.enviosDia[k]; });
      const corteFreq = Date.now() - 90 * 86400000;
      Object.keys(x.ultimoEnvio).forEach((k) => { if (!(Date.parse(x.ultimoEnvio[k]) > corteFreq)) delete x.ultimoEnvio[k]; });
      // Many failures in a row means the n8n webhook is down: pause instead of burning the list.
      const n = x.config.maxFalhas;
      const ultimas = e.fila.filter((y) => !['pendente', 'saiu', 'recente'].includes(y.status)).slice(-n);
      if (ultimas.length === n && ultimas.every((y) => y.status === 'falha')) { e.status = 'pausado'; e.aviso = `Pausado: ${n} falhas seguidas (${erro}). Confira o webhook do n8n e clique em Retomar.`; }
      x.proximoEnvioEm = new Date(Date.now() + espera).toISOString();
    });
    nextWakeAt = Date.now() + espera;
  } catch (err) {
    console.error('[emailCampanha] erro:', err.message);
    nextWakeAt = Date.now() + 60000;
  } finally {
    running = false;
  }
}

function lerConteudo(b) {
  const p = padroes();
  const url = (v, d) => (/^https?:\/\//.test(String(v || '').trim()) ? String(v).trim().slice(0, 500) : d);
  return {
    assunto: String(b.assunto || '').trim().slice(0, 150) || p.assunto,
    titulo: String(b.titulo || '').trim().slice(0, 100) || p.titulo,
    texto: String(b.texto || '').replace(/\r/g, '').trim().slice(0, 4000) || p.texto,
    flyerUrl: url(b.flyerUrl, p.flyerUrl),
    botaoTexto: String(b.botaoTexto || '').trim().slice(0, 40) || p.botaoTexto,
    botaoUrl: url(b.botaoUrl, p.botaoUrl),
  };
}

function resumo(db) {
  const ec = getEC(db);
  const cfg = ec.config;
  const ciclo = cfg.pausaACada ? cfg.pausaACada * cfg.intervaloSeg + cfg.pausaMin * 60 : 0;
  const porHora = Math.floor(Math.min(cfg.limitePorHora, ciclo ? (3600 * cfg.pausaACada) / ciclo : 3600 / cfg.intervaloSeg));
  const horas = ((cfg.janelaFim - cfg.janelaInicio + 24) % 24) || 24;
  const agora = Date.now();
  return {
    config: cfg,
    total: todosContatos(db).length,
    optout: ec.optout.length,
    enviadosHoje: ec.enviosDia[diaBrasilia()] || 0,
    enviadosUltimaHora: ec.horaEnvios.filter((t) => t > agora - 3600000).length,
    porHora,
    porDia: Math.min(cfg.limiteDiario, horas * porHora),
    proximoEnvioEm: ec.proximoEnvioEm,
    padroes: padroes(),
    envios: ec.envios.slice(0, 10).map((e) => ({
      ...e, fila: undefined,
      publicoDescricao: e.filtros ? publico.descreverFiltros(e.filtros) : 'Todos os contatos',
      pendentes: (e.fila || []).filter((f) => f.status === 'pendente').length,
      ultimasFalhas: (e.fila || []).filter((f) => f.status === 'falha').slice(-3),
    })),
  };
}

function registerEmailCampanhaRoutes(app, { requireAdminAuth, parseDatetimeLocalAsBrasilia: parseLocal, formatDatetimeBrasiliaDisplay: fmt }) {
  setInterval(() => { tick(); }, TICK_MS).unref();

  app.post('/admin/email-campanha/previa', requireAdminAuth, (req, res) => {
    res.type('html').send(montarHtml(lerConteudo(req.body), { nome: 'Maria Silva', email: 'exemplo@email.com', segredo: 'previa' }));
  });

  app.post('/api/admin/email-campanha/teste', requireAdminAuth, async (req, res) => {
    const email = String(req.body.emailTeste || '').trim().toLowerCase();
    if (!EMAIL_RE.test(email)) return res.redirect('/admin/mensagens?emailErro=' + encodeURIComponent('E-mail de teste inválido.') + '#email');
    const segredo = await mutate((ec) => ec.segredo);
    try {
      await enviarEmail(lerConteudo(req.body), { email, nome: 'Teste' }, segredo);
      return res.redirect('/admin/mensagens?emailOk=' + encodeURIComponent(`Teste enviado para ${email}.`) + '#email');
    } catch (err) {
      return res.redirect('/admin/mensagens?emailErro=' + encodeURIComponent(`O teste falhou: ${err.message}. O webhook "crewolada-email-campanha" existe e está ativo no n8n?`) + '#email');
    }
  });

  // Audience preview for the e-mail filters.
  app.post('/api/admin/email-campanha/previa-publico', requireAdminAuth, (req, res) => {
    const db = store.load();
    const ec = getEC(db);
    const lista = contatosFiltrados(db, req.body);
    const recentes = lista.filter((c) => recebeuRecente(ec, c.email)).length;
    const r = resumo(db);
    res.json({
      total: lista.length - recentes, recentes, porDia: r.porDia,
      exemplo: lista.slice(0, 5).map((c) => `${c.nome || 'Sem nome'} · ${c.email.replace(/^(.{2}).*(@.*)$/, '$1…$2')}`),
    });
  });

  app.post('/api/admin/email-campanha', requireAdminAuth, async (req, res) => {
    const conteudo = lerConteudo(req.body);
    const filtros = publico.normalizarFiltros(req.body, { fontesPadrao: TODAS_FONTES });
    const agendadoPara = req.body.quando === 'agendar' && req.body.sendAt && parseLocal ? parseLocal(req.body.sendAt) : null;
    const agendar = agendadoPara && Date.parse(agendadoPara) > Date.now() + 60000;
    const out = await mutate((ec, db) => {
      if (!agendar && ec.envios.some((e) => e.status === 'enviando')) return { erro: 'Já tem uma campanha de e-mail enviando. Espere terminar, pause/cancele, ou agende esta para depois.' };
      const e = { id: crypto.randomUUID(), conteudo, filtros, status: 'agendado', agendadoPara: agendar ? agendadoPara : null, total: 0, enviados: 0, falhas: 0, fila: [], criadoEm: new Date().toISOString() };
      if (!agendar) iniciarEnvio(e, ec, db);
      if (!agendar && !e.total) return { erro: `Ninguém para enviar com esses filtros${e.recentes ? ` (${e.recentes} receberam outra campanha nos últimos ${ec.config.freqDias} dias)` : ''}.` };
      ec.envios.unshift(e);
      ec.envios = ec.envios.slice(0, 20);
      return { e };
    });
    if (out.erro) return res.redirect('/admin/mensagens?emailErro=' + encodeURIComponent(out.erro) + '#email');
    nextWakeAt = 0;
    const msg = agendar
      ? `Campanha agendada para ${fmt ? fmt(agendadoPara) : agendadoPara}. O público é calculado na hora do envio.`
      : `Campanha iniciada para ${out.e.total} contatos${out.e.recentes ? ` (${out.e.recentes} ficaram de fora por terem recebido outra campanha há pouco)` : ''}.`;
    return res.redirect('/admin/mensagens?emailOk=' + encodeURIComponent(msg) + '#email');
  });

  app.post('/api/admin/email-campanha/config', requireAdminAuth, async (req, res) => {
    await mutate((ec, db) => {
      db.emailCampanha = db.emailCampanha || {};
      ec.config = lerConfig(req.body, ec.config);
    });
    nextWakeAt = 0;
    res.redirect('/admin/mensagens?emailOk=' + encodeURIComponent('Ajustes salvos.') + '#email');
  });

  app.post('/api/admin/email-campanha/:id/:acao', requireAdminAuth, async (req, res) => {
    await mutate((ec) => {
      const e = ec.envios.find((x) => x.id === req.params.id);
      if (!e) return;
      if (req.params.acao === 'pausar' && e.status === 'enviando') e.status = 'pausado';
      if (req.params.acao === 'retomar' && e.status === 'pausado') {
        e.status = 'enviando'; delete e.aviso;
        e.fila.forEach((f) => { if (f.status === 'falha') { f.status = 'pendente'; delete f.erro; } });
      }
      if (req.params.acao === 'cancelar' && ['enviando', 'pausado', 'agendado'].includes(e.status)) e.status = 'cancelado';
    });
    nextWakeAt = 0;
    res.redirect('/admin/mensagens#email');
  });

  // Unsubscribe link at the bottom of every campaign e-mail.
  app.get('/email/sair', async (req, res) => {
    const email = String(req.query.e || '').trim().toLowerCase();
    const ec = getEC(store.load());
    const ok = EMAIL_RE.test(email) && ec.segredo && String(req.query.t || '') === tokenSair(ec.segredo, email);
    if (ok) await mutate((x) => { if (!x.optout.includes(email)) x.optout.push(email); });
    res.type('html').send(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Crewolada</title></head><body style="margin:0;background:#000;color:#f5f0e6;font-family:Segoe UI,Arial,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;text-align:center;padding:24px"><div><img src="/img/logo.jpg" width="72" style="border-radius:50%"><h2 style="color:#f4b942">${ok ? 'Pronto!' : 'Link inválido'}</h2><p>${ok ? `O e-mail ${esc(email)} não vai mais receber nossas campanhas.` : 'Não conseguimos confirmar este link.'}</p><p><a href="/" style="color:#f4b942">crewolada.com</a></p></div></body></html>`);
  });
}

module.exports = { registerEmailCampanhaRoutes, resumo, todosContatos, contatosFiltrados, montarHtml, _internals: { padroes, lerConteudo, dentroDaJanela } };
