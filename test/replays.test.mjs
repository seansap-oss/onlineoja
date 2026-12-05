import assert from 'node:assert/strict';
import { test } from 'node:test';
import { verifiedLink, verifiedRecording } from '../app/api/replays/provider.js';
import { POST } from '../app/api/replays/route.js';

const assetId = '6425320e94091a5af841456f';
const sessionId = '642531c8becbb0bb81952e36';
const roomId = '635fe195f5e1f4a0abb7d1ae';
const recordingId = '642531cf94091a5af841456d';
const asset = { id: assetId, session_id: sessionId, room_id: roomId, job_id: recordingId, status: 'completed', type: 'room-composite' };
const recording = {
  id: recordingId, session_id: sessionId, room_id: roomId, status: 'completed', recording_assets: [asset],
  started_at: '2026-12-04T10:01:00Z', stopped_at: '2026-12-04T10:50:00Z'
};
const target = {
  room_id: roomId, teacher_id: 'teacher', allowed_users: ['teacher', 'guardian'],
  starts_at: '2026-12-04T10:00:00Z', ends_at: '2026-12-04T11:00:00Z'
};
const teacher = { user_id: 'teacher', session_id: sessionId, joined_at: target.starts_at, left_at: target.ends_at };
const guardian = { ...teacher, user_id: 'guardian' };
const session = { id: sessionId, room_id: roomId, active: false, peers: { teacher, guardian } };
const now = Date.parse(target.ends_at);

test('the replay endpoint stays closed when the pilot flag is disabled', async () => {
  const previous = process.env.NEXT_PUBLIC_REPLAY_PILOT;
  process.env.NEXT_PUBLIC_REPLAY_PILOT = 'false';
  try {
    const result = await POST(new Request('https://onlineoja.example/api/replays', { method: 'POST' }));
    assert.equal(result.status, 503);
    assert.equal(result.headers.get('Cache-Control'), 'no-store');
  } finally {
    if (previous === undefined) delete process.env.NEXT_PUBLIC_REPLAY_PILOT;
    else process.env.NEXT_PUBLIC_REPLAY_PILOT = previous;
  }
});

test('replay policy accepts a completed MP4 with a verified lesson roster', () => {
  const verify = (clip, job, room = session) => verifiedRecording(assetId, target, clip, job, room, now);
  assert.equal(verify(asset, recording).recording_id, recordingId);
  assert.throws(() => verify({ ...asset, type: 'room-vod' }, recording), /completed MP4/);
  assert.throws(() => verify(asset, { ...recording, room_id: 'other-room' }), /completed class/);
  assert.throws(() => verify(asset, { ...recording, recording_assets: [] }), /completed class/);
  assert.throws(() => verify(asset, { ...recording, started_at: '2026-12-04T09:59:00Z' }), /completed class/);
  assert.throws(() => verify(asset, recording, { ...session, peers: { guardian } }), /assigned teacher/);
  const extra = { ...teacher, user_id: 'unknown' };
  assert.throws(() => verify(asset, recording, { ...session, peers: { teacher, guardian, extra } }), /unverified participant/);
  assert.throws(() => verify(asset, recording, { ...session, peers: { teacher, guardian: { ...guardian, left_at: null } } }), /unverified participant/);
  assert.equal(verify(asset, recording, {
    ...session, peers: { teacher, guardian, extra: { ...extra, joined_at: recording.stopped_at } }
  }).recording_id, recordingId);
});

test('replay link accepts verified HTTPS and rejects a mismatched asset, expiry or credentials', () => {
  const lease = { id: assetId, url: 'https://recordings.example.test/lesson.mp4?sig=test', expiry: 300 };
  assert.equal(verifiedLink(lease, assetId, 300).leaseSeconds, 300);
  assert.throws(() => verifiedLink({ ...lease, id: recordingId }, assetId, 300));
  assert.throws(() => verifiedLink({ ...lease, expiry: 301 }, assetId, 300));
  assert.throws(() => verifiedLink({ ...lease, expiry: 0 }, assetId, 300));
  assert.throws(() => verifiedLink({ ...lease, url: 'https://user:pass@recordings.example.test/lesson.mp4' }, assetId, 300));
  assert.throws(() => verifiedLink({ ...lease, url: 'http://recordings.example.test/lesson.mp4' }, assetId, 300));
});
