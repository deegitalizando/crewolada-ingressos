const crypto = require('crypto');
const { MercadoPagoConfig, Payment, PaymentRefund } = require('mercadopago');

const client = new MercadoPagoConfig({
  accessToken: process.env.MP_ACCESS_TOKEN,
});

const paymentApi = new Payment(client);
const refundApi = new PaymentRefund(client);

// Creates the payment directly (Checkout Transparente / Payment Brick) so the
// buyer never leaves our site. `formData` is whatever the Payment Brick's
// onSubmit callback produced on the frontend (token for card payments is
// absent for Pix; issuer_id/installments only apply to cards).
// Pix codes live for 30 min (the minimum Mercado Pago accepts): that is how long the
// seats of an unpaid Pix order stay held (see HOLD_MS in server.js).
function pixExpiration(paymentMethodId) {
  if (paymentMethodId !== 'pix') return {};
  const brt = new Date(Date.now() + 31 * 60 * 1000 - 3 * 3600 * 1000);
  return { date_of_expiration: brt.toISOString().replace('Z', '-03:00') };
}

async function createPayment(order, formData) {
  const result = await paymentApi.create({
    body: {
      ...pixExpiration(formData.payment_method_id),
      transaction_amount: Number(order.totalAmount),
      token: formData.token,
      description: `Ingresso ${require('./event').currentEvent.name} - ${order.loteName}`,
      installments: Number(formData.installments) || 1,
      payment_method_id: formData.payment_method_id,
      issuer_id: formData.issuer_id,
      payer: {
        email: order.buyerEmail,
        identification: {
          type: 'CPF',
          number: order.buyerCpf,
        },
      },
      external_reference: order.id,
      notification_url: `${process.env.BASE_URL}/api/webhooks/mercadopago`,
      statement_descriptor: 'CREWOLADA',
    },
    requestOptions: {
      idempotencyKey: crypto.randomUUID(),
    },
  });
  return result;
}

// Payment Brick (card or Pix, buyer's choice) for simple non-ticket products
// sold directly on a standalone page (e.g. /criesuamusica), parameterized
// instead of taking a ticket "order" object like createPayment does.
async function createBrickPayment({ amount, description, formData, payerEmail, payerCpf, externalReference }) {
  const result = await paymentApi.create({
    body: {
      transaction_amount: Number(amount),
      token: formData.token,
      description,
      installments: Number(formData.installments) || 1,
      payment_method_id: formData.payment_method_id,
      issuer_id: formData.issuer_id,
      payer: {
        email: payerEmail,
        identification: { type: 'CPF', number: payerCpf },
      },
      external_reference: externalReference,
      notification_url: `${process.env.BASE_URL}/api/webhooks/mercadopago`,
      statement_descriptor: 'CREWOLADA',
    },
    requestOptions: {
      idempotencyKey: crypto.randomUUID(),
    },
  });
  return result;
}

async function getPayment(paymentId) {
  return paymentApi.get({ id: paymentId });
}

// Pix-only payment for simpler, non-ticket products (e.g. the WhatsApp music
// bot), where there is no card/installments option and no Payment Brick —
// just a QR code / copia-e-cola string handed back to the caller.
async function createPixPayment({ amount, description, payerEmail, payerCpf, externalReference }) {
  const result = await paymentApi.create({
    body: {
      transaction_amount: Number(amount),
      description,
      payment_method_id: 'pix',
      payer: {
        email: payerEmail,
        identification: { type: 'CPF', number: payerCpf },
      },
      external_reference: externalReference,
      notification_url: `${process.env.BASE_URL}/api/webhooks/mercadopago`,
      statement_descriptor: 'CREWOLADA',
    },
    requestOptions: {
      idempotencyKey: crypto.randomUUID(),
    },
  });
  return result;
}

// Full refund of an approved payment, returned to the buyer's original
// method (Pix -> account, card -> card statement). Needs available balance
// in the Mercado Pago account. Uses a fresh idempotency key per call so a
// retry after a transient failure isn't silently swallowed.
async function refundPayment(paymentId) {
  return refundApi.total({
    payment_id: String(paymentId),
    requestOptions: { idempotencyKey: crypto.randomUUID() },
  });
}

// Validates the x-signature header Mercado Pago sends with webhook calls.
// See: https://www.mercadopago.com.br/developers/en/docs/your-integrations/notifications/webhooks#editor_5
function isValidWebhookSignature({ xSignature, xRequestId, dataId }) {
  const secret = process.env.MP_WEBHOOK_SECRET;
  if (!secret) return true; // no secret configured, skip validation (dev mode)
  if (!xSignature) return false;

  const parts = Object.fromEntries(
    xSignature.split(',').map((p) => {
      const [k, v] = p.split('=');
      return [k.trim(), v && v.trim()];
    })
  );
  const ts = parts.ts;
  const receivedHash = parts.v1;
  if (!ts || !receivedHash) return false;

  const manifest = `id:${String(dataId).toLowerCase()};request-id:${xRequestId || ''};ts:${ts};`;
  const computedHash = crypto.createHmac('sha256', secret).update(manifest).digest('hex');

  const a = Buffer.from(computedHash);
  const b = Buffer.from(receivedHash);
  if (a.length !== b.length) return false; // timingSafeEqual lanca erro com tamanhos diferentes
  return crypto.timingSafeEqual(a, b);
}

module.exports = {
  createPayment,
  createPixPayment,
  createBrickPayment,
  getPayment,
  refundPayment,
  isValidWebhookSignature,
};
