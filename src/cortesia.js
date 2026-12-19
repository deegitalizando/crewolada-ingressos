const crypto = require('crypto');
const store = require('./store');
const { approveOrder } = require('./fulfillment');
const { isValidCpf } = require('./cpf');
const { EVENTS, currentEvent, getEventById } = require('./event');

const COURTESY_LOTE_NAME = 'Cortesia';
const MAX_PEOPLE_PER_LINK = 50;

function cortesiaBaseUrl() {
  return (process.env.CORTESIA_BASE_URL || 'https://cortesia.crewolada.com').replace(/\/$/, '');
}

function linkUrl(token) {
  return `${cortesiaBaseUrl()}/c/${token}`;
}

function validatePerson(p) {
  const name = String(p.name || '').trim();
  const email = String(p.email || '').trim();
  const phone = String(p.phone || '').replace(/\D/g, '');
  const cpf = String(p.cpf || '').replace(/\D/g, '');

  if (name.length < 3) return { error: 'Informe o nome completo.' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'E-mail invalido.' };
  if (phone.length < 10) return { error: 'WhatsApp invalido (inclua o DDD).' };
  if (cpf && !isValidCpf(cpf)) return { error: 'CPF invalido.' };

  return { person: { name, email, phone: String(p.phone).trim(), cpf } };
}

