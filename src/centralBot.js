const crypto = require('crypto');
const axios = require('axios');
const store = require('./store');
const { EVENTS, currentEvent, getEventById, orderEventId, eventForOrder, refundLockedByStart } = require('./event');
const { notifyOrderApproved } = require('./n8n');
const metaWa = require('./metaWa');
const davi = require('./davi');
const push = require('./push');

// ---------------------------------------------------------------------------
// Robô da Crewolada na central de atendimento (WhatsApp oficial da Meta).
//
// The central (Pede Cardápio platform, crewolada.com/bot) receives the WhatsApp
// messages of the Crewolada number and POSTs each one here (X-Deeg-Signature =
// HMAC-SHA256 of the body with the bot API key). We answer by calling the
// central's POST /api/v1/messages with the same key. Text only, so tickets go
// as links to /ingresso/<code> (QR Code + PDF download) and the PDF is also
// re-sent by e-mail.
//
//   - "quero meu ingresso", CPF or e-mail in the message -> finds the tickets
//     (by WhatsApp number, CPF or e-mail) and sends the links;
//   - anything else -> the party's key info (date, place, price, link), at most
//     once every 12 h per person, so a human can take over the conversation.
//   - refund / cancellation request -> checks the 7-day withdrawal right (art. 49
//     CDC, counted from the payment and judged by the date the person ASKED),
//     asks for a "SIM" and only then cancels + refunds in full via Mercado Pago.
//     Only orders bought with this same WhatsApp number are refunded by the bot.
// ---------------------------------------------------------------------------

const PEDIU_INGRESSO = /(ingress|qr ?code|qrcode|bilhete|\bpdf\b|nao (recebi|chegou)|nao veio|comprei|minha entrada|meu convite|inscricao|inscrevi|cortesia|meus ingressos)/;
const EMAIL_RE = /[^\s@<>()]+@[^\s@<>()]+\.[a-z]{2,}/i;
const GENERICA_CADA_MS = 12 * 3600 * 1000;
const MAX_LOG = 300;
const PEDIU_REEMBOLSO = /(reembols|estorn|devolucao|devolve(r)? (o |meu |a )?(dinheiro|valor)|dinheiro de volta|meu dinheiro|desist|arrepend|cancel\w* (a |minha |meu |o |os |meus |esse |essa )?(compra|ingresso|pedido|inscricao)|quero cancelar|cancelamento)/;
const SIM_RE = /^(sim|s|confirmo|confirmar|confirma|pode|pode sim|pode cancelar|isso|ok|quero|sim quero|sim confirmo)$/;
const NAO_RE = /^(nao|n|nao quero|deixa|deixa pra la|mantem|manter|desisti do reembolso|cancela nao)$/;
const REEMBOLSO_ESTADO_MS = 48 * 3600 * 1000; // an open refund conversation expires after 48 h
const JANELA_MS = 23 * 3600 * 1000; // Meta: free text only up to 24 h after the customer's last message

// Approved templates used outside the 24 h window. Parameters can't have line breaks.
const MODELOS = {
  ingresso: {
    name: 'crewolada_ingresso',
    category: 'UTILITY',
    body: 'Olá, {{1}}! Desculpe a demora em responder. Aqui está o seu ingresso da Crewolada: {{2}} . Abra o link para ver o QR Code e baixar o PDF. Na entrada é só mostrar o QR Code.',
    example: ['Maria', 'https://crewolada.com/ingresso/ABC123'],
  },
  retorno: {
    name: 'crewolada_retorno',
    category: 'UTILITY',
    body: 'Olá, {{1}}! Desculpe a demora em responder a sua mensagem para a Crewolada. Se ainda precisar do seu ingresso ou de alguma informação sobre a festa, é só responder esta mensagem que atendemos por aqui.',
    example: ['Maria'],
  },
};
const apiBase = (c) => c.apiUrl.replace(/\/api\/v1\/messages$/, '');

const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const digits = (s) => String(s || '').replace(/\D/g, '');
const suffix = (p) => digits(p).slice(-10);
const baseUrl = () => (process.env.BASE_URL || 'https://crewolada.com').replace(/\/$/, '');
const primeiroNome = (n) => { const p = String(n || '').trim().split(/\s+/)[0] || ''; return p ? p[0].toUpperCase() + p.slice(1).toLowerCase() : ''; };
const brl = (n) => 'R$ ' + Number(n).toFixed(2).replace('.', ',');

function getCentral(db) {
  const c = db.central || {};
  return {
    ativo: c.ativo !== false,
    apiUrl: c.apiUrl || process.env.CENTRAL_API_URL || 'https://cardapio.deegitalizando.com/api/v1/messages',
    apiKey: c.apiKey || process.env.CENTRAL_API_KEY || '',
    genericas: c.genericas && typeof c.genericas === 'object' ? c.genericas : {},
    vistos: Array.isArray(c.vistos) ? c.vistos : [],
    log: Array.isArray(c.log) ? c.log : [],
  };
}

async function mutate(fn) {
  return store.withDb((db) => {
    const c = getCentral(db);
    const raw = db.central || {};
    const out = fn(c, raw);
    // Only what the admin typed is stored; the .env fallbacks are never copied in.
    db.central = { ...raw, genericas: c.genericas, vistos: c.vistos.slice(-500), log: c.log.slice(0, MAX_LOG) };
    return out;
  });
}

async function registrar(entry) {
  await mutate((c) => { c.log.unshift({ ts: new Date().toISOString(), ...entry }); }).catch(() => {});
}

// ---------------------------------------------------------------- tickets

