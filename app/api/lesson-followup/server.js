export const classIdPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export const providerSessionPattern = /^[a-f0-9]{24}$/i;
export const pdfLimit = 3 * 1024 * 1024;

export function followupConfiguration() {
  const {
    NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key,
    SUPABASE_SERVICE_ROLE_KEY: serviceKey, NEXT_PUBLIC_FOLLOWUP_PILOT, NEXT_PUBLIC_LESSON_PILOT,
    NEXT_PUBLIC_TEACHER_PILOT, HMS_ACCESS_KEY: accessKey, HMS_APP_SECRET: secret
  } = process.env;
  if ([NEXT_PUBLIC_FOLLOWUP_PILOT, NEXT_PUBLIC_LESSON_PILOT, NEXT_PUBLIC_TEACHER_PILOT].some(value => value !== 'true')
    || url?.replace(/\/$/, '') !== 'https://bfttlkapphmachpdrodg.supabase.co' || !key || !serviceKey) return null;
  return { url: url.replace(/\/$/, ''), key, serviceKey, accessKey, secret };
}

export function reply(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function supabase(config, path, { authorization, method = 'GET', body, contentType = 'application/json' } = {}) {
  return fetch(config.url + path, {
    method, cache: 'no-store', signal: AbortSignal.timeout(10000), body,
    headers: {
      apikey: authorization ? config.key : config.serviceKey,
      Authorization: authorization || `Bearer ${config.serviceKey}`,
      'Content-Type': contentType
    }
  });
}

export async function rpc(config, name, values, authorization) {
  const response = await supabase(config, `/rest/v1/rpc/${name}`, {
    method: 'POST', authorization, body: JSON.stringify(values)
  });
  if (!response.ok) throw new Error('The lesson database operation failed.');
  return response.status === 204 ? null : response.json();
}
