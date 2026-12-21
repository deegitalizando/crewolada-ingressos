const store = require('./store');
const { orderEventId, getEventById } = require('./event');
const { calcTotals, MARCAS, STATUS: ORC_STATUS } = require('./orcamentos');

// ---------------------------------------------------------------------
// /admin/relatorios: one page with the numbers of a period (sales,
// requests for a quote, quotes) plus CSV downloads of each list.
// Dates are Brasilia days (UTC-3, no DST since 2019).
// ---------------------------------------------------------------------

const BRT_MS = 3 * 60 * 60 * 1000;
const dayKey = (iso) => {
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? '' : new Date(t - BRT_MS).toISOString().slice(0, 10);
};
const todayKey = () => dayKey(new Date().toISOString());
const addDays = (key, n) => new Date(Date.parse(`${key}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const isKey = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
const dayBr = (key) => (key ? `${key.slice(8, 10)}/${key.slice(5, 7)}/${key.slice(0, 4)}` : '');

const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const brl = (n) => `R$ ${Number(n || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pctLabel = (part, total) => (total > 0 ? `${Math.round((part / total) * 1000) / 10}%`.replace('.', ',') : '-');

const CONTATO_STATUS = { novo: 'Novo', 'em-conversa': 'Em conversa', fechado: 'Fechado', descartado: 'Descartado' };
const PAGAMENTO = { pix: 'Pix', account_money: 'Saldo Mercado Pago', debit_card: 'Cartão de débito' };
const pagamentoLabel = (o) => {
  if (o.isCourtesy) return 'Cortesia';
  const id = String(o.paymentMethodId || '');
  if (!id) return 'Não informado';
  return PAGAMENTO[id] || (/visa|master|elo|amex|hiper|cabal/.test(id) ? 'Cartão de crédito' : id);
};

// Period from the query string. Presets: 7, 30, mes, ano, tudo (default 30).
function periodo(query) {
  const hoje = todayKey();
  let de;
  let ate = hoje;
  let preset = String(query.p || '');
  if (isKey(query.de) || isKey(query.ate)) {
    de = isKey(query.de) ? query.de : '2000-01-01';
    ate = isKey(query.ate) ? query.ate : hoje;
    if (de > ate) [de, ate] = [ate, de];
    preset = '';
  } else if (preset === '7') de = addDays(hoje, -6);
  else if (preset === 'mes') de = `${hoje.slice(0, 7)}-01`;
  else if (preset === 'ano') de = `${hoje.slice(0, 4)}-01-01`;
  else if (preset === 'tudo') de = '2000-01-01';
  else { preset = '30'; de = addDays(hoje, -29); }
  const label = preset === 'tudo' ? 'Todo o período' : `${dayBr(de)} a ${dayBr(ate)}`;
  return { de, ate, preset, label, inside: (iso) => { const k = dayKey(iso); return k && k >= de && k <= ate; } };
}

function countBy(list, fn) {
  const m = new Map();
  list.forEach((x) => { const k = fn(x) || 'Não informado'; m.set(k, (m.get(k) || 0) + 1); });
  return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([label, n]) => ({ label, n, pct: pctLabel(n, list.length) }));
}

// When an order counts as sold: payment date, falling back to creation.
const quandoPago = (o) => o.paidAt || o.createdAt;

function vendasDoPeriodo(db, per) {
  return Object.values(db.orders || {})
    .filter((o) => o.loteName !== 'Lote Teste')
    .filter((o) => (o.status === 'paid' || o.status === 'cancelled') && per.inside(quandoPago(o)));
}

function buildRelatorios(db, per) {
  // ---- ticket sales ---------------------------------------------------
  const vendas = vendasDoPeriodo(db, per);
  const pagos = vendas.filter((o) => o.status === 'paid' && !o.isCourtesy);
  const cancelados = vendas.filter((o) => o.status === 'cancelled' && !o.isCourtesy);
  const cortesias = vendas.filter((o) => o.status === 'paid' && o.isCourtesy);
  const qtd = (o) => Number(o.quantity || 0) || (o.items || []).reduce((s, i) => s + Number(i.qty || 0), 0);
  const faturamento = round2(pagos.reduce((s, o) => s + Number(o.totalAmount || 0), 0));
  const reembolsado = round2(cancelados.reduce((s, o) => s + Number((o.refund && o.refund.amount) || 0), 0));

  const porEventoMap = new Map();
  vendas.forEach((o) => {
    const id = orderEventId(o);
    const ev = getEventById(id);
    const row = porEventoMap.get(id) || { nome: `${ev.name} · ${ev.dateLabel}`, pedidos: 0, ingressos: 0, cortesias: 0, faturamento: 0, cancelados: 0 };
    if (o.status === 'cancelled') row.cancelados += 1;
    else if (o.isCourtesy) row.cortesias += qtd(o);
    else { row.pedidos += 1; row.ingressos += qtd(o); row.faturamento += Number(o.totalAmount || 0); }
    porEventoMap.set(id, row);
  });
  const porEvento = [...porEventoMap.values()]
    .sort((a, b) => b.faturamento - a.faturamento)
    .map((r) => ({ ...r, faturamentoLabel: brl(r.faturamento) }));

  const porDiaMap = new Map();
  pagos.forEach((o) => {
    const k = dayKey(quandoPago(o));
    const r = porDiaMap.get(k) || { key: k, ingressos: 0, faturamento: 0 };
    r.ingressos += qtd(o);
    r.faturamento += Number(o.totalAmount || 0);
    porDiaMap.set(k, r);
  });
  const porDia = [...porDiaMap.values()].sort((a, b) => a.key.localeCompare(b.key));
  const maxDia = Math.max(1, ...porDia.map((d) => d.faturamento));

  const ingressos = pagos.reduce((s, o) => s + qtd(o), 0);
  const vendasR = {
    pedidos: pagos.length,
    ingressos,
    faturamento: brl(faturamento),
    ticketMedio: brl(pagos.length ? faturamento / pagos.length : 0),
    cortesias: cortesias.reduce((s, o) => s + qtd(o), 0),
    cancelados: cancelados.length,
    reembolsado: brl(reembolsado),
    porEvento,
    porPagamento: countBy(pagos, pagamentoLabel),
    porDia: porDia.map((d) => ({ label: dayBr(d.key).slice(0, 5), ingressos: d.ingressos, valor: brl(d.faturamento), h: Math.max(2, Math.round((d.faturamento / maxDia) * 100)) })),
  };

  // ---- requests for a quote (/contato) ---------------------------------
  const pedidos = Object.values(db.contatos || {}).filter((c) => per.inside(c.createdAt));
  const orcamentosTodos = Object.values(db.orcamentos || {});
  const respondidos = pedidos.filter((c) => orcamentosTodos.some((o) => o.conviteId === c.id && (o.envios || []).length));
  // Time from the request to the first quote sent, in hours.
  const tempos = respondidos.map((c) => {
    const envios = orcamentosTodos.filter((o) => o.conviteId === c.id).flatMap((o) => (o.envios || []).map((e) => new Date(e.at).getTime()));
    return (Math.min(...envios) - new Date(c.createdAt).getTime()) / 3600000;
  }).filter((h) => Number.isFinite(h) && h >= 0);
  const mediaH = tempos.length ? tempos.reduce((s, h) => s + h, 0) / tempos.length : null;
  const tempoLabel = mediaH === null ? '-' : mediaH < 1 ? 'menos de 1h' : mediaH < 48 ? `${Math.round(mediaH)}h` : `${Math.round(mediaH / 24)} dias`;
  const pedidosR = {
    total: pedidos.length,
    semResposta: pedidos.filter((c) => (c.status || 'novo') === 'novo' && !respondidos.includes(c)).length,
    respondidos: respondidos.length,
    taxaResposta: pctLabel(respondidos.length, pedidos.length),
    tempoMedio: tempoLabel,
    comEmail: pedidos.filter((c) => c.email).length,
    porStatus: countBy(pedidos, (c) => CONTATO_STATUS[c.status || 'novo'] || c.status),
    porConvite: countBy(pedidos, (c) => c.convidar),
    porTipo: countBy(pedidos, (c) => c.tipoEvento),
    porUf: countBy(pedidos, (c) => c.uf).slice(0, 8),
  };

  // ---- quotes -------------------------------------------------------------
  const orcs = orcamentosTodos.filter((o) => per.inside(o.createdAt));
  const tot = (list) => round2(list.reduce((s, o) => s + calcTotals(o).total, 0));
  const by = (st) => orcs.filter((o) => o.status === st);
  const decididos = by('aprovado').length + by('recusado').length;
  const porMarca = Object.values(MARCAS).map((m) => {
    const l = orcs.filter((o) => o.marca === m.id);
    const ap = l.filter((o) => o.status === 'aprovado');
    return { label: m.label, n: l.length, aprovados: ap.length, valor: brl(tot(l)), valorAprovado: brl(tot(ap)) };
  });
  const orcR = {
    total: orcs.length,
    rascunhos: by('rascunho').length,
    enviados: by('enviado').length,
    aprovados: by('aprovado').length,
    recusados: by('recusado').length,
    valorTotal: brl(tot(orcs)),
    valorAberto: brl(tot(by('enviado'))),
    valorAprovado: brl(tot(by('aprovado'))),
    taxaAprovacao: pctLabel(by('aprovado').length, decididos),
    ticketMedio: brl(by('aprovado').length ? tot(by('aprovado')) / by('aprovado').length : 0),
    porMarca,
  };

  return { vendas: vendasR, pedidos: pedidosR, orcamentos: orcR };
}

// ---- CSV ---------------------------------------------------------------
const csvCell = (v) => {
  const s = String(v ?? '');
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const money = (n) => round2(n).toFixed(2).replace('.', ',');

function csvVendas(db, per, fmt) {
  const head = ['Data', 'Evento', 'Status', 'Comprador', 'E-mail', 'WhatsApp', 'Lote / produto', 'Ingressos', 'Valor', 'Pagamento', 'Reembolso'];
  const rows = vendasDoPeriodo(db, per)
    .sort((a, b) => String(quandoPago(a)).localeCompare(String(quandoPago(b))))
    .map((o) => {
      const ev = getEventById(orderEventId(o));
      return [fmt(quandoPago(o)), ev.name, o.status === 'cancelled' ? 'Cancelado' : o.isCourtesy ? 'Cortesia' : 'Pago', o.buyerName, o.buyerEmail, o.buyerPhone,
        o.loteName || o.productId || '', Number(o.quantity || 0) || (o.items || []).reduce((s, i) => s + Number(i.qty || 0), 0),
        money(o.isCourtesy ? 0 : o.totalAmount), pagamentoLabel(o), o.refund ? money(o.refund.amount || 0) : ''];
    });
  return [head, ...rows];
}

function csvPedidos(db, per, fmt) {
  const orcs = Object.values(db.orcamentos || {});
  const head = ['Recebido em', 'Status', 'Nome', 'WhatsApp', 'E-mail', 'Quem convidar', 'Tipo de evento', 'Data do evento', 'Cidade', 'UF', 'Público', 'Orçamentos', 'Primeiro envio'];
  const rows = Object.values(db.contatos || {})
    .filter((c) => per.inside(c.createdAt))
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))
    .map((c) => {
      const deste = orcs.filter((o) => o.conviteId === c.id);
      const envios = deste.flatMap((o) => (o.envios || []).map((e) => e.at)).sort();
      return [fmt(c.createdAt), CONTATO_STATUS[c.status || 'novo'] || c.status, c.nome, c.whatsapp, c.email, c.convidar, c.tipoEvento,
        c.dataIndefinida ? 'a definir' : dayBr(c.data), c.cidade, c.uf, c.publico, deste.map((o) => o.numero).join(', '), envios[0] ? fmt(envios[0]) : ''];
    });
  return [head, ...rows];
}

function csvOrcamentos(db, per, fmt) {
  const head = ['Número', 'Criado em', 'Marca', 'Status', 'Cliente', 'WhatsApp', 'E-mail', 'Tipo de evento', 'Data do evento', 'Cidade', 'Total', 'Envios'];
  const rows = Object.values(db.orcamentos || {})
    .filter((o) => per.inside(o.createdAt))
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))
    .map((o) => [o.numero, fmt(o.createdAt), (MARCAS[o.marca] || MARCAS.djdee).label, ORC_STATUS[o.status] || o.status, o.cliente.nome, o.cliente.whatsapp, o.cliente.email,
      o.evento.tipo, dayBr(o.evento.data), o.evento.cidade, money(calcTotals(o).total), (o.envios || []).map((e) => `${e.canal} ${fmt(e.at)}`).join(' | ')]);
  return [head, ...rows];
}

