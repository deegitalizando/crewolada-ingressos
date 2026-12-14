const store = require('./store');
const { eventForOrder } = require('./event');

// ---------------------------------------------------------------------------
// Ferramentas do Davi: o que um atendente de verdade consulta no sistema.
// Declared to Gemini (function calling) and executed here, against the site's
// own data. The model never sees raw CPFs/e-mails/phones: only masked values.
//
// Safety: ticket links are bearer tokens (anyone with the link enters), so
// enviar_ingressos only sends orders found by THIS WhatsApp number, or by a CPF
// / e-mail the person typed in this conversation (same trust level as the
// "meus ingressos" page). A search by NAME alone never exposes tickets.
// ---------------------------------------------------------------------------

const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const digits = (s) => String(s || '').replace(/\D/g, '');
const suffix = (p) => digits(p).slice(-10);
const baseUrl = () => (process.env.BASE_URL || 'https://crewolada.com').replace(/\/$/, '');
const brl = (n) => 'R$ ' + Number(n || 0).toFixed(2).replace('.', ',');
const dataHora = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
const mascEmail = (e) => { const [u, d] = String(e || '').split('@'); return d ? `${u.slice(0, 2)}***@${d}` : ''; };
const mascFone = (p) => { const d = digits(p); return d ? `final ${d.slice(-4)}` : ''; };
const primeiro = (n) => String(n || '').trim().split(/\s+/)[0] || '';

const STATUS = {
  paid: 'PAGO (ingressos emitidos)',
  pending: 'AGUARDANDO PAGAMENTO (Pix gerado e ainda não pago, ou cartão em análise) — nenhum ingresso foi emitido',
  rejected: 'PAGAMENTO RECUSADO — nenhum ingresso foi emitido; a pessoa precisa comprar de novo',
  cancelled: 'CANCELADO',
};

const declaracoes = [
  {
    name: 'buscar_pedidos',
    description: 'Busca TODAS as compras/inscrições de uma pessoa no sistema da Crewolada (pagas, aguardando pagamento, recusadas e canceladas), com a quantidade de ingressos, o status de cada ingresso e quem está cadastrado em cada um. Sem argumentos, busca pelo WhatsApp desta conversa. Use também com o CPF, e-mail, outro telefone ou nome que o cliente informar, para achar compras feitas com outros dados.',
    parameters: {
      type: 'OBJECT',
      properties: {
        telefone: { type: 'STRING', description: 'Outro número de WhatsApp/telefone usado na compra (com DDD). Opcional.' },
        cpf: { type: 'STRING', description: 'CPF de quem comprou ou de quem está num ingresso. Opcional.' },
        email: { type: 'STRING', description: 'E-mail usado na compra. Opcional.' },
        nome: { type: 'STRING', description: 'Nome (ou parte) de quem comprou ou de quem está num ingresso. Busca por nome mostra só um resumo, sem enviar ingressos. Opcional.' },
      },
    },
  },
  {
    name: 'enviar_ingressos',
    description: 'Envia neste WhatsApp os links dos ingressos (QR Code + PDF) de pedidos PAGOS encontrados por buscar_pedidos, e reenvia o PDF por e-mail ao comprador. Só funciona para pedidos achados pelo WhatsApp desta conversa ou por CPF/e-mail informado pelo cliente.',
    parameters: {
      type: 'OBJECT',
      properties: { pedidos: { type: 'ARRAY', items: { type: 'STRING' }, description: 'Os "pedido" (ids) devolvidos por buscar_pedidos.' } },
      required: ['pedidos'],
    },
  },
  {
    name: 'chamar_equipe',
    description: 'Avisa a equipe da Crewolada (notificação no celular do admin) quando você não conseguir resolver sozinho depois de investigar, ou quando o caso exigir uma pessoa (pagamento com problema, cobrança em dobro, erro no sistema). Escreva um resumo completo do caso e do que você já verificou.',
    parameters: {
      type: 'OBJECT',
      properties: { resumo: { type: 'STRING', description: 'O que o cliente precisa, o que foi encontrado nos pedidos e o que falta.' } },
      required: ['resumo'],
    },
  },
  {
    name: 'indicar_consultor',
    description: 'Indica o cliente ao consultor parceiro da Ademicon (consórcio de imóvel, de veículo e investimentos), que vai chamar a pessoa no WhatsApp. Use SÓ depois que o cliente mostrou interesse de verdade E disse que topa ser chamado pelo consultor. Uma vez por interesse.',
    parameters: {
      type: 'OBJECT',
      properties: {
        interesse: { type: 'STRING', enum: ['imovel', 'veiculo', 'investimento', 'outro'], description: 'O que a pessoa quer: imovel (casa/apartamento/terreno), veiculo (carro/moto), investimento (guardar/investir dinheiro, planejamento), outro.' },
        resumo: { type: 'STRING', description: 'Resumo para o consultor, em 1-3 frases: o que a pessoa quer, prazo, faixa de valor ou detalhes que ela contou (só o que ela disse).' },
        nome: { type: 'STRING', description: 'Nome da pessoa, se ela disse ou se aparece no perfil. Opcional.' },
        melhor_horario: { type: 'STRING', description: 'Melhor horário para o consultor chamar, se a pessoa disse. Opcional.' },
      },
      required: ['interesse', 'resumo'],
    },
  },
];

