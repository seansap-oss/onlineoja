'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useSchoolSession } from '../../session';
import { replayPilotEnabled, supabaseRequest } from '../../supabase-request';

const date = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });

function ReplayQueue({ token }) {
  const [classes, setClasses] = useState([]);
  const [status, setStatus] = useState('Loading completed lessons…');
  const [busy, setBusy] = useState(false);
  const [target, setTarget] = useState('');
  const [asset, setAsset] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    supabaseRequest('/rest/v1/rpc/list_replay_candidates', { method: 'POST', body: {}, token, signal: controller.signal })
      .then(rows => {
        if (!controller.signal.aborted) { setClasses(rows); setStatus(rows.length ? '' : 'No completed lessons in the queue.'); }
      }).catch(() => { if (!controller.signal.aborted) setStatus('Could not load the replay queue. Check your staff access.'); });
    return () => controller.abort();
  }, [token]);

  async function publish(event) {
    event.preventDefault();
    setBusy(true); setStatus('');
    try {
      const response = await fetch('/api/replays', {
        method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'publish', classId: target, assetId: asset.trim() })
      });
      const result = await response.json();
      if (!response.ok) { setStatus(result.error); return; }
      setClasses(rows => rows.map(row => row.id === target ? { ...row, replay_status: 'published' } : row));
      setTarget(''); setAsset('');
      setStatus('Replay published to eligible accounts until ' + date.format(new Date(result.expiresAt)) + ' IST.');
    } catch { setStatus('Could not publish this replay.'); }
    finally { setBusy(false); }
  }

  async function withdraw(id) {
    setBusy(true); setStatus('');
    try {
      await supabaseRequest('/rest/v1/rpc/withdraw_pilot_replay', { method: 'POST', body: { class_id: id }, token });
      setClasses(rows => rows.map(row => row.id === id ? { ...row, replay_status: 'withdrawn' } : row));
      setStatus('Replay withdrawn. Existing playback links expire within five minutes.');
    } catch { setStatus('Could not withdraw this replay.'); }
    finally { setBusy(false); }
  }

  const ready = classes.filter(item => item.consent_ready && item.replay_status === 'unpublished');
  return <>
    {status && <p role="status">{status}</p>}
    {ready.length > 0 && <form className="card replay-player" onSubmit={publish}>
      <h2>Publish an existing recording</h2>
      <p>Check the recording in 100ms before publishing. OnlineOja verifies consent, the room, and the recording roster.</p>
      <label>Completed lesson<select required value={target} onChange={event => setTarget(event.target.value)}>
        <option value="">Choose a lesson</option>
        {ready.map(item => <option key={item.id} value={item.id}>{item.title} · {date.format(new Date(item.starts_at))} IST</option>)}
      </select></label>
      <label>100ms recording asset ID<input required pattern="[a-fA-F0-9]{24}" value={asset} onChange={event => setAsset(event.target.value)} /></label>
      <button className="primary" disabled={busy || !target}>Verify and publish replay</button>
    </form>}
    <div className="cards">{classes.map(item => <article key={item.id} className="card">
      <h2>{item.title}</h2><p>{date.format(new Date(item.starts_at))} IST</p>
      <p>{item.replay_status === 'unpublished' ? (item.consent_ready ? 'Ready for verification' : 'Recording permission incomplete') : item.replay_status}</p>
      {item.replay_status === 'published' && <button className="outline" disabled={busy} onClick={() => withdraw(item.id)}>Withdraw replay</button>}
    </article>)}</div>
  </>;
}

export default function StaffReplays() {
  const { session } = useSchoolSession();
  return <main className="market-main">
    <Link className="back-link" href="/staff/lesson-followup">← Lesson follow-up</Link>
    <p className="eyebrow">Staff workspace</p><h1>Replay publishing</h1>
    {!replayPilotEnabled ? <p>Replay publishing is being set up.</p> : session?.access_token ?
      <ReplayQueue key={session.access_token} token={session.access_token} /> : <Link href="/account">Sign in as staff</Link>}
  </main>;
}
