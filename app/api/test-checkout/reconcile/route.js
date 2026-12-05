import { orderPattern, reply, rpc, testConfiguration, uuidPattern, verifyProviderCapture } from '../provider.js';

export const runtime = 'nodejs';

export async function POST(request) {
  const config = testConfiguration();
  if (!config) return reply({ error: 'Test reconciliation is unavailable.' }, 503);
  const authorization = request.headers.get('Authorization');
  if (!authorization?.startsWith('Bearer ')) return reply({ error: 'Staff sign-in required.' }, 401);
  const body = await request.json().catch(() => null);
  if (!uuidPattern.test(body?.orderId || '') || (body?.providerOrder && !orderPattern.test(body.providerOrder))) {
    return reply({ error: 'Enter a valid test order reference.' }, 400);
  }
  const headers = { apikey: config.publishableKey, Authorization: authorization };
  try {
    const access = await fetch(`${config.url}/rest/v1/teacher_profile_reviewers?select=user_id&limit=1`, {
      headers, cache: 'no-store', signal: AbortSignal.timeout(8000)
    });
    if (!access.ok || !(await access.json()).length) return reply({ error: 'Staff access is required.' }, 403);
    const query = new URLSearchParams({ id: `eq.${body.orderId}`, select: 'id,status,amount_paise,provider_order_id' });
    const orders = await fetch(`${config.url}/rest/v1/test_checkout_orders?${query}`, {
      headers, cache: 'no-store', signal: AbortSignal.timeout(8000)
    });
    if (!orders.ok) throw new Error('Order lookup failed.');
    const [order] = await orders.json();
    if (!order || !['creating', 'ready', 'captured'].includes(order.status)) return reply({ error: 'No reconcilable test order.' }, 404);
    if (order.status === 'captured') return reply({ status: 'captured' });
    const providerOrder = order.provider_order_id || body.providerOrder;
    if (!orderPattern.test(providerOrder || '') || (order.provider_order_id && body.providerOrder && body.providerOrder !== providerOrder)) {
      return reply({ error: 'Enter the Razorpay Test Mode order matching this receipt.' }, 400);
    }
    const payment = await verifyProviderCapture(config, order, providerOrder);
    if (order.status === 'creating') {
      await rpc(config, 'attach_test_provider_order', { order_key: order.id, provider_order: providerOrder });
    }
    if (payment) {
      await rpc(config, 'record_test_payment_capture', {
        event_key: `reconcile_${payment}`, provider_order: providerOrder, provider_payment: payment, captured_paise: order.amount_paise
      });
    }
    return reply({ status: payment ? 'captured' : 'ready' });
  } catch {
    return reply({ error: 'The provider order and receipt could not be reconciled. Check Razorpay Test Mode.' }, 409);
  }
}
