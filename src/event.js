// Events the app sells tickets for. Every order carries an eventId so lotes,
// stock, reminders and reports of one event never bleed into another.
//
// Events come from two places, merged:
//  - built-in seeds below (the first event and the one currently on sale);
//  - db.events, created/edited by the admin in /admin/eventos.
// db.currentEventId says which event is on sale on the public site.
// Orders created before events existed have no eventId: they belong to LEGACY.
const LEGACY_EVENT = {
  id: 'crewolada-2026-10-10',
  name: 'Crewolada',
  brand: 'Crewolada',
  dateLabel: '10/10/2026',
  timeLabel: '',
  venue: 'Bangu Atletico Clube - Rio de Janeiro/RJ',
  startAt: '2026-10-11T01:00:00.000Z', // 10/10/2026 22h (Brasilia)
};

const NEXT_EVENT = {
  id: 'tardezinha-2026-11-14',
  name: 'Tardezinha Crewolada',
  brand: 'Crewolada',
  dateLabel: '14/11/2026',
  timeLabel: 'Das 15h às 22h',
  venue: 'Rio da Prata - Campo Grande/RJ',
  startAt: '2026-11-14T18:00:00.000Z', // 14/11/2026 15h (Brasilia)
  capacity: 300,
  // Sales stay closed (site shows "Em breve") until this moment: 19/10/2026 18h (Brasilia).
  // Editable (or cleared to sell right away) in /admin/eventos.
  salesOpenAt: '2026-10-19T21:00:00.000Z',
  // Programmed here so the sale opens on deploy; editable later in /admin/ingressos.
  defaultLotes: [{ name: 'Lote Único', quantity: 300, price: 25 }],
  childRules: { freeUntil: 2, halfUntil: 12, freeCountsInCapacity: false },
  products: [
    { id: 'simples', name: 'Ingresso Simples', price: 25, includes: [] },
    { id: 'passaporte', name: 'Passaporte', price: 100, includes: ['Churrasco', 'Refrigerante', 'Algodão doce'] },
  ],
};

// Free, limited registration with its own page (crewolada.com/SP). It is sold in
// parallel with the "current" event, so it never needs to be set as current.
const SP_EVENT = {
  id: 'crewolada-sp-2026-11-19',
  name: 'Crewolada SP',
  brand: 'Crewolada',
  slug: 'sp',
  free: true,
  tagline: 'Pela 1ª vez em São Paulo',
  note: 'Véspera de feriado',
  dateLabel: '19/11/2026',
  timeLabel: 'Das 19h às 23h',
  venue: 'Igreja Somos Betel - Osasco/SP',
  startAt: '2026-11-19T22:00:00.000Z', // 19/11/2026 19h (Brasilia)
  capacity: 500,
  maxPerCpf: 1,
  // Not public yet: /SP answers 404 (except to the admin) and the event is left out of /links.
  // Published from /admin/eventos ("Publicar página").
  hidden: true,
};

// Pre Reveillon at Bangu (19/12/2026 22h), sold in three lotes. Its sale page
// uses the flyer theme (views/index_reveillon.ejs), chosen by `theme`.
const PRE_REVEILLON_EVENT = {
  id: 'pre-reveillon-2026-12-19',
  name: 'Pré Reveillon Crewolada',
  brand: 'Crewolada',
  theme: 'reveillon',
  // Own addresses of the sale page: crewolada.com/prereveillon (see server.js).
  paths: ['prereveillon', 'pre-reveillon', 'reveillon'],
  dateLabel: '19/12/2026',
  timeLabel: '22h',
  venue: 'Bangu Atlético Clube - Rio de Janeiro/RJ',
  startAt: '2026-12-20T01:00:00.000Z', // 19/12/2026 22h (Brasilia)
  capacity: 1000,
  // Programmed here so the sale opens on deploy; editable later in /admin/lotes.
  defaultLotes: [
    { name: '1º Lote', quantity: 100, price: 20 },
    { name: '2º Lote', quantity: 100, price: 25 },
    { name: '3º Lote', quantity: 800, price: 30 },
  ],
};

const SEEDS = [LEGACY_EVENT, NEXT_EVENT, SP_EVENT, PRE_REVEILLON_EVENT];

// Both are mutated IN PLACE by syncEvents(), so every module that imported
// them keeps seeing the live values without re-requiring anything.
const EVENTS = [];
const currentEvent = {};

// A different event can be forced without the panel by setting EVENT_ID (and
// the usual EVENT_* variables). Otherwise db.currentEventId decides.
function envEvent() {
  if (!process.env.EVENT_ID) return null;
  return {
    id: process.env.EVENT_ID,
    name: process.env.EVENT_NAME || 'Evento',
    brand: process.env.EVENT_BRAND || 'Crewolada',
    dateLabel: process.env.EVENT_DATE_LABEL || '',
    timeLabel: process.env.EVENT_TIME_LABEL || '',
    venue: process.env.EVENT_VENUE || '',
    startAt: process.env.EVENT_START_AT || null,
    capacity: Number(process.env.EVENT_CAPACITY) || null,
  };
}

