'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useSchoolSession } from '../session';
import { replayPilotEnabled, supabaseRequest } from '../supabase-request';

const date = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });

function Player({ item, token, close }) {
  const video = useRef(null);
  const resume = useRef(null);
  const [lease, setLease] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    let timer;
    let expiryTimer;
    async function renew() {
      const requestedAt = Date.now();
      try {
        const response = await fetch('/api/replays', {
          method: 'POST', cache: 'no-store', signal: controller.signal,
          headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'watch', classId: item.id })
        });
        if (!response.ok) throw new Error();
        const next = await response.json();
        if (controller.signal.aborted) return;
        const remaining = requestedAt + next.leaseSeconds * 1000 - Date.now();
        if (remaining <= 0) throw new Error();
        if (video.current) resume.current = { time: video.current.currentTime, playing: !video.current.paused };
        clearTimeout(expiryTimer);
        setLease(next);
        expiryTimer = setTimeout(() => {
          setLease(null);
          setError('The private replay link expired. Close the player and open it again to check access.');
        }, remaining);
        if (remaining > 20000) timer = setTimeout(renew, remaining - 15000);
      } catch {
        if (!controller.signal.aborted) {
          clearTimeout(expiryTimer);
          setLease(null);
          setError('This replay is currently unavailable for your account.');
        }
      }
    }
    renew();
    return () => { controller.abort(); clearTimeout(timer); clearTimeout(expiryTimer); };
  }, [item.id, token]);

  function restorePosition(event) {
    if (!resume.current) return;
    const { time, playing } = resume.current;
    const player = event.currentTarget;
    resume.current = null;
    if (Number.isFinite(time) && time < player.duration) player.currentTime = time;
    if (playing) player.play().catch(() => {});
  }

  return <section className="card replay-player">
    <div className="section-head"><h2>{item.title}</h2><button className="outline" onClick={close}>Close player</button></div>
    {error ? <p role="status">{error}</p> : lease ? <>
      <div className="replay-frame">
        <video ref={video} src={lease.url} controls playsInline preload="metadata" disablePictureInPicture
          disableRemotePlayback controlsList="nodownload nofullscreen noremoteplayback"
          onLoadedMetadata={restorePosition} aria-label={item.title + ' lesson replay'} />
        <span className="replay-watermark">OnlineOja · {lease.watermark}</span>
      </div>
      <p>For your OnlineOja account. Keep this recording private.</p>
    </> : <p role="status">Opening your private replay…</p>}
  </section>;
}

function ReplayLessons({ token }) {
  const [lessons, setLessons] = useState([]);
  const [playing, setPlaying] = useState(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('Loading your lessons…');

  function list(signal) {
    return supabaseRequest('/rest/v1/rpc/list_replay_lessons', { method: 'POST', body: {}, token, signal });
  }

  useEffect(() => {
    const controller = new AbortController();
    list(controller.signal).then(rows => {
      if (!controller.signal.aborted) { setLessons(rows); setStatus(rows.length ? '' : 'No booked lessons for this account yet.'); }
    }).catch(() => { if (!controller.signal.aborted) setStatus('Could not load lesson replays.'); });
    return () => controller.abort();
  }, [token]);

  async function save(item, decision) {
    setBusy(true); setStatus('');
    try {
      await supabaseRequest('/rest/v1/rpc/set_replay_consent', {
        method: 'POST', body: { class_id: item.id, decision }, token
      });
      if (!decision && playing?.id === item.id) setPlaying(null);
      setLessons(rows => rows.map(row => row.id === item.id
        ? { ...row, consent: decision, replay_available: decision && row.replay_available } : row));
      setStatus(decision ? 'Recording permission saved.' : 'Recording permission declined or withdrawn.');
    } catch { setStatus('Could not save your decision. Refresh to check whether the lesson has started.'); }
    finally { setBusy(false); }
  }

  return <>
    <p>Approved recordings can be watched by eligible lesson accounts for up to seven days. You can withdraw your permission at any time.</p>
    {status && <p role="status">{status}</p>}
    {playing && <Player key={playing.id} item={playing} token={token} close={() => setPlaying(null)} />}
    <div className="cards">{lessons.map(item => {
      const upcoming = Date.parse(item.starts_at) > Date.now();
      return <article key={item.id} className="card">
        <h2>{item.title}</h2><p>{date.format(new Date(item.starts_at))} IST</p>
        {item.can_decide && <>
          <p>{item.consent === true ? 'Recording permitted' : item.consent === false ? 'Recording declined' : 'Recording permission pending'}</p>
          <div className="actions">
            {upcoming && item.consent !== true && <button className="outline" disabled={busy} onClick={() => save(item, true)}>Allow recording</button>}
            {(item.consent === true || (upcoming && item.consent === null)) &&
              <button className="outline" disabled={busy} onClick={() => save(item, false)}>
                {item.consent ? 'Withdraw permission' : 'Decline recording'}
              </button>}
          </div>
        </>}
        {item.replay_available ? <div className="history">
          <button className="primary" onClick={() => setPlaying(item)}>Watch private replay</button>
          <p>Available until {date.format(new Date(item.expires_at))} IST</p>
        </div> : !upcoming && <p>No replay is available.</p>}
      </article>;
    })}</div>
  </>;
}

export default function Replays() {
  const { session } = useSchoolSession();
  return <main className="market-main">
    <Link className="back-link" href="/account">← OnlineOja account</Link>
    <p className="eyebrow">After class</p><h1>Lesson replays</h1>
    {!replayPilotEnabled ? <p>The lesson replay pilot is being set up.</p> : session?.access_token ?
      <ReplayLessons key={session.access_token} token={session.access_token} /> :
      <Link href="/account">Sign in to manage recording permission and watch replays</Link>}
  </main>;
}
