import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import { POST } from '../app/api/classroom/token/route.js';

test('classroom token endpoint leaves an unconfigured preview closed', async () => {
  const before = process.env.HMS_APP_SECRET;
  delete process.env.HMS_APP_SECRET;
  try {
    const result = await POST(new Request('https://onlineoja.test/api/classroom/token', { method: 'POST' }));
    assert.equal(result.status, 503);
    assert.equal(result.headers.get('Cache-Control'), 'no-store');
    assert.deepEqual(await result.json(), { error: 'Live classroom setup is pending.' });
  } finally {
    if (before !== undefined) process.env.HMS_APP_SECRET = before;
  }
});

test('a classroom token uses the membership role and refuses missing membership', async t => {
  const values = {
    NEXT_PUBLIC_SUPABASE_URL: 'https://database.test',
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'test-key',
    HMS_ACCESS_KEY: 'test-hms-key',
    HMS_APP_SECRET: 'test-hms-secret'
  };
  const previous = Object.fromEntries(Object.keys(values).map(key => [key, process.env[key]]));
  Object.assign(process.env, values);
  t.after(() => Object.entries(previous).forEach(([key, value]) => {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }));
  const userId = '49953d79-569c-4114-8af5-772dfbf2e27c';
  const sessionId = '72d9833a-bc06-4435-b6ed-54423cc102df';
  let assigned = true;
  t.mock.method(globalThis, 'fetch', async url => {
    if (url.pathname === '/auth/v1/user') return Response.json({ id: userId });
    assert.equal(url.searchParams.get('user_id'), `eq.${userId}`);
    return Response.json(assigned ? [{
      room_id: 'room-123', room_role: 'listener',
      opens_at: new Date(Date.now() - 60000).toISOString(),
      closes_at: new Date(Date.now() + 60000).toISOString()
    }] : []);
  });
  const request = () => new Request('https://onlineoja.test/api/classroom/token', {
    method: 'POST', headers: { Authorization: 'Bearer test' },
    body: JSON.stringify({ sessionId, role: 'teacher', roomId: 'other-room' })
  });
  const result = await POST(request());
  assert.equal(result.status, 200);
  const { token } = await result.json();
  const [header, payload, signature] = token.split('.');
  const claims = JSON.parse(Buffer.from(payload, 'base64url'));
  assert.equal(claims.role, 'listener');
  assert.equal(claims.room_id, 'room-123');
  assert.equal(claims.user_id, userId);
  assert.ok(claims.exp - claims.iat <= 60);
  assert.equal(signature, createHmac('sha256', values.HMS_APP_SECRET).update(`${header}.${payload}`).digest('base64url'));
  assigned = false;
  assert.equal((await POST(request())).status, 403);
});