function syncEvents(db) {
  const overlay = (db && db.events) || {};
  const map = {};
  SEEDS.forEach((e) => { map[e.id] = { ...e, ...(overlay[e.id] || {}), id: e.id }; });
  Object.values(overlay).forEach((e) => {
    if (e && e.id && !map[e.id]) map[e.id] = { brand: 'Crewolada', timeLabel: '', ...e };
  });
  const env = envEvent();
  if (env) map[env.id] = { ...(map[env.id] || {}), ...env };

  // Events deleted in /admin/eventos (built-in ones are only flagged, see eventos.js).
  Object.keys(map).forEach((id) => { if (map[id].deleted) delete map[id]; });

  const list = Object.values(map).sort((a, b) => String(a.startAt || '9999').localeCompare(String(b.startAt || '9999')));
  EVENTS.length = 0;
  list.forEach((e) => EVENTS.push(e));

  // The Tardezinha (14/11) is over: a site still pointing at it moves on to the
  // Pre Reveillon on deploy. Any other choice made in /admin/eventos is kept.
  let wanted = env ? env.id : (db && db.currentEventId) || PRE_REVEILLON_EVENT.id;
  if (!env && wanted === NEXT_EVENT.id) wanted = PRE_REVEILLON_EVENT.id;
  let chosen = map[wanted] || map[PRE_REVEILLON_EVENT.id] || list[list.length - 1] || LEGACY_EVENT;
  // A cancelled event never stays on sale while a next one exists: the site moves
  // on to the nearest upcoming paid event that is not cancelled.
  if (!env && chosen.cancelledAt) {
    const now = Date.now();
    const next = list.find((e) => !e.free && !e.cancelledAt && e.startAt && Date.parse(e.startAt) > now);
    if (next) chosen = next;
  }
  Object.keys(currentEvent).forEach((k) => delete currentEvent[k]);
  Object.assign(currentEvent, chosen);
}

syncEvents(null);

const orderEventId = (order) => (order && order.eventId) || LEGACY_EVENT.id;
const inEvent = (order, eventId) => orderEventId(order) === eventId;
const getEventById = (id) => EVENTS.find((e) => e.id === id) || LEGACY_EVENT;
const eventForOrder = (order) => getEventById(orderEventId(order));

// 'atual' = on sale now; 'anterior' = already happened; 'futuro' = still to come.
function eventStatus(event, now = Date.now()) {
  if (event.cancelledAt) return 'cancelado';
  if (event.id === currentEvent.id) return 'atual';
  const t = event.startAt ? Date.parse(event.startAt) : NaN;
  if (!Number.isNaN(t) && t < now) return 'anterior';
  return 'futuro';
}

// Safety lock: once an event has started, its tickets can no longer be refunded
// (unless the organisation cancelled the event, see eventoCancelamento.js).
function eventStarted(event, now = Date.now()) {
  const t = event && event.startAt ? Date.parse(event.startAt) : NaN;
  return !Number.isNaN(t) && now >= t;
}
const refundLockedByStart = (event, now = Date.now()) => Boolean(event) && !event.cancelledAt && eventStarted(event, now);

// Ticket sales of an event are held back until its salesOpenAt (when set).
function salesOpensAt(event = currentEvent) {
  const t = event && event.salesOpenAt ? Date.parse(event.salesOpenAt) : NaN;
  return Number.isNaN(t) ? null : t;
}
function salesHeldBack(event = currentEvent, now = Date.now()) {
  const t = salesOpensAt(event);
  return t !== null && now < t;
}

// Buyers only see how many tickets are left once fewer than this remain
// (editable per event in /admin/ingressos). 0 = never show the count.
const DEFAULT_SHOW_LEFT_BELOW = 50;
function showLeftBelow(event = currentEvent) {
  const n = event ? event.showLeftBelow : undefined;
  return Number.isInteger(n) && n >= 0 ? n : DEFAULT_SHOW_LEFT_BELOW;
}
const showLeft = (left, event = currentEvent) => Number.isFinite(left) && left > 0 && left < showLeftBelow(event);

// Variables available to message templates ({{evento}}, {{data}}...).
function eventTemplateVars(event = currentEvent) {
  return { evento: event.name, data: event.dateLabel, hora: event.timeLabel || '', local: event.venue };
}

module.exports = {
  LEGACY_EVENT, NEXT_EVENT, SP_EVENT, PRE_REVEILLON_EVENT, EVENTS, currentEvent, syncEvents,
  orderEventId, inEvent, getEventById, eventForOrder, eventStatus, eventTemplateVars,
  salesOpensAt, salesHeldBack, showLeftBelow, showLeft, eventStarted, refundLockedByStart,
};