// Paid, live tickets of this person: buyer by phone/CPF/e-mail, or companion named on a ticket.
function acharIngressos(db, { phone, cpf, email }) {
  const ph = phone ? suffix(phone) : '';
  const same = (p, c, e) => (ph && suffix(p) === ph)
    || (cpf && digits(c) === cpf)
    || (email && String(e || '').trim().toLowerCase() === email);
  const achados = [];
  Object.values(db.orders || {}).forEach((o) => {
    if (o.status !== 'paid') return;
    const ev = eventForOrder(o);
    if (ev.cancelledAt) return;
    const vivos = Object.values(db.tickets || {}).filter((t) => t.orderId === o.id && t.status !== 'cancelled')
      .sort((a, b) => (a.drawNumber || 0) - (b.drawNumber || 0));
    if (!vivos.length) return;
    if (same(o.buyerPhone, o.buyerCpf, o.buyerEmail)) { achados.push({ order: o, tickets: vivos, ev }); return; }
    const meus = vivos.filter((t) => t.participantName && same(t.participantPhone, t.participantCpf, t.participantEmail));
    if (meus.length) achados.push({ order: o, tickets: meus, ev, to: { nome: meus[0].participantName, email: meus[0].participantEmail || '', whatsapp: '' } });
  });
  const agora = Date.now();
  const futuro = (ev) => !ev.startAt || Date.parse(ev.startAt) + 6 * 3600000 > agora;
  const proximos = achados.filter((a) => futuro(a.ev));
  return proximos.length ? proximos : achados;
}

function textoIngressos(achados, nome) {
  const linhas = [];
  const total = achados.reduce((n, a) => n + a.tickets.length, 0);
  linhas.push(`Encontrei, ${primeiroNome(nome) || 'tudo certo'}! 🎉 ${total === 1 ? 'Aqui está o seu ingresso' : `Aqui estão os seus ${total} ingressos`}:`);
  achados.forEach((a) => {
    linhas.push(`\n*${a.ev.name}* · ${a.ev.dateLabel}${a.ev.timeLabel ? ` · ${a.ev.timeLabel}` : ''}`);
    a.tickets.forEach((t) => {
      const quem = t.participantName ? ` (${t.participantName})` : '';
      linhas.push(`🎟️ ${baseUrl()}/ingresso/${t.code}${quem}`);
    });
  });
  linhas.push('\nAbra o link para ver o QR Code e baixar o PDF. Na entrada é só mostrar o QR Code 😉 Também reenviei para o seu e-mail.');
  linhas.push(`\n📲 E você pode acessar os seus ingressos a qualquer momento em ${baseUrl()}/meus-ingressos (é só buscar pelo CPF, e-mail ou WhatsApp da compra).`);
  return linhas.join('\n');
}

function textoMusica(nome) {
  const preco = Number(process.env.MUSICA_PRECO || 10);
  return `${primeiroNome(nome) ? primeiroNome(nome) + ', u' : 'U'}ma novidade pra deixar a festa ainda mais sua 🎶 Você pode criar uma *música personalizada com IA*, com o seu nome e a sua história, por ${brl(preco)}: ${baseUrl()}/criesuamusica\n\nQuer que eu te explique como funciona?`;
}

// ---------------------------------------------------------------- refunds

const dataBR = (iso) => new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
const prazoDias = () => Number(deps.refundDays || process.env.REFUND_DAYS || 7);
const ehGratuito = (o) => o.isCourtesy || o.isFree || o.productId === 'gratuito' || !(Number(o.totalAmount) > 0);

// When the payment was confirmed: paidAt (new orders), else when the tickets were issued.
function pagoEm(db, o) {
  if (o.paidAt) return o.paidAt;
  const emitidos = Object.values(db.tickets || {}).filter((t) => t.orderId === o.id && t.createdAt).map((t) => t.createdAt).sort();
  return emitidos[0] || o.createdAt;
}

// The buyer's orders (same WhatsApp number as the purchase) and, for each one, whether the bot may refund it.
function avaliarReembolso(db, phone, pedidoEm) {
  const ph = suffix(phone);
  const pedidos = Object.values(db.orders || {})
    .filter((o) => ph && suffix(o.buyerPhone) === ph && o.loteName !== 'Lote Teste' && ['paid', 'cancelled'].includes(o.status))
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  const itens = pedidos.map((o) => {
    const ev = eventForOrder(o);
    const tickets = Object.values(db.tickets || {}).filter((t) => t.orderId === o.id);
    const pago = pagoEm(db, o);
    const limite = new Date(Date.parse(pago) + prazoDias() * 86400000).toISOString();
    let situacao = 'elegivel';
    if (o.status === 'cancelled') situacao = 'ja_cancelado';
    else if (ehGratuito(o)) situacao = 'gratuito';
    else if (ev.cancelledAt) situacao = 'evento_cancelado';
    else if (tickets.some((t) => t.status === 'used')) situacao = 'usado';
    else if (refundLockedByStart(ev)) situacao = 'evento_iniciado';
    else if (Date.parse(pedidoEm) > Date.parse(limite)) situacao = 'fora_do_prazo';
    return { order: o, ev, tickets: tickets.filter((t) => t.status !== 'cancelled'), pago, limite, situacao };
  });
  // A companion (named on someone else's ticket) can't cancel the buyer's order.
  const acompanhante = !itens.length && Object.values(db.tickets || {}).some((t) => t.status !== 'cancelled' && t.participantPhone && suffix(t.participantPhone) === ph);
  return { itens, acompanhante };
}

const resumoPedido = (i) => `*${i.ev.name}* · ${i.tickets.length || 1} ingresso${(i.tickets.length || 1) > 1 ? 's' : ''} · ${brl(i.order.totalAmount)}, pago em ${dataBR(i.pago)}`;

async function salvarReembolso(from, estado) {
  await mutate((x, raw) => {
    raw.reembolsos = raw.reembolsos || {};
    if (estado) raw.reembolsos[from] = { ...estado, atualizadoEm: new Date().toISOString() };
    else delete raw.reembolsos[from];
    // forget stale conversations
    Object.keys(raw.reembolsos).forEach((k) => { if (Date.now() - Date.parse(raw.reembolsos[k].atualizadoEm) > 7 * 86400000) delete raw.reembolsos[k]; });
  });
}

