import { sendNotification } from 'web-push';
import { assistedConfiguration, authorizationOf, classIdPattern, reply, rpc, supabase } from '../assisted-server.js';

function approvedEndpoint(value) {
  if (typeof value !== 'string' || value.length > 2048) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.port && !url.username && !url.password && !url.hash
      && (['fcm.googleapis.com', 'updates.push.services.mozilla.com'].includes(url.hostname)
        || /^[a-z0-9-]+\.(push\.apple\.com|notify\.windows\.com)$/.test(url.hostname));
  } catch { return false; }
}

function approvedKeys(keys) {
  return typeof keys?.p256dh === 'string' && /^[a-zA-Z0-9_-]{87}$/.test(keys.p256dh)
    && typeof keys.auth === 'string' && /^[a-zA-Z0-9_-]{22}$/.test(keys.auth);
}

export async function POST(request) {
  const config = assistedConfiguration();
  const { NEXT_PUBLIC_CLASSROOM_PUSH_KEY: publicKey, CLASSROOM_PUSH_PRIVATE_KEY: privateKey,
    CLASSROOM_PUSH_SUBJECT: subject } = process.env;
  if (!config || !publicKey || !privateKey || !subject) return reply({ error: 'Class notifications are being set up.' }, 503);
  const authorization = authorizationOf(request);
  if (!authorization) return reply({ error: 'Sign in to manage class notifications.' }, 401);
  const body = await request.json().catch(() => null);
  if (!['subscribe', 'unsubscribe', 'announce'].includes(body?.action)) return reply({ error: 'Choose a notification action.' }, 400);
  if (body.action === 'announce' && (typeof body.classId !== 'string' || !classIdPattern.test(body.classId))) {
    return reply({ error: 'Choose a valid class.' }, 400);
  }
  if (body.action !== 'announce' && (!approvedEndpoint(body.endpoint) ||
    (body.action === 'subscribe' && !approvedKeys(body.keys)))) return reply({ error: 'This device subscription is unavailable.' }, 400);
  try {
    const identity = await supabase(config, '/auth/v1/user', { authorization });
    if (!identity.ok) return reply({ error: 'Sign in again to manage notifications.' }, 401);
    const { id: actor } = await identity.json();
    if (typeof actor !== 'string' || !classIdPattern.test(actor)) return reply({ error: 'Sign in again.' }, 401);
    if (body.action !== 'announce') {
      await rpc(config, 'set_classroom_push_device', {
        actor, device_endpoint: body.endpoint,
        device_keys: body.action === 'subscribe' ? { p256dh: body.keys.p256dh, auth: body.keys.auth } : null
      });
      return reply({ ok: true });
    }
    const devices = await rpc(config, 'claim_classroom_push', { actor, class_id: body.classId });
    const payload = JSON.stringify({ url: '/live?session=' + body.classId });
    await Promise.allSettled(devices.filter(device => approvedEndpoint(device.endpoint) && approvedKeys(device.keys))
      .map(device => sendNotification(device, payload, {
        TTL: 300, urgency: 'high', timeout: 5000, vapidDetails: { subject, publicKey, privateKey }
      })));
    return reply({ ok: true });
  } catch {
    return reply({ error: 'Could not update class notifications.' }, 503);
  }
}
