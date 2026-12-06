export const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
export const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const teacherPilotEnabled = process.env.NEXT_PUBLIC_TEACHER_PILOT === 'true';
export const lessonPilotEnabled = teacherPilotEnabled && process.env.NEXT_PUBLIC_LESSON_PILOT === 'true';
export const requestPilotEnabled = teacherPilotEnabled && process.env.NEXT_PUBLIC_REQUEST_PILOT === 'true';
export const testCheckoutEnabled = requestPilotEnabled && process.env.NEXT_PUBLIC_TEST_CHECKOUT_ENABLED === 'true';
export const followupPilotEnabled = lessonPilotEnabled && process.env.NEXT_PUBLIC_FOLLOWUP_PILOT === 'true';
export const replayPilotEnabled = followupPilotEnabled && process.env.NEXT_PUBLIC_REPLAY_PILOT === 'true';
export const assistedClassroomEnabled = lessonPilotEnabled && process.env.NEXT_PUBLIC_ASSISTED_CLASSROOM === 'true';
export const teacherSchedulingEnabled = assistedClassroomEnabled && process.env.NEXT_PUBLIC_TEACHER_SCHEDULING === 'true';

export async function supabaseRequest(path, { method = 'GET', body, token, prefer, signal } = {}) {
  if (!supabaseUrl || !supabaseKey) throw new Error('OnlineOja’s account service is unavailable.');
  const response = await fetch(new URL(path, supabaseUrl), {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: 'no-store',
    signal,
    headers: {
      apikey: supabaseKey,
      'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
      ...(prefer && { Prefer: prefer })
    }
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401) throw new Error('This session has expired. Sign in again.');
    if (response.status === 429) throw new Error('Too many attempts. Please try again later.');
    throw new Error('This request could not be completed. Check your details or try again.');
  }
  return data;
}