// Every order of the person, matched by any of the given keys. `via` says which key found it.
function buscar(db, { telefone, cpf, email, nome }, contato) {
  const fones = [contato, telefone].map(suffix).filter((x) => x.length >= 8);
  const c = digits(cpf).length === 11 ? digits(cpf) : '';
  const e = /@/.test(String(email || '')) ? String(email).trim().toLowerCase() : '';
  const n = norm(nome).length >= 4 ? norm(nome) : '';
  const tickets = Object.values(db.tickets || {});
  const res = [];
  Object.values(db.orders || {}).forEach((o) => {
    if (o.loteName === 'Lote Teste') return;
    const meus = tickets.filter((t) => t.orderId === o.id);
    let via = '';
    if (fones.includes(suffix(o.buyerPhone))) via = suffix(o.buyerPhone) === suffix(contato) ? 'whatsapp desta conversa' : 'telefone informado';
    else if (c && digits(o.buyerCpf) === c) via = 'cpf';
    else if (e && String(o.buyerEmail || '').trim().toLowerCase() === e) via = 'email';
    else if (meus.some((t) => fones.includes(suffix(t.participantPhone)) || (c && digits(t.participantCpf) === c) || (e && String(t.participantEmail || '').toLowerCase() === e))) via = 'participante (ingresso no nome da pessoa, compra de outra pessoa)';
    else if (n && (norm(o.buyerName).includes(n) || meus.some((t) => norm(t.participantName).includes(n)))) via = 'nome';
    if (!via) return;
    res.push({ o, meus, via });
  });
  return res.sort((a, b) => String(b.o.createdAt).localeCompare(String(a.o.createdAt))).slice(0, 15);
}

function descrever({ o, meus, via }) {
  const ev = eventForOrder(o);
  const soNome = via === 'nome';
  const validos = meus.filter((t) => t.status !== 'cancelled');
  const out = {
    pedido: o.id,
    encontrado_por: via,
    evento: `${ev.name} (${ev.dateLabel}${ev.timeLabel ? ` ${ev.timeLabel}` : ''})${ev.cancelledAt ? ' — EVENTO CANCELADO' : ''}`,
    comprado_em: dataHora(o.createdAt),
    comprador: `${primeiro(o.buyerName)}${o.buyerEmail ? `, e-mail ${mascEmail(o.buyerEmail)}` : ''}${o.buyerPhone ? `, telefone ${mascFone(o.buyerPhone)}` : ''}`,
    status: o.status === 'cancelled' && o.refund ? `CANCELADO E REEMBOLSADO (${brl(o.refund.amount || o.totalAmount)})` : (STATUS[o.status] || o.status),
    tipo: o.isCourtesy ? 'cortesia' : (o.isFree || o.productId === 'gratuito') ? 'inscrição gratuita' : 'compra',
    quantidade_comprada: o.quantity || meus.length,
    valor: brl(o.totalAmount),
    pagamento: o.paymentMethodId || '',
  };
  if (o.status === 'paid') {
    out.ingressos = validos.map((t) => ({
      ...(soNome ? {} : { codigo: t.code }),
      quem_vai_usar: t.participantName ? primeiro(t.participantName) + (t.participantName.split(/\s+/).length > 1 ? ' ' + t.participantName.trim().split(/\s+/).slice(-1)[0] : '') : 'ainda não cadastrado',
      status: t.status === 'used' ? 'já usado na entrada' : 'válido',
    }));
    if (validos.length < meus.length) out.ingressos_cancelados = meus.length - validos.length;
  }
  if (o.status === 'pending' && !soNome) out.link_para_pagar_ou_acompanhar = `${baseUrl()}/pedido/${o.id}`;
  if (soNome) out.aviso = 'Achado só pelo NOME: pode ser outra pessoa. Confirme pedindo o CPF ou o e-mail da compra antes de enviar ingressos.';
  return out;
}