const CSVS = { vendas: csvVendas, 'pedidos-orcamento': csvPedidos, orcamentos: csvOrcamentos };

function registerRelatoriosRoutes(app, { requireAdminAuth, eventInfo, formatDatetimeBrasiliaDisplay }) {
  app.get('/admin/relatorios', requireAdminAuth, (req, res) => {
    const per = periodo(req.query);
    const r = buildRelatorios(store.load(), per);
    const qs = `de=${per.de}&ate=${per.ate}`;
    res.render('admin_relatorios', { eventInfo, per, r, qs, geradoEm: formatDatetimeBrasiliaDisplay(new Date().toISOString()) });
  });

  app.get('/admin/relatorios/:tipo.csv', requireAdminAuth, (req, res) => {
    const build = CSVS[req.params.tipo];
    if (!build) return res.status(404).send('Relatório não encontrado.');
    const per = periodo(req.query);
    const lines = build(store.load(), per, formatDatetimeBrasiliaDisplay).map((row) => row.map(csvCell).join(';'));
    res.set('Content-Type', 'text/csv; charset=utf-8');
    res.set('Content-Disposition', `attachment; filename="${req.params.tipo}-${per.de}-a-${per.ate}.csv"`);
    return res.send('\uFEFF' + lines.join('\r\n'));
  });
}

module.exports = { registerRelatoriosRoutes, buildRelatorios, periodo };
