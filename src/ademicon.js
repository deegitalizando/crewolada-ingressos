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

const MAX_LEADS = 3000;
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

// ---------------------------------------------------------------------------
// Página de inscrição Ademicon (/ademicon), para captar leads no evento.
// The person fills name, WhatsApp, e-mail and their goal today (house, vehicle
// or investment), authorizes contact and gets a lucky number in the current
// giveaway (/admin/sorteio, the Crewolada shirt). The lead goes to
// db.ademicon.leads (status 'formulario', nobody is messaged automatically) and
// can be downloaded at /admin/ademicon/leads.csv. No cookie is kept, so a
// tablet at the stand can sign up one person after another.
// ---------------------------------------------------------------------------

const OBJETIVOS = [
  { id: 'imovel', label: 'Adquirir uma casa', icone: '🏠' },
  { id: 'veiculo', label: 'Adquirir um veículo (carro ou moto)', icone: '🚗' },
  { id: 'investimento', label: 'Fazer um investimento', icone: '📈' },
];

const csvCell = (v) => {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

async function registrarLeadFormulario({ nome, email, whatsapp, objetivo, numeroSorteio }) {
  const numero = whatsapp.length <= 11 ? `55${whatsapp}` : whatsapp;
  let novo = false;
  await store.withDb((db) => {
    db.ademicon = db.ademicon || {};
    const lista = db.ademicon.leads || [];
    const existente = lista.find((l) => l.via === 'formulario' && l.numero === numero && l.interesse === objetivo);
    if (existente) {
      existente.nome = nome;
      existente.email = email;
      if (numeroSorteio) existente.numeroSorteio = numeroSorteio;
      return;
    }
    novo = true;
    const resumo = `Inscrição no evento${numeroSorteio ? ` (sorteio nº ${numeroSorteio})` : ''}`;
    db.ademicon.leads = [{ em: new Date().toISOString(), numero, nome, email, interesse: objetivo, resumo, melhorHorario: '', status: 'formulario', via: 'formulario', erro: '', numeroSorteio: numeroSorteio || '' }, ...lista].slice(0, MAX_LEADS);
  });
  if (novo) {
    try {
      await require('./push').notificar({ titulo: `Lead Ademicon (evento): ${nome}`, corpo: INTERESSES[objetivo], tag: `ademicon-${numero}`, url: '/admin/automacoes?aba=config#ademicon' });
    } catch (e) { /* push optional */ }
  }
}

function registerAdemiconRoutes(app, { requireAdminAuth, eventInfo, formatDatetimeBrasiliaDisplay }) {
  const sorteio = require('./sorteio');
  const base = () => {
    const s = sorteio.readSorteio();
    return { eventInfo, objetivos: OBJETIVOS, premio: s.premio || 'uma camisa da Crewolada', sorteioAberto: s.aberto, pedirInstagram: s.pedirInstagram };
  };

  app.get('/ademicon', (req, res) => {
    res.render('ademicon_form', { ...base(), errors: [], v: {} });
  });

  app.post('/ademicon', async (req, res) => {
    if (req.body.website) return res.redirect('/ademicon'); // honeypot
    const clientIp = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.ip;
    const atual = sorteio.readSorteio();
    // The Instagram @ is asked only while the giveaway takes sign-ups.
    const { values, errors } = sorteio.validate({ ...req.body, origem: 'ademicon' }, atual && atual.aberto ? atual : null);
    const objetivo = OBJETIVOS.some((o) => o.id === req.body.objetivo) ? req.body.objetivo : '';
    if (!objetivo) errors.unshift('Escolha qual é o seu objetivo hoje.');
    const iConsent = errors.findIndex((e) => /regulamento/.test(e));
    if (iConsent >= 0) errors[iConsent] = 'Para participar, é preciso autorizar o contato.';
    values.objetivo = objetivo;
    const formError = (status, list) => res.status(status).render('ademicon_form', { ...base(), errors: list, v: values });

    if (sorteio.rateLimited(clientIp)) return formError(429, ['Muitas inscrições em pouco tempo. Tente de novo mais tarde.']);
    if (errors.length) return formError(400, errors);

    const result = await sorteio.inscrever(values, { objetivo });
    const numero = result.closed || result.missing ? '' : sorteio.fmtNumero(result.inscrito.numero, sorteio.digitsFor(result.s));
    await registrarLeadFormulario({ nome: values.nome, email: values.email, whatsapp: values.whatsapp, objetivo, numeroSorteio: numero });

    res.render('ademicon_numero', {
      ...base(),
      numero,
      jaInscrito: !!result.jaInscrito,
      nome: sorteio.nomeCurto(values.nome),
      objetivo: OBJETIVOS.find((o) => o.id === objetivo),
    });
  });

  app.get('/admin/ademicon/leads.csv', requireAdminAuth, (req, res) => {
    const lista = leads().sort((a, b) => String(a.em).localeCompare(String(b.em)));
    const lines = [['Data', 'Nome', 'WhatsApp', 'Link WhatsApp', 'E-mail', 'Objetivo', 'Origem', 'Nº do sorteio', 'Observação'].map(csvCell).join(';')];
    lista.forEach((l) => {
      lines.push([
        formatDatetimeBrasiliaDisplay(l.em), l.nome, l.numero.length >= 12 ? `(${l.numero.slice(2, 4)}) ${l.numero.slice(4, -4)}-${l.numero.slice(-4)}` : l.numero, `https://wa.me/${l.numero}`, l.email || '',
        INTERESSES[l.interesse] || l.interesse, l.via === 'formulario' ? 'Formulário no evento' : 'Conversa com o Davi',
        l.numeroSorteio || '', l.resumo || '',
      ].map(csvCell).join(';'));
    });
    res.set('Content-Type', 'text/csv; charset=utf-8');
    res.set('Content-Disposition', 'attachment; filename="leads-ademicon.csv"');
    res.send('\ufeff' + lines.join('\r\n'));
  });
}

module.exports = { indicar, leads, INTERESSES, numeroConsultor, registerAdemiconRoutes, OBJETIVOS };
