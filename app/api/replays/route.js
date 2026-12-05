import { classIdPattern, followupConfiguration, providerSessionPattern, reply, rpc, supabase } from '../lesson-followup/server.js';
import { playbackLink, verifyRecording } from './provider.js';

export async function POST(request) {
  const config = followupConfiguration();
  if (process.env.NEXT_PUBLIC_REPLAY_PILOT !== 'true' || !config?.accessKey || !config.secret) {
    return reply({ error: 'The replay pilot is being set up.' }, 503);
  }
  const authorization = request.headers.get('Authorization');
  if (!/^Bearer [\w.-]+$/.test(authorization || '')) return reply({ error: 'Sign in to continue.' }, 401);
  const body = await request.json().catch(() => null);
  if (!body || typeof body.classId !== 'string' || !classIdPattern.test(body.classId)
    || !['watch', 'publish'].includes(body.action)) return reply({ error: 'Choose a lesson and replay action.' }, 400);
  const input = { class_id: body.classId };

  if (body.action === 'watch') {
    try {
      const entitlement = await rpc(config, 'replay_playback', input, authorization);
      if (!entitlement) return reply({ error: 'The replay is unavailable for this account.' }, 404);
      const link = await playbackLink(config, entitlement);
      if (!(await rpc(config, 'replay_playback', input, authorization))) {
        return reply({ error: 'The replay is no longer available.' }, 404);
      }
      return reply(link);
    } catch {
      return reply({ error: 'Could not open this private replay.' }, 403);
    }
  }

  if (typeof body.assetId !== 'string' || !providerSessionPattern.test(body.assetId)) {
    return reply({ error: 'Enter the 100ms recording asset ID.' }, 400);
  }
  const assetId = body.assetId.toLowerCase();
  try {
    const userResponse = await supabase(config, '/auth/v1/user', { authorization });
    if (!userResponse.ok) return reply({ error: 'Sign in as staff to publish replays.' }, 401);
    const user = await userResponse.json();
    if (typeof user?.id !== 'string' || !classIdPattern.test(user.id)) return reply({ error: 'Staff identity could not be confirmed.' }, 401);
    const target = await rpc(config, 'replay_import_target', input, authorization);
    if (!target) return reply({ error: 'Choose a completed class with recording permission from all required accounts.' }, 409);
    const recording = await verifyRecording(config, assetId, target);
    const expiresAt = await rpc(config, 'publish_verified_replay', { ...input, ...recording, asset_id: assetId, staff_id: user.id });
    return reply({ expiresAt });
  } catch {
    return reply({ error: 'Could not publish. Check staff access, consent, and the completed 100ms recording and roster.' }, 403);
  }
}
