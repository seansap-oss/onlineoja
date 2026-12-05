import { orderPattern, paymentPattern, reply, rpc, testConfiguration, validWebhookSignature } from '../provider.js';

export const runtime = 'nodejs';

export async function POST(request) {
  const config = testConfiguration();
  if (!config) return reply({ error: 'Test checkout webhook is unavailable.' }, 503);
  if (Number(request.headers.get('content-length')) > 131072) return reply({ error: 'Event is too large.' }, 413);
  const bytes = Buffer.from(await request.arrayBuffer());
  if (bytes.length > 131072) return reply({ error: 'Event is too large.' }, 413);
  if (!validWebhookSignature(bytes, request.headers.get('x-razorpay-signature'), config.webhookSecret)) {
    return reply({ error: 'Invalid webhook signature.' }, 401);
  }
  const eventId = request.headers.get('x-razorpay-event-id');
  let event;
  try { event = JSON.parse(bytes.toString('utf8')); }
  catch { return reply({ error: 'Malformed event.' }, 400); }
  if (event?.event !== 'payment.captured') return reply({ received: true });
  const payment = event.payload?.payment?.entity;
  if (!/^[a-zA-Z0-9_-]{6,120}$/.test(eventId || '') || !orderPattern.test(payment?.order_id || '') ||
    !paymentPattern.test(payment?.id || '') || payment.status !== 'captured' || payment.currency !== 'INR' ||
    !Number.isSafeInteger(payment.amount) || payment.amount < 100 || payment.amount > 9999900) {
    return reply({ error: 'Unexpected capture details.' }, 400);
  }
  try {
    await rpc(config, 'record_test_payment_capture', {
      event_key: eventId, provider_order: payment.order_id, provider_payment: payment.id, captured_paise: payment.amount
    });
    return reply({ received: true });
  } catch {
    return reply({ error: 'The capture could not be reconciled.' }, 503);
  }
}