function estadoReembolso(db, from) {
  const st = ((db.central || {}).reembolsos || {})[from];
  if (!st) return null;
  if (st.aguardandoRetorno) return Date.now() - Date.parse(st.atualizadoEm) < 7 * 86400000 ? st : null;
  return Date.now() - Date.parse(st.atualizadoEm) < REEMBOLSO_ESTADO_MS ? st : null;
}

// First answer to a refund request: what can be done for each of the buyer's orders.
async function iniciarReembolso(c, db, ev, to, texto, pedidoEm) {
  const { itens, acompanhante } = avaliarReembolso(db, ev.from, pedidoEm);
  const nome = primeiroNome((itens[0] && itens[0].order.buyerName) || ev.name);
  const ola = `Oi${nome ? `, ${nome}` : ''}!`;
  const politica = `${baseUrl()}/politica-de-cancelamento`;
  if (!itens.length) {
    await salvarReembolso(ev.from, null);
    const msg = acompanhante
      ? `${ola} Vi que o seu ingresso está no pedido de outra pessoa. O cancelamento e o reembolso precisam ser pedidos por quem fez a compra, pelo WhatsApp usado na compra (ou pelo e-mail contato@crewolada.com).`
      : `${ola} Não encontrei compra paga feita com este número de WhatsApp. Por segurança, o cancelamento é feito pelo mesmo WhatsApp usado na compra. Se você comprou com outro número, mande a mensagem a partir dele, ou escreva para contato@crewolada.com com seu nome completo e CPF que a equipe te ajuda.`;
    await enviar(c, to, msg);
    davi.anotar(ev.from, texto, msg);
    await registrar({ de: ev.from, nome: ev.name, texto, acao: acompanhante ? 'reembolso: pedido por acompanhante (equipe)' : 'reembolso: compra não encontrada neste número' });
    return;
  }
  const elegiveis = itens.filter((i) => i.situacao === 'elegivel');
  if (elegiveis.length === 1) {
    const i = elegiveis[0];
    await salvarReembolso(ev.from, { etapa: 'confirmar', pedidoEm, opcoes: [i.order.id] });
    const msg = `${ola} Encontrei a sua compra:\n${resumoPedido(i)}\n\n${Date.parse(i.limite) < Date.now() ? `O seu pedido de cancelamento foi feito em ${dataBR(pedidoEm)}, dentro do prazo de ${prazoDias()} dias (que ia até ${dataBR(i.limite)}),` : `Você está dentro do prazo de ${prazoDias()} dias (vai até ${dataBR(i.limite)}),`} então dá para cancelar e receber o valor *integral* de volta, pelo mesmo meio de pagamento.\n\n⚠️ Ao cancelar, *todos os ingressos desse pedido* deixam de valer na entrada.\n\nConfirma o cancelamento e o reembolso? Responda *SIM* para confirmar ou *NÃO* para manter a compra.`;
    await enviar(c, to, msg);
    davi.anotar(ev.from, texto, msg);
    await registrar({ de: ev.from, nome: ev.name, texto, acao: 'reembolso: aguardando confirmação', pedido: i.order.id });
    return;
  }
  if (elegiveis.length > 1) {
    await salvarReembolso(ev.from, { etapa: 'escolher', pedidoEm, opcoes: elegiveis.map((i) => i.order.id) });
    const lista = elegiveis.map((i, n) => `${n + 1}. ${resumoPedido(i)}`).join('\n');
    const msg = `${ola} Encontrei ${elegiveis.length} compras dentro do prazo de ${prazoDias()} dias:\n${lista}\n\nQual delas você quer cancelar? Responda com o *número* (ex.: 1).`;
    await enviar(c, to, msg);
    davi.anotar(ev.from, texto, msg);
    await registrar({ de: ev.from, nome: ev.name, texto, acao: 'reembolso: escolhendo o pedido' });
    return;
  }
  // Nothing the bot can refund: explain why, order by order.
  await salvarReembolso(ev.from, null);
  const porque = itens.map((i) => {
    switch (i.situacao) {
      case 'fora_do_prazo': return `• ${resumoPedido(i)}: o prazo de ${prazoDias()} dias para desistir terminou em ${dataBR(i.limite)}, então essa compra não é mais reembolsável, conforme a nossa política (${politica}).`;
      case 'evento_iniciado': return `• ${resumoPedido(i)}: o evento já começou, e depois do início do evento não há mais cancelamento nem reembolso, conforme a nossa política (${politica}).`;
      case 'usado': return `• ${resumoPedido(i)}: o ingresso já foi usado na entrada, então não dá para cancelar.`;
      case 'evento_cancelado': return `• *${i.ev.name}*: o evento foi cancelado pela organização e o reembolso integral é feito automaticamente, no mesmo meio de pagamento, em até 7 dias. Você não precisa fazer nada.`;
      case 'gratuito': return `• *${i.ev.name}*: é uma inscrição gratuita/cortesia, então não há valor a devolver.`;
      case 'ja_cancelado': return `• *${i.ev.name}*: esse pedido já foi cancelado${i.order.refund ? ` e reembolsado (${brl(i.order.refund.amount || i.order.totalAmount)})` : ''}${i.order.cancelledAt ? ` em ${dataBR(i.order.cancelledAt)}` : ''}. O comprovante está em ${baseUrl()}/meus-ingressos`;
      default: return '';
    }
  }).filter(Boolean).join('\n');
  const msg = `${ola} Sobre o reembolso:\n${porque}\n\nSe houve cobrança em duplicidade ou algum problema com o evento, escreva aqui ou para contato@crewolada.com que a equipe analisa.`;
  await enviar(c, to, msg);
  davi.anotar(ev.from, texto, msg);
  await registrar({ de: ev.from, nome: ev.name, texto, acao: `reembolso negado: ${[...new Set(itens.map((i) => i.situacao))].join(', ')}` });
}

