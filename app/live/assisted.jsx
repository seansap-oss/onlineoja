'use client';

import { useEffect, useRef, useState } from 'react';
import { supabaseRequest } from '../supabase-request';
import { disableDeviceAlerts, enableDeviceAlerts, pushConfigured } from './notifications';

export const classroomRpc = (name, token, body = {}, signal) =>
  supabaseRequest('/rest/v1/rpc/' + name, { method: 'POST', token, body, signal });

export function InviteForm({ token, classId }) {
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [link, setLink] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  async function invite(event) {
    event.preventDefault();
    setBusy(true); setLink(''); setStatus('');
    try {
      const response = await fetch('/api/classroom/invite', {
        method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ classId, email, firstName: name })
      });
      if (!response.ok) throw new Error();
      const { delivery } = await response.json();
      setLink(new URL('/live?session=' + classId, window.location.origin).href);
      setStatus(delivery === 'retry' ? 'Invitation saved. Email delivery could not be confirmed. Try again in 10 minutes.' :
        'Invitation ready. Share the link privately and ask the guardian to use the email you entered.');
    } catch {
      setStatus('Could not prepare this invitation. Check the email and whether the class is still accepting learners.');
    } finally { setBusy(false); }
  }

  return <form className="card assisted-card" onSubmit={invite}>
    <h2>Add a learner</h2>
    <label>Learner’s first name<input required maxLength={60} value={name} onChange={event => setName(event.target.value)} /></label>
    <label>Guardian’s email<input required type="email" autoComplete="off" maxLength={254} value={email}
      onChange={event => setEmail(event.target.value)} /></label>
    <button className="outline" disabled={busy}>Create invitation</button>
    {status && <p role="status">{status}</p>}
    {link && <div className="actions">
      <label>Class link<input readOnly value={link} onFocus={event => event.target.select()} /></label>
      <button className="outline" type="button" onClick={async () => {
        try { await navigator.clipboard.writeText(link); setStatus('Class link copied.'); }
        catch { setStatus('Select and copy the class link above.'); }
      }}>Copy class link</button>
    </div>}
  </form>;
}

export function GuardianInvite({ token, classId, onAccepted }) {
  const [name, setName] = useState('');
  const [learners, setLearners] = useState([]);
  const [learner, setLearner] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      classroomRpc('classroom_guardian_invite', token, { class_id: classId }, controller.signal),
      supabaseRequest('/rest/v1/learner_access?select=learner_id,learners(display_name)&role=eq.guardian', { token, signal: controller.signal })
    ]).then(([hint, rows]) => {
      if (!controller.signal.aborted) { setName(hint || ''); setLearners(rows); }
    }).catch(() => { if (!controller.signal.aborted) setError('Could not check this invitation. Please try again.'); });
    return () => controller.abort();
  }, [classId, token]);

  async function accept(event) {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      await classroomRpc('accept_classroom_invite', token, { class_id: classId, existing_learner: learner || null });
      await onAccepted();
    } catch {
      setError('Could not reserve a seat. The class may be full or registration may have closed.');
    } finally { setBusy(false); }
  }

  if (!name) return error ? <p role="alert">{error}</p> : null;
  return <form className="card assisted-card" onSubmit={accept}>
    <h2>Accept {name}’s class invitation</h2>
    <p>Confirm that you’re the learner’s parent or guardian. You can open class from this account and hand the device to your learner.</p>
    {learners.length > 0 && <label>Learner<select value={learner} onChange={event => setLearner(event.target.value)}>
      <option value="">Create a new learner profile for {name}</option>
      {learners.map(item => <option key={item.learner_id} value={item.learner_id}>{item.learners.display_name}</option>)}
    </select></label>}
    <button className="primary" disabled={busy}>Confirm and reserve seat</button>
    {error && <p role="alert">{error}</p>}
  </form>;
}

function ring(context) {
  if (context?.state !== 'running') return;
  const tone = context.createOscillator();
  const gain = context.createGain();
  const start = context.currentTime;
  tone.frequency.setValueAtTime(620, start);
  tone.frequency.setValueAtTime(830, start + 0.15);
  gain.gain.setValueAtTime(0.12, start);
  gain.gain.exponentialRampToValueAtTime(0.001, start + 0.4);
  tone.connect(gain);
  gain.connect(context.destination);
  tone.start(start);
  tone.stop(start + 0.4);
}

