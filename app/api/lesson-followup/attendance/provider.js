import { createHmac, randomUUID } from 'node:crypto';
import { classIdPattern, providerSessionPattern } from '../server.js';

export function managementToken(accessKey, secret) {
  const now = Math.floor(Date.now() / 1000);
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  const payload = encode({ access_key: accessKey, type: 'management', version: 2, jti: randomUUID(), iat: now, nbf: now, exp: now + 300 });
  const unsigned = `${encode({ alg: 'HS256', typ: 'JWT' })}.${payload}`;
  return `${unsigned}.${createHmac('sha256', secret).update(unsigned).digest('base64url')}`;
}

export function verifiedAttendeeIds(session, providerId, target) {
  const start = Date.parse(target.starts_at);
  const end = Date.parse(target.ends_at);
  const created = Date.parse(session?.created_at);
  if (session?.id !== providerId || session.room_id !== target.room_id || session.active !== false
    || !Number.isFinite(created) || !Number.isFinite(start) || !Number.isFinite(end)
    || created < start - 15 * 60000 || created >= end || !session.peers || typeof session.peers !== 'object') {
    throw new Error('The provider session is incomplete or outside the scheduled class.');
  }
  const participants = Object.values(session.peers).flatMap(peer => {
    const joined = Math.max(start, Date.parse(peer?.joined_at));
    const left = Math.min(end, Date.parse(peer?.left_at));
    return peer?.session_id === providerId && classIdPattern.test(peer.user_id || '') && left > joined
      ? [{ user: peer.user_id, joined, left }] : [];
  });
  const teachers = participants.filter(peer => peer.user === target.teacher_id);
  if (!teachers.length) throw new Error('The assigned teacher was not present in this session.');
  const attendees = [...new Set(participants.filter(peer => peer.user !== target.teacher_id
    && teachers.some(teacher => peer.joined < teacher.left && teacher.joined < peer.left)).map(peer => peer.user))];
  if (attendees.length > 10) throw new Error('The provider session exceeds the pilot class roster limit.');
  return attendees;
}

export async function readAttendance(config, providerId, target) {
  if (!providerSessionPattern.test(providerId)) throw new Error('Invalid 100ms session reference.');
  const response = await fetch(`https://api.100ms.live/v2/sessions/${providerId}`, {
    headers: { Authorization: `Bearer ${managementToken(config.accessKey, config.secret)}` },
    cache: 'no-store', signal: AbortSignal.timeout(8000)
  });
  if (!response.ok) throw new Error('Could not retrieve the 100ms attendance session.');
  return verifiedAttendeeIds(await response.json(), providerId, target);
}
