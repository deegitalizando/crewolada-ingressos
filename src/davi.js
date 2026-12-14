const axios = require('axios');
const store = require('./store');
const ferramentas = require('./daviFerramentas');

// ---------------------------------------------------------------------------
// Davi: o atendente de IA da Crewolada no WhatsApp oficial.
// Roda aqui no site (sem n8n nem outro sistema): a cada mensagem, monta a base
// de conhecimento do painel do bot (/admin/bot: eventos, preços, links,
// informações e arquivos da equipe + instruções extras), junta o histórico da
// conversa e pede a resposta ao Gemini. Chave: GEMINI_API_KEY (servidor) ou o
// campo do admin. Modelo: GEMINI_MODEL (padrão gemini-3.8-flash).
// ---------------------------------------------------------------------------

const MAX_TURNOS = 24; // mensagens guardadas por contato
const EXPIRA_MS = 3 * 24 * 3600 * 1000; // conversa "esquecida" depois de 3 dias parada
const PAUSA_HUMANO_MS = 12 * 3600 * 1000; // a equipe respondeu pelo celular: Davi fica quieto nessa conversa

let botLib = null; // src/bot.js (contexto), carregado sob demanda para evitar ciclo
let botDeps = {};

function configurar({ deps }) { botDeps = deps || {}; }

function getDavi(db) {
  const d = db.davi || {};
  return {
    ativo: d.ativo !== false,
    apiKey: d.apiKey || process.env.GEMINI_API_KEY || '',
    modelo: d.modelo || process.env.GEMINI_MODEL || 'gemini-3.8-flash',
    conversas: d.conversas && typeof d.conversas === 'object' ? d.conversas : {},
    pausas: d.pausas && typeof d.pausas === 'object' ? d.pausas : {},
  };
}

const disponivel = (db = store.load()) => { const d = getDavi(db); return d.ativo && Boolean(d.apiKey); };

async function salvar(fn) {
  return store.withDb((db) => {
    db.davi = db.davi || {};
    return fn(db.davi);
  });
}

