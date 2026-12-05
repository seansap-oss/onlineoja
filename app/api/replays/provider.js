import { managementToken } from '../lesson-followup/attendance/provider.js';
import { providerSessionPattern } from '../lesson-followup/server.js';

const clipTypes = ['room-composite', 'room-composite-legacy'];
const validId = value => typeof value === 'string' && providerSessionPattern.test(value);

async function get(config, path) {
  const response = await fetch('https://api.100ms.live/v2/' + path, {
    headers: { Authorization: 'Bearer ' + managementToken(config.accessKey, config.secret) },
    cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(8000)
  });
  if (!response.ok) throw new Error('100ms could not confirm the recording.');
  return response.json();
}

function checkAsset(asset, assetId, target) {
  if (asset?.id !== assetId || !clipTypes.includes(asset.type) || asset.status !== 'completed'
    || asset.room_id !== target.room_id || !validId(asset.session_id) || !validId(asset.job_id)) {
    throw new Error('The asset is not a completed MP4 for this class.');
  }
}

export function verifiedRecording(assetId, target, asset, recording, session, now = Date.now()) {
  checkAsset(asset, assetId, target);
  const start = Date.parse(recording?.started_at);
  const stop = Date.parse(recording?.stopped_at);
  const classStart = Date.parse(target.starts_at);
  const classEnd = Date.parse(target.ends_at);
  if (recording?.id !== asset.job_id || recording.room_id !== asset.room_id || recording.session_id !== asset.session_id
    || recording.status !== 'completed' || !Array.isArray(recording.recording_assets)
    || !recording.recording_assets.some(item => item?.id === assetId && item.status === 'completed' && item.type === asset.type)
    || ![start, stop, classStart, classEnd].every(Number.isFinite)
    || start < classStart || start >= classEnd || stop <= start || stop > classEnd + 600000 || stop > now
    || session?.id !== asset.session_id || session.room_id !== asset.room_id || session.active !== false
    || !session.peers || typeof session.peers !== 'object' || !Array.isArray(target.allowed_users)) {
    throw new Error('The recording could not be matched to this completed class.');
  }
  const allowed = new Set(target.allowed_users);
  let teacherPresent = false;
  for (const peer of Object.values(session.peers)) {
    const joined = Date.parse(peer?.joined_at);
    const left = Date.parse(peer?.left_at);
    if ((Number.isFinite(joined) && joined >= stop) || (Number.isFinite(left) && left <= start)) continue;
    if (peer?.session_id !== session.id || !Number.isFinite(joined) || !Number.isFinite(left)
      || left <= joined || !allowed.has(peer.user_id)) {
      throw new Error('The recording contains an unverified participant.');
    }
    if (peer.user_id === target.teacher_id) teacherPresent = true;
  }
  if (!teacherPresent) throw new Error('The assigned teacher was absent from the recording.');
  return { recording_id: recording.id, recording_start: new Date(start).toISOString(), recording_stop: new Date(stop).toISOString() };
}

export async function verifyRecording(config, assetId, target) {
  if (!validId(assetId)) throw new Error('Invalid recording asset.');
  const asset = await get(config, 'recording-assets/' + assetId);
  checkAsset(asset, assetId, target);
  const [recording, session] = await Promise.all([
    get(config, 'recordings/' + asset.job_id), get(config, 'sessions/' + asset.session_id)
  ]);
  return verifiedRecording(assetId, target, asset, recording, session);
}

export function verifiedLink(result, assetId, duration) {
  const url = new URL(result?.url);
  if (result.id !== assetId || url.protocol !== 'https:' || url.username || url.password
    || !Number.isInteger(result.expiry) || result.expiry < 1 || result.expiry > duration) {
    throw new Error('The playback link could not be verified.');
  }
  return { url: url.href, leaseSeconds: result.expiry };
}

export async function playbackLink(config, entitlement) {
  const { asset_id: assetId, expires_at: expiresAt, watermark } = entitlement;
  const duration = Math.min(300, Math.floor((Date.parse(expiresAt) - Date.now()) / 1000) - 10);
  if (!validId(assetId) || !Number.isFinite(duration) || duration < 1 || !/^[A-F0-9]{12}$/.test(watermark || '')) {
    throw new Error('The replay has expired.');
  }
  const result = await get(config, 'recording-assets/' + assetId + '/presigned-url?presign_duration=' + duration);
  return { ...verifiedLink(result, assetId, duration), watermark };
}
