import { createHmac, randomUUID } from 'node:crypto';

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const response = (data, status = 200) => Response.json(data, {
  status, headers: { 'Cache-Control': 'no-store' }
});

export async function POST(request) {
  const { NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key,
    HMS_ACCESS_KEY: accessKey, HMS_APP_SECRET: secret } = process.env;
  if (!url || !key || !accessKey || !secret) {
    return response({ error: 'Live classroom setup is pending.' }, 503);
  }
  const authorization = request.headers.get('Authorization');
  if (!authorization?.startsWith('Bearer ')) return response({ error: 'Sign in to join.' }, 401);
  const body = await request.json().catch(() => null);
  if (typeof body?.sessionId !== 'string' || !uuid.test(body.sessionId)) {
    return response({ error: 'Choose a valid class session.' }, 400);
  }
  const headers = { authorization, apikey: key };
  try {
    const identity = await fetch(new URL('/auth/v1/user', url), { headers, cache: 'no-store' });
    if (!identity.ok) return response({ error: 'Sign in again to join.' }, 401);
    const { id } = await identity.json();
    const membershipsUrl = new URL('/rest/v1/classroom_memberships', url);
    membershipsUrl.search = new URLSearchParams({
      session_id: `eq.${body.sessionId}`, user_id: `eq.${id}`, select: 'room_id,room_role,opens_at,closes_at'
    });
    const memberships = await fetch(membershipsUrl, { headers, cache: 'no-store' });
    if (!memberships.ok) return response({ error: 'Classroom permissions could not be checked.' }, 502);
    const [membership] = await memberships.json();
    const now = Date.now();
    if (!membership || now < Date.parse(membership.opens_at) || now >= Date.parse(membership.closes_at)) {
      return response({ error: 'This classroom is unavailable for your account right now.' }, 403);
    }
    if (process.env.NEXT_PUBLIC_ASSISTED_CLASSROOM === 'true'
      && process.env.NEXT_PUBLIC_TEACHER_PILOT === 'true' && process.env.NEXT_PUBLIC_LESSON_PILOT === 'true') {
      if (new URL(url).origin !== 'https://bfttlkapphmachpdrodg.supabase.co') {
        return response({ error: 'Live classroom setup is pending.' }, 503);
      }
      const lobby = await fetch(new URL('/rest/v1/rpc/classroom_lobby', url), {
        method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: '{}', cache: 'no-store',
        signal: AbortSignal.timeout(8000)
      });
      if (!lobby.ok) return response({ error: 'The classroom could not be opened.' }, 502);
      const row = (await lobby.json()).find(item => item.session_id === body.sessionId && item.room_role === membership.room_role);
      if (!row || (membership.room_role !== 'teacher' && !row.started_at)) {
        return response({ error: 'Your teacher has not opened this classroom yet.' }, 403);
      }
    }
    const iat = Math.floor(now / 1000);
    const exp = Math.min(iat + 300, Math.floor(Date.parse(membership.closes_at) / 1000));
    const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
    const payload = encode({ access_key: accessKey, room_id: membership.room_id, user_id: id, role: membership.room_role,
      type: 'app', version: 2, iat, nbf: iat, exp, jti: randomUUID() });
    const unsigned = `${encode({ alg: 'HS256', typ: 'JWT' })}.${payload}`;
    const signature = createHmac('sha256', secret).update(unsigned).digest('base64url');
    return response({ token: `${unsigned}.${signature}`, role: membership.room_role });
  } catch {
    return response({ error: 'Classroom verification is temporarily unavailable.' }, 502);
  }
}
