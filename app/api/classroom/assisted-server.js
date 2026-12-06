import { classIdPattern, reply, rpc, supabase } from '../lesson-followup/server.js';

export { classIdPattern, reply, rpc, supabase };

export function assistedConfiguration() {
  const { NEXT_PUBLIC_ASSISTED_CLASSROOM, NEXT_PUBLIC_TEACHER_PILOT, NEXT_PUBLIC_LESSON_PILOT,
    NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key, SUPABASE_SERVICE_ROLE_KEY: serviceKey } = process.env;
  if ([NEXT_PUBLIC_ASSISTED_CLASSROOM, NEXT_PUBLIC_TEACHER_PILOT, NEXT_PUBLIC_LESSON_PILOT].some(flag => flag !== 'true')
    || url?.replace(/\/$/, '') !== 'https://bfttlkapphmachpdrodg.supabase.co' || !key || !serviceKey) return null;
  return { url: url.replace(/\/$/, ''), key, serviceKey };
}

export function authorizationOf(request) {
  const header = request.headers.get('Authorization');
  return /^Bearer [\w.-]+$/.test(header || '') ? header : null;
}