// The buyer confirmed: re-checks the order and cancels + refunds it through the same function as the admin button.
async function executarReembolso(c, db, ev, to, texto, st, orderId) {
  const { itens } = avaliarReembolso(db, ev.from, st.pedidoEm);
  const i = itens.find((x) => x.order.id === orderId);
  await salvarReembolso(ev.from, null);
  if (!i || i.situacao !== 'elegivel') {
    // Something changed since the question (already cancelled, ticket used...): explain instead.
    return iniciarReembolso(c, store.load(), ev, to, texto, st.pedidoEm);
  }
  const nome = primeiroNome(i.order.buyerName || ev.name);
  const r = deps.cancelarPedido
    ? await deps.cancelarPedido(orderId, { reembolsar: true, notificar: true, motivo: `Direito de arrependimento (art. 49 do CDC) pedido pelo WhatsApp em ${dataBR(st.pedidoEm)}` })
    : { status: 500, body: { error: 'cancelamento indisponível' } };
  if (r.status === 200) {
    const valor = brl((r.body.refund && r.body.refund.amount) || i.order.totalAmount);
    const pix = String(i.order.paymentMethodId || '').toLowerCase() === 'pix';
    const msg = `Pronto${nome ? `, ${nome}` : ''}! ✅ Seu pedido foi cancelado e o reembolso de *${valor}* já foi solicitado ao Mercado Pago.\n\n${pix ? 'Como foi no Pix, o valor costuma voltar para a sua conta em poucos minutos.' : 'No cartão, o estorno aparece na fatura e pode levar até 2 faturas, conforme o banco.'}\n\nO comprovante vai para o seu e-mail e fica em ${baseUrl()}/meus-ingressos. Se mudar de ideia, os ingressos continuam à venda no site. 🖤`;
    await enviar(c, to, msg);
    davi.anotar(ev.from, texto, msg);
    await registrar({ de: ev.from, nome: ev.name, texto, acao: `reembolso feito (${valor})`, pedido: orderId });
    push.notificar({ titulo: 'Reembolso pelo WhatsApp', corpo: `${i.order.buyerName}: ${valor} (${i.ev.name})`, tag: `reembolso-${orderId}`, url: '/admin' }).catch(() => {});
    return;
  }
  // The event started between the question and the SIM: explain instead of promising a refund.
  if (r.body && r.body.code === 'evento_iniciado') {
    return iniciarReembolso(c, store.load(), ev, to, texto, st.pedidoEm);
  }
  // The right is guaranteed by the request date: the team finishes it by hand.
  const erro = (r.body && r.body.error) || 'erro desconhecido';
  const msg = `${nome ? `${nome}, r` : 'R'}ecebi o seu pedido de cancelamento dentro do prazo (registrado em ${dataBR(st.pedidoEm)}) ✅, mas não consegui concluir o reembolso automaticamente agora. A equipe já foi avisada e vai concluir e te confirmar por aqui e por e-mail. O seu direito está garantido pela data do pedido.`;
  await enviar(c, to, msg);
  davi.anotar(ev.from, texto, msg);
  await registrar({ de: ev.from, nome: ev.name, texto, acao: 'reembolso PENDENTE para a equipe', erro: String(erro).slice(0, 300), pedido: orderId });
  push.notificar({ titulo: 'Reembolso pendente (WhatsApp)', corpo: `${i.order.buyerName}: pediu em ${dataBR(st.pedidoEm)}, dentro do prazo. Erro: ${String(erro).slice(0, 120)}`, tag: `reembolso-${orderId}`, url: '/admin' }).catch(() => {});
}

// ---------------------------------------------------------------- party info

function textoFesta(nome, deps) {
  const ev = currentEvent;
  const partes = [`Oi${primeiroNome(nome) ? `, ${primeiroNome(nome)}` : ''}! Aqui é a Crewolada 🖤`];
  if (ev.cancelledAt) {
    partes.push(`O evento *${ev.name}* foi cancelado. Quem comprou recebe o reembolso integral em até 7 dias corridos. Dúvidas: contato@crewolada.com`);
  } else {
    partes.push(`Nossa próxima festa é a *${ev.name}*: ${ev.dateLabel}${ev.timeLabel ? `, às ${ev.timeLabel}` : ''}${ev.venue ? `, no ${ev.venue}` : ''}.`);
    const info = deps && deps.infoVenda ? deps.infoVenda() : null;
    const link = ev.paths && ev.paths[0] ? `${baseUrl()}/${ev.paths[0]}` : baseUrl();
    if (info && info.esgotado) partes.push('Os ingressos esgotaram 😕');
    else partes.push(`🎟️ Ingressos${info && info.preco ? ` (${typeof info.preco === 'number' ? brl(info.preco) : info.preco})` : ''}, no Pix ou cartão: ${link}`);
  }
  partes.push('Já comprou? Mande *"Quero meu ingresso"* que eu te envio por aqui.');
  partes.push(`Novidades em primeira mão na comunidade: ${process.env.COMMUNITY_URL || 'https://chat.whatsapp.com/IfH31ObCm3o66OHOM46oup'}`);
  partes.push('Se for outra dúvida, pode escrever que alguém da equipe te responde por aqui. 🙌');
  return partes.join('\n\n');
}

// ---------------------------------------------------------------- send

// Prefers the Crewolada's own channel with Meta (src/metaWa.js); the central is only a fallback.
const meta = () => metaWa.getMeta(store.load());

async function enviar(c, to, text) {
  const m = meta();
  if (metaWa.podeEnviar(m)) return metaWa.enviarTexto(m, to, text);
  await axios.post(c.apiUrl, { to, text }, { headers: { Authorization: `Bearer ${c.apiKey}` }, timeout: 20000 });
}

// Approved template (outside the 24 h window). `preview` is the filled text kept in the central's history.
async function enviarModelo(c, to, modelo, params) {
  const m = meta();
  if (metaWa.podeEnviar(m)) return metaWa.enviarModelo(m, to, modelo.name, params);
  const preview = params.reduce((t, p, i) => t.replace(`{{${i + 1}}}`, p), modelo.body);
  await axios.post(c.apiUrl, { to, text: preview, template: { name: modelo.name, language: 'pt_BR', params } }, { headers: { Authorization: `Bearer ${c.apiKey}` }, timeout: 20000 });
}

