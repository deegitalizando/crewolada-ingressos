const fs = require('fs');
const path = require('path');
const { EVENTS, orderEventId, getEventById, currentEvent } = require('./event');
const { normalizePhone } = require('./n8n');

// ---------------------------------------------------------------------------
// Audience builder for the campaigns of /admin/mensagens (WhatsApp and e-mail):
// every lead the site has, filtered by
//   - where they came from (bought, free ticket, companion, started the purchase
//     and never paid, music, raffle, survey, invitations, affiliates);
//   - event (only people from these events / leave out who has a ticket for those);
//   - state (UF): from the form when there is one (invitations), otherwise from
//     the DDD of the WhatsApp number;
//   - period: only records created between two dates;
//   - channel: only who has WhatsApp, or only who has an e-mail.
// One entry per person (same WhatsApp or same e-mail = same person).
// ---------------------------------------------------------------------------

const FONTES = {
  pagos: 'Compraram ingresso',
  gratuitos: 'Cortesias e inscrições gratuitas',
  participantes: 'Acompanhantes (nome no ingresso de outra pessoa)',
  pendentes: 'Iniciaram a compra e não finalizaram',
  musica: 'Compraram música personalizada',
  sorteio: 'Participaram de sorteio',
  pesquisa: 'Responderam a pesquisa',
  contatos: 'Pediram a Crewolada para um evento (convites)',
  afiliados: 'Afiliados',
};
const GRUPOS_FONTES = [
  { titulo: 'Ingressos', fontes: ['pagos', 'gratuitos', 'participantes', 'pendentes'] },
  { titulo: 'Outros contatos', fontes: ['musica', 'sorteio', 'pesquisa', 'contatos', 'afiliados'] },
];
const FONTES_DE_EVENTO = ['pagos', 'gratuitos', 'participantes', 'pendentes'];

// DDD -> UF (Anatel).
const DDD_UF = {};
[
  ['SP', '11 12 13 14 15 16 17 18 19'], ['RJ', '21 22 24'], ['ES', '27 28'], ['MG', '31 32 33 34 35 37 38'],
  ['PR', '41 42 43 44 45 46'], ['SC', '47 48 49'], ['RS', '51 53 54 55'], ['DF', '61'], ['GO', '62 64'],
  ['TO', '63'], ['MT', '65 66'], ['MS', '67'], ['AC', '68'], ['RO', '69'], ['BA', '71 73 74 75 77'],
  ['SE', '79'], ['PE', '81 87'], ['AL', '82'], ['PB', '83'], ['RN', '84'], ['CE', '85 88'], ['PI', '86 89'],
  ['PA', '91 93 94'], ['AM', '92 97'], ['RR', '95'], ['AP', '96'], ['MA', '98 99'],
].forEach(([uf, ddds]) => ddds.split(' ').forEach((d) => { DDD_UF[d] = uf; }));
const UFS = [...new Set(Object.values(DDD_UF))].sort();

const isGratuito = (o) => o.isCourtesy || o.isFree || o.productId === 'gratuito';
const digits = (v) => String(v || '').replace(/\D/g, '');
const phoneKey = (v) => { const d = digits(v); return d.length >= 10 ? normalizePhone(d) : ''; };
const emailKey = (v) => { const e = String(v || '').trim().toLowerCase(); return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 120 ? e : ''; };
// Only Brazilian numbers (55 + DDD) have a state.
const ufDoTelefone = (numero) => (String(numero || '').startsWith('55') && numero.length >= 12 ? DDD_UF[numero.slice(2, 4)] || '' : '');
const dataDe = (r) => (r && (r.createdAt || r.criadoEm || r.updatedAt)) || '';

function lerAfiliados() {
  try {
    const f = path.join(__dirname, '..', 'data', 'afiliados.json');
    return Object.values((JSON.parse(fs.readFileSync(f, 'utf8')) || {}).afiliados || {});
  } catch (err) {
    return [];
  }
}

// Events offered in the filter: every event that has orders, newest first.
function eventosComPedidos(db) {
  const usados = new Map();
  Object.values(db.orders || {}).forEach((o) => {
    if (o.loteName === 'Lote Teste') return;
    const id = orderEventId(o);
    usados.set(id, (usados.get(id) || 0) + 1);
  });
  return [...usados.keys()]
    .map((id) => ({ ...getEventById(id), pedidos: usados.get(id) }))
    .filter((e) => e && e.id)
    .sort((a, b) => String(b.startAt || '').localeCompare(String(a.startAt || '')))
    .map((e) => ({ id: e.id, name: e.name, dateLabel: e.dateLabel, pedidos: e.pedidos, atual: e.id === currentEvent.id }));
}

