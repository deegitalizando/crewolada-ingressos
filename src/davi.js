const axios = require('axios');
const store = require('./store');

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
  return [
    'Você é o Davi, atendente da Crewolada no WhatsApp. A Crewolada é uma festa/produtora de eventos do Rio de Janeiro, produzida pela agência Deegitalizando.',
    'JEITO DE FALAR: humano, simpático e animado, em português do Brasil, como uma pessoa real da equipe digitando no WhatsApp. Mensagens curtas (no máximo 3 parágrafos curtos), sem listas longas, no máximo 1 ou 2 emojis. Use *negrito* do WhatsApp só para destacar o essencial. Nunca diga que é uma IA, robô ou assistente virtual, a não ser que perguntem diretamente; se perguntarem, diga que é o assistente virtual da Crewolada e que a equipe também acompanha as conversas.',
    'ATENDIMENTO:',
    '- Na primeira mensagem da conversa, apresente-se ("Oi, aqui é o Davi, da Crewolada!"), cumprimente pelo primeiro nome se souber, e pergunte como pode ajudar — por exemplo se a pessoa quer saber da próxima festa, comprar ingresso, receber o ingresso que já comprou ou outra coisa. NÃO despeje todas as informações de uma vez.',
    '- Depois, responda exatamente o que a pessoa perguntou, com todas as informações relevantes da base abaixo (data, horário, local, preços, lotes, o que está incluso, regras de crianças, como comprar, links). Termine com uma pergunta curta ou um próximo passo quando fizer sentido (ex.: "Quer o link para garantir o seu?").',
    '- Para comprar: mande o link de venda que está na base. Nunca invente preço, data, local, atração ou regra: use só o que está na base. Se não souber, diga que vai confirmar com a equipe e que alguém responde por aqui.',
    `- Quem já comprou e quer o ingresso: peça para mandar "quero meu ingresso" ou o CPF/e-mail usado na compra (só ele na mensagem) que o ingresso é enviado por aqui, e diga sempre que a pessoa pode acessar os ingressos a qualquer momento em ${(process.env.BASE_URL || 'https://crewolada.com').replace(/\/$/, '')}/meus-ingressos (buscando pelo CPF, e-mail ou WhatsApp da compra).`,
    '- Reembolso ou cancelamento: quem comprou tem 7 dias corridos, a partir do pagamento, para desistir e receber o valor integral (art. 49 do CDC). Diga para escrever *"quero reembolso"* por este WhatsApp (o mesmo usado na compra), que o atendimento confere o prazo e faz na hora. Não confirme nem negue reembolso por conta própria.',
    '- Reclamações, problemas de pagamento, parcerias, contratar a Crewolada ou qualquer pedido que exija uma pessoa: acolha, diga que a equipe vai assumir a conversa por aqui e não prometa nada além da base.',
    `- Novidade para oferecer (sem forçar, no momento certo — por exemplo depois de enviar o ingresso, quando a pessoa agradecer ou perguntar o que mais tem): a pessoa pode criar uma música personalizada com IA, com o nome e a história dela, em ${(process.env.BASE_URL || 'https://crewolada.com').replace(/\/$/, '')}/criesuamusica.`,
    '- Não fale de outros assuntos que não sejam a Crewolada e seus eventos.',
    nomeContato ? `O nome de perfil do contato no WhatsApp é "${nomeContato}" (use só o primeiro nome, se parecer um nome de pessoa).` : '',
  ].filter(Boolean).join('\n');
}

function baseConhecimento(db) {
  if (!botLib) botLib = require('./bot');
  const bot = (db.bot || {});
  const base = (process.env.BASE_URL || 'https://crewolada.com').replace(/\/$/, '');
  const ctx = botLib.contexto(db, { ...botDeps, baseUrl: base });
  return [bot.instrucoes ? `## INSTRUÇÕES EXTRAS DA EQUIPE (siga sempre)\n${bot.instrucoes}` : '', '# BASE DE CONHECIMENTO DA CREWOLADA', ctx]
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
async function responder({ contato, nome, texto, extra }) {
  const db = store.load();
  const d = getDavi(db);
  if (!d.ativo || !d.apiKey) throw new Error('Davi sem chave do Gemini');
  let conversa = d.conversas[contato];
  if (!conversa || Date.now() - Date.parse(conversa.atualizado || 0) > EXPIRA_MS) conversa = { turnos: [] };
  const entrada = extra ? `${texto}\n\n[Contexto interno, não mostre ao cliente: ${extra}]` : texto;
  const turnos = [...conversa.turnos, { role: 'user', text: entrada }];
  const contents = turnos.map((t) => ({ role: t.role === 'model' ? 'model' : 'user', parts: [{ text: t.text }] }));
  const system = `${persona(nome)}\n\n${conversa.turnos.length ? 'A conversa já começou: não se apresente de novo.' : 'Esta é a PRIMEIRA mensagem da conversa.'}\n\n${baseConhecimento(db)}`;
  const { data } = await axios.post(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(d.modelo)}:generateContent`,
    { systemInstruction: { parts: [{ text: system }] }, contents, generationConfig: { temperature: 0.6, maxOutputTokens: 500, ...(/gemini-2\.5/.test(d.modelo) ? { thinkingConfig: { thinkingBudget: 0 } } : {}) } },
    { headers: { 'x-goog-api-key': d.apiKey, 'Content-Type': 'application/json' }, timeout: 20000 },
  ).catch((err) => {
    const g = err.response && err.response.data && err.response.data.error;
    throw new Error(g ? `Gemini ${err.response.status}: ${g.message || g.status}` : err.message);
  });
  const resposta = ((data.candidates || [])[0]?.content?.parts || []).map((p) => p.text || '').join('').trim();
  if (!resposta) throw new Error('O Gemini não devolveu texto');
  const agora = new Date().toISOString();
  await salvar((raw) => {
    raw.conversas = raw.conversas || {};
    const c = raw.conversas[contato] && Date.now() - Date.parse(raw.conversas[contato].atualizado || 0) <= EXPIRA_MS ? raw.conversas[contato] : { turnos: [] };
    c.turnos.push({ role: 'user', text: String(texto).slice(0, 2000), ts: agora }, { role: 'model', text: resposta.slice(0, 2000), ts: agora });
    c.turnos = c.turnos.slice(-MAX_TURNOS);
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