const temCanal = (c) => metaWa.podeEnviar(meta()) || Boolean(c.apiKey);

/** Entry point for a received message (from Meta directly or from the central): de-duplicates, then answers. */
async function receber(ev) {
  const id = ev.messageId || `${ev.from}:${ev.timestamp}`;
  const novo = await mutate((x) => { if (x.vistos.includes(id)) return false; x.vistos.push(id); return true; });
  if (novo) await processar(ev);
}

let deps = {};

// People type in bursts ("Boa tarde" / "Tudo certo" / "queria saber da festa").
// Answering each one separately made Davi introduce himself twice. Messages of
// the same person that arrive within JUNTAR_MS of each other become ONE turn,
// and one person's turns never run at the same time.
const JUNTAR_MS = Number(process.env.DAVI_JUNTAR_MS || 9000);
const rajadas = new Map(); // contato -> { textos, seq }
const filasContato = new Map(); // contato -> promise of the turn in progress

async function juntarRajada(contato, texto) {
  const r = rajadas.get(contato) || { textos: [], seq: 0 };
  r.textos.push(texto);
  const meu = ++r.seq;
  rajadas.set(contato, r);
  await new Promise((ok) => setTimeout(ok, JUNTAR_MS));
  if (r.seq !== meu) return null; // a newer message of the burst answers for all
  rajadas.delete(contato);
  return r.textos.join('\n');
}

function umDeCadaVez(contato, fn) {
  const antes = filasContato.get(contato) || Promise.resolve();
  const agora = antes.catch(() => {}).then(fn);
  filasContato.set(contato, agora);
  agora.finally(() => { if (filasContato.get(contato) === agora) filasContato.delete(contato); }).catch(() => {});
  return agora;
}

