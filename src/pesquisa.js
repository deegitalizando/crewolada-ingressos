const crypto = require('crypto');
const store = require('./store');
const publico = require('./publico');
const waFila = require('./waFila');

// Audience survey ("pesquisa de publico"). Answers live in db.pesquisa keyed by
// id, one entry per WhatsApp number (a second submission updates the first, so
// the same person is never counted twice).
const OPCOES = {
  faixaEtaria: ['Menos de 18 anos', '18 a 24 anos', '25 a 34 anos', '35 a 44 anos', '45 a 54 anos', '55 anos ou mais'],
  genero: ['Mulher', 'Homem', 'Outro / prefiro não dizer'],
  cristao: ['Sim', 'Não', 'Prefiro não responder'],
  frequentaIgreja: ['Sim', 'Não'],
  conheceFesta: ['Já participei', 'Conheço, mas nunca fui', 'Conheci agora'],
  edicoes: ['Nenhuma', '1 edição', '2 a 3 edições', '4 ou mais'],
  comoConheceu: ['Instagram', 'Amigos ou família', 'Igreja', 'WhatsApp', 'Anúncio pago', 'Outro'],
};

// Every Brazilian state: the survey is national, not only for Rio de Janeiro.
const ESTADOS = [
  ['AC', 'Acre'], ['AL', 'Alagoas'], ['AP', 'Amapá'], ['AM', 'Amazonas'], ['BA', 'Bahia'], ['CE', 'Ceará'],
  ['DF', 'Distrito Federal'], ['ES', 'Espírito Santo'], ['GO', 'Goiás'], ['MA', 'Maranhão'], ['MT', 'Mato Grosso'],
  ['MS', 'Mato Grosso do Sul'], ['MG', 'Minas Gerais'], ['PA', 'Pará'], ['PB', 'Paraíba'], ['PR', 'Paraná'],
  ['PE', 'Pernambuco'], ['PI', 'Piauí'], ['RJ', 'Rio de Janeiro'], ['RN', 'Rio Grande do Norte'],
  ['RS', 'Rio Grande do Sul'], ['RO', 'Rondônia'], ['RR', 'Roraima'], ['SC', 'Santa Catarina'],
  ['SP', 'São Paulo'], ['SE', 'Sergipe'], ['TO', 'Tocantins'],
];
const UF_CODES = ESTADOS.map(([uf]) => uf);

const RATE_WINDOW_MS = 60 * 60 * 1000;
const RATE_MAX = 20;
const hits = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < RATE_WINDOW_MS);
  list.push(now);
  hits.set(ip, list);
  return list.length > RATE_MAX;
}