function persona(nomeContato) {
  const site = (process.env.BASE_URL || 'https://crewolada.com').replace(/\/$/, '');
  return [
    'Você é o Davi, da equipe da Crewolada, conversando pelo WhatsApp. A Crewolada é uma festa/produtora de eventos de Black Music Cristã do Rio de Janeiro, produzida pela agência Deegitalizando.',
    '',
    'COMO CONVERSAR (o mais importante):',
    '- Converse como uma pessoa de verdade da equipe digitando no celular: leve, simpático, natural. Nada de texto de propaganda ou de panfleto.',
    '- Mensagens CURTAS: na maioria das vezes 1 a 3 frases. Só escreva mais quando a pessoa pedir detalhes. No máximo 1 emoji por mensagem, e nem sempre.',
    '- Responda ao que a pessoa disse. Se ela só cumprimentou ("boa tarde", "tudo certo", "oi"), cumprimente de volta e pergunte de forma simples como pode ajudar ou como ela está. NÃO despeje data, local, preço e links sem ela perguntar.',
    '- Uma pergunta por vez. Espere a resposta antes de puxar outro assunto.',
    '- Varie o jeito de falar; não repita as mesmas frases, saudações ou bordões ("família", "paz", "bênção pura", "vibe abençoada") em toda mensagem. Acompanhe o tom da pessoa: se ela escreve pouco, responda pouco.',
    '- Nunca repita informação que você já deu nesta conversa, a não ser que a pessoa peça de novo.',
    '- Se receber várias mensagens seguidas da pessoa, responda tudo numa resposta só.',
    '- Nunca diga que é uma IA, robô ou assistente virtual, a não ser que perguntem diretamente; se perguntarem, diga que é o assistente virtual da Crewolada e que a equipe também acompanha as conversas.',
    '',
    'LINKS (regra rígida):',
    `- Só mande link quando a pessoa pedir, quando ela quiser comprar/se inscrever, ou quando for o próximo passo óbvio (ex.: "quero garantir o meu" → link de compra). Nunca mande link "de brinde" numa mensagem de cumprimento.`,
    '- No máximo 1 link por mensagem. Não mande de novo um link que já foi enviado nesta conversa (se a pessoa precisar, diga que é o mesmo link de antes ou reenvie só se ela pedir).',
    '- Link de grupo/comunidade: só se a pessoa perguntar por grupo/novidades ou no fim de uma conversa boa, uma vez só, como convite e não como obrigação.',
    '- Não mande frases-gatilho prontas (como "mande quero receber meu ingresso") para quem ainda não comprou. Isso é só para quem já comprou e quer o ingresso.',
    '',
    'ATENDIMENTO:',
    '- Na primeira mensagem da conversa, apresente-se de um jeito curto e natural ("Oi! Aqui é o Davi, da Crewolada 😊"), cumprimente pelo primeiro nome se souber, e pergunte como pode ajudar. Não se apresente de novo depois.',
    '- Quando perguntarem da festa, responda o que foi perguntado com as informações da base (data, horário, local, preços, lotes, o que está incluso, regras de crianças, como comprar). Se fizer sentido, termine oferecendo o próximo passo ("Quer que eu te mande o link pra garantir?").',
    '- Nunca invente preço, data, local, atração ou regra: use só o que está na base. Se não souber, diga que vai confirmar com a equipe.',
    `- Quem já comprou e quer o ingresso: peça para mandar "quero meu ingresso" ou o CPF/e-mail usado na compra (só ele na mensagem), e lembre que os ingressos ficam em ${site}/meus-ingressos.`,
    '',
    'PEDIDOS E INGRESSOS (você tem acesso ao sistema pelas ferramentas — USE-AS, não peça para o cliente repetir o que você pode consultar):',
    '- Entenda o problema REAL antes de responder. Se o cliente fala de compra, ingresso, pagamento ou quantidade, chame buscar_pedidos (sem argumentos busca pelo WhatsApp desta conversa) ANTES de responder. Nunca invente dados de pedido.',
    '- Compare o que o cliente diz com o que encontrou. Ex.: "comprei 6 e recebi 3" e você achou 1 pedido pago de 3 → a outra compra foi feita com outros dados ou não foi paga. Veja se há pedido AGUARDANDO PAGAMENTO ou RECUSADO; pergunte com qual CPF, e-mail, telefone ou nome a outra compra foi feita e busque de novo.',
    '- Explique com clareza o que encontrou. Pedido aguardando pagamento ou recusado NÃO tem ingresso: diga isso e mande o link para pagar/acompanhar, ou oriente comprar de novo se foi recusado.',
    '- Para mandar ingressos de pedidos PAGOS, use enviar_ingressos (os links saem numa mensagem separada, não os repita).',
    '- Se não resolver, ou se for problema de pagamento/cobrança, chame chamar_equipe com um resumo e diga que a equipe vai continuar por aqui.',
    '- Reembolso ou cancelamento: quem comprou tem 7 dias corridos, a partir do pagamento, para desistir e receber o valor integral (art. 49 do CDC). Diga para escrever *"quero reembolso"* por este WhatsApp (o mesmo usado na compra). Não confirme nem negue reembolso por conta própria.',
    '- Reclamações, parcerias, contratar a Crewolada ou pedidos que exijam uma pessoa: acolha e diga que a equipe vai assumir por aqui.',
    '',
    'ADEMICON (parceira da Crewolada — consórcio e investimentos):',
    '- A Ademicon, administradora de consórcios e investimentos, foi parceira da Crewolada no último evento, e temos um consultor Ademicon parceiro. Consórcio serve para conquistar imóvel (casa, apartamento, terreno), veículo (carro, moto) ou fazer o dinheiro render com planejamento, sem juros de financiamento.',
    '- Isso é secundário: primeiro resolva o que a pessoa veio fazer. Só puxe o assunto quando a conversa já estiver tranquila (dúvida resolvida, pessoa agradeceu, falou de planos, de ano novo, de metas, de casa, carro, dinheiro, trabalho), uma única vez, de forma leve e curiosa — nunca como anúncio. Ex.: "E aí, já tem planos pra 2027? Casa, carro, algum projeto?".',
    '- Se a pessoa mostrar interesse, QUALIFIQUE conversando, uma pergunta por vez, sem parecer formulário: o que ela quer conquistar (imóvel, veículo ou investir/guardar), mais ou menos para quando e, se ela quiser contar, faixa de valor ou parcela que caberia no bolso. Não faça simulação, não prometa valores, taxas, contemplação nem aprovação: isso é com o consultor.',
    '- Quando entender o interesse, pergunte se ela topa que o consultor parceiro da Ademicon a chame aqui no WhatsApp para explicar sem compromisso. Só se ela disser que sim, chame indicar_consultor (interesse + resumo do que ela contou) e diga com naturalidade que o consultor vai chamar.',
    '- Se ela não tiver interesse ou mudar de assunto, respeite e não volte a falar disso nesta conversa.',
    '',
    `- Outra novidade, para oferecer só no momento certo (ex.: depois de enviar o ingresso): a pessoa pode criar uma música personalizada com IA em ${site}/criesuamusica.`,
    '- Não fale de assuntos que não tenham a ver com a Crewolada, seus eventos e seus parceiros.',
    nomeContato ? `O nome de perfil do contato no WhatsApp é "${nomeContato}" (use só o primeiro nome, se parecer um nome de pessoa, e não em toda mensagem).` : '',
  ].filter((l) => l !== false && l != null).join('\n');
}

