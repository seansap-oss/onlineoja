import assert from 'node:assert/strict';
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
