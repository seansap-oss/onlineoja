import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import { POST as checkout } from '../app/api/test-checkout/route.js';
import { POST as webhook } from '../app/api/test-checkout/webhook/route.js';
import { testConfiguration, verifyProviderCapture } from '../app/api/test-checkout/provider.js';

const testEnv = {
  NEXT_PUBLIC_TEST_CHECKOUT_ENABLED: 'true',
  NEXT_PUBLIC_TEACHER_PILOT: 'true',
  NEXT_PUBLIC_REQUEST_PILOT: 'true',
  NEXT_PUBLIC_SUPABASE_URL: 'https://bfttlkapphmachpdrodg.supabase.co',
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'fixture-publishable',
  SUPABASE_SERVICE_ROLE_KEY: 'fixture-server',
  RAZORPAY_TEST_KEY_ID: 'rzp_test_fixture',
  RAZORPAY_TEST_KEY_SECRET: 'fixture-order',
  RAZORPAY_TEST_WEBHOOK_SECRET: 'fixture-webhook'
};
const internal = '83000000-0000-4000-8000-000000000001';
const offer = '83000000-0000-4000-8000-000000000002';
const learner = '83000000-0000-4000-8000-000000000003';
const providerOrder = 'order_fixture01';
const paymentId = 'pay_fixture001';
const amount = 24500;

function configure(t) {
  const prior = Object.fromEntries(Object.keys(testEnv).map(key => [key, process.env[key]]));
  Object.assign(process.env, testEnv);
  t.after(() => Object.entries(prior).forEach(([key, value]) => {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }));
}

test('checkout rejects live keys and trusts only the server-owned test amount', async t => {
  configure(t);
  process.env.RAZORPAY_TEST_KEY_ID = 'rzp_live_fixture';
  assert.equal(testConfiguration(), null);
  process.env.RAZORPAY_TEST_KEY_ID = testEnv.RAZORPAY_TEST_KEY_ID;
  const create = stage => new Request('https://onlineoja.test/api/test-checkout', {
    method: 'POST', headers: { Authorization: 'Bearer guardian-fixture' },
    body: JSON.stringify({ offerId: offer, learnerId: learner, amount: stage, currency: 'USD' })
  });
  let providerCalls = 0;
  let state = 'draft';
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const target = new URL(url);
    const payload = JSON.parse(options.body);
    const record = { id: internal, amount_paise: amount, status: state, provider_order_id: state === 'ready' ? providerOrder : null };
    if (target.host === 'api.razorpay.com') {
      providerCalls++;
      assert.equal(payload.amount, amount);
      assert.equal(payload.currency, 'INR');
      assert.equal(payload.receipt, `test-${internal.replaceAll('-', '')}`);
      return Response.json({ id: providerOrder, ...payload });
    }
    if (target.pathname.endsWith('/prepare_test_checkout')) {
      assert.deepEqual(payload, { offer, learner });
      assert.equal(options.headers.Authorization, 'Bearer guardian-fixture');
      return Response.json(record);
    }
    assert.equal(options.headers.Authorization, 'Bearer fixture-server');
    if (target.pathname.endsWith('/claim_test_order_creation')) { state = 'creating'; return Response.json(true); }
    if (target.pathname.endsWith('/attach_test_provider_order')) {
      state = 'ready';
      assert.equal(payload.provider_order, providerOrder);
      return Response.json({ ...record, status: state, provider_order_id: providerOrder });
    }
    throw new Error(`Unexpected mocked call: ${target.pathname}`);
  });
  const result = await checkout(create(1));
  assert.equal(result.status, 200);
  assert.equal((await result.json()).checkout.amount, amount);
  assert.equal((await checkout(create(123))).status, 200);
  assert.equal(providerCalls, 1);
});

test('test capture rejects tampering and checks an authenticated provider lookup', async t => {
  configure(t);
  const payload = JSON.stringify({ event: 'payment.captured', payload: { payment: {
    entity: { id: paymentId, order_id: providerOrder, status: 'captured', currency: 'INR', amount }
  } } });
  const digest = createHmac('sha256', testEnv.RAZORPAY_TEST_WEBHOOK_SECRET).update(payload).digest('hex');
  const signed = content => new Request('https://onlineoja.test/api/test-checkout/webhook', {
    method: 'POST', headers: { 'x-razorpay-signature': digest, 'x-razorpay-event-id': 'event_fixture' }, body: content
  });
  assert.equal((await webhook(signed(payload.replace(String(amount), '100')))).status, 401);
  const recorded = [];
  let receipt = `test-${internal.replaceAll('-', '')}`;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const target = new URL(url);
    if (target.pathname.endsWith('/record_test_payment_capture')) {
      recorded.push(JSON.parse(options.body)); return new Response(null, { status: 204 });
    }
    if (target.pathname.endsWith(`/orders/${providerOrder}`)) return Response.json({
      id: providerOrder, currency: 'INR', amount, receipt, status: 'paid'
    });
    if (target.pathname.endsWith(`/orders/${providerOrder}/payments`)) return Response.json({
      items: [{ id: paymentId, order_id: providerOrder, status: 'captured', currency: 'INR', amount, amount_refunded: 0 }]
    });
    throw new Error(`Unexpected mocked call: ${target.pathname}`);
  });
  assert.equal((await webhook(signed(payload))).status, 200);
  assert.deepEqual(recorded, [{ event_key: 'event_fixture', provider_order: providerOrder, provider_payment: paymentId, captured_paise: amount }]);
  assert.equal(await verifyProviderCapture(testConfiguration(), { id: internal, amount_paise: amount }, providerOrder), paymentId);
  receipt = 'test-unrelated-receipt';
  await assert.rejects(verifyProviderCapture(testConfiguration(), { id: internal, amount_paise: amount }, providerOrder), /did not match/);
});
