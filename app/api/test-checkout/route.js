import { createProviderOrder, orderPattern, reply, rpc, testConfiguration, uuidPattern } from './provider.js';

export const runtime = 'nodejs';

export async function POST(request) {
  const config = testConfiguration();
  if (!config) return reply({ error: 'Test checkout is being set up.' }, 503);
  const authorization = request.headers.get('Authorization');
  if (!authorization?.startsWith('Bearer ')) return reply({ error: 'Sign in as the requesting guardian.' }, 401);
  const body = await request.json().catch(() => null);
  if (!uuidPattern.test(body?.offerId || '') || !uuidPattern.test(body?.learnerId || '')) {
    return reply({ error: 'Choose an accepted offer and a linked learner.' }, 400);
  }

  let order;
  try {
    order = await rpc(config, 'prepare_test_checkout', { offer: body.offerId, learner: body.learnerId }, authorization);
  } catch {
    return reply({ error: 'Test checkout is available only for an accepted paid offer and its linked guardian.' }, 403);
  }
  if (order.status === 'captured') return reply({ order });

  try {
    if (order.status === 'draft') {
      const claimed = await rpc(config, 'claim_test_order_creation', { order_key: order.id });
      if (claimed) {
        const providerId = await createProviderOrder(config, order);
        order = await rpc(config, 'attach_test_provider_order', { order_key: order.id, provider_order: providerId });
      }
    }
    if (order.status !== 'ready' || !orderPattern.test(order.provider_order_id || '')) {
      return reply({ error: 'A test order is being prepared or needs staff review. Try again after staff checks the test ledger.' }, 409);
    }
    return reply({ order, checkout: { key: config.keyId, order_id: order.provider_order_id, amount: order.amount_paise, currency: 'INR' } });
  } catch {
    return reply({ error: 'The test provider order needs reconciliation. The system will not create a duplicate order.' }, 502);
  }
}
