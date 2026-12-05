'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSchoolSession } from '../session';
import { teacherPilotEnabled } from '../supabase-request';

const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
const apiKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

async function api(path, options = {}, token) {
  const result = await fetch(base + path, {
    ...options,
    headers: { apikey: apiKey, ...(token ? { Authorization: `Bearer ${token}` } : {}),
      'Content-Type': 'application/json', ...options.headers }
  });
  const payload = await result.json();
  if (!result.ok) throw new Error(payload.msg || payload.message || 'Request could not be completed.');
  return payload;
}

export default function LiveClassroom() {
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const { session, setSession } = useSchoolSession();
  const token = session?.access_token;
  const [sessions, setSessions] = useState([]);
  const [selected, setSelected] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [connection, setConnection] = useState(null);
  const [loadedSessions, setLoadedSessions] = useState(false);

  async function run(operation) {
    setBusy(true); setError('');
    try { await operation(); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  async function loadClasses(accessToken) {
    const query = new URLSearchParams({
      select: 'session_id,opens_at,closes_at', closes_at: `gt.${new Date().toISOString()}`, order: 'opens_at.asc'
    });
    const list = await api(`/rest/v1/classroom_memberships?${query}`, {}, accessToken);
    const requested = new URLSearchParams(window.location.search).get('session');
    setSessions(list);
    setSelected(list.find(item => item.session_id === requested)?.session_id || list[0]?.session_id || '');
    setLoadedSessions(true);
  }

  async function signin(event) {
    event.preventDefault();
    await run(async () => {
      if (!sent) {
        await api('/auth/v1/otp', { method: 'POST', body: JSON.stringify({ phone, create_user: false }) });
        setSent(true);
        return;
      }
      const authenticated = await api('/auth/v1/verify', { method: 'POST', body: JSON.stringify({ phone, token: code, type: 'sms' }) });
      await loadClasses(authenticated.access_token);
      setSession(authenticated);
    });
  }

  async function join(event) {
    event.preventDefault();
    await run(async () => {
      const response = await fetch('/api/classroom/token', {
        method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: selected })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      const sdk = await import('@100mslive/hms-video-store');
      const manager = new sdk.HMSReactiveStore();
      manager.triggerOnSubscribe();
      const actions = manager.getActions();
      await actions.join({ userName: name.trim(), authToken: data.token, settings: { isAudioMuted: true, isVideoMuted: true } });
      setConnection({ sdk, actions, store: manager.getStore(), role: data.role });
    });
  }

  return <main>{!connection && <><Link href="/">← OnlineOja</Link> · <Link href="/progress">Progress reports</Link>
    {token && <button className="outline" onClick={() => { setSession(null); setPhone(''); setCode(''); setSent(false); setSessions([]); setSelected(''); setLoadedSessions(false); }}>Sign out</button>}</>}
    <p className="eyebrow">100ms classroom</p><h1>Live classroom</h1>
    {error && <p role="alert">{error}</p>}
    {!base || !apiKey ? <p>Live classrooms are awaiting OnlineOja’s service setup. <a href="/">Try the classroom preview.</a></p> :
      connection ? <Room room={connection} token={token} sessionId={selected}
        leave={() => run(async () => { await connection.actions.leave(); setConnection(null); })} onError={setError} /> :
      token ? <form className="card" onSubmit={join}>
        {!loadedSessions && <button type="button" className="outline" disabled={busy} onClick={() => run(() => loadClasses(token))}>Load my classes</button>}
        <label>Display name<input required value={name} maxLength={60} onChange={event => setName(event.target.value)} /></label>
        <label>Class session<select value={selected} onChange={event => setSelected(event.target.value)}>
          {!sessions.length && <option value="">No sessions assigned</option>}
          {sessions.map(session => <option key={session.session_id} value={session.session_id}>{new Date(session.opens_at).toLocaleString('en-IN')}</option>)}
        </select></label><button className="primary" disabled={!selected || busy}>Join class</button>
      </form> : <form className="card" onSubmit={signin}>
        {teacherPilotEnabled && <p><Link href="/account">Sign in with your invited email</Link></p>}
        <label>Invited phone number<input required type="tel" placeholder="+919876543210" disabled={sent} value={phone} onChange={event => setPhone(event.target.value)} /></label>
        {sent && <label>Verification code<input required inputMode="numeric" autoComplete="one-time-code" value={code} onChange={event => setCode(event.target.value)} /></label>}
        <button className="primary" disabled={busy}>{sent ? 'Verify code' : 'Send code'}</button>
      </form>}
  </main>;
}

function Room({ room: { sdk, actions, store, role }, token, sessionId, leave, onError }) {
  const [peers, setPeers] = useState([]);
  const [messages, setMessages] = useState([]);
  const [queue, setQueue] = useState([]);
  const [audio, setAudio] = useState(false);
  const [camera, setCamera] = useState(false);
  const [connected, setConnected] = useState(true);
  const [message, setMessage] = useState('');
  const local = peers.find(peer => peer.isLocal);
  useEffect(() => {
    const subscriptions = [
      store.subscribe(list => {
        setPeers(list);
        const raised = list.filter(peer => peer.isHandRaised && peer.roleName === 'listener').map(peer => peer.id);
        setQueue(previous => [...previous.filter(id => raised.includes(id)), ...raised.filter(id => !previous.includes(id))]);
      }, sdk.selectPeers),
      store.subscribe(setMessages, sdk.selectHMSMessages),
      store.subscribe(setAudio, sdk.selectIsLocalAudioEnabled),
      store.subscribe(setCamera, sdk.selectIsLocalVideoEnabled),
      store.subscribe(setConnected, sdk.selectIsConnectedToRoom)
    ];
    return () => subscriptions.forEach(unsubscribe => unsubscribe());
  }, [sdk, store]);

  const act = operation => async () => {
    try { await operation(); }
    catch (err) { onError(err.message || 'Classroom action failed.'); }
  };
  async function upload(file) {
    if (!file || file.type !== 'application/pdf' || file.size > 10 * 1024 * 1024) throw new Error('Choose a PDF under 10 MB.');
    const path = `${sessionId}/${crypto.randomUUID()}.pdf`;
    await api(`/storage/v1/object/classroom-pdf/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/pdf' }, body: file }, token);
    await actions.sendBroadcastMessage(JSON.stringify({ path, name: file.name.slice(0, 120) }), 'onlineoja-pdf');
  }
  async function download({ path }) {
    const filename = path?.split('/')[1];
    if (!/^[a-f0-9-]{36}\.pdf$/i.test(filename || '') || path !== `${sessionId}/${filename}`) throw new Error('This class attachment is unavailable.');
    const signed = await api(`/storage/v1/object/sign/classroom-pdf/${path}`, { method: 'POST', body: JSON.stringify({ expiresIn: 120 }) }, token);
    const link = document.createElement('a');
    link.href = new URL(`/storage/v1${signed.signedURL}`, base).href;
    link.target = '_blank'; link.rel = 'noopener'; link.click();
  }
  return <div className="profile-grid classroom">
    <section className="card">
      {!connected && <p role="status">Room disconnected. Leave and rejoin if needed.</p>}
      <div className="cards">{peers.map(peer => <Tile key={peer.id} peer={peer} sdk={sdk} actions={actions} store={store} />)}</div>
      <div className="actions">
        {local?.roleName !== 'listener' && <button className="outline" onClick={act(() => actions.setLocalAudioEnabled(!audio))}>{audio ? 'Mute' : 'Unmute'}</button>}
        {role === 'teacher' && <button className="outline" onClick={act(() => actions.setLocalVideoEnabled(!camera))}>{camera ? 'Stop camera' : 'Start camera'}</button>}
        {role !== 'teacher' && <button className="outline" onClick={act(() => local?.isHandRaised ? actions.lowerLocalPeerHand() : actions.raiseLocalPeerHand())}>{local?.isHandRaised ? 'Lower hand' : 'Raise hand'}</button>}
        <button className="outline" onClick={act(() => actions.sendBroadcastMessage('👏', 'reaction'))}>👏 React</button>
        <button className="primary" onClick={leave}>Leave class</button>
      </div>
      {role === 'teacher' && <>
        <h3>Hand raise queue</h3>
        {queue.length === 0 && <p>No hands raised.</p>}
        <ol>{queue.map(id => <li key={id}>{peers.find(peer => peer.id === id)?.name}
          <button className="outline" onClick={act(() => actions.changeRoleOfPeer(id, 'speaker', true))}>Give mic</button></li>)}</ol>
        {peers.filter(peer => peer.roleName === 'speaker').map(peer => <button key={peer.id} className="outline" onClick={act(() => actions.changeRoleOfPeer(peer.id, 'listener', true))}>Return {peer.name} to listening</button>)}
      </>}
    </section>
    <section className="card"><h2>Class chat</h2><div className="history" aria-live="polite">{messages.map(item => {
      if (item.type === 'onlineoja-pdf') {
        if (item.senderRole !== 'teacher') return null;
        try {
          const pdf = JSON.parse(item.message);
          return <button key={item.id} className="outline" onClick={act(() => download(pdf))}>PDF · {String(pdf.name)}</button>;
        } catch { return null; }
      }
      return <p key={item.id}><strong>{item.senderName || 'Participant'}</strong> · {String(item.message)}</p>;
    })}</div>
      <form onSubmit={event => {
        event.preventDefault();
        if (message.trim()) act(async () => { await actions.sendBroadcastMessage(message.trim()); setMessage(''); })();
      }}><label>Message<input maxLength={600} value={message} onChange={event => setMessage(event.target.value)} /></label><button className="primary">Send</button></form>
      {role === 'teacher' && <label>Share a PDF<input type="file" accept="application/pdf" onChange={event => {
        const file = event.target.files?.[0];
        if (file) act(() => upload(file))();
      }} /></label>}
    </section>
  </div>;
}

function Tile({ peer, sdk, actions, store }) {
  const video = useRef(null);
  useEffect(() => {
    const element = video.current;
    let activeId;
    const update = track => {
      if (activeId) actions.detachVideo(activeId, element).catch(() => {});
      activeId = track?.id;
      if (activeId) actions.attachVideo(activeId, element).catch(() => {});
    };
    const unsubscribe = store.subscribe(update, sdk.selectVideoTrackByPeerID(peer.id));
    return () => { unsubscribe(); if (activeId) actions.detachVideo(activeId, element).catch(() => {}); };
  }, [actions, peer.id, sdk, store]);
  return <div><video ref={video} autoPlay muted playsInline style={{ width: '100%', background: '#112f29', borderRadius: 12 }} /><strong>{peer.name}</strong></div>;
}