function registerCortesiaRoutes(app, { requireAdminAuth, eventInfo, formatDatetimeBrasiliaDisplay }) {
  // Cortesia pages never fire the sales pixel — they're not part of the
  // public funnel and shouldn't pollute ad reporting.
  const pageLocals = { eventInfo, metaPixelId: '' };
  // The invite belongs to the event chosen when the link was created (the current one for old links).
  const eventOf = (link) => getEventById((link && link.eventId) || currentEvent.id);
  const localsFor = (link) => ({ ...pageLocals, eventInfo: { ...eventInfo, ...eventOf(link) } });

  // ---- guest-facing ----

  // Each invite can be filled in one person at a time: the guest saves a
  // ticket as soon as that person's data is ready and comes back to the same
  // link for the rest. The link only counts as used once every slot is taken.
  const filledOrders = (db, link) => (link.orderIds || []).map((id) => db.orders[id]).filter(Boolean);
  const isPersonBlank = (p) => !['name', 'email', 'phone', 'cpf'].some((k) => String((p && p[k]) || '').trim());
  const maskEmail = (email) => String(email || '').replace(/^(.)[^@]*(@.*)$/, '$1***$2');

  function renderForm(res, db, link, extra = {}) {
    const filled = filledOrders(db, link).map((o) => ({ name: o.buyerName, emailMasked: maskEmail(o.buyerEmail) }));
    return res.render('cortesia_form', {
      ...localsFor(link),
      state: 'form',
      link,
      filled,
      remaining: Math.max(0, link.quantity - filled.length),
      people: [],
      error: null,
      saved: [],
      ...extra,
    });
  }

  app.get('/c/:token', (req, res) => {
    const db = store.load();
    const link = (db.courtesyLinks || {})[req.params.token];
    if (!link) return res.status(404).render('cortesia_form', { ...pageLocals, state: 'invalid' });
    if (link.usedAt) return res.render('cortesia_form', { ...localsFor(link), state: 'used', link });
    renderForm(res, db, link);
  });

  app.post('/c/:token', async (req, res) => {
    const token = req.params.token;
    const db = store.load();
    const link = (db.courtesyLinks || {})[token];
    if (!link) return res.status(404).render('cortesia_form', { ...pageLocals, state: 'invalid' });
    if (link.usedAt) return res.render('cortesia_form', { ...localsFor(link), state: 'used', link });

    const remaining = Math.max(0, link.quantity - filledOrders(db, link).length);
    const submitted = Array.isArray(req.body.people) ? req.body.people : Object.values(req.body.people || {});
    const rawPeople = Array.from({ length: remaining }, (_, i) => submitted[i] || {});
    const firstNumber = link.quantity - remaining + 1;

    // "slot" = the save button of one person; without it every filled-in person is saved.
    const slot = parseInt(req.body.slot, 10);
    const targets = Number.isInteger(slot) && slot >= 0 && slot < remaining
      ? [slot]
      : rawPeople.map((p, i) => (isPersonBlank(p) ? -1 : i)).filter((i) => i >= 0);

    const fail = (msg) => res.status(400).render('cortesia_form', {
      ...localsFor(link), state: 'form', link,
      filled: filledOrders(db, link).map((o) => ({ name: o.buyerName, emailMasked: maskEmail(o.buyerEmail) })),
      remaining, people: rawPeople, error: msg, saved: [],
    });

    if (targets.length === 0) return fail('Preencha os dados de pelo menos uma pessoa para salvar.');

    const people = [];
    for (const i of targets) {
      const result = validatePerson(rawPeople[i]);
      if (result.error) return fail(`Pessoa ${firstNumber + i}: ${result.error}`);
      people.push(result.person);
    }

    const now = new Date().toISOString();
    const orders = people.map((p) => ({
      id: crypto.randomUUID(),
      buyerName: p.name,
      buyerEmail: p.email,
      buyerPhone: p.phone,
      buyerCpf: p.cpf,
      quantity: 1,
      loteName: COURTESY_LOTE_NAME,
      unitPrice: 0,
      totalAmount: 0,
      status: 'pending',
      mpPaymentId: null,
      paymentMethodId: 'cortesia',
      isCourtesy: true,
      eventId: eventOf(link).id,
      courtesyLinkId: token,
      pixQrCode: null,
      pixQrCodeBase64: null,
      createdAt: now,
      updatedAt: now,
    }));

    // Claim the slots atomically so a double-click or two devices can't
    // register more people than the invite allows.
    const claimed = await store.withDb((d) => {
      const current = (d.courtesyLinks || {})[token];
      if (!current || current.usedAt) return 'used';
      current.orderIds = current.orderIds || [];
      if (current.orderIds.length + orders.length > current.quantity) return 'full';
      orders.forEach((o) => {
        d.orders[o.id] = o;
        current.orderIds.push(o.id);
      });
      if (current.orderIds.length >= current.quantity) current.usedAt = now;
      return 'ok';
    });

    if (claimed !== 'ok') {
      const freshDb = store.load();
      const fresh = (freshDb.courtesyLinks || {})[token];
      if (!fresh || fresh.usedAt) {
        return res.render('cortesia_form', { ...localsFor(fresh || link), state: 'used', link: fresh || link });
      }
      return renderForm(res, freshDb, fresh, {
        error: 'Outra pessoa salvou ingressos deste convite agora ha pouco. Confira quantas vagas restam e tente de novo.',
      });
    }

    try {
      for (const order of orders) {
        await approveOrder(order.id, `cortesia-${token}`, localsFor(link).eventInfo);
      }
    } catch (err) {
      console.error(`Erro ao emitir ingressos de cortesia (link ${token}):`, err.message);
    }

    const after = store.load();
    const tickets = orders.flatMap((o) => Object.values(after.tickets).filter((t) => t.orderId === o.id));
    const updated = after.courtesyLinks[token];
    if (updated.usedAt) return res.render('cortesia_done', { ...localsFor(link), people, tickets });

    // Still slots left: keep whatever the guest typed for the people not saved yet.
    const savedSet = new Set(targets);
    const leftover = rawPeople.filter((_, i) => !savedSet.has(i));
    const saved = tickets.map((t, i) => ({ code: t.code, name: (people[i] || {}).name || '' }));
    return renderForm(res, after, updated, { people: leftover, saved });
  });

  // ---- admin ----

  app.get('/admin/cortesias', requireAdminAuth, (req, res) => {
    const db = store.load();
    const links = Object.values(db.courtesyLinks || {})
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .map((l) => ({
        ...l,
        url: linkUrl(l.token),
        createdAtLabel: formatDatetimeBrasiliaDisplay(l.createdAt),
        usedAtLabel: l.usedAt ? formatDatetimeBrasiliaDisplay(l.usedAt) : '',
        filledCount: (l.orderIds || []).length,
        eventName: eventOf(l).name,
        people: (l.orderIds || []).map((id) => db.orders[id]).filter(Boolean),
      }));
    const now = Date.now();
    const eventos = EVENTS
      .filter((e) => e.id === currentEvent.id || (!e.cancelledAt && (!e.startAt || Date.parse(e.startAt) + 5 * 3600000 > now)))
      .map((e) => ({ id: e.id, name: e.name, dateLabel: e.dateLabel, atual: e.id === currentEvent.id }));
    res.render('admin_cortesias', { eventInfo, links, eventos, error: req.query.erro || null });
  });

  app.post('/admin/cortesias', requireAdminAuth, async (req, res) => {
    const label = String(req.body.label || '').trim().slice(0, 80);
    const quantity = parseInt(req.body.quantity, 10);
    if (!label || !Number.isInteger(quantity) || quantity < 1 || quantity > MAX_PEOPLE_PER_LINK) {
      return res.redirect(`/admin/cortesias?erro=${encodeURIComponent(`Informe um nome e uma quantidade de 1 a ${MAX_PEOPLE_PER_LINK}.`)}`);
    }
    const evento = EVENTS.find((e) => e.id === req.body.evento) || currentEvent;
    const token = crypto.randomBytes(9).toString('base64url');
    await store.withDb((d) => {
      d.courtesyLinks = d.courtesyLinks || {};
      d.courtesyLinks[token] = {
        token,
        label,
        quantity,
        eventId: evento.id,
        createdAt: new Date().toISOString(),
        usedAt: null,
        orderIds: [],
      };
    });
    res.redirect('/admin/cortesias');
  });

  app.post('/admin/cortesias/:token/excluir', requireAdminAuth, async (req, res) => {
    await store.withDb((d) => {
      const link = (d.courtesyLinks || {})[req.params.token];
      // Only links with no tickets yet can be removed — once tickets exist
      // (even part of the invite) they must never be invalidated.
      if (link && !link.usedAt && !(link.orderIds || []).length) delete d.courtesyLinks[req.params.token];
    });
    res.redirect('/admin/cortesias');
  });
}

module.exports = { registerCortesiaRoutes, COURTESY_LOTE_NAME };
