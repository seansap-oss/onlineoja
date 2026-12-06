import { managementToken } from '../../lesson-followup/attendance/provider.js';
import { providerSessionPattern } from '../../lesson-followup/server.js';

function validRoom(room, name, template, participants) {
  if (typeof room?.id !== 'string' || !providerSessionPattern.test(room.id)
    || room.name !== name || room.template_id !== template || room.enabled !== true
    || room.recording_info?.enabled !== false || (room.size !== undefined && room.size !== participants)) {
    throw new Error('Could not verify this class room.');
  }
  return room.id;
}

export async function getPilotRoom({ accessKey, secret, template }, requestId, capacity) {
  const name = 'onlineoja-pilot-' + requestId;
  const roomUrl = 'https://api.100ms.live/v2/rooms';
  const headers = { Authorization: 'Bearer ' + managementToken(accessKey, secret), 'Content-Type': 'application/json' };
  const options = { headers, cache: 'no-store', redirect: 'error' };
  const response = await fetch(roomUrl + '?' + new URLSearchParams({ name, enabled: 'true' }), {
    ...options, signal: AbortSignal.timeout(6000)
  });
  if (!response.ok) throw new Error('Could not look up the class room.');
  const { data } = await response.json();
  if (!Array.isArray(data)) throw new Error('The room lookup response is unavailable.');
  const existing = data.filter(room => room.name === name);
  if (existing.length > 1) throw new Error('The class room is ambiguous.');
  if (existing.length) {
    const { id } = existing[0];
    if (typeof id !== 'string' || !providerSessionPattern.test(id)) throw new Error('The room reference is invalid.');
    const current = await fetch(roomUrl + '/' + id, { ...options, signal: AbortSignal.timeout(5000) });
    if (!current.ok) throw new Error('Could not confirm the existing class room.');
    return validRoom(await current.json(), name, template, capacity + 1);
  }
  const created = await fetch(roomUrl, {
    ...options, method: 'POST', signal: AbortSignal.timeout(7000),
    body: JSON.stringify({
      name, template_id: template, region: 'in', size: capacity + 1,
      max_duration_seconds: 5100, recording_info: { enabled: false }
    })
  });
  if (!created.ok) throw new Error('The video provider did not create the room.');
  return validRoom(await created.json(), name, template, capacity + 1);
}
