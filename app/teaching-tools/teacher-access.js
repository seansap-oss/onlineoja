'use client';

import { useEffect, useState } from 'react';
import { useSchoolSession } from '../session';
import { supabaseRequest } from '../supabase-request';

export function useSessionTeacher() {
  const { session } = useSchoolSession();
  const token = session?.access_token;
  const [result, setResult] = useState(null);
  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    const query = new URLSearchParams({ select: 'id', user_id: 'eq.' + session.user.id, status: 'eq.approved', limit: '1' });
    supabaseRequest('/rest/v1/teacher_profile_submissions?' + query, { token, signal: controller.signal })
      .then(rows => { if (!controller.signal.aborted) setResult({ token, access: rows.length ? 'teacher' : 'denied' }); })
      .catch(() => { if (!controller.signal.aborted) setResult({ token, access: 'denied' }); });
    return () => controller.abort();
  }, [token, session?.user.id]);
  if (!token) return 'sign-in';
  return result?.token === token ? result.access : 'loading';
}
