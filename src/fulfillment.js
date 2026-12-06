const store = require('./store');
const { buildTicketRecords, attachPdf } = require('./tickets');
const { notifyOrderApproved } = require('./n8n');
const { trackPurchase } = require('./metaConversions');
const push = require('./push');

// Marks an order paid and issues its tickets, exactly once. Both the
// synchronous payment response (card) and the async Mercado Pago webhook
// (Pix, boleto, or a delayed card confirmation) call this, so it must be
// idempotent — whichever arrives first wins, the other becomes a no-op.
async function approveOrder(orderId, paymentId, eventInfo) {
  let approvedOrder = null;

  await store.withDb((db) => {
    const order = db.orders[orderId];
    if (!order) return;
    // A cancelled order must never be silently re-approved by a late webhook.
    if (order.status === 'paid' || order.status === 'cancelled') return;

    order.status = 'paid';
    order.mpPaymentId = String(paymentId);
    order.paidAt = new Date().toISOString(); // start of the 7-day withdrawal right (art. 49 CDC)
    order.updatedAt = order.paidAt;
    approvedOrder = { ...order };
  });

  if (!approvedOrder) return null;

  const tickets = await buildTicketRecords(approvedOrder);

  // Assign sequential, non-repeating draw numbers atomically via the
  // store's serialized write queue before generating each PDF.
  await store.withDb((db) => {
    tickets.forEach((t) => {
      db.nextDrawNumber = db.nextDrawNumber || 1;
      t.drawNumber = db.nextDrawNumber;
      db.nextDrawNumber += 1;
    });
  });

  for (const ticket of tickets) {
    await attachPdf(ticket, approvedOrder, eventInfo);
  }

  await store.withDb((db) => {
    tickets.forEach((t) => {
      db.tickets[t.code] = t;
    });
  });

  // WhatsApp delivery here would cold-start a conversation the buyer never
  // initiated (risking a number ban), so the automatic post-payment
  // notification only goes out by e-mail. WhatsApp is only sent as a reply
  // within a conversation the buyer started themselves — via the "Receber
  // ingresso no WhatsApp" button/message (/api/n8n/ingresso-por-telefone)
  // or an admin-triggered resend — both of which already pass origin: 'reenvio'.
  await notifyOrderApproved(approvedOrder, tickets, { channel: 'email' });
  // Courtesy tickets aren't sales — don't report them as conversions.
  if (!approvedOrder.isCourtesy && Number(approvedOrder.totalAmount) > 0) {
    await trackPurchase(approvedOrder, approvedOrder.id);
    // "Venda aprovada" push on the admin's phone (never throws, never blocks the sale).
    push.notificar(push.avisoIngresso(approvedOrder, eventInfo && eventInfo.name));
  }

  return { order: approvedOrder, tickets };
}

module.exports = { approveOrder };
