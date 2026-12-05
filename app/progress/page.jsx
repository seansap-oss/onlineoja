'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useSchoolSession } from '../session';
import { followupPilotEnabled, teacherPilotEnabled } from '../supabase-request';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const measures = ['Punctuality', 'Homework', 'Class participation', 'Understanding', 'Progress'];
const levels = ['Needs support', 'Developing', 'On track', 'Strong'];

async function request(path, { method = 'GET', body, token, contentType = 'application/json', prefer } = {}) {
  const response = await fetch(url + path, {
    method, body: body === undefined || body instanceof Blob ? body : JSON.stringify(body),
    headers: { apikey: key, 'Content-Type': contentType,
      ...(token && { Authorization: `Bearer ${token}` }), ...(prefer && { Prefer: prefer }) }
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.message || data?.msg || 'Request failed.');
  return data;
}

export default function Progress() {
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [sent, setSent] = useState(false);
  const { session: identity, setSession } = useSchoolSession();
  const [links, setLinks] = useState([]);
  const [active, setActive] = useState(null);
  const [reports, setReports] = useState([]);
  const [voice, setVoice] = useState(null);
  const [note, setNote] = useState('');
  const [assessment, setAssessment] = useState({});
  const [playback, setPlayback] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [capture, setCapture] = useState(null);
  const [loadedLinks, setLoadedLinks] = useState(false);

  async function run(action) {
    setBusy(true); setError('');
    try { await action(); } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  const token = identity?.access_token;
  const guardian = active?.role === 'guardian';
  const teacher = active?.role === 'teacher';
  const hasReceipt = (report, event) => report.report_receipts.some(receipt =>
    receipt.event === event && (!guardian || receipt.guardian_id === identity.user.id)
  );

  function writeReceipt(report, event, authToken) {
    return request('/rest/v1/report_receipts?on_conflict=report_id,guardian_id,event', {
      method: 'POST', token: authToken, body: { report_id: report.id, event },
      prefer: 'resolution=ignore-duplicates'
    });
  }

  async function refresh(row, authToken = token, deliver = true) {
    const path = `/rest/v1/progress_reports?learner_id=eq.${row.learner_id}&select=id,author_id,sent_at,assessments,remarks,voice_path,report_receipts(event,guardian_id,occurred_at)&order=sent_at.desc`;
    const rows = await request(path, { token: authToken });
    if (row.role === 'guardian' && deliver) {
      await Promise.all(rows.map(report => writeReceipt(report, 'delivered', authToken)));
      return refresh(row, authToken, false);
    }
    setReports(rows);
  }

  async function signin(event) {
    event.preventDefault();
    await run(async () => {
      if (!sent) {
        await request('/auth/v1/otp', { method: 'POST', body: { phone, create_user: false } });
        setSent(true);
      } else {
        const user = await request('/auth/v1/verify', { method: 'POST', body: { phone, token: pin, type: 'sms' } });
        const records = await request('/rest/v1/learner_access?select=learner_id,role,learners(display_name)', { token: user.access_token });
        setSession(user); setLinks(records); setLoadedLinks(true);
      }
    });
  }

  async function record() {
    if (capture) { if (capture.state === 'recording') capture.stop(); return; }
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      const chunks = [];
      recorder.ondataavailable = event => chunks.push(event.data);
      recorder.onstop = () => {
        clearTimeout(limit);
        stream.getTracks().forEach(track => track.stop());
        setVoice(new Blob(chunks, { type: recorder.mimeType.split(';')[0] }));
        setCapture(null);
      };
      recorder.start(); setCapture(recorder);
      const limit = setTimeout(() => { if (recorder.state === 'recording') recorder.stop(); }, 30000);
    } catch {
      stream?.getTracks().forEach(track => track.stop());
      setError('Microphone unavailable. Check permission or send a written report.');
    }
  }

  async function send(event) {
    event.preventDefault();
    if (!teacher || capture) return;
    await run(async () => {
      const remarks = note.trim();
      if (!remarks && !voice && !Object.keys(assessment).length) throw new Error('Add a mark, written remark or voice note.');
      let voicePath;
      if (voice) {
        if (!['audio/webm', 'audio/ogg', 'audio/mp4'].includes(voice.type) || voice.size > 2097152) {
          throw new Error('This audio format or size is unsupported. Try a shorter recording or send text.');
        }
        voicePath = `${identity.user.id}/${crypto.randomUUID()}`;
        await request(`/storage/v1/object/progress-voice/${voicePath}`, { method: 'POST', token, body: voice, contentType: voice.type });
      }
      await request('/rest/v1/progress_reports', {
        method: 'POST', token, body: { learner_id: active.learner_id, assessments: assessment, remarks, voice_path: voicePath }
      });
      setNote(''); setAssessment({}); setVoice(null);
      await refresh(active);
    });
  }

  async function openVoice(report) {
    await run(async () => {
      const path = report.voice_path.split('/').map(encodeURIComponent).join('/');
      const signed = await request(`/storage/v1/object/sign/progress-voice/${path}`, {
        method: 'POST', token, body: { expiresIn: 180 }
      });
      setPlayback(previous => ({ ...previous, [report.id]: new URL(`/storage/v1${signed.signedURL}`, url).href }));
    });
  }

  return <main><Link href="/">← OnlineOja</Link> · <Link href="/live">Live classroom</Link>
    {followupPilotEnabled && <> · <Link href="/materials">Lesson PDFs</Link> · <Link href="/reviews">Review a class</Link></>}
    {identity && <button className="outline" disabled={busy || !!capture} onClick={() => {
      setSession(null); setPhone(''); setPin(''); setSent(false); setLinks([]); setLoadedLinks(false);
      setActive(null); setReports([]); setPlayback({}); setVoice(null); setNote(''); setAssessment({});
    }}>Sign out</button>}
    <p className="eyebrow">School learner profiles</p><h1>Progress reports</h1>
    {error && <p role="alert">{error}</p>}
    {!url || !key ? <p>Private school accounts are awaiting setup. <a href="/">Try the learner profile preview.</a></p> :
      !identity ? <form className="card" onSubmit={signin}>
        {teacherPilotEnabled && <p><Link href="/account">Sign in with your invited email</Link></p>}
        <label>Invited phone number<input type="tel" required disabled={sent} value={phone} onChange={event => setPhone(event.target.value)} /></label>
        {sent && <label>Verification code<input required autoComplete="one-time-code" inputMode="numeric" value={pin} onChange={event => setPin(event.target.value)} /></label>}
        <button className="primary" disabled={busy}>{sent ? 'Verify code' : 'Send code'}</button>
      </form> : <>
        <div className="actions">{links.map(link => <button key={link.learner_id + link.role} className="outline" disabled={busy || !!capture} onClick={() => run(async () => {
          setActive(null); setReports([]); setNote(''); setVoice(null); setAssessment({}); setPlayback({});
          await refresh(link); setActive(link);
        })}>{link.learners.display_name} · {link.role}</button>)}</div>
        {!loadedLinks && <button className="outline" disabled={busy} onClick={() => run(async () => {
          const records = await request('/rest/v1/learner_access?select=learner_id,role,learners(display_name)', { token });
          setLinks(records); setLoadedLinks(true);
        })}>Load my learners</button>}
        {loadedLinks && !links.length && <p>No learner profile has been linked to your account.</p>}
        {active && <section className="card history"><h2>{active.learners.display_name}</h2>
          {teacher && <form onSubmit={send}>
            <div className="metrics">{measures.map(measure => <label key={measure}>{measure}<select value={assessment[measure] || ''} onChange={event => {
              const next = { ...assessment };
              if (event.target.value) next[measure] = event.target.value;
              else delete next[measure];
              setAssessment(next);
            }}><option value="">Not assessed</option>{levels.map(level => <option key={level}>{level}</option>)}</select></label>)}</div>
            <label>Strengths and next steps<textarea maxLength={1600} value={note} onChange={event => setNote(event.target.value)} /></label>
            <div className="actions">
              <button type="button" className="outline" disabled={busy} onClick={record}>{capture ? 'Stop recording' : voice ? 'Record again' : 'Record voice note'}</button>
              {voice && <button type="button" className="outline" onClick={() => setVoice(null)}>Remove voice note</button>}
              <button className="primary" disabled={busy || !!capture}>Send report</button>
            </div>
          </form>}
          {active.role === 'student' ? <p>Your guardian receives the teacher’s private reports.</p> :
            <button className="outline" disabled={busy} onClick={() => run(() => refresh(active))}>Refresh reports</button>}
          {reports.map(report => <article key={report.id} className="message">
            <p className="eyebrow">{new Date(report.sent_at).toLocaleString('en-IN')}</p>
            {(teacher || hasReceipt(report, 'read')) && <>
              {Object.entries(report.assessments).map(([measure, level]) => <p key={measure}>{measure} · {String(level)}</p>)}
              <p className="remark">{report.remarks}</p>
              {report.voice_path && (playback[report.id] ? <audio controls src={playback[report.id]} /> :
                <button className="outline" onClick={() => openVoice(report)}>Load voice note</button>)}
            </>}
            {guardian && !hasReceipt(report, 'read') && <button className="outline" disabled={busy} onClick={() => run(async () => {
              await writeReceipt(report, 'read', token); await refresh(active, token, false);
            })}>Read report</button>}
            {guardian && hasReceipt(report, 'read') && !hasReceipt(report, 'acknowledged') && <button className="primary" disabled={busy} onClick={() => run(async () => {
              await writeReceipt(report, 'acknowledged', token); await refresh(active, token, false);
            })}>Acknowledge</button>}
            <div className="statuses">{report.report_receipts.filter(receipt => !guardian || receipt.guardian_id === identity.user.id).map(receipt =>
              <span key={receipt.guardian_id + receipt.event}>{receipt.event} · {new Date(receipt.occurred_at).toLocaleString('en-IN')}</span>
            )}</div>
          </article>)}
        </section>}
      </>}
  </main>;
}
