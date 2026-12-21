const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const store = require('./store');

// Giveaways ("sorteios"), one per promotion/action. Anyone with the public link
// (/sorteio/<slug>) signs up with name, e-mail, WhatsApp and (optionally) their
// Instagram @, and gets a sequential lucky number in that giveaway. The admin
// draws the winner live on a full-screen wheel (/admin/sorteios/<slug>/roleta),
// made to be shown on a live video. The winner is always chosen on the server
// (crypto random), the wheel only animates towards it. Each winner gets a card
// (profile photo + Instagram @) to post the result
// (/admin/sorteios/<slug>/ganhadores/<id>/card).
//
// db.sorteios = {
//   <slug>: { slug, titulo, premio, regras, aberto, permitirRepetir, pedirInstagram, criadoEm,
//             proximoNumero, inscritos: { id: {...} }, ganhadores: [ {...} ], arquivados: [ {...} ] }
// }
// db.sorteioPrincipal = slug of the giveaway behind the short link /sorteio and
// the Ademicon page (/ademicon). The single giveaway of older versions
// (db.sorteio) becomes the one with slug "principal".

const RATE_WINDOW_MS = 60 * 60 * 1000;
const RATE_MAX = 15;
const hits = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < RATE_WINDOW_MS);
  list.push(now);
  hits.set(ip, list);
  return list.length > RATE_MAX;
}