async function processar(ev) {
  const db = store.load();
  const c = getCentral(db);
  if (!c.ativo || !temCanal(c)) return;
  const texto = String(ev.text || '');
  const t = norm(texto);
  const to = ev.conversationId || ev.from;
  const cpf = (texto.match(/\d{3}\.?\d{3}\.?\d{3}-?\d{2}/) || [''])[0].replace(/\D/g, '');
  const email = ((texto.match(EMAIL_RE) || [''])[0] || '').toLowerCase();
  const pediu = PEDIU_INGRESSO.test(t) || cpf.length === 11 || Boolean(email);
  // Waiting more than ~24 h (messages re-delivered by /api/v1/pendentes): only approved templates may go out.
  const desde = Date.parse(ev.pendingSince || ev.timestamp || 0) || Date.now();
  const foraDaJanela = Date.now() - desde > JANELA_MS;
  const nomeParam = primeiroNome(ev.name) || 'tudo bem';
  let pediuGenerica = true;

  try {
    // "digitando…" right away, so the person sees the answer is coming.
    metaWa.digitando(meta(), ev.messageId);
    // Someone from the team answered from the phone app a moment ago: the bot stays quiet in this chat.
    if (davi.pausado(db, ev.from)) {
      await registrar({ de: ev.from, nome: ev.name, texto, acao: 'equipe atendendo pelo celular (Davi pausado)' });
      return;
    }
    // ---- refund / cancellation (before tickets: "cancelar meu ingresso" also says "ingresso")
    const st = estadoReembolso(db, ev.from);
    const curta = t.trim().replace(/[!.?,]+$/g, '').replace(/\s+/g, ' ');
    if (PEDIU_REEMBOLSO.test(t) || (st && st.aguardandoRetorno)) {
      const pedidoEm = st && st.pedidoEm && Date.parse(st.pedidoEm) < desde ? st.pedidoEm : new Date(desde).toISOString();
      if (foraDaJanela) {
        // Can only send an approved template now; keep the original request date for the 7-day check.
        await salvarReembolso(ev.from, { aguardandoRetorno: true, pedidoEm });
        await enviarModelo(c, to, MODELOS.retorno, [nomeParam]);
        await registrar({ de: ev.from, nome: ev.name, texto, acao: 'reembolso: pedido registrado, modelo de retorno enviado' });
        return;
      }
      await iniciarReembolso(c, db, ev, to, texto, pedidoEm);
      return;
    }
    if (st && st.etapa === 'escolher' && /^\d{1,2}$/.test(curta)) {
      const id = st.opcoes[Number(curta) - 1];
      if (id) {
        await salvarReembolso(ev.from, { etapa: 'confirmar', pedidoEm: st.pedidoEm, opcoes: [id] });
        const i = avaliarReembolso(db, ev.from, st.pedidoEm).itens.find((x) => x.order.id === id);
        const msg = `Certo! ${i ? resumoPedido(i) : ''}\n\n⚠️ Ao cancelar, todos os ingressos desse pedido deixam de valer. Confirma o cancelamento e o reembolso integral? Responda *SIM* ou *NÃO*.`;
        await enviar(c, to, msg);
        davi.anotar(ev.from, texto, msg);
        return;
      }
    }
    if (st && st.etapa === 'confirmar' && SIM_RE.test(curta)) {
      await executarReembolso(c, db, ev, to, texto, st, st.opcoes[0]);
      return;
    }
    if (st && (st.etapa === 'confirmar' || st.etapa === 'escolher') && NAO_RE.test(curta)) {
      await salvarReembolso(ev.from, null);
      const msg = 'Combinado, a sua compra continua valendo! 🎉 Se precisar de algo, é só chamar.';
      await enviar(c, to, msg);
      davi.anotar(ev.from, texto, msg);
      await registrar({ de: ev.from, nome: ev.name, texto, acao: 'reembolso: cliente desistiu' });
      return;
    }
    // With Davi on, anything beyond the plain "quero meu ingresso" (or a bare CPF/e-mail) goes to him:
    // he looks the orders up and investigates ("comprei 6 e recebi 3"), instead of a fixed reply.
    const usarDavi = !foraDaJanela && davi.disponivel(db);
    const pedidoSimples = /^quero (receber )?(o |os |meu |meus )*ingressos?( da crewolada)?\W*$/.test(curta)
      || (curta.replace(/[\d.\-\s]/g, '') === '' && cpf.length === 11)
      || (email && curta.replace(EMAIL_RE, '').trim() === '');
    if (pediu && (!usarDavi || pedidoSimples)) {
      pediuGenerica = true;
      const achados = acharIngressos(db, { phone: ev.from, cpf: cpf.length === 11 ? cpf : '', email });
      if (achados.length) {
        const nome = (achados[0].to && achados[0].to.nome) || achados[0].order.buyerName || ev.name;
        if (foraDaJanela) {
          const links = achados.flatMap((a) => a.tickets.map((tk) => `${baseUrl()}/ingresso/${tk.code}`)).join(' | ');
          await enviarModelo(c, to, MODELOS.ingresso, [primeiroNome(nome) || nomeParam, links]);
        } else {
          const txt = textoIngressos(achados, nome);
          await enviar(c, to, txt);
          const musica = textoMusica(nome);
          await enviar(c, to, musica).catch((err) => console.error('[central] oferta da música falhou:', err.message));
          davi.anotar(ev.from, texto, `${txt}\n\n${musica}`);
        }
        // The PDF also goes by e-mail (the n8n flow; e-mail only).
        achados.forEach((a) => notifyOrderApproved(a.order, a.tickets, { origin: 'reenvio', channel: 'email', to: a.to || null })
          .catch((err) => console.error('[central] reenvio por e-mail falhou:', err.message)));
        await registrar({ de: ev.from, nome: ev.name, texto, acao: 'ingresso enviado', ingressos: achados.reduce((n, a) => n + a.tickets.length, 0) });
        return;
      }
      if (foraDaJanela) {
        await enviarModelo(c, to, MODELOS.retorno, [nomeParam]);
        await registrar({ de: ev.from, nome: ev.name, texto, acao: 'ingresso não encontrado (modelo de retorno)' });
        return;
      }
      const resp = cpf.length === 11 || email
        ? 'Não encontrei ingresso com esse dado 😕 Confira se é o mesmo CPF ou e-mail usado na compra/inscrição e me mande de novo (só ele na mensagem). Você também pode acessar os seus ingressos a qualquer momento em ' + baseUrl() + '/meus-ingressos (busca pelo CPF, e-mail ou WhatsApp da compra).'
        : `Não encontrei ingresso no número deste WhatsApp 😕 Me manda o *CPF* ou o *e-mail* usado na compra/inscrição (só ele na mensagem) que eu procuro. Você também pode acessar os seus ingressos a qualquer momento em ${baseUrl()}/meus-ingressos (busca pelo CPF, e-mail ou WhatsApp da compra).`;
      await enviar(c, to, resp);
      davi.anotar(ev.from, texto, resp);
      await registrar({ de: ev.from, nome: ev.name, texto, acao: 'ingresso não encontrado' });
      return;
    }
    // Davi (AI attendant) answers every message inside the 24 h window, like a person would.
    if (!foraDaJanela && davi.disponivel(db)) {
      const textoJunto = await juntarRajada(ev.from, texto);
      if (textoJunto === null) {
        await registrar({ de: ev.from, nome: ev.name, texto, acao: 'juntada com a próxima mensagem' });
        return;
      }
      return await umDeCadaVez(ev.from, async () => {
      let resposta = null;
      try {
        resposta = await davi.responder({
          contato: ev.from, nome: ev.name, texto: textoJunto,
          acoes: {
            nomeContato: ev.name || '',
            enviarTexto: (txt) => enviar(c, to, txt),
            reenviarEmail: (order, tickets) => notifyOrderApproved(order, tickets, { origin: 'reenvio', channel: 'email' })
              .catch((err) => console.error('[davi] reenvio por e-mail falhou:', err.message)),
            avisarEquipe: async (resumoCaso) => {
              await registrar({ de: ev.from, nome: ev.name, texto, acao: 'Davi chamou a equipe', resposta: resumoCaso });
              await push.notificar({ titulo: `Davi pede ajuda: ${ev.name || ev.from}`, corpo: resumoCaso.slice(0, 200), tag: `davi-${ev.from}`, url: '/admin/automacoes?aba=config#central' }).catch(() => {});
            },
          },
        });
      } catch (err) {
        // Gemini unavailable: fall back to the fixed party info below.
        console.error('[davi] falhou:', err.response ? JSON.stringify(err.response.data).slice(0, 300) : err.message);
        await registrar({ de: ev.from, nome: ev.name, texto, acao: 'Davi indisponível (resposta padrão)', erro: String(err.message).slice(0, 200) });
      }
      if (resposta) {
        await enviar(c, to, resposta);
        await registrar({ de: ev.from, nome: ev.name, texto, acao: 'Davi respondeu', resposta: resposta.slice(0, 300) });
        return;
      }
      // Davi failed: never leave the person without an answer (ignores the 12 h limit).
      await enviar(c, to, textoFesta(ev.name, deps));
      await registrar({ de: ev.from, nome: ev.name, texto, acao: 'informações da festa (Davi indisponível)' });
      });
    }
    // General message: the party info, once every 12 h per person (then a human answers).
    const ultima = Date.parse(c.genericas[ev.from] || 0) || 0;
    if (Date.now() - ultima < GENERICA_CADA_MS) {
      await registrar({ de: ev.from, nome: ev.name, texto, acao: 'sem resposta automática (para a equipe)' });
      return;
    }
    pediuGenerica = false;
    await mutate((x) => { x.genericas[ev.from] = new Date().toISOString(); });
    if (foraDaJanela) await enviarModelo(c, to, MODELOS.retorno, [nomeParam]);
    else await enviar(c, to, textoFesta(ev.name, deps));
    await registrar({ de: ev.from, nome: ev.name, texto, acao: 'informações da festa' });
  } catch (err) {
    const msg = (err.response && err.response.data && (err.response.data.error || JSON.stringify(err.response.data))) || err.message;
    console.error('[central] falha ao responder:', msg);
    // Free the message so a later "Responder pendentes" (e.g. after the template is approved) tries again.
    const id = ev.messageId || `${ev.from}:${ev.timestamp}`;
    await mutate((x) => { x.vistos = x.vistos.filter((v) => v !== id); if (!pediuGenerica) delete x.genericas[ev.from]; }).catch(() => {});
    await registrar({ de: ev.from, nome: ev.name, texto, acao: 'erro', erro: String(msg).slice(0, 300) });
  }
}