const DATA_RE = /^\d{4}-\d{2}-\d{2}$/;
function normalizarFiltros(raw = {}, { fontesPadrao = ['pagos', 'gratuitos'] } = {}) {
  const lista = (v) => [].concat(v || []).map(String).filter(Boolean);
  const fontes = lista(raw.fontes).filter((f) => FONTES[f]);
  const data = (v) => (DATA_RE.test(String(v || '')) ? String(v) : '');
  return {
    fontes: fontes.length ? fontes : fontesPadrao,
    eventos: lista(raw.eventos), // empty = every event
    excluirEventos: lista(raw.excluirEventos), // who has a ticket for these is left out
    estados: lista(raw.estados).map((u) => u.toUpperCase()).filter((u) => UFS.includes(u)), // empty = every state
    de: data(raw.de),
    ate: data(raw.ate),
    canal: ['whatsapp', 'email'].includes(raw.canal) ? raw.canal : '',
  };
}

// Brasilia dates: "2026-12-01" .. "2026-12-31" inclusive.
function noPeriodo(f) {
  if (!f.de && !f.ate) return () => true;
  const ini = f.de ? Date.parse(`${f.de}T00:00:00-03:00`) : -Infinity;
  const fim = f.ate ? Date.parse(`${f.ate}T23:59:59.999-03:00`) : Infinity;
  return (quando) => {
    const t = Date.parse(quando || '');
    return Number.isFinite(t) && t >= ini && t <= fim;
  };
}

// optout: { whatsapp: Set, email: Set } — who asked not to receive on each channel.
function montarPublico(db, filtrosRaw, { optout } = {}) {
  const f = normalizarFiltros(filtrosRaw);
  const fontes = new Set(f.fontes);
  const eventoOk = (o) => !f.eventos.length || f.eventos.includes(orderEventId(o));
  const periodoOk = noPeriodo(f);

  // Who already has a (live) ticket for an excluded event.
  const excPhones = new Set();
  const excEmails = new Set();
  if (f.excluirEventos.length) {
    Object.values(db.orders || {}).forEach((o) => {
      if (o.status !== 'paid' || !f.excluirEventos.includes(orderEventId(o))) return;
      excPhones.add(phoneKey(o.buyerPhone)); excEmails.add(emailKey(o.buyerEmail));
    });
    Object.values(db.tickets || {}).forEach((t) => {
      const o = (db.orders || {})[t.orderId];
      if (!o || o.status !== 'paid' || t.status === 'cancelled' || !f.excluirEventos.includes(orderEventId(o))) return;
      excPhones.add(phoneKey(t.participantPhone)); excEmails.add(emailKey(t.participantEmail));
    });
    excPhones.delete(''); excEmails.delete('');
  }

  // "Started and didn't finish": leave out whoever paid for that same event later.
  const pagouNoEvento = new Set();
  Object.values(db.orders || {}).forEach((o) => {
    if (o.status !== 'paid') return;
    const ev = orderEventId(o);
    const p = phoneKey(o.buyerPhone); const e = emailKey(o.buyerEmail);
    if (p) pagouNoEvento.add(`${ev}|${p}`);
    if (e) pagouNoEvento.add(`${ev}|${e}`);
  });

  const pessoas = [];
  const porFone = new Map();
  const porEmail = new Map();
  const add = (nome, fone, email, origem, { evento = '', uf = '', quando = '' } = {}) => {
    if (!periodoOk(quando)) return;
    const p = phoneKey(fone);
    const e = emailKey(email);
    if (!p && !e) return;
    let pessoa = (p && porFone.get(p)) || (e && porEmail.get(e));
    if (!pessoa) {
      pessoa = { nome: String(nome || '').trim().slice(0, 80), whatsapp: p, email: e, uf: '', origens: new Set(), eventos: new Set() };
      pessoas.push(pessoa);
    }
    if (!pessoa.nome && nome) pessoa.nome = String(nome).trim().slice(0, 80);
    if (!pessoa.whatsapp && p) pessoa.whatsapp = p;
    if (!pessoa.email && e) pessoa.email = e;
    if (!pessoa.uf && UFS.includes(String(uf).toUpperCase())) pessoa.uf = String(uf).toUpperCase();
    if (pessoa.whatsapp) porFone.set(pessoa.whatsapp, pessoa);
    if (pessoa.email) porEmail.set(pessoa.email, pessoa);
    pessoa.origens.add(origem);
    if (evento) pessoa.eventos.add(evento);
  };

  Object.values(db.orders || {}).forEach((o) => {
    if (o.loteName === 'Lote Teste' || !eventoOk(o)) return;
    const evId = orderEventId(o);
    const extra = { evento: getEventById(evId).name, quando: dataDe(o) };
    const pago = o.status === 'paid';
    if (pago && !isGratuito(o) && fontes.has('pagos')) add(o.buyerName, o.buyerPhone, o.buyerEmail, 'pagos', extra);
    if (pago && isGratuito(o) && fontes.has('gratuitos')) add(o.buyerName, o.buyerPhone, o.buyerEmail, 'gratuitos', extra);
    if (['pending', 'rejected'].includes(o.status) && fontes.has('pendentes')) {
      const p = phoneKey(o.buyerPhone); const e = emailKey(o.buyerEmail);
      if ((p && pagouNoEvento.has(`${evId}|${p}`)) || (e && pagouNoEvento.has(`${evId}|${e}`))) return;
      add(o.buyerName, o.buyerPhone, o.buyerEmail, 'pendentes', extra);
    }
  });
  if (fontes.has('participantes')) {
    Object.values(db.tickets || {}).forEach((t) => {
      const o = (db.orders || {})[t.orderId];
      if (!o || o.status !== 'paid' || o.loteName === 'Lote Teste' || !eventoOk(o) || !t.participantName || t.status === 'cancelled') return;
      add(t.participantName, t.participantPhone, t.participantEmail, 'participantes', { evento: getEventById(orderEventId(o)).name, quando: dataDe(o) });
    });
  }
  if (fontes.has('musica')) Object.values(db.musicaPedidos || {}).forEach((p) => add(p.nome, String(p.remoteJid || '').split('@')[0], p.email, 'musica', { quando: dataDe(p) }));
  if (fontes.has('sorteio')) {
    const s = db.sorteio || {};
    Object.values(s.inscritos || {}).forEach((i) => add(i.nome, i.whatsapp, i.email, 'sorteio', { quando: dataDe(i) }));
    (s.arquivados || []).forEach((a) => Object.values((a && a.inscritos) || {}).forEach((i) => add(i.nome, i.whatsapp, i.email, 'sorteio', { quando: dataDe(i) })));
  }
  if (fontes.has('pesquisa')) Object.values(db.pesquisa || {}).forEach((r) => add(r.nome, r.whatsapp, r.email, 'pesquisa', { quando: dataDe(r) }));
  if (fontes.has('contatos')) Object.values(db.contatos || {}).forEach((c) => add(c.nome, c.whatsapp, c.email, 'contatos', { uf: c.uf, quando: dataDe(c) }));
  if (fontes.has('afiliados')) lerAfiliados().forEach((a) => add(a.nome, a.whatsapp, a.email, 'afiliados', { quando: dataDe(a) }));

  const optWa = (optout && optout.whatsapp) || new Set(((db.automacoes && db.automacoes.optout) || []).map(String));
  const optEmail = (optout && optout.email) || new Set(((db.emailCampanha && db.emailCampanha.optout) || []).map(String));
  return pessoas
    .map((p) => ({ ...p, uf: p.uf || ufDoTelefone(p.whatsapp) }))
    .filter((p) => !(p.whatsapp && excPhones.has(p.whatsapp)) && !(p.email && excEmails.has(p.email)))
    .filter((p) => !f.estados.length || f.estados.includes(p.uf))
    // Channel: who opted out of a channel loses only that channel.
    .map((p) => ({ ...p, whatsapp: optWa.has(p.whatsapp) ? '' : p.whatsapp, email: optEmail.has(p.email) ? '' : p.email }))
    .filter((p) => (f.canal === 'whatsapp' ? p.whatsapp : f.canal === 'email' ? p.email : p.whatsapp || p.email))
    .map((p) => ({ ...p, origens: [...p.origens], eventos: [...p.eventos] }));
}

