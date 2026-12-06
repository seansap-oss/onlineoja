import assert from 'node:assert/strict';
import { test } from 'node:test';
import { POST } from '../app/api/classroom/schedule/route.js';

const startsAt = '2026-12-20T10:00:00.000Z';
const actor = 'a0000000-0000-4000-8000-000000000001';
const requestId = 'a0000000-0000-4000-8000-000000000002';
const classId = 'a0000000-0000-4000-8000-000000000003';
const room = '631b2654f771854d9bf633df';
const template = '632b2654f771854d9bf633df';
const request = body => new Request('https://onlineoja.test/api/classroom/schedule', {
  method: 'POST', headers: { Authorization: 'Bearer mock-token' }, body: JSON.stringify(body)
});

test('new scheduling stays closed without a configured pilot', async () => {
  assert.equal((await POST(request({ startsAt, seats: 1 }))).status, 503);
});

test('teacher scheduling verifies identity, creates the expected 100ms room, and retries without another room', async t => {
  const settings = {
    NEXT_PUBLIC_TEACHER_SCHEDULING: 'true', NEXT_PUBLIC_ASSISTED_CLASSROOM: 'true', NEXT_PUBLIC_TEACHER_PILOT: 'true',
    NEXT_PUBLIC_LESSON_PILOT: 'true', NEXT_PUBLIC_SUPABASE_URL: 'https://bfttlkapphmachpdrodg.supabase.co',
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'preview', SUPABASE_SERVICE_ROLE_KEY: 'service-preview',
    HMS_ACCESS_KEY: 'hms-key', HMS_APP_SECRET: 'hms-secret', HMS_PILOT_TEMPLATE_ID: template
  };
  const previous = Object.fromEntries(Object.keys(settings).map(key => [key, process.env[key]]));
  Object.assign(process.env, settings);
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  let state = 'forbidden';
  let badProviderRoom = false;
  let creates = 0;
  let finishes = 0;
  t.mock.method(globalThis, 'fetch', async (input, options) => {
    const url = new URL(input);
    if (url.pathname === '/auth/v1/user') return Response.json({ id: actor });
    if (url.pathname.endsWith('/prepare_teacher_room')) {
      assert.equal(JSON.parse(options.body).actor, actor);
      return Response.json({ status: state, request_id: requestId, capacity: 1, class_id: classId });
    }
    if (url.hostname === 'api.100ms.live') {
      if (options.method !== 'POST') return Response.json({ data: [] });
      creates++;
      const submitted = JSON.parse(options.body);
      assert.equal(submitted.size, 2);
      assert.equal(submitted.name, 'onlineoja-pilot-' + requestId);
      assert.equal(submitted.template_id, template);
      assert.equal(submitted.recording_info.enabled, false);
      return Response.json({ id: room, name: submitted.name, template_id: badProviderRoom ? room : template,
        enabled: true, size: 2, recording_info: { enabled: false } });
    }
    if (url.pathname.endsWith('/finish_teacher_room')) {
      finishes++;
      assert.deepEqual(JSON.parse(options.body), { actor, request_id: requestId, verified_room: room });
      state = 'scheduled';
      return Response.json(classId);
    }
    throw new Error('Unexpected request');
  });
  assert.equal((await POST(request({ startsAt, seats: 1 }))).status, 403);
  assert.equal(creates, 0);
  state = 'prepare'; badProviderRoom = true;
  assert.equal((await POST(request({ startsAt, seats: 1 }))).status, 503);
  assert.equal(finishes, 0);
  badProviderRoom = false;
  assert.equal((await POST(request({ startsAt, seats: 1, actor: 'client-supplied' }))).status, 201);
  const retry = await POST(request({ startsAt, seats: 1 }));
  assert.equal(retry.status, 200);
  assert.deepEqual(await retry.json(), { classId });
  assert.equal(creates, 2);
  assert.equal(finishes, 1);
});