/**
 * Tool executor for one conversation.
 * ctx: { contato, autorizados (Set of order ids allowed to send), enviarTexto(text), reenviarEmail(order, tickets), avisarEquipe(resumo) }
 */
function criarExecutor(ctx) {
  return async function executar(nome, args = {}) {
    const db = store.load();
    if (nome === 'buscar_pedidos') {
      const achados = buscar(db, args, ctx.contato);
      achados.forEach((a) => { if (a.via !== 'nome') ctx.autorizados.add(a.o.id); });
      if (!achados.length) {
        return { encontrados: 0, observacao: 'Nenhuma compra encontrada com esses dados. Peça outro dado (CPF, e-mail, telefone ou nome de quem pagou) ou confira se a pessoa pagou mesmo (comprovante).' };
      }
      const pedidos = achados.map(descrever);
      const pagos = achados.filter((a) => a.o.status === 'paid');
      return {
        encontrados: pedidos.length,
        total_de_ingressos_validos_em_pedidos_pagos: pagos.reduce((n, a) => n + a.meus.filter((t) => t.status !== 'cancelled').length, 0),
        pedidos,
      };
    }
    if (nome === 'enviar_ingressos') {
      const ids = [].concat(args.pedidos || []).map(String);
      const enviados = [];
      const recusados = [];
      const linhas = [];
      ids.forEach((id) => {
        const o = (db.orders || {})[id];
        if (!o || !ctx.autorizados.has(id)) { recusados.push({ pedido: id, motivo: 'não autorizado: busque antes por este WhatsApp, CPF ou e-mail' }); return; }
        if (o.status !== 'paid') { recusados.push({ pedido: id, motivo: `pedido ${STATUS[o.status] || o.status}` }); return; }
        const ts = Object.values(db.tickets || {}).filter((t) => t.orderId === id && t.status !== 'cancelled')
          .sort((a, b) => (a.drawNumber || 0) - (b.drawNumber || 0));
        const ev = eventForOrder(o);
        linhas.push(`*${ev.name}* · ${ev.dateLabel}${ev.timeLabel ? ` · ${ev.timeLabel}` : ''}`);
        ts.forEach((t) => linhas.push(`🎟️ ${baseUrl()}/ingresso/${t.code}${t.participantName ? ` (${t.participantName})` : ''}`));
        linhas.push('');
        enviados.push({ pedido: id, ingressos: ts.length });
        if (ctx.reenviarEmail) ctx.reenviarEmail(o, ts);
      });
      if (enviados.length) {
        await ctx.enviarTexto(`${linhas.join('\n').trim()}\n\nAbra cada link para ver o QR Code e baixar o PDF. 📲 Os ingressos também ficam a qualquer momento em ${baseUrl()}/meus-ingressos`);
      }
      return { enviados, recusados, observacao: enviados.length ? 'Os links já foram enviados ao cliente numa mensagem separada; não repita os links, só complemente.' : '' };
    }
    if (nome === 'chamar_equipe') {
      if (ctx.avisarEquipe) await ctx.avisarEquipe(String(args.resumo || '').slice(0, 1000));
      return { ok: true, observacao: 'A equipe foi avisada e vai continuar o atendimento por esta conversa. Diga isso ao cliente.' };
    }
    if (nome === 'indicar_consultor') {
      return require('./ademicon').indicar({
        contato: ctx.contato,
        nome: String(args.nome || ctx.nomeContato || '').slice(0, 80),
        interesse: String(args.interesse || ''),
        resumo: args.resumo,
        melhorHorario: args.melhor_horario,
      });
    }
    return { erro: `ferramenta desconhecida: ${nome}` };
  };
}

module.exports = { declaracoes, criarExecutor, _internals: { buscar, descrever } };