export function WaitingBell({ classes, token }) {
  const audio = useRef(null);
  const seen = useRef(new Set());
  const [enabled, setEnabled] = useState(false);
  const [status, setStatus] = useState('');
  const [deviceStatus, setDeviceStatus] = useState('');
  const [updating, setUpdating] = useState(false);
  const upcoming = classes.some(item => item.room_role !== 'teacher' && !item.started_at);

  useEffect(() => () => {
    audio.current?.close().catch(() => {});
    audio.current = null;
    seen.current.clear();
  }, [token]);

  useEffect(() => {
    if (!enabled) return;
    for (const row of classes) {
      if (row.room_role === 'teacher' || !row.started_at || seen.current.has(row.session_id)) continue;
      seen.current.add(row.session_id);
      ring(audio.current);
      setStatus(row.title + ' has started. Choose the class and tap Join class.');
    }
  }, [classes, enabled]);

  async function enable() {
    try {
      audio.current ||= new (window.AudioContext || window.webkitAudioContext)();
      await audio.current.resume();
      for (const row of classes) if (row.started_at) seen.current.add(row.session_id);
      setEnabled(true);
      setStatus('Sound is on. Keep this classroom page open while you wait.');
    } catch { setStatus('Sound is unavailable on this device. The Join class button will still appear here.'); }
  }

  return <div className="assisted-card">
    {upcoming && !enabled && <button type="button" className="outline" onClick={enable}>Play a sound when class starts</button>}
    {pushConfigured && classes.some(item => item.room_role !== 'teacher') && <div className="actions">
      <button type="button" className="outline" disabled={updating} onClick={async () => {
        setUpdating(true);
        try { await enableDeviceAlerts(token); setDeviceStatus('Class alerts are on for this device.'); }
        catch (err) { setDeviceStatus(err.message); }
        finally { setUpdating(false); }
      }}>Enable device alerts</button>
      <button type="button" className="outline" disabled={updating} onClick={async () => {
        setUpdating(true);
        try { await disableDeviceAlerts(token); setDeviceStatus('Class alerts are off for this device.'); }
        catch { setDeviceStatus('Could not turn off device alerts. Check your browser settings.'); }
        finally { setUpdating(false); }
      }}>Turn off device alerts</button>
    </div>}
    {status && <p role="status">{status}</p>}
    {deviceStatus && <p role="status">{deviceStatus}</p>}
  </div>;
}

export function SharedPages({ shared, token, classId, teacher, sign }) {
  const [file, setFile] = useState(null);
  const [page, setPage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  const path = shared?.pdf_path;
  const teacherPage = shared?.pdf_page || 1;
  const fileUrl = file?.path === path ? file?.url : null;

  async function openPdf(inline) {
    try {
      const url = await sign(path);
      setFile({ path, url });
      setPreview(inline);
      setError('');
    } catch { setError('Could not open the PDF. Try again.'); }
  }

  async function share(event) {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      await classroomRpc('share_classroom_page', token, { class_id: classId, object_path: path, page_number: Number(page) });
      setPage('');
    } catch { setError('Could not share this page. Try again.'); }
    finally { setBusy(false); }
  }

  return <section className="shared-pages">
    <h2>Lesson PDF</h2>
    {path ? <>
      <p role="status">Teacher is on page <strong>{teacherPage}</strong>.</p>
      <div className="actions">
        <button className="outline pdf-preview-toggle" onClick={() => openPdf(true)}>Preview beside class</button>
        <button className="outline" onClick={() => openPdf(false)}>Get PDF link</button>
        {fileUrl && <a href={fileUrl + '#page=' + teacherPage} target="_blank" rel="noopener noreferrer">Open page {teacherPage} in PDF viewer</a>}
      </div>
      {preview && fileUrl && <iframe className="class-pdf-frame" key={teacherPage} src={fileUrl + '#page=' + teacherPage}
        referrerPolicy="no-referrer" title={'Lesson PDF, page ' + teacherPage} />}
      {teacher && <form onSubmit={share}>
        <label>Page to show<input required type="number" min="1" max="1000" value={page} onChange={event => setPage(event.target.value)} /></label>
        <button className="outline" disabled={busy}>Show this page to class</button>
      </form>}
    </> : <p>Shared lesson pages will appear here.</p>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
