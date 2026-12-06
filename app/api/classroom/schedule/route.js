import { assistedConfiguration, authorizationOf, classIdPattern, reply, rpc, supabase } from '../assisted-server.js';
import { providerSessionPattern } from '../../lesson-followup/server.js';
import { getPilotRoom } from './rooms.js';

const isoTime = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.000Z$/;
export const maxDuration = 45;

export async function POST(request) {
  const config = assistedConfiguration();
  const { HMS_ACCESS_KEY: accessKey, HMS_APP_SECRET: secret, HMS_PILOT_TEMPLATE_ID: template } = process.env;
  if (process.env.NEXT_PUBLIC_TEACHER_SCHEDULING !== 'true' || !config || !accessKey || !secret
    || !providerSessionPattern.test(template || '')) return reply({ error: 'Teacher scheduling is being set up.' }, 503);
  const authorization = authorizationOf(request);
  if (!authorization) return reply({ error: 'Sign in with an approved teacher account.' }, 401);
  const body = await request.json().catch(() => null);
  const { startsAt, seats } = body || {};
  if (typeof startsAt !== 'string' || !isoTime.test(startsAt) || !Number.isFinite(Date.parse(startsAt))
    || new Date(startsAt).toISOString() !== startsAt || !Number.isInteger(seats) || seats < 1 || seats > 10) {
    return reply({ error: 'Enter a valid start time and 1 to 10 learner seats.' }, 400);
  }
  try {
    const identity = await supabase(config, '/auth/v1/user', { authorization });
    if (!identity.ok) return reply({ error: 'Sign in again to schedule a class.' }, 401);
    const { id: actor } = await identity.json();
    if (typeof actor !== 'string' || !classIdPattern.test(actor)) return reply({ error: 'Teacher account could not be verified.' }, 401);
    const prepared = await rpc(config, 'prepare_teacher_room', { actor, class_start: startsAt, seat_limit: seats });
    if (prepared?.status === 'forbidden') return reply({ error: 'Only approved teachers can schedule pilot classes.' }, 403);
    if (prepared?.status === 'invalid') return reply({ error: 'Choose a start time from 30 minutes to 90 days from now.' }, 400);
    if (prepared?.status === 'overlap') return reply({ error: 'You already have a class or scheduling request around this time.' }, 409);
    if (prepared?.status === 'different_capacity') return reply({
      error: 'Retry using the original seat count or choose a different time.', seats: prepared.capacity
    }, 409);
    if (prepared?.status === 'scheduled' && classIdPattern.test(prepared.class_id || '')) return reply({ classId: prepared.class_id });
    if (prepared?.status !== 'prepare' || !classIdPattern.test(prepared.request_id || '') || prepared.capacity !== seats) {
      throw new Error('Scheduling request could not be verified.');
    }
    const room = await getPilotRoom({ accessKey, secret, template }, prepared.request_id, seats);
    const classId = await rpc(config, 'finish_teacher_room', { actor, request_id: prepared.request_id, verified_room: room });
    if (typeof classId !== 'string' || !classIdPattern.test(classId)) throw new Error('Class ID could not be verified.');
    return reply({ classId }, 201);
  } catch {
    return reply({ error: 'The class could not be confirmed. Retry using the same time and seat count.' }, 503);
  }
}
