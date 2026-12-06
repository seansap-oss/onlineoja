import { assistedConfiguration, authorizationOf, classIdPattern, reply, rpc, supabase } from '../assisted-server.js';

export async function POST(request) {
  const config = assistedConfiguration();
  if (!config) return reply({ error: 'Class invitations are being set up.' }, 503);
  const authorization = authorizationOf(request);
  if (!authorization) return reply({ error: 'Sign in to invite a guardian.' }, 401);
  const body = await request.json().catch(() => null);
  if (typeof body?.classId !== 'string' || !classIdPattern.test(body.classId) || typeof body.email !== 'string'
    || body.email.length > 254 || typeof body.firstName !== 'string' || body.firstName.length > 60) {
    return reply({ error: 'Enter the guardian email and learner first name.' }, 400);
  }
  const email = body.email.trim().toLowerCase();
  try {
    const send = await rpc(config, 'invite_classroom_learner', {
      class_id: body.classId, email, first_name: body.firstName
    }, authorization);
    if (send !== true) return reply({ delivery: 'ready' });
    const origin = new URL(process.env.CLASSROOM_INVITE_ORIGIN || 'https://onlineoja.vercel.app');
    if (origin.protocol !== 'https:' || origin.username || origin.password) return reply({ delivery: 'retry' });
    const redirect = new URL('/account', origin);
    redirect.searchParams.set('class', body.classId);
    const response = await supabase(config, '/auth/v1/invite?redirect_to=' + encodeURIComponent(redirect.href), {
      method: 'POST', body: JSON.stringify({ email })
    });
    if (response.ok) return reply({ delivery: 'ready' });
    const error = await response.json().catch(() => ({}));
    return reply({ delivery: ['email_exists', 'user_already_exists'].includes(error.error_code) ? 'ready' : 'retry' });
  } catch {
    return reply({ error: 'Class invitation could not be prepared.' }, 403);
  }
}
