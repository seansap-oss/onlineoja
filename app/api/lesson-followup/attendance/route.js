import { classIdPattern, followupConfiguration, providerSessionPattern, reply, rpc, supabase } from '../server.js';
import { readAttendance } from './provider.js';

export const runtime = 'nodejs';

export async function POST(request) {
  const config = followupConfiguration();
  if (!config?.accessKey || !config?.secret) return reply({ error: 'Attendance verification is being set up.' }, 503);
  const authorization = request.headers.get('Authorization');
  if (!authorization?.startsWith('Bearer ')) return reply({ error: 'Staff sign-in required.' }, 401);
  const payload = await request.json().catch(() => null);
  if (!classIdPattern.test(payload?.classId || '') || !providerSessionPattern.test(payload?.providerId || '')) {
    return reply({ error: 'Choose a pilot class and enter a valid 100ms session ID.' }, 400);
  }
  try {
    const identity = await supabase(config, '/auth/v1/user', { authorization });
    if (!identity.ok) return reply({ error: 'Sign in again to verify attendance.' }, 401);
    const staff = await identity.json();
    const target = await rpc(config, 'attendance_import_target', { class_id: payload.classId }, authorization);
    if (!target) return reply({ error: 'Select a completed, uncancelled pilot class.' }, 400);
    const attendeeIds = await readAttendance(config, payload.providerId, target);
    const count = await rpc(config, 'record_provider_attendance', {
      class_id: payload.classId, provider_id: payload.providerId, staff_id: staff.id, attendee_ids: attendeeIds
    });
    return reply({ verifiedLearners: count });
  } catch {
    return reply({ error: 'Unable to verify this session. Check staff access, the room, the session end time, and the assigned teacher.' }, 409);
  }
}