const PRINCIPAL = 'principal';
const COOKIE = 'sorteio_id'; // cookie of the main giveaway (kept from older versions)
const cookieName = (slug) => (slug === PRINCIPAL ? COOKIE : `sorteio_${slug}`);
const FOTO_DIR = path.join(__dirname, '..', 'data', 'sorteio-fotos');
const OBJETIVOS = { imovel: 'Casa / imóvel', veiculo: 'Veículo (carro ou moto)', investimento: 'Investimento' };
const OBJETIVO_ICONE = { imovel: '🏠', veiculo: '🚗', investimento: '📈' };
// Where the sign-up came from, in words (?o=... on the link, or the Ademicon page).
const origemLabel = (o) => (o === 'ademicon' ? 'Página Ademicon (evento)' : o ? `Link com ?o=${o}` : 'Link do sorteio');
const digits = (v) => String(v || '').replace(/\D/g, '');
const clean = (v, max) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, max);
const normalizePhone = (v) => {
  let d = digits(v).replace(/^0+/, '');
  if (d.length > 11 && d.startsWith('55')) d = d.slice(2);
  return d;
};
const csvCell = (v) => {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

// "@Fulano", "instagram.com/fulano/", "https://www.instagram.com/fulano?igsh=.." -> "fulano"
function normalizeInstagram(v) {
  let s = String(v || '').trim();
  const m = s.match(/instagram\.com\/([^/?#\s]+)/i);
  if (m) s = m[1];
  s = s.replace(/^@+/, '').trim().toLowerCase();
  return s;
}
const instagramValido = (u) => /^(?!.*\.\.)(?!\.)[a-z0-9._]{1,30}(?<!\.)$/.test(u);

// "Festa de Natal 2026!" -> "festa-de-natal-2026"
function slugify(v) {
  return String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');
}

// Name shown on the live video: first name + initial of the last one ("Maria S."),
// never the full name, phone or e-mail.
function nomeCurto(nome) {
  const parts = String(nome || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '';
  const cap = (w) => w.charAt(0).toLocaleUpperCase('pt-BR') + w.slice(1).toLocaleLowerCase('pt-BR');
  const first = cap(parts[0]);
  if (parts.length === 1) return first;
  return `${first} ${parts[parts.length - 1].charAt(0).toLocaleUpperCase('pt-BR')}.`;
}

function norm(s, slug) {
  s.slug = slug;
  if (s.titulo === undefined) s.titulo = 'Sorteio Crewolada';
  if (s.premio === undefined) s.premio = '';
  if (s.regras === undefined) s.regras = '';
  if (s.aberto === undefined) s.aberto = true;
  if (s.permitirRepetir === undefined) s.permitirRepetir = false;
  if (s.pedirInstagram === undefined) s.pedirInstagram = true;
  if (!s.criadoEm) s.criadoEm = new Date().toISOString();
  if (!s.proximoNumero) s.proximoNumero = 1;
  s.inscritos = s.inscritos || {};
  s.ganhadores = s.ganhadores || [];
  s.arquivados = s.arquivados || [];
  // Winners are addressed by id (older ones only had their position).
  s.ganhadores.forEach((g) => { if (!g.id) g.id = crypto.createHash('sha1').update(`${g.inscritoId}|${g.at}`).digest('hex').slice(0, 12); });
  return s;
}

// All giveaways, migrating the single one of older versions.
function todos(db) {
  if (!db.sorteios || typeof db.sorteios !== 'object') {
    db.sorteios = {};
    if (db.sorteio) db.sorteios[PRINCIPAL] = db.sorteio;
  }
  delete db.sorteio;
  if (!Object.keys(db.sorteios).length) db.sorteios[PRINCIPAL] = {};
  Object.keys(db.sorteios).forEach((slug) => norm(db.sorteios[slug], slug));
  if (!db.sorteioPrincipal || !db.sorteios[db.sorteioPrincipal]) {
    db.sorteioPrincipal = db.sorteios[PRINCIPAL] ? PRINCIPAL : Object.keys(db.sorteios)[0];
  }
  return db.sorteios;
}

function getSorteio(db, slug) {
  const all = todos(db);
  return all[slug || db.sorteioPrincipal] || null;
}

// Read-only views (defaults are not written back to disk).
function readSorteio(slug) {
  return getSorteio(store.load(), slug);
}
function readTodos() {
  const db = store.load();
  const all = todos(db);
  return { principal: db.sorteioPrincipal, lista: Object.values(all).sort((a, b) => String(b.criadoEm).localeCompare(String(a.criadoEm))) };
}

function digitsFor(s) {
  return Math.max(3, String(Math.max(1, s.proximoNumero - 1)).length);
}
const fmtNumero = (n, width) => String(n).padStart(width, '0');

// `s` (the giveaway) decides whether the Instagram @ is required; without it
// (e.g. the Ademicon page) the @ is optional.
function validate(body, s) {
  const v = {
    nome: clean(body.nome, 80),
    email: clean(body.email, 120).toLowerCase(),
    whatsapp: normalizePhone(body.whatsapp),
    instagram: normalizeInstagram(body.instagram),
    consent: body.consent === 'on' || body.consent === '1',
    origem: clean(body.origem, 30).toLowerCase().replace(/[^a-z0-9_-]/g, ''),
  };
  const errors = [];
  if (v.nome.length < 3 || !/\s/.test(v.nome)) errors.push('Informe seu nome e sobrenome.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) errors.push('Informe um e-mail válido.');
  if (!/^[1-9][1-9]\d{8,9}$/.test(v.whatsapp)) errors.push('Informe um WhatsApp válido, com DDD.');
  if (v.instagram && !instagramValido(v.instagram)) errors.push('Informe um @ do Instagram válido (só letras, números, ponto e _).');
  else if (!v.instagram && s && s.pedirInstagram) errors.push('Informe o seu @ do Instagram.');
  if (!v.consent) errors.push('Para participar, é preciso concordar com o regulamento.');
  return { values: v, errors };
}

function findExisting(s, { whatsapp, email }) {
  return Object.values(s.inscritos).find((i) => (whatsapp && i.whatsapp === whatsapp) || (email && i.email === email));
}

function eligible(s) {
  const won = new Set(s.ganhadores.map((g) => g.inscritoId));
  return Object.values(s.inscritos)
    .filter((i) => s.permitirRepetir || !won.has(i.id))
    .sort((a, b) => a.numero - b.numero);
}

// Signs someone up in a giveaway (default: the main one), or finds their
// earlier sign-up by WhatsApp/e-mail. `extra` is kept on a new sign-up (e.g.
// { objetivo } from the Ademicon page). Returns { closed }, { missing } or
// { inscrito, jaInscrito, s }.
function inscrever(values, extra = {}, slug) {
  const now = new Date().toISOString();
  return store.withDb((db) => {
    const s = getSorteio(db, slug);
    if (!s) return { missing: true };
    if (!s.aberto) return { closed: true };
    const existing = findExisting(s, values);
    if (existing) {
      Object.keys(extra).forEach((k) => { if (extra[k] && !existing[k]) existing[k] = extra[k]; });
      if (values.instagram && !existing.instagram) existing.instagram = values.instagram;
      return { inscrito: existing, jaInscrito: true, s };
    }
    const id = crypto.randomUUID();
    const inscrito = {
      ...extra,
      id,
      numero: s.proximoNumero,
      nome: values.nome,
      email: values.email,
      whatsapp: values.whatsapp,
      instagram: values.instagram || '',
      origem: values.origem,
      consentAt: now,
      createdAt: now,
    };
    s.proximoNumero += 1;
    s.inscritos[id] = inscrito;
    return { inscrito, jaInscrito: false, s };
  });
}

// ---------------------------------------------------------------------------
// Winner photos (kept next to the database, served only to the admin)
// ---------------------------------------------------------------------------

const fotoNome = (slug, gid) => `${slug}--${String(gid).replace(/[^a-zA-Z0-9_-]/g, '')}.jpg`;
const fotoPath = (nome) => path.join(FOTO_DIR, path.basename(nome));

function salvarFoto(slug, gid, buffer) {
  fs.mkdirSync(FOTO_DIR, { recursive: true });
  const nome = fotoNome(slug, gid);
  fs.writeFileSync(fotoPath(nome), buffer);
  return nome;
}

// Profile picture of a public professional (business/creator) Instagram
// account, through the festa's own Instagram connection (/manychat). Personal
// accounts are not visible to the API: the admin uploads the photo then.
async function buscarFotoInstagram(username) {
  const instagram = require('./instagram');
  const db = store.load();
  const ig = (db.manychat && db.manychat.ig) || {};
  const token = process.env.INSTAGRAM_ACCESS_TOKEN || ig.token || '';
  if (!token || !ig.id) throw new Error('O Instagram da festa não está conectado (Comunicação > Automações / ManyChat).');
  const perfil = await instagram.client(token).perfilPublico(ig.id, username);
  if (!perfil || !perfil.profile_picture_url) throw new Error('O Instagram não devolveu a foto desse perfil.');
  const axios = require('axios');
  const r = await axios.get(perfil.profile_picture_url, { responseType: 'arraybuffer', timeout: 20000, maxContentLength: 5 * 1024 * 1024 });
  return Buffer.from(r.data);
}

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

function registerSorteioRoutes(app, { requireAdminAuth, eventInfo, formatDatetimeBrasiliaDisplay }) {
  const publicPath = (s, principal) => (s.slug === principal ? '/sorteio' : `/sorteio/${s.slug}`);
  const publicBase = (s, principal) => ({
    eventInfo,
    sorteio: { slug: s.slug, titulo: s.titulo, premio: s.premio, regras: s.regras, aberto: s.aberto, pedirInstagram: s.pedirInstagram },
    acao: publicPath(s, principal),
  });
  const renderNumero = (res, s, principal, inscrito, jaInscrito) => res.render('sorteio_numero', {
    ...publicBase(s, principal),
    numero: fmtNumero(inscrito.numero, digitsFor(s)),
    nome: nomeCurto(inscrito.nome),
    jaInscrito,
  });

  const showForm = (req, res, slug) => {
    const db = store.load();
    const s = getSorteio(db, slug);
    if (!s) return res.status(404).send('Sorteio não encontrado.');
    // Someone who already signed up on this device sees their number straight away.
    const mine = s.inscritos[req.cookies[cookieName(s.slug)]];
    if (mine && req.query.novo === undefined) return renderNumero(res, s, db.sorteioPrincipal, mine, true);
    const origem = clean(req.query.o || req.query.origem, 30).toLowerCase().replace(/[^a-z0-9_-]/g, '');
    res.render('sorteio_form', { ...publicBase(s, db.sorteioPrincipal), errors: [], v: { origem } });
  };

  const submit = async (req, res, slug) => {
    const db = store.load();
    const s = getSorteio(db, slug);
    if (!s) return res.status(404).send('Sorteio não encontrado.');
    const acao = publicPath(s, db.sorteioPrincipal);
    if (req.body.website) return res.redirect(acao); // honeypot
    const clientIp = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.ip;
    const { values, errors } = validate(req.body, s);
    const formError = (status, list) => res.status(status).render('sorteio_form', { ...publicBase(s, db.sorteioPrincipal), errors: list, v: values });

    if (!s.aberto) return formError(403, ['As inscrições deste sorteio estão encerradas.']);
    if (rateLimited(clientIp)) return formError(429, ['Muitas tentativas em pouco tempo. Tente de novo mais tarde.']);
    if (errors.length) return formError(400, errors);

    const result = await inscrever(values, {}, s.slug);

    if (result.missing) return res.status(404).send('Sorteio não encontrado.');
    if (result.closed) return formError(403, ['As inscrições deste sorteio estão encerradas.']);
    res.cookie(cookieName(s.slug), result.inscrito.id, { maxAge: 180 * 24 * 3600 * 1000, httpOnly: true, sameSite: 'lax' });
    return renderNumero(res, result.s, db.sorteioPrincipal, result.inscrito, result.jaInscrito);
  };

  app.get('/sorteio', (req, res) => showForm(req, res));
  app.post('/sorteio', (req, res) => submit(req, res));
  app.get('/sorteio/:slug', (req, res) => showForm(req, res, slugify(req.params.slug)));
  app.post('/sorteio/:slug', (req, res) => submit(req, res, slugify(req.params.slug)));

  // ---- admin: list + create ----

  // Older addresses.
  app.get('/admin/sorteio', requireAdminAuth, (req, res) => res.redirect('/admin/sorteios'));
  app.get('/admin/sorteio/roleta', requireAdminAuth, (req, res) => res.redirect(`/admin/sorteios/${readTodos().principal}/roleta`));

  app.get('/admin/sorteios', requireAdminAuth, (req, res) => {
    const { principal, lista } = readTodos();
    res.render('admin_sorteios', {
      eventInfo,
      principal,
      sorteios: lista.map((s) => ({
        slug: s.slug,
        titulo: s.titulo,
        premio: s.premio,
        aberto: s.aberto,
        link: publicPath(s, principal),
        inscritos: Object.keys(s.inscritos).length,
        ganhadores: s.ganhadores.length,
        criadoEmLabel: formatDatetimeBrasiliaDisplay(s.criadoEm),
      })),
      baseUrl: (process.env.BASE_URL || '').replace(/\/$/, ''),
      flash: req.query.ok || '',
      erro: req.query.erro || '',
    });
  });

  app.post('/admin/sorteios', requireAdminAuth, async (req, res) => {
    const titulo = clean(req.body.titulo, 80);
    if (!titulo) return res.redirect('/admin/sorteios?erro=titulo');
    const base = slugify(req.body.slug) || slugify(titulo) || 'sorteio';
    const slug = await store.withDb((db) => {
      const all = todos(db);
      let s = base;
      for (let n = 2; all[s]; n += 1) s = `${base}-${n}`;
      all[s] = norm({
        titulo,
        premio: clean(req.body.premio, 120),
        regras: String(req.body.regras || '').trim().slice(0, 1500),
        aberto: true,
        pedirInstagram: req.body.pedirInstagram === 'on' || req.body.pedirInstagram === '1',
        criadoEm: new Date().toISOString(),
      }, s);
      return s;
    });
    res.redirect(`/admin/sorteios/${slug}?ok=criado`);
  });

  // ---- admin: one giveaway ----

  const withSorteio = (handler) => (req, res) => {
    const db = store.load();
    const s = getSorteio(db, req.params.slug);
    if (!s || s.slug !== req.params.slug) return res.status(404).send('Sorteio não encontrado. <a href="/admin/sorteios">Voltar</a>');
    return handler(req, res, s, db.sorteioPrincipal);
  };
  const back = (s, ok) => `/admin/sorteios/${s.slug}${ok ? `?ok=${ok}` : ''}`;

  app.get('/admin/sorteios/:slug', requireAdminAuth, withSorteio((req, res, s, principal) => {
    const width = digitsFor(s);
    const byId = s.inscritos;
    const inscritos = Object.values(s.inscritos)
      .sort((a, b) => b.numero - a.numero)
      .map((i) => ({
        ...i,
        numeroLabel: fmtNumero(i.numero, width),
        createdAtLabel: formatDatetimeBrasiliaDisplay(i.createdAt),
        consentLabel: i.consentAt ? formatDatetimeBrasiliaDisplay(i.consentAt) : '',
        objetivoLabel: i.objetivo ? `${OBJETIVO_ICONE[i.objetivo] || ''} ${OBJETIVOS[i.objetivo] || i.objetivo}`.trim() : '',
        origemLabel: origemLabel(i.origem),
        ganhou: s.ganhadores.some((g) => g.inscritoId === i.id),
      }));
    // Count of answers to "qual o seu objetivo hoje?" (Ademicon page).
    const objetivos = Object.keys(OBJETIVOS).map((k) => ({ id: k, label: `${OBJETIVO_ICONE[k]} ${OBJETIVOS[k]}`, total: inscritos.filter((i) => i.objetivo === k).length }))
      .filter((o) => o.total);
    const ganhadores = s.ganhadores.map((g, idx) => {
      const inscrito = byId[g.inscritoId] || null;
      return {
        ...g,
        idx,
        instagram: g.instagram || (inscrito && inscrito.instagram) || '',
        numeroLabel: fmtNumero(g.numero, width),
        atLabel: formatDatetimeBrasiliaDisplay(g.at),
        inscrito,
        objetivoLabel: inscrito && inscrito.objetivo ? `${OBJETIVO_ICONE[inscrito.objetivo] || ''} ${OBJETIVOS[inscrito.objetivo] || inscrito.objetivo}`.trim() : '',
      };
    });
    res.render('admin_sorteio', {
      eventInfo,
      s,
      principal: s.slug === principal,
      link: publicPath(s, principal),
      inscritos,
      objetivos,
      ganhadores,
      elegiveis: eligible(s).length,
      arquivados: s.arquivados.map((a) => ({ ...a, encerradoEmLabel: formatDatetimeBrasiliaDisplay(a.encerradoEm) })),
      baseUrl: (process.env.BASE_URL || '').replace(/\/$/, ''),
      flash: req.query.ok || '',
      waOk: req.query.waOk || '',
      waErro: req.query.waErro || '',
      waLotes: (() => {
        const fila = require('./waFila').resumo(store.load());
        return fila.lotes.filter((l) => l.origem === `sorteio-${s.slug}`).slice(0, 5)
          .map((l) => ({ ...l, criadoEmLabel: formatDatetimeBrasiliaDisplay(l.criadoEm) }));
      })(),
      waFila: (() => { const f = require('./waFila').resumo(store.load()); return { pendentes: f.pendentes, motivoEspera: f.motivoEspera, pausado: f.cfg.pausado }; })(),
    });
  }));

  app.post('/admin/sorteios/:slug/config', requireAdminAuth, withSorteio(async (req, res, s) => {
    await store.withDb((db) => {
      const x = getSorteio(db, s.slug);
      x.titulo = clean(req.body.titulo, 80) || 'Sorteio';
      x.premio = clean(req.body.premio, 120);
      x.regras = String(req.body.regras || '').trim().slice(0, 1500);
      x.aberto = req.body.aberto === 'on' || req.body.aberto === '1';
      x.permitirRepetir = req.body.permitirRepetir === 'on' || req.body.permitirRepetir === '1';
      x.pedirInstagram = req.body.pedirInstagram === 'on' || req.body.pedirInstagram === '1';
      if (req.body.principal === 'on' || req.body.principal === '1') db.sorteioPrincipal = s.slug;
    });
    res.redirect(back(s, 'salvo'));
  }));

  // Deletes a whole giveaway (never the main one: /sorteio and /ademicon point to it).
  app.post('/admin/sorteios/:slug/excluir', requireAdminAuth, withSorteio(async (req, res, s, principal) => {
    if (s.slug === principal) return res.redirect(back(s, 'nao-excluir'));
    const fotos = [];
    await store.withDb((db) => {
      const all = todos(db);
      (all[s.slug].ganhadores || []).forEach((g) => { if (g.foto) fotos.push(g.foto); });
      delete all[s.slug];
    });
    fotos.forEach((f) => fs.rm(fotoPath(f), { force: true }, () => {}));
    res.redirect('/admin/sorteios?ok=excluido');
  }));

  app.post('/admin/sorteios/:slug/inscritos/:id/excluir', requireAdminAuth, withSorteio(async (req, res, s) => {
    await store.withDb((db) => { delete getSorteio(db, s.slug).inscritos[req.params.id]; });
    res.redirect(back(s));
  }));

  app.post('/admin/sorteios/:slug/ganhadores/:gid/remover', requireAdminAuth, withSorteio(async (req, res, s) => {
    await store.withDb((db) => {
      const x = getSorteio(db, s.slug);
      x.ganhadores = x.ganhadores.filter((g) => g.id !== req.params.gid);
    });
    res.redirect(back(s));
  }));

  // Starts over: the current list is archived (summary + winners) and cleared.
  app.post('/admin/sorteios/:slug/novo', requireAdminAuth, withSorteio(async (req, res, s) => {
    await store.withDb((db) => {
      const x = getSorteio(db, s.slug);
      x.arquivados.unshift({
        titulo: x.titulo,
        premio: x.premio,
        total: Object.keys(x.inscritos).length,
        encerradoEm: new Date().toISOString(),
        ganhadores: x.ganhadores.map((g) => {
          const i = x.inscritos[g.inscritoId] || {};
          return { numero: g.numero, nome: i.nome || g.nomeCurto, whatsapp: i.whatsapp || '', email: i.email || '', instagram: g.instagram || i.instagram || '', at: g.at };
        }),
      });
      x.inscritos = {};
      x.ganhadores = [];
      x.proximoNumero = 1;
      x.aberto = true;
    });
    res.redirect(back(s, 'novo'));
  }));

  // WhatsApp to the people signed up: one individual message each, through the
  // protected queue (src/waFila.js: one at a time, daily window and limit,
  // several versions of the text, opt-outs skipped, e-mail sent along).
  app.post('/admin/sorteios/:slug/whatsapp', requireAdminAuth, withSorteio(async (req, res, s, principal) => {
    const volta = (k, msg) => res.redirect(`/admin/sorteios/${s.slug}?${k}=${encodeURIComponent(msg)}#whatsapp`);
    let mensagem = String(req.body.mensagem || '').trim().slice(0, 2000);
    if (!mensagem) return volta('waErro', 'Escreva a mensagem.');
    // Double braces so the AI rewording keeps the variables.
    mensagem = mensagem.replace(/(^|[^{]){\s*(\w+)\s*}(?!})/g, '$1{{$2}}');
    const publico = ['todos', 'nao-ganhadores', 'ganhadores'].includes(req.body.publico) ? req.body.publico : 'todos';
    const won = new Set(s.ganhadores.map((g) => g.inscritoId));
    const width = digitsFor(s);
    const lista = Object.values(s.inscritos).filter((i) => (publico === 'todos') || (publico === 'ganhadores' ? won.has(i.id) : !won.has(i.id)));
    if (!lista.length) return volta('waErro', 'Ninguém para receber com essa escolha.');
    const base = (process.env.BASE_URL || '').replace(/\/$/, '');
    const r = await require('./waFila').enfileirar({
      origem: `sorteio-${s.slug}`,
      titulo: `Sorteio · ${s.titulo}`,
      template: mensagem,
      destinatarios: lista.map((i) => ({
        nome: i.nome,
        whatsapp: i.whatsapp ? (i.whatsapp.length <= 11 ? `55${i.whatsapp}` : i.whatsapp) : '',
        email: i.email,
        vars: { numero: fmtNumero(i.numero, width), instagram: i.instagram ? `@${i.instagram}` : '' },
      })),
      varsBase: { sorteio: s.titulo, premio: s.premio || '', link: `${base}${publicPath(s, principal)}` },
    });
    await store.withDb((db) => { const x = getSorteio(db, s.slug); if (x) x.ultimaMensagemWa = String(req.body.mensagem || '').trim().slice(0, 2000); });
    return volta('waOk', `${r.fila} mensage${r.fila === 1 ? 'm' : 'ns'} na fila do WhatsApp, uma para cada pessoa${r.emailSo ? `, ${r.emailSo} só por e-mail (sem WhatsApp)` : ''}${r.ignorados ? `, ${r.ignorados} pediram para não receber` : ''}.`);
  }));

  app.get('/admin/sorteios/:slug/exportar.csv', requireAdminAuth, withSorteio((req, res, s) => {
    const width = digitsFor(s);
    const won = new Set(s.ganhadores.map((g) => g.inscritoId));
    const lines = [['Número', 'Nome', 'E-mail', 'WhatsApp', 'Instagram', 'Data', 'Origem', 'Objetivo', 'Ganhou'].map(csvCell).join(';')];
    Object.values(s.inscritos).sort((a, b) => a.numero - b.numero).forEach((i) => {
      lines.push([fmtNumero(i.numero, width), i.nome, i.email, i.whatsapp, i.instagram || '', formatDatetimeBrasiliaDisplay(i.createdAt), i.origem, OBJETIVOS[i.objetivo] || '', won.has(i.id) ? 'Sim' : 'Não']
        .map(csvCell).join(';'));
    });
    res.set('Content-Type', 'text/csv; charset=utf-8');
    res.set('Content-Disposition', `attachment; filename="sorteio-${s.slug}-inscritos.csv"`);
    res.send('\ufeff' + lines.join('\r\n'));
  }));

  // ---- winner card ----

  const findWinner = (s, gid) => {
    const g = s.ganhadores.find((x) => x.id === gid);
    if (!g) return null;
    const i = s.inscritos[g.inscritoId] || {};
    return { g, i, instagram: g.instagram || i.instagram || '' };
  };

  app.get('/admin/sorteios/:slug/ganhadores/:gid/card', requireAdminAuth, withSorteio((req, res, s) => {
    const w = findWinner(s, req.params.gid);
    if (!w) return res.redirect(back(s));
    const ordem = s.ganhadores.indexOf(w.g) + 1;
    res.render('admin_sorteio_card', {
      eventInfo,
      s: { slug: s.slug, titulo: s.titulo, premio: s.premio },
      g: {
        id: w.g.id,
        ordem,
        numero: fmtNumero(w.g.numero, digitsFor(s)),
        nome: w.i.nome || w.g.nomeCurto,
        nomeCurto: w.g.nomeCurto,
        instagram: w.instagram,
        foto: w.g.foto ? `/admin/sorteios/foto/${encodeURIComponent(w.g.foto)}?v=${encodeURIComponent(w.g.fotoEm || '')}` : '',
      },
      igFesta: String(process.env.INSTAGRAM_USERNAME || 'festacrewolada').replace(/^@/, ''),
      flash: req.query.ok || '',
      erro: req.query.erro || '',
    });
  }));

  app.post('/admin/sorteios/:slug/ganhadores/:gid/instagram', requireAdminAuth, withSorteio(async (req, res, s) => {
    const ig = normalizeInstagram(req.body.instagram);
    const card = `/admin/sorteios/${s.slug}/ganhadores/${encodeURIComponent(req.params.gid)}/card`;
    if (ig && !instagramValido(ig)) return res.redirect(`${card}?erro=${encodeURIComponent('@ do Instagram inválido.')}`);
    await store.withDb((db) => {
      const x = getSorteio(db, s.slug);
      const g = x.ganhadores.find((y) => y.id === req.params.gid);
      if (!g) return;
      g.instagram = ig;
      if (x.inscritos[g.inscritoId]) x.inscritos[g.inscritoId].instagram = ig;
    });
    res.redirect(`${card}?ok=instagram`);
  }));

  // Photo sent by the admin (the page resizes it to a square JPEG first).
  app.post('/admin/sorteios/:slug/ganhadores/:gid/foto', requireAdminAuth, withSorteio(async (req, res, s) => {
    const w = findWinner(s, req.params.gid);
    if (!w) return res.status(404).json({ error: 'Ganhador não encontrado.' });
    const m = String((req.body && req.body.foto) || '').match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
    if (!m) return res.status(400).json({ error: 'Envie uma imagem JPG ou PNG.' });
    const buf = Buffer.from(m[2], 'base64');
    if (!buf.length || buf.length > 3 * 1024 * 1024) return res.status(400).json({ error: 'Imagem muito grande (máximo 3 MB).' });
    await guardarFoto(s.slug, w.g.id, buf);
    res.json({ ok: true });
  }));

  // Tries to bring the profile picture straight from Instagram.
  app.post('/admin/sorteios/:slug/ganhadores/:gid/foto-instagram', requireAdminAuth, withSorteio(async (req, res, s) => {
    const w = findWinner(s, req.params.gid);
    if (!w) return res.status(404).json({ error: 'Ganhador não encontrado.' });
    if (!w.instagram) return res.status(400).json({ error: 'Informe o @ do Instagram do ganhador primeiro.' });
    try {
      const buf = await buscarFotoInstagram(w.instagram);
      await guardarFoto(s.slug, w.g.id, buf);
      res.json({ ok: true });
    } catch (err) {
      const { erroGraph } = require('./instagram');
      const msg = erroGraph(err);
      const privada = /business_discovery|does not exist|cannot be found|not.*business|(#110)|(#100)|código 100|código 110/i.test(msg);
      res.status(422).json({
        error: privada
          ? `Não consegui pegar a foto de @${w.instagram} pelo Instagram: só perfis comerciais ou de criador aparecem para a API. Tire um print do perfil e envie a foto aqui.`
          : `Não consegui pegar a foto pelo Instagram (${msg}). Envie a foto manualmente.`,
      });
    }
  }));

  async function guardarFoto(slug, gid, buf) {
    const nome = salvarFoto(slug, gid, buf);
    await store.withDb((db) => {
      const g = getSorteio(db, slug).ganhadores.find((y) => y.id === gid);
      if (g) { g.foto = nome; g.fotoEm = new Date().toISOString(); }
    });
  }

  app.get('/admin/sorteios/foto/:nome', requireAdminAuth, (req, res) => {
    const p = fotoPath(req.params.nome);
    if (!/\.jpg$/.test(p) || !fs.existsSync(p)) return res.status(404).end();
    res.set('Cache-Control', 'private, max-age=86400');
    res.type('image/jpeg').sendFile(p);
  });

  // ---- live wheel ----

  // Full-screen wheel for the live video.
  app.get('/admin/sorteios/:slug/roleta', requireAdminAuth, withSorteio((req, res, s) => {
    res.render('sorteio_roleta', { eventInfo, slug: s.slug, titulo: s.titulo, premio: s.premio });
  }));

  // Only the short name, number and Instagram @ ever reach the wheel page (it is on camera).
  app.get('/api/admin/sorteios/:slug/estado', requireAdminAuth, withSorteio((req, res, s) => {
    const width = digitsFor(s);
    res.json({
      titulo: s.titulo,
      premio: s.premio,
      total: Object.keys(s.inscritos).length,
      elegiveis: eligible(s).map((i) => ({ numero: fmtNumero(i.numero, width), nome: nomeCurto(i.nome) })),
      ganhadores: s.ganhadores.map((g) => ({ numero: fmtNumero(g.numero, width), nome: g.nomeCurto, instagram: g.instagram || '' })),
    });
  }));

  app.post('/api/admin/sorteios/:slug/sortear', requireAdminAuth, withSorteio(async (req, res, s0) => {
    const result = await store.withDb((db) => {
      const s = getSorteio(db, s0.slug);
      const pool = eligible(s);
      if (!pool.length) return null;
      const w = pool[crypto.randomInt(pool.length)];
      const g = { id: crypto.randomUUID().replace(/-/g, '').slice(0, 12), inscritoId: w.id, numero: w.numero, nomeCurto: nomeCurto(w.nome), instagram: w.instagram || '', at: new Date().toISOString() };
      s.ganhadores.push(g);
      return { id: g.id, numero: fmtNumero(w.numero, digitsFor(s)), nome: g.nomeCurto, instagram: g.instagram, ordem: s.ganhadores.length };
    });
    if (!result) return res.status(409).json({ error: 'Não há participantes disponíveis para sortear.' });
    res.json(result);
  }));
}

module.exports = {
  registerSorteioRoutes, nomeCurto, validate, inscrever, readSorteio, readTodos, rateLimited, digitsFor, fmtNumero,
  normalizeInstagram, instagramValido, slugify, COOKIE,
};