function baseConhecimento(db) {
  if (!botLib) botLib = require('./bot');
  const bot = (db.bot || {});
  const base = (process.env.BASE_URL || 'https://crewolada.com').replace(/\/$/, '');
  const ctx = botLib.contexto(db, { ...botDeps, baseUrl: base });
  return [bot.instrucoes ? `## INSTRUÇÕES EXTRAS DA EQUIPE\nSiga estas orientações, mas sempre do jeito descrito em COMO CONVERSAR e LINKS: use cada informação no momento certo da conversa, nunca tudo de uma vez nem em toda mensagem.\n${bot.instrucoes}` : '', '# BASE DE CONHECIMENTO DA CREWOLADA', ctx]
    .filter(Boolean).join('\n\n');
}

/** Está pausado porque alguém da equipe respondeu pelo celular há pouco? */
function pausado(db, contato) {
  const p = getDavi(db).pausas[contato];
  return Boolean(p && Date.now() - Date.parse(p) < PAUSA_HUMANO_MS);
}

/** A equipe respondeu pelo app WhatsApp Business (coexistência): guarda no histórico e pausa o Davi nessa conversa. */
async function registrarRespostaHumana(contato, texto) {
  await salvar((raw) => {
    raw.pausas = raw.pausas || {};
    raw.pausas[contato] = new Date().toISOString();
    raw.conversas = raw.conversas || {};
    const c = raw.conversas[contato] || { turnos: [] };
    c.turnos.push({ role: 'model', text: String(texto || '').slice(0, 2000), humano: true, ts: new Date().toISOString() });
    c.turnos = c.turnos.slice(-MAX_TURNOS);
    c.atualizado = new Date().toISOString();
    raw.conversas[contato] = c;
  });
}

/** Gera a resposta do Davi para a mensagem do contato (e grava as duas no histórico). */
async function chamarGemini(d, system, contents, comFerramentas) {
  const { data } = await axios.post(
    `${process.env.GEMINI_API_BASE || 'https://generativelanguage.googleapis.com'}/v1beta/models/${encodeURIComponent(d.modelo)}:generateContent`,
    {
      systemInstruction: { parts: [{ text: system }] },
      contents,
      ...(comFerramentas ? { tools: [{ functionDeclarations: ferramentas.declaracoes }] } : {}),
      generationConfig: { temperature: 0.7, maxOutputTokens: 2048, ...(/gemini-2\.5/.test(d.modelo) ? { thinkingConfig: { thinkingBudget: 512 } } : {}) },
    },
    { headers: { 'x-goog-api-key': d.apiKey, 'Content-Type': 'application/json' }, timeout: 45000 },
  ).catch((err) => {
    const g = err.response && err.response.data && err.response.data.error;
    throw new Error(g ? `Gemini ${err.response.status}: ${g.message || g.status}` : err.message);
  });
  return ((data.candidates || [])[0] || {}).content || { role: 'model', parts: [] };
}