function resumo(db) {
  const c = getCentral(db);
  return {
    ativo: c.ativo,
    apiUrl: c.apiUrl,
    temChave: Boolean(c.apiKey),
    chaveMask: c.apiKey ? `deeg_••••${c.apiKey.slice(-4)}` : '',
    urlRobo: `${baseUrl()}/api/central/mensagem`,
    log: c.log.slice(0, 50),
    meta: metaWa.resumo(db),
    davi: davi.resumo(db),
  };
}

function registerCentralRoutes(app, { requireAdminAuth, deps: d = {} }) {
  deps = d;

  app.post('/api/central/mensagem', (req, res) => {
    const c = getCentral(store.load());
    if (!c.apiKey) return res.status(503).json({ error: 'robô sem chave configurada' });
    const raw = req.rawBody || Buffer.from(JSON.stringify(req.body || {}));
    const sig = String(req.headers['x-deeg-signature'] || '');
    const esperado = 'sha256=' + crypto.createHmac('sha256', c.apiKey).update(raw).digest('hex');
    if (sig.length !== esperado.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(esperado))) {
      return res.status(401).json({ error: 'assinatura inválida' });
    }
    const ev = req.body || {};
    res.json({ ok: true }); // answer the central fast; the reply goes through its API
    if (ev.event !== 'message' || !ev.from) return;
    receber(ev).catch((err) => console.error('[central] erro:', err.message));
  });

  app.post('/admin/automacoes/central', requireAdminAuth, async (req, res) => {
    await mutate((c, raw) => {
      raw.ativo = req.body.ativo === 'on';
      const url = String(req.body.apiUrl || '').trim();
      if (/^https:\/\/.+\/api\/v1\/messages$/.test(url)) raw.apiUrl = url;
      const key = String(req.body.apiKey || '').trim();
      if (/^deeg_[A-Za-z0-9_-]{10,}$/.test(key)) raw.apiKey = key;
    });
    res.redirect('/admin/automacoes?aba=config&msg=' + encodeURIComponent('Robô da central salvo.') + '#central');
  });

  // ---- Canal próprio com a Meta (independente da central) ----
  metaWa.registerMetaRoutes(app, {
    onMessage: receber,
    onEcho: (ev) => (ev.to ? davi.registrarRespostaHumana(ev.to, ev.text) : null),
  });

  // Davi: liga/desliga e chave do Gemini (se não estiver no servidor).
  app.post('/admin/automacoes/davi', requireAdminAuth, async (req, res) => {
    await davi.salvar((raw) => {
      raw.ativo = req.body.ativo === 'on';
      const key = String(req.body.apiKey || '').trim();
      if (key.length > 20) raw.apiKey = key;
    });
    return voltar(res, 'msg', 'Davi salvo.');
  });

  // Responde agora, como o Davi, quem escreveu e ficou sem resposta (dentro da janela de 24 h).
  // Recebe uma lista "numero | nome | ultima mensagem | quando (ISO)" por linha.
  app.post('/admin/automacoes/davi/pendentes', requireAdminAuth, async (req, res) => {
    const linhas = String(req.body.lista || '').split(/\n+/).map((l) => l.split('|').map((x) => x.trim())).filter((p) => digits(p[0]).length >= 10);
    let ok = 0; const erros = [];
    for (const [numero, nome, texto, quando] of linhas) {
      const from = digits(numero).length <= 11 ? `55${digits(numero)}` : digits(numero);
      const ts = Date.parse(quando || '') || Date.now();
      if (Date.now() - ts > JANELA_MS) { erros.push(`${from}: fora da janela de 24 h`); continue; }
      try {
        await processar({ event: 'message', from, name: nome || null, text: texto || 'oi', type: 'text', messageId: `pendente:${from}:${ts}`, timestamp: new Date(ts).toISOString() });
        ok++;
      } catch (err) { erros.push(`${from}: ${err.message}`); }
    }
    return voltar(res, erros.length ? 'erro' : 'msg', `${ok} conversa(s) respondidas pelo Davi.${erros.length ? ' Não enviadas: ' + erros.join(' · ') : ''}`);
  });

  // "Conectar WhatsApp": recebe o código do Cadastro incorporado da Meta e conclui sozinho.
  app.post('/admin/automacoes/meta/conectar', requireAdminAuth, async (req, res) => {
    if (!metaWa.conectarConfig()) return res.status(400).json({ error: 'O servidor ainda não tem META_APP_ID, META_APP_SECRET e META_ES_CONFIG_ID.' });
    try {
      const info = await metaWa.concluirConexao({
        code: String(req.body.code || ''),
        phoneId: req.body.phoneId,
        wabaId: req.body.wabaId,
        coexistencia: Boolean(req.body.coexistencia),
      });
      await mutate((c, raw) => { raw.ativo = true; });
      return res.json({ ok: true, ...info });
    } catch (err) {
      return res.status(400).json({ error: metaWa.erroMeta(err) });
    }
  });

  // Alternativa manual (IDs e, se quiser, token/segredo colados pelo administrador).
  app.post('/admin/automacoes/meta', requireAdminAuth, async (req, res) => {
    await metaWa.salvar((raw) => {
      const phone = digits(req.body.phoneNumberId);
      const waba = digits(req.body.wabaId);
      if (phone.length >= 6) raw.phoneNumberId = phone;
      if (waba.length >= 6) raw.wabaId = waba;
      const token = String(req.body.token || '').trim();
      if (token.length > 20) raw.token = token;
      const secret = String(req.body.appSecret || '').trim();
      if (/^[a-f0-9]{32}$/i.test(secret)) raw.appSecret = secret;
    });
    return voltar(res, 'msg', 'WhatsApp oficial (Meta) salvo.');
  });

  app.post('/admin/automacoes/meta/webhook', requireAdminAuth, async (req, res) => {
    const m = metaWa.getMeta(store.load());
    if (!metaWa.podeEnviar(m) || !m.wabaId) return voltar(res, 'erro', 'Conecte o WhatsApp primeiro.');
    try {
      await metaWa.ligarWebhook(m);
      const apps = await metaWa.verWebhook(m).catch(() => []);
      return voltar(res, 'msg', `Webhook da Crewolada ligado: as mensagens chegam direto em ${m.wabaId ? 'crewolada.com' : ''}/api/meta/whatsapp. ${apps.map((a) => `${a.app}: ${a.url}`).join(' · ')}`);
    } catch (err) {
      return voltar(res, 'erro', `A Meta não aceitou: ${metaWa.erroMeta(err)}`);
    }
  });

  const erroDe = (err) => (err.response && err.response.data && err.response.data.error) || err.message;
  const voltar = (res, tipo, txt) => res.redirect(`/admin/automacoes?aba=config&${tipo}=${encodeURIComponent(txt)}#central`);

  // Creates the two Crewolada templates in the Meta account (through the central) and shows their status.
  app.post('/admin/automacoes/central/modelos', requireAdminAuth, async (req, res) => {
    const m = metaWa.getMeta(store.load());
    if (metaWa.podeEnviar(m) && m.wabaId) {
      try {
        const existentes = new Map((await metaWa.listarModelos(m)).map((tp) => [tp.name, tp.status]));
        const status = [];
        for (const md of Object.values(MODELOS)) {
          if (!existentes.has(md.name)) {
            await metaWa.criarModelo(m, md);
            status.push(`${md.name}: enviado para aprovação`);
          } else status.push(`${md.name}: ${existentes.get(md.name)}`);
        }
        return voltar(res, 'msg', `Modelos: ${status.join(' · ')}. A aprovação da Meta costuma levar de minutos a algumas horas (APPROVED = aprovado).`);
      } catch (err) {
        return voltar(res, 'erro', `Não consegui criar/ver os modelos: ${metaWa.erroMeta(err)}`);
      }
    }
    const c = getCentral(store.load());
    if (!c.apiKey) return voltar(res, 'erro', 'Conecte o WhatsApp primeiro.');
    const h = { headers: { Authorization: `Bearer ${c.apiKey}` }, timeout: 30000 };
    try {
      const { data } = await axios.get(`${apiBase(c)}/api/v1/templates`, h);
      const existentes = new Map((data.templates || []).map((tp) => [tp.name, tp.status]));
      const status = [];
      for (const m of Object.values(MODELOS)) {
        if (!existentes.has(m.name)) {
          await axios.post(`${apiBase(c)}/api/v1/templates`, { name: m.name, category: m.category, language: 'pt_BR', body: m.body, example: m.example }, h);
          status.push(`${m.name}: enviado para aprovação`);
        } else status.push(`${m.name}: ${existentes.get(m.name)}`);
      }
      return voltar(res, 'msg', `Modelos: ${status.join(' · ')}. A aprovação da Meta costuma levar de minutos a algumas horas (APPROVED = aprovado).`);
    } catch (err) {
      return voltar(res, 'erro', `Não consegui criar/ver os modelos: ${erroDe(err)}. A central precisa estar atualizada.`);
    }
  });

  // Asks the central to re-deliver every unanswered conversation of the last N days to this bot.
  app.post('/admin/automacoes/central/pendentes', requireAdminAuth, async (req, res) => {
    const c = getCentral(store.load());
    if (!c.apiKey || !c.ativo) return voltar(res, 'erro', 'Ligue o robô e salve a chave da central primeiro.');
    const dias = Math.min(30, Math.max(1, parseInt(req.body.dias, 10) || 7));
    try {
      const { data } = await axios.post(`${apiBase(c)}/api/v1/pendentes`, { dias }, { headers: { Authorization: `Bearer ${c.apiKey}` }, timeout: 120000 });
      return voltar(res, 'msg', `${data.conversas} conversa(s) sem resposta entregues ao robô. As respostas aparecem em "Últimas mensagens atendidas" e no crewolada.com/bot.`);
    } catch (err) {
      return voltar(res, 'erro', `A central não aceitou: ${erroDe(err)}. A central precisa estar atualizada.`);
    }
  });

  app.post('/admin/automacoes/central/testar', requireAdminAuth, async (req, res) => {
    const c = getCentral(store.load());
    const numero = digits(req.body.numero);
    if (!temCanal(c) || numero.length < 10) return res.redirect('/admin/automacoes?aba=config&erro=' + encodeURIComponent('Salve a chave e informe um número com DDD.') + '#central');
    const to = numero.length <= 11 ? `55${numero}` : numero;
    try {
      await enviar(c, to, 'Teste do robô da Crewolada ✅');
      return res.redirect('/admin/automacoes?aba=config&msg=' + encodeURIComponent(`Mensagem de teste enviada para ${to}.`) + '#central');
    } catch (err) {
      const msg = metaWa.erroMeta(err);
      return res.redirect('/admin/automacoes?aba=config&erro=' + encodeURIComponent(`Não foi enviada: ${msg}. (Fora da janela de 24 h a Meta só aceita modelos aprovados: mande antes um "oi" desse número para a Crewolada.)`) + '#central');
    }
  });
}

module.exports = { registerCentralRoutes, resumo, _internals: { avaliarReembolso, PEDIU_REEMBOLSO, acharIngressos, textoIngressos, textoFesta, processar, PEDIU_INGRESSO } };
