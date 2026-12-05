import { createHmac, timingSafeEqual } from 'node:crypto';

const projectUrl = 'https://bfttlkapphmachpdrodg.supabase.co';
export const uuidPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const orderPattern = /^order_[a-zA-Z0-9]{6,60}$/;
export const paymentPattern = /^pay_[a-zA-Z0-9]{6,60}$/;

export function testConfiguration() {
  const {
    NEXT_PUBLIC_TEST_CHECKOUT_ENABLED, NEXT_PUBLIC_TEACHER_PILOT, NEXT_PUBLIC_REQUEST_PILOT, NEXT_PUBLIC_SUPABASE_URL: url,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: publishableKey, SUPABASE_SERVICE_ROLE_KEY: serviceKey,
    RAZORPAY_TEST_KEY_ID: keyId, RAZORPAY_TEST_KEY_SECRET: keySecret, RAZORPAY_TEST_WEBHOOK_SECRET: webhookSecret
  } = process.env;
  if ([NEXT_PUBLIC_TEST_CHECKOUT_ENABLED, NEXT_PUBLIC_TEACHER_PILOT, NEXT_PUBLIC_REQUEST_PILOT].some(flag => flag !== 'true')
    || url?.replace(/\/$/, '') !== projectUrl
    || !publishableKey || !serviceKey || !/^rzp_test_[a-zA-Z0-9]+$/.test(keyId || '') || !keySecret || !webhookSecret) return null;
  return { url: projectUrl, publishableKey, serviceKey, keyId, keySecret, webhookSecret };
}

export function reply(data, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function rpc(config, name, params, authorization) {
  const service = !authorization;
  const key = service ? config.serviceKey : config.publishableKey;
  const result = await fetch(`${config.url}/rest/v1/rpc/${name}`, {
    method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(8000),
    headers: { apikey: key, Authorization: authorization || `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(params)
  });
  if (!result.ok) throw new Error('The test checkout database operation failed.');
  return result.status === 204 ? null : result.json();
}

const receiptFor = order => `test-${order.id.replaceAll('-', '')}`;

async function razorpay(config, path, body) {
  const result = await fetch(`https://api.razorpay.com/v1${path}`, {
    method: body === undefined ? 'GET' : 'POST', cache: 'no-store', signal: AbortSignal.timeout(8000),
    headers: {
      Authorization: `Basic ${Buffer.from(`${config.keyId}:${config.keySecret}`).toString('base64')}`,
      'Content-Type': 'application/json'
    },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  if (!result.ok) throw new Error('The test payment provider did not verify the order.');
  return result.json();
}

function verifyProviderOrder(response, order) {
  if (!orderPattern.test(response.id) || response.amount !== order.amount_paise ||
    response.currency !== 'INR' || response.receipt !== receiptFor(order)) throw new Error('The provider order did not match the test order.');
}

export async function createProviderOrder(config, order) {
  const response = await razorpay(config, '/orders', { amount: order.amount_paise, currency: 'INR', receipt: receiptFor(order) });
  verifyProviderOrder(response, order);
  return response.id;
}

export async function verifyProviderCapture(config, order, providerOrder) {
  if (!orderPattern.test(providerOrder)) throw new Error('Invalid provider order.');
  const response = await razorpay(config, `/orders/${providerOrder}`);
  verifyProviderOrder(response, order);
  if (response.id !== providerOrder) throw new Error('Unexpected provider order reference.');
  if (response.status !== 'paid') return null;
  const payments = await razorpay(config, `/orders/${providerOrder}/payments`);
  if (!Array.isArray(payments.items)) throw new Error('The provider did not return the order’s payments.');
  const captured = payments.items.filter(payment => payment.status === 'captured');
  if (captured.length !== 1 || captured[0].order_id !== providerOrder ||
    captured[0].amount !== order.amount_paise || captured[0].currency !== 'INR' ||
    !paymentPattern.test(captured[0].id) || captured[0].amount_refunded > 0) {
    throw new Error('The test payment could not be reconciled to exactly one capture.');
  }
  return captured[0].id;
}

export function validWebhookSignature(bytes, signature, secret) {
  if (!/^[a-f0-9]{64}$/i.test(signature || '')) return false;
  const expected = createHmac('sha256', secret).update(bytes).digest();
  return timingSafeEqual(expected, Buffer.from(signature, 'hex'));
}