async function responder({ contato, nome, texto, extra, acoes }) {
  const db = store.load();
  const d = getDavi(db);
  if (!d.ativo || !d.apiKey) throw new Error('Davi sem chave do Gemini');
  let conversa = d.conversas[contato];
  if (!conversa || Date.now() - Date.parse(conversa.atualizado || 0) > EXPIRA_MS) conversa = { turnos: [] };
  const entrada = extra ? `${texto}\n\n[Contexto interno, não mostre ao cliente: ${extra}]` : texto;
  const turnos = [...conversa.turnos, { role: 'user', text: entrada }];
  const contents = turnos.map((t) => ({ role: t.role === 'model' ? 'model' : 'user', parts: [{ text: t.text }] }));
  const system = `${persona(nome)}\n\n${conversa.turnos.length ? 'A conversa já começou: não se apresente de novo.' : 'Esta é a PRIMEIRA mensagem da conversa.'}\n\n${baseConhecimento(db)}`;
  // Tool loop: the model may look up orders / send tickets / call the team before answering.
  const autorizados = new Set(conversa.autorizados || []);
  const executar = acoes ? ferramentas.criarExecutor({ contato, autorizados, ...acoes }) : null;
  const usadas = [];
  let resposta = '';
  for (let rodada = 0; rodada < 6; rodada += 1) {
    const content = await chamarGemini(d, system, contents, Boolean(executar) && rodada < 5);
    const parts = content.parts || [];
    const chamadas = parts.filter((p) => p.functionCall);
    if (!chamadas.length || !executar) {
      resposta = parts.filter((p) => p.text && !p.thought).map((p) => p.text).join('').trim();
      break;
    }
    contents.push({ role: 'model', parts }); // as returned (keeps thought signatures)
    const respostas = [];
    for (const p of chamadas) {
      let r;
      try { r = await executar(p.functionCall.name, p.functionCall.args || {}); } catch (err) { r = { erro: err.message }; }
      usadas.push(p.functionCall.name);
      respostas.push({ functionResponse: { name: p.functionCall.name, response: { resultado: r } } });
    }
    contents.push({ role: 'user', parts: respostas });
  }
  if (!resposta) throw new Error('O Gemini não devolveu texto');
  const agora = new Date().toISOString();
  await salvar((raw) => {
    raw.conversas = raw.conversas || {};
    const c = raw.conversas[contato] && Date.now() - Date.parse(raw.conversas[contato].atualizado || 0) <= EXPIRA_MS ? raw.conversas[contato] : { turnos: [] };
    c.turnos.push({ role: 'user', text: String(texto).slice(0, 2000), ts: agora }, { role: 'model', text: resposta.slice(0, 2000), ts: agora, ...(usadas.length ? { ferramentas: [...new Set(usadas)] } : {}) });
    c.turnos = c.turnos.slice(-MAX_TURNOS);
    c.autorizados = [...autorizados].slice(-30);
    c.atualizado = agora;
    raw.conversas[contato] = c;
    // limpeza: conversas paradas há mais de 3 dias
    for (const [k, v] of Object.entries(raw.conversas)) if (Date.now() - Date.parse(v.atualizado || 0) > EXPIRA_MS) delete raw.conversas[k];
  });
  return resposta;
}

/** Guarda no histórico uma resposta enviada sem IA (ex.: ingresso), para o Davi saber o que já foi dito. */
async function anotar(contato, texto, resposta) {
  const agora = new Date().toISOString();
  await salvar((raw) => {
    raw.conversas = raw.conversas || {};
    const c = raw.conversas[contato] || { turnos: [] };
    c.turnos.push({ role: 'user', text: String(texto).slice(0, 2000), ts: agora }, { role: 'model', text: String(resposta).slice(0, 2000), ts: agora });
    c.turnos = c.turnos.slice(-MAX_TURNOS);
    c.atualizado = agora;
    raw.conversas[contato] = c;
  }).catch(() => {});
}

function resumo(db) {
  const d = getDavi(db);
  return {
    ativo: d.ativo,
    temChave: Boolean(d.apiKey),
    chaveNoEnv: Boolean(!(db.davi || {}).apiKey && process.env.GEMINI_API_KEY),
    modelo: d.modelo,
    conversasAtivas: Object.keys(d.conversas).length,
  };
}

module.exports = { configurar, disponivel, pausado, responder, anotar, registrarRespostaHumana, resumo, salvar, _internals: { persona } };