const digits = (v) => String(v || '').replace(/\D/g, '');
const clean = (v, max) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, max);
const pick = (v, list) => (list.includes(String(v || '')) ? String(v) : '');
// Brazilian mobile/landline number without country code or trunk zero:
// 2-digit DDD + 8 or 9 digits. The whole number (DDD included) is the identity,
// so the same subscriber number in two different states is never merged.
const normalizePhone = (v) => {
  let d = digits(v).replace(/^0+/, '');
  if (d.length > 11 && d.startsWith('55')) d = d.slice(2);
  return d;
};
const phoneKey = (v) => {
  const d = normalizePhone(v);
  return d.length >= 10 && d.length <= 11 ? d : '';
};
const csvCell = (v) => {
  const s = String(v ?? '');
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

function validate(body) {
  const v = {
    nome: clean(body.nome, 80),
    whatsapp: normalizePhone(body.whatsapp),
    email: clean(body.email, 120).toLowerCase(),
    faixaEtaria: pick(body.faixaEtaria, OPCOES.faixaEtaria),
    genero: pick(body.genero, OPCOES.genero),
    cristao: pick(body.cristao, OPCOES.cristao),
    frequentaIgreja: pick(body.frequentaIgreja, OPCOES.frequentaIgreja),
    igreja: clean(body.igreja, 80),
    estado: pick(String(body.estado || '').toUpperCase(), UF_CODES),
    cidade: clean(body.cidade, 60),
    bairro: clean(body.bairro, 60),
    conheceFesta: pick(body.conheceFesta, OPCOES.conheceFesta),
    edicoes: pick(body.edicoes, OPCOES.edicoes),
    comoConheceu: pick(body.comoConheceu, OPCOES.comoConheceu),
    nps: body.nps !== undefined && body.nps !== '' && Number.isInteger(Number(body.nps)) && Number(body.nps) >= 0 && Number(body.nps) <= 10 ? Number(body.nps) : null,
    sugestao: clean(body.sugestao, 400),
    critica: clean(body.critica, 600),
    instagram: clean(body.instagram, 40).replace(/^@+/, ''),
    aceitaNovidades: body.aceitaNovidades === 'on' || body.aceitaNovidades === '1',
    consent: body.consent === 'on' || body.consent === '1',
    origem: clean(body.origem, 30).toLowerCase().replace(/[^a-z0-9_-]/g, ''),
  };

  // Conditional questions: drop answers that don't apply, so stale values
  // from a previous selection never end up stored.
  if (v.frequentaIgreja !== 'Sim') v.igreja = '';
  if (v.conheceFesta !== 'Já participei') {
    v.edicoes = 'Nenhuma';
    v.nps = null;
  }

  const errors = [];
  if (v.nome.length < 2) errors.push('Informe seu nome.');
  if (!/^[1-9][1-9]\d{8,9}$/.test(v.whatsapp)) errors.push('Informe um WhatsApp válido, com DDD (de qualquer estado do Brasil).');
  if (v.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) errors.push('O e-mail informado não parece válido.');
  if (!v.faixaEtaria) errors.push('Escolha sua faixa etária.');
  if (!v.genero) errors.push('Escolha uma opção em "Você é".');
  if (!v.cristao) errors.push('Responda se você é cristão.');
  if (!v.frequentaIgreja) errors.push('Responda se você frequenta alguma igreja.');
  if (!v.estado) errors.push('Escolha o estado onde você mora.');
  if (!v.cidade) errors.push('Informe a cidade onde você mora.');
  if (!v.conheceFesta) errors.push('Conte se você já conhece a festa.');
  if (v.conheceFesta === 'Já participei' && !v.edicoes) errors.push('Escolha em quantas edições você já participou.');
  if (!v.consent) errors.push('Para enviar, é preciso concordar com o uso das informações.');

  return { values: v, errors };
}

// ---------------------------------------------------------------------------
// Admin summary
// ---------------------------------------------------------------------------

function tally(list, field, order) {
  const map = {};
  list.forEach((r) => {
    const k = r[field];
    if (!k) return;
    map[k] = (map[k] || 0) + 1;
  });
  const keys = order ? order.filter((o) => map[o] !== undefined) : Object.keys(map).sort((a, b) => map[b] - map[a]);
  return keys.map((k) => ({ label: k, count: map[k] }));
}

function tallyFreeText(list, field, limit) {
  const map = {};
  list.forEach((r) => {
    const raw = String(r[field] || '').trim();
    if (!raw) return;
    const key = raw.toLowerCase();
    map[key] = map[key] || { label: raw, count: 0 };
    map[key].count += 1;
  });
  return Object.values(map).sort((a, b) => b.count - a.count).slice(0, limit);
}

function withPct(rows, total) {
  return rows.map((r) => ({ ...r, pct: total ? Math.round((r.count / total) * 1000) / 10 : 0 }));
}

function buildSummary(db) {
  const list = Object.values(db.pesquisa || {}).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const total = list.length;

  // Cross with ticket buyers (paid, non-courtesy) by phone / e-mail.
  const orders = Object.values(db.orders || {}).filter((o) => o.status === 'paid' && !o.isCourtesy);
  const buyerPhones = new Set(orders.map((o) => phoneKey(o.buyerPhone)).filter(Boolean));
  const buyerEmails = new Set(orders.map((o) => String(o.buyerEmail || '').trim().toLowerCase()).filter(Boolean));
  const attendedOrderIds = new Set();
  Object.values(db.tickets || {}).forEach((t) => { if (t.status === 'used') attendedOrderIds.add(t.orderId); });
  const attendedPhones = new Set();
  const attendedEmails = new Set();
  orders.forEach((o) => {
    if (!attendedOrderIds.has(o.id)) return;
    attendedPhones.add(phoneKey(o.buyerPhone));
    attendedEmails.add(String(o.buyerEmail || '').trim().toLowerCase());
  });

  const rows = list.map((r) => {
    const pk = phoneKey(r.whatsapp);
    const isBuyer = (pk && buyerPhones.has(pk)) || (r.email && buyerEmails.has(r.email));
    const attended = (pk && attendedPhones.has(pk)) || (r.email && attendedEmails.has(r.email));
    return { ...r, isBuyer: Boolean(isBuyer), attended: Boolean(attended) };
  });

  const promoters = list.filter((r) => r.nps !== null && r.nps >= 9).length;
  const detractors = list.filter((r) => r.nps !== null && r.nps <= 6).length;
  const npsCount = list.filter((r) => r.nps !== null && r.nps !== undefined).length;
  const optIn = list.filter((r) => r.aceitaNovidades).length;
  const christian = list.filter((r) => r.cristao === 'Sim').length;
  const answeredChristian = list.filter((r) => r.cristao && r.cristao !== 'Prefiro não responder').length;
  const church = list.filter((r) => r.frequentaIgreja === 'Sim').length;

  return {
    total,
    rows,
    kpis: {
      total,
      buyers: rows.filter((r) => r.isBuyer).length,
      attended: rows.filter((r) => r.attended).length,
      optIn,
      christianPct: answeredChristian ? Math.round((christian / answeredChristian) * 1000) / 10 : 0,
      churchPct: total ? Math.round((church / total) * 1000) / 10 : 0,
      nps: npsCount ? Math.round(((promoters - detractors) / npsCount) * 100) : null,
      npsCount,
    },
    blocks: [
      { title: 'Faixa etária', rows: withPct(tally(list, 'faixaEtaria', OPCOES.faixaEtaria), total) },
      { title: 'Gênero', rows: withPct(tally(list, 'genero', OPCOES.genero), total) },
      { title: 'É cristão?', rows: withPct(tally(list, 'cristao', OPCOES.cristao), total) },
      { title: 'Frequenta igreja?', rows: withPct(tally(list, 'frequentaIgreja', OPCOES.frequentaIgreja), total) },
      { title: 'Já conhece a festa?', rows: withPct(tally(list, 'conheceFesta', OPCOES.conheceFesta), total) },
      { title: 'Edições que já participou', rows: withPct(tally(list, 'edicoes', OPCOES.edicoes), total) },
      { title: 'Como conheceu', rows: withPct(tally(list, 'comoConheceu', OPCOES.comoConheceu), total) },
      { title: 'Estado onde mora', rows: withPct(tally(list, 'estado'), total) },
      { title: 'Cidade onde mora (top 10)', rows: withPct(tallyFreeText(list, 'cidade', 10), total) },
      { title: 'Bairro (top 10)', rows: withPct(tallyFreeText(list, 'bairro', 10), total) },
      { title: 'Igreja (top 10)', rows: withPct(tallyFreeText(list, 'igreja', 10), total) },
      { title: 'Origem do link', rows: withPct(tally(list, 'origem'), total) },
    ].filter((b) => b.rows.length > 0),
    sugestoes: list.filter((r) => r.sugestao).slice(0, 30).map((r) => ({ nome: r.nome, texto: r.sugestao, createdAt: r.createdAt })),
    criticas: list.filter((r) => r.critica).slice(0, 50).map((r) => ({ nome: r.nome, texto: r.critica, nps: r.nps, createdAt: r.createdAt })),
  };
}


// ---------------------------------------------------------------------------
// Manual send of the survey to ticket buyers (/admin/pesquisa, "Enviar pesquisa").
// Audience comes from src/publico.js (one entry per person); the message goes
// through the protected WhatsApp queue (src/waFila.js), which also sends the
// e-mail. Who already answered, or already got the link in an earlier send,
// is left out unless the admin unticks it, so nobody is asked twice.
// ---------------------------------------------------------------------------

const MENSAGEM_PADRAO = 'Oi {nome}! Aqui é a Crewolada 🖤 Obrigado por fazer parte da {evento}! '
  + 'Queremos muito saber o que você achou: responde nossa pesquisa rapidinha? Leva uns 2 minutos e ajuda a gente a fazer a próxima ainda melhor. {link}';
const MAX_ENVIADOS = 20000;

const baseUrl = () => (process.env.BASE_URL || 'https://crewolada.com').replace(/\/$/, '');
const linkPesquisa = () => `${baseUrl()}/pesquisa?o=pos-festa`;
const emailKey = (v) => String(v || '').trim().toLowerCase();
const marcaPessoa = (p) => [phoneKey(p.whatsapp) && `f:${phoneKey(p.whatsapp)}`, emailKey(p.email) && `e:${emailKey(p.email)}`].filter(Boolean);

function normalizarEnvio(body = {}) {
  const evento = String(body.evento || '').trim();
  // A form leaves unticked boxes out, so "missing" means "no" once the form says it sent the boxes.
  const doForm = Boolean(body.filtros);
  const marcado = (k, padrao) => (body[k] === undefined ? (doForm ? false : padrao) : body[k] === 'on' || body[k] === '1' || body[k] === true);
  return {
    evento, // '' = every event
    acompanhantes: marcado('acompanhantes', true),
    gratuitos: marcado('gratuitos', false),
    pularRespondidos: marcado('pularRespondidos', true),
    pularJaEnviados: marcado('pularJaEnviados', true),
  };
}

function destinatariosEnvio(db, opts) {
  const fontes = ['pagos'];
  if (opts.acompanhantes) fontes.push('participantes');
  if (opts.gratuitos) fontes.push('gratuitos');
  const lista = publico.montarPublico(db, { fontes, eventos: opts.evento ? [opts.evento] : [] });

  const respondidos = new Set();
  Object.values(db.pesquisa || {}).forEach((r) => marcaPessoa(r).forEach((k) => respondidos.add(k)));
  const jaEnviados = new Set(((db.pesquisaEnvio && db.pesquisaEnvio.enviados) || []).map(String));
  // Whose WhatsApp was cancelled before it went out (e.g. "Cancelar fila") never got
  // the survey: they can receive it again. Email-only people are not in the queue.
  const itens = (db.waEnvio && db.waEnvio.itens) || [];
  const lotesPesquisa = new Set(((db.waEnvio && db.waEnvio.lotes) || []).filter((l) => l.origem === 'pesquisa').map((l) => l.id));
  const chave = (i) => phoneKey(i.whatsapp);
  const naFila = new Set(itens.filter((i) => lotesPesquisa.has(i.loteId) && ['enviado', 'pendente', 'falha'].includes(i.status)).map(chave));
  itens.forEach((i) => {
    if (!lotesPesquisa.has(i.loteId) || i.status !== 'cancelado' || naFila.has(chave(i))) return;
    jaEnviados.delete(`f:${chave(i)}`);
    if (i.email) jaEnviados.delete(`e:${emailKey(i.email)}`);
  });

  let respondeu = 0;
  let recebeu = 0;
  const destinatarios = [];
  lista.forEach((p) => {
    const marcas = marcaPessoa(p);
    if (opts.pularRespondidos && marcas.some((k) => respondidos.has(k))) { respondeu += 1; return; }
    if (opts.pularJaEnviados && marcas.some((k) => jaEnviados.has(k))) { recebeu += 1; return; }
    destinatarios.push(p);
  });
  return { destinatarios, puladosRespondidos: respondeu, puladosJaEnviados: recebeu, totalPublico: lista.length };
}

const pendentesPesquisa = (db) => {
  const lotes = new Set(((db.waEnvio && db.waEnvio.lotes) || []).filter((l) => l.origem === 'pesquisa').map((l) => l.id));
  return ((db.waEnvio && db.waEnvio.itens) || []).filter((i) => i.status === 'pendente' && lotes.has(i.loteId));
};

async function adiantarPendentes() {
  let n = 0;
  await store.withDb((db) => {
    pendentesPesquisa(db).forEach((i) => { i.prioridade = true; n += 1; });
    if (n && db.waEnvio) db.waEnvio.proximoEnvioEm = null;
  });
  if (n) await require('./automacoes').liberarMassa();
  return n;
}

function previaEnvio(db, body) {
  const opts = normalizarEnvio(body);
  const r = destinatariosEnvio(db, opts);
  return {
    total: r.destinatarios.length,
    comWhatsapp: r.destinatarios.filter((p) => p.whatsapp).length,
    soEmail: r.destinatarios.filter((p) => !p.whatsapp && p.email).length,
    puladosRespondidos: r.puladosRespondidos,
    puladosJaEnviados: r.puladosJaEnviados,
    naFila: pendentesPesquisa(db).length,
    exemplo: r.destinatarios.slice(0, 6).map((p) => p.nome || 'Sem nome'),
  };
}

function painelEnvio(db) {
  const e = db.pesquisaEnvio || {};
  const fila = waFila.resumo(db);
  return {
    mensagemPadrao: (e.ultimaMensagem || MENSAGEM_PADRAO),
    link: linkPesquisa(),
    eventos: publico.eventosComPedidos(db),
    fila,
    // Progress of each survey send, matched to its batch in the WhatsApp queue.
    historico: (e.historico || []).slice(0, 10).map((h) => {
      const lote = fila.lotes.find((l) => l.id === h.loteId)
        || (!h.loteId && fila.lotes.find((l) => l.origem === 'pesquisa' && Math.abs(Date.parse(l.criadoEm) - Date.parse(h.em)) < 120000));
      return { ...h, lote: lote || null };
    }),
  };
}

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

function registerPesquisaRoutes(app, { requireAdminAuth, eventInfo, formatDatetimeBrasiliaDisplay }) {
  const formBase = { eventInfo, opcoes: OPCOES, estados: ESTADOS };

  app.get('/pesquisa', (req, res) => {
    const origem = clean(req.query.o || req.query.origem, 30).toLowerCase().replace(/[^a-z0-9_-]/g, '');
    res.render('pesquisa_form', { ...formBase, errors: [], v: { origem } });
  });

  app.post('/pesquisa', async (req, res) => {
    // Honeypot: real people never fill the hidden "website" field.
    if (req.body.website) return res.render('pesquisa_obrigado', { eventInfo });
    // Behind the hosting proxy req.ip is the proxy itself, so use the forwarded client address.
    const clientIp = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.ip;
    if (rateLimited(clientIp)) {
      return res.status(429).render('pesquisa_form', {
        ...formBase, errors: ['Muitas tentativas em pouco tempo. Tente de novo mais tarde.'], v: {},
      });
    }

    const { values, errors } = validate(req.body);
    if (errors.length) {
      return res.status(400).render('pesquisa_form', { ...formBase, errors, v: values });
    }

    const key = phoneKey(values.whatsapp);
    const now = new Date().toISOString();
    await store.withDb((db) => {
      db.pesquisa = db.pesquisa || {};
      const existing = Object.values(db.pesquisa).find((r) => phoneKey(r.whatsapp) === key);
      if (existing) {
        Object.assign(existing, values, { updatedAt: now, consentAt: now });
      } else {
        const id = crypto.randomUUID();
        db.pesquisa[id] = { id, ...values, createdAt: now, updatedAt: now, consentAt: now };
      }
    });

    return res.render('pesquisa_obrigado', { eventInfo });
  });

  app.get('/admin/pesquisa', requireAdminAuth, (req, res) => {
    const db = store.load();
    const summary = buildSummary(db);
    summary.rows = summary.rows.map((r) => ({ ...r, createdAtLabel: formatDatetimeBrasiliaDisplay(r.createdAt) }));
    res.render('admin_pesquisa', {
      eventInfo, s: summary, baseUrl: process.env.BASE_URL || '',
      envio: painelEnvio(db),
      envioOk: clean(req.query.envioOk, 300),
      envioErro: clean(req.query.envioErro, 300),
      fmt: (iso) => formatDatetimeBrasiliaDisplay(iso),
    });
  });

  app.get('/admin/pesquisa/exportar.csv', requireAdminAuth, (req, res) => {
    const db = store.load();
    const { rows } = buildSummary(db);
    const head = [
      'Data', 'Nome', 'WhatsApp', 'E-mail', 'Faixa etária', 'Gênero', 'Cristão', 'Frequenta igreja', 'Igreja',
      'Estado', 'Cidade', 'Bairro', 'Conhece a festa', 'Edições', 'Como conheceu', 'Nota (0-10)', 'O que quer ver', 'Crítica ou sugestão', 'Instagram',
      'Aceita novidades', 'Comprou ingresso', 'Compareceu', 'Origem do link',
    ];
    const lines = [head.map(csvCell).join(';')];
    rows.forEach((r) => {
      lines.push([
        formatDatetimeBrasiliaDisplay(r.createdAt), r.nome, r.whatsapp, r.email, r.faixaEtaria, r.genero, r.cristao,
        r.frequentaIgreja, r.igreja, r.estado, r.cidade, r.bairro, r.conheceFesta, r.edicoes, r.comoConheceu,
        r.nps === null || r.nps === undefined ? '' : r.nps, r.sugestao, r.critica, r.instagram,
        r.aceitaNovidades ? 'Sim' : 'Não', r.isBuyer ? 'Sim' : 'Não', r.attended ? 'Sim' : 'Não', r.origem,
      ].map(csvCell).join(';'));
    });
    res.set('Content-Type', 'text/csv; charset=utf-8');
    res.set('Content-Disposition', 'attachment; filename="pesquisa-publico.csv"');
    res.send('﻿' + lines.join('\r\n'));
  });

  app.post('/admin/pesquisa/envio/previa', requireAdminAuth, (req, res) => {
    res.json(previaEnvio(store.load(), req.body));
  });

  app.post('/admin/pesquisa/envio', requireAdminAuth, async (req, res) => {
    let mensagem = String(req.body.mensagem || '').trim().slice(0, 2000);
    if (!mensagem) return res.redirect('/admin/pesquisa?envioErro=' + encodeURIComponent('Escreva a mensagem.') + '#enviar');
    // The link is the whole point of the message: add it if the admin removed it.
    if (!/{{?\s*link\s*}}?/.test(mensagem)) mensagem += ' {link}';
    // Double braces so the AI rewording (src/waFila.js) drops any version that loses {{link}} or {{nome}}.
    mensagem = mensagem.replace(/(^|[^{]){\s*(\w+)\s*}(?!})/g, '$1{{$2}}');

    const opts = normalizarEnvio(req.body);
    // Survey messages already waiting from an earlier send jump ahead too and start now.
    const adiantadas = await adiantarPendentes();
    const db = store.load();
    const { destinatarios } = destinatariosEnvio(db, opts);
    if (!destinatarios.length) {
      if (adiantadas) {
        return res.redirect('/admin/pesquisa?envioOk=' + encodeURIComponent(`${adiantadas} mensagem(ns) da pesquisa que já estavam na fila passaram na frente e começam a sair agora.`) + '#enviar');
      }
      return res.redirect('/admin/pesquisa?envioErro=' + encodeURIComponent('Ninguém para receber com esses filtros.') + '#enviar');
    }
    const ev = opts.evento ? publico.eventosComPedidos(db).find((x) => x.id === opts.evento) : null;
    const nomeEvento = ev ? ev.name : 'Crewolada';

    const r = await waFila.enfileirar({
      origem: 'pesquisa',
      titulo: `Pesquisa de satisfação · ${nomeEvento}`,
      template: mensagem,
      destinatarios: destinatarios.map((p) => ({ nome: p.nome, whatsapp: p.whatsapp, email: p.email })),
      varsBase: { link: linkPesquisa(), evento: nomeEvento },
      imediato: true,
    });

    const now = new Date().toISOString();
    await store.withDb((d) => {
      d.pesquisaEnvio = d.pesquisaEnvio || {};
      const enviados = new Set((d.pesquisaEnvio.enviados || []).map(String));
      destinatarios.forEach((p) => marcaPessoa(p).forEach((k) => enviados.add(k)));
      d.pesquisaEnvio.enviados = [...enviados].slice(-MAX_ENVIADOS);
      d.pesquisaEnvio.ultimaMensagem = String(req.body.mensagem || '').trim().slice(0, 2000);
      d.pesquisaEnvio.historico = [{
        id: crypto.randomUUID(), loteId: r.loteId, em: now, evento: nomeEvento, total: destinatarios.length,
        whatsapp: r.fila, soEmail: r.emailSo, ignorados: r.ignorados,
      }, ...(d.pesquisaEnvio.historico || [])].slice(0, 30);
    });

    const ok = `${r.fila} na fila do WhatsApp (com e-mail junto)${r.emailSo ? `, ${r.emailSo} só por e-mail` : ''}${r.ignorados ? `, ${r.ignorados} pediram para sair` : ''}.`;
    return res.redirect('/admin/pesquisa?envioOk=' + encodeURIComponent(ok) + '#enviar');
  });

  app.post('/admin/pesquisa/:id/excluir', requireAdminAuth, async (req, res) => {
    await store.withDb((db) => {
      if (db.pesquisa) delete db.pesquisa[req.params.id];
    });
    res.redirect('/admin/pesquisa');
  });
}

module.exports = { registerPesquisaRoutes, buildSummary, validate, OPCOES, previaEnvio, destinatariosEnvio, normalizarEnvio };
