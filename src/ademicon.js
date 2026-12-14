const store = require('./store');

// ---------------------------------------------------------------------------
// Indicação de leads para o consultor Ademicon (consórcio e investimentos).
//
// When a person talking to Davi shows interest in a property, a vehicle or an
// investment and agrees to be contacted, Davi calls the `indicar_consultor`
// tool. We send the consultant's WhatsApp (ADEMICON_CONSULTOR_WHATSAPP, default
// 21 3927-0784) a short message with the lead's number and interest, so the
// agent on that number can reach out. It goes through the Evolution chip (no
// 24 h window there); if that fails, through the official number.
// Every lead is kept in db.ademicon.leads (shown in /admin/automacoes).
// ---------------------------------------------------------------------------

const MAX_LEADS = 500;
const REPETE_MS = 7 * 24 * 3600 * 1000; // same person + same interest: one indication a week
const INTERESSES = { imovel: 'Imóvel (consórcio imobiliário)', veiculo: 'Veículo (consórcio de carro/moto)', investimento: 'Investimento / planejamento financeiro', outro: 'Outro' };

const digits = (s) => String(s || '').replace(/\D/g, '');
const numeroConsultor = () => {
  const d = digits(process.env.ADEMICON_CONSULTOR_WHATSAPP || '2139270784');
  return d.length <= 11 ? `55${d}` : d;
};
const fone = (d) => (d.length >= 12 ? `+${d.slice(0, 2)} (${d.slice(2, 4)}) ${d.slice(4, -4)}-${d.slice(-4)}` : d);

function leads(db = store.load()) {
  return ((db.ademicon && db.ademicon.leads) || []).slice();
}

async function enviarAoConsultor(texto) {
  const para = numeroConsultor();
  const automacoes = require('./automacoes');
  const cfg = automacoes.getState(store.load()).config.whatsapp;
  try {
    await automacoes.waRequest(cfg, 'post', 'message/sendText', { number: para, text: texto });
    return 'evolution';
  } catch (errEvo) {
    const metaWa = require('./metaWa');
    const m = metaWa.getMeta(store.load());
    if (!metaWa.podeEnviar(m)) throw new Error(`Evolution: ${automacoes.apiError(errEvo)}`);
    await metaWa.enviarTexto(m, para, texto);
    return 'oficial';
  }
}

/** Davi's tool. Returns what to tell the model. */
async function indicar({ contato, nome, interesse, resumo, melhorHorario }) {
  const numero = digits(contato);
  const tipo = INTERESSES[interesse] ? interesse : 'outro';
  const repetido = leads().find((l) => l.numero === numero && l.interesse === tipo && Date.now() - Date.parse(l.em) < REPETE_MS && l.status === 'enviado');
  if (repetido) return { ok: true, observacao: 'Esse contato já foi indicado ao consultor com esse interesse nos últimos dias. Só confirme ao cliente que o consultor vai chamar.' };

  const texto = [
    '🔔 *Novo lead indicado pela Crewolada*',
    '',
    `*Nome:* ${nome || 'não informado'}`,
    `*WhatsApp:* ${fone(numero)}`,
    `*Link para chamar:* https://wa.me/${numero}`,
    `*Interesse:* ${INTERESSES[tipo]}`,
    resumo ? `*O que conversamos:* ${String(resumo).slice(0, 600)}` : null,
    melhorHorario ? `*Melhor horário:* ${String(melhorHorario).slice(0, 80)}` : null,
    '',
    'A pessoa autorizou o contato e já sabe que um consultor da Ademicon vai chamar. Pode chamar com naturalidade, citando a Crewolada.',
  ].filter((l) => l !== null).join('\n');

  let status = 'enviado';
  let via = '';
  let erro = '';
  try {
    via = await enviarAoConsultor(texto);
  } catch (err) {
    status = 'falha';
    erro = String(err.message).slice(0, 200);
  }
  await store.withDb((db) => {
    db.ademicon = db.ademicon || {};
    db.ademicon.leads = [{ em: new Date().toISOString(), numero, nome: nome || '', interesse: tipo, resumo: String(resumo || '').slice(0, 600), melhorHorario: melhorHorario || '', status, via, erro }, ...(db.ademicon.leads || [])].slice(0, MAX_LEADS);
  });
  try {
    await require('./push').notificar({ titulo: `Lead Ademicon: ${nome || numero}`, corpo: `${INTERESSES[tipo]}${status === 'falha' ? ' (não consegui avisar o consultor!)' : ''}`, tag: `ademicon-${numero}`, url: '/admin/automacoes?aba=config#ademicon' });
  } catch (e) { /* push optional */ }
  if (status === 'falha') {
    return { ok: false, observacao: 'Não consegui avisar o consultor agora, mas o contato ficou anotado para a equipe. Diga ao cliente que um consultor vai chamar em breve, sem prometer horário.' };
  }
  return { ok: true, observacao: 'O consultor da Ademicon foi avisado e vai chamar o cliente. Diga isso com naturalidade, sem repetir o número dele.' };
}

module.exports = { indicar, leads, INTERESSES, numeroConsultor };