function resumoPublico(db, filtros) {
  const lista = montarPublico(db, filtros);
  const porUf = {};
  lista.forEach((p) => { const k = p.uf || '?'; porUf[k] = (porUf[k] || 0) + 1; });
  return {
    total: lista.length,
    comWhatsapp: lista.filter((p) => p.whatsapp).length,
    comEmail: lista.filter((p) => p.email).length,
    soEmail: lista.filter((p) => !p.whatsapp).length,
    porUf: Object.entries(porUf).sort((a, b) => b[1] - a[1]).slice(0, 8),
    exemplo: lista.slice(0, 6).map((p) => `${p.nome || 'Sem nome'}${p.uf ? ` · ${p.uf}` : ''}${p.eventos.length ? ` (${p.eventos.slice(0, 2).join(', ')})` : ''}`),
  };
}

// States that have someone in the full base (for the filter checkboxes), most people first.
function estadosDisponiveis(db) {
  const conta = {};
  montarPublico(db, { fontes: Object.keys(FONTES) }).forEach((p) => { if (p.uf) conta[p.uf] = (conta[p.uf] || 0) + 1; });
  return Object.entries(conta).sort((a, b) => b[1] - a[1]).map(([uf, total]) => ({ uf, total }));
}

const fmtData = (d) => d.split('-').reverse().join('/');
function descreverFiltros(filtros) {
  const f = normalizarFiltros(filtros);
  const partes = [f.fontes.map((x) => FONTES[x]).join(', ')];
  partes.push(f.eventos.length ? f.eventos.map((id) => getEventById(id).name).join(', ') : 'todos os eventos');
  if (f.excluirEventos.length) partes.push(`sem quem tem ingresso de ${f.excluirEventos.map((id) => getEventById(id).name).join(', ')}`);
  if (f.estados.length) partes.push(`estados: ${f.estados.join(', ')}`);
  if (f.de || f.ate) partes.push(`período: ${f.de ? fmtData(f.de) : '…'} a ${f.ate ? fmtData(f.ate) : 'hoje'}`);
  return partes.join(' · ');
}

module.exports = {
  FONTES, GRUPOS_FONTES, FONTES_DE_EVENTO, UFS, eventosComPedidos, montarPublico, resumoPublico,
  normalizarFiltros, descreverFiltros, estadosDisponiveis, lerAfiliados, ufDoTelefone, EVENTS,
};
