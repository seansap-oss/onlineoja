'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useSchoolSession } from '../../session';
import { lessonPilotEnabled, supabaseRequest } from '../../supabase-request';

export default function PilotSchedule() {
  const { session } = useSchoolSession();
  const token = session?.access_token;
  const [allowed, setAllowed] = useState(null);
  const [teachers, setTeachers] = useState([]);
  const [matches, setMatches] = useState([]);
  const [match, setMatch] = useState('');
  const [classes, setClasses] = useState([]);
  const [teacher, setTeacher] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [capacity, setCapacity] = useState('10');
  const [room, setRoom] = useState('');
  const [working, setWorking] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    setAllowed(null);
    if (!lessonPilotEnabled || !token) return;
    const controller = new AbortController();
    const opts = { token, signal: controller.signal };
    supabaseRequest('/rest/v1/teacher_profile_reviewers?select=user_id&limit=1', opts)
      .then(async reviewers => {
        if (controller.signal.aborted) return;
        if (!reviewers.length) { setAllowed(false); return; }
        const [rows, accepted, schedule] = await Promise.all([
          supabaseRequest('/rest/v1/teacher_public_profiles?select=slug,profile&order=published_at.desc', opts),
          supabaseRequest('/rest/v1/rpc/list_pilot_matches', { ...opts, method: 'POST', body: {} }),
          supabaseRequest('/rest/v1/rpc/list_staff_pilot_classes', { ...opts, method: 'POST', body: {} })
        ]);
        if (controller.signal.aborted) return;
        setTeachers(rows); setTeacher(rows[0]?.slug || ''); setMatches(accepted); setClasses(schedule); setAllowed(true);
      }).catch(() => { if (!controller.signal.aborted) setNotice('Could not load staff access or the approved teachers.'); });
    return () => controller.abort();
  }, [token]);

  async function submit(event) {
    event.preventDefault();
    if (!allowed || working) return;
    setWorking(true); setNotice('');
    try {
      const class_start = new Date(`${startsAt}+05:30`).toISOString();
      const provider_room_id = room.trim();
      const body = match ? { need_id: match, class_start, provider_room_id } :
        { profile_slug: teacher, class_start, seat_limit: Number(capacity), provider_room_id };
      const action = match ? 'schedule_matched_pilot_class' : 'schedule_pilot_class';
      const id = await supabaseRequest(`/rest/v1/rpc/${action}`, { method: 'POST', token, body });
      const selectedSubject = match ? matches.find(item => item.request_id === match)?.subject :
        teachers.find(item => item.slug === teacher)?.profile.subject;
      setClasses(previous => [...previous, { id, title: selectedSubject, starts_at: class_start, capacity: match ? 1 : Number(capacity), reserved: 0, cancelled_at: null }]);
      setMatches(previous => previous.filter(item => item.request_id !== match));
      setMatch(''); setRoom(''); setStartsAt('');
      setNotice(match ? 'Private pilot class published for the matched guardian.' : 'Pilot class published. Guardians can now reserve seats.');
    } catch {
      setNotice('Could not publish. Check the start time, teacher availability, and unused 100ms room ID.');
    } finally { setWorking(false); }
  }

  return <main className="market-main account-screen">
    <Link className="back-link" href="/staff/teacher-profiles">← Teacher review</Link>
    <p className="eyebrow">Staff workspace</p><h1>Schedule a pilot class</h1>
    {!lessonPilotEnabled ? <p>The lesson pilot is being set up.</p> : !session ? <Link href="/account">Sign in to schedule a pilot class</Link> :
      allowed === false ? <p>This account does not have scheduling access.</p> :
        allowed && <div className="history"><form className="card" onSubmit={submit}>
          <p>Use a verified 100ms classroom room ID for a free, 60-minute class. Each room is assigned to only one pilot session.</p>
          <label>Accepted offer<select value={match} onChange={event => setMatch(event.target.value)}>
            <option value="">Standalone pilot class</option>
            {matches.map(item => <option key={item.request_id} value={item.request_id}>{item.subject} · {item.teacher_name}</option>)}
          </select></label>
          {!match && <label>Approved teacher<select required value={teacher} onChange={event => setTeacher(event.target.value)}>
            {!teachers.length && <option value="">No approved teachers</option>}
            {teachers.map(item => <option key={item.slug} value={item.slug}>{item.profile.name} · {item.profile.subject}</option>)}
          </select></label>}
          <label>Start time (India Standard Time)<input required type="datetime-local" value={startsAt} onChange={event => setStartsAt(event.target.value)} /></label>
          {match ? <p>One private pilot seat for the matched family.</p> : <label>Seats<input required type="number" min="1" max="10" value={capacity} onChange={event => setCapacity(event.target.value)} /></label>}
          <label>100ms room ID<input required pattern="[A-Za-z0-9_\-]{6,100}" value={room} onChange={event => setRoom(event.target.value)} /></label>
          <button className="primary" disabled={(!teacher && !match) || working}>Publish pilot class</button>
        </form><PilotLearnerLink token={token} /><PilotClassList token={token} classes={classes} setClasses={setClasses} reloadMatches={async () => {
          const rows = await supabaseRequest('/rest/v1/rpc/list_pilot_matches', { method: 'POST', token, body: {} });
          setMatches(rows);
        }} /></div>}
    {notice && <p role="status">{notice}</p>}
  </main>;
}

function PilotClassList({ token, classes, setClasses, reloadMatches }) {
  const [selected, setSelected] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const formatter = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });

  async function cancel(event) {
    event.preventDefault();
    if (!selected || busy) return;
    setBusy(true); setMessage('');
    try {
      await supabaseRequest('/rest/v1/rpc/cancel_pilot_class', {
        method: 'POST', token, body: { class_id: selected, cancellation_reason: reason.trim() }
      });
      setClasses(previous => previous.map(item => item.id === selected ? { ...item, cancelled_at: new Date().toISOString() } : item));
      setSelected(null); setReason('');
      setMessage('Class cancelled. Classroom access was removed.');
      await reloadMatches().catch(() => setMessage('Class cancelled. Reload to refresh matches available for scheduling.'));
    } catch { setMessage('Could not cancel the class. Cancellation here closes when classroom access opens.'); }
    finally { setBusy(false); }
  }

  return <section className="card">
    <h2>Scheduled classes</h2>
    {!classes.length && <p>No pilot classes scheduled.</p>}
    {message && <p role="status">{message}</p>}
    {classes.map(item => <article key={item.id} className="message history">
      <strong>{item.title}</strong><p>{formatter.format(new Date(item.starts_at))} IST · {item.reserved}/{item.capacity} reserved</p>
      {item.cancelled_at ? <p>Cancelled</p> : selected === item.id ? <form onSubmit={cancel}>
        <label>Private cancellation reason<textarea required minLength={3} maxLength={400} value={reason} onChange={event => setReason(event.target.value)} /></label>
        <div className="actions"><button className="primary" disabled={busy}>Confirm cancellation</button><button type="button" disabled={busy} onClick={() => setSelected(null)}>Keep class</button></div>
      </form> : Date.parse(item.starts_at) > Date.now() + 900000 &&
        <button className="outline" disabled={busy} onClick={() => { setSelected(item.id); setReason(''); setMessage(''); }}>Cancel class</button>}
    </article>)}
  </section>;
}

function PilotLearnerLink({ token }) {
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [consent, setConsent] = useState(false);
  const [working, setWorking] = useState(false);
  const [notice, setNotice] = useState('');
  const requestKey = useRef(null);

  async function link(event) {
    event.preventDefault();
    if (!consent || working) return;
    requestKey.current ||= crypto.randomUUID();
    setWorking(true); setNotice('');
    try {
      await supabaseRequest('/rest/v1/rpc/link_pilot_learner', {
        method: 'POST', token, body: { request_key: requestKey.current, guardian_email: email.trim(), learner_name: name.trim() }
      });
      requestKey.current = null;
      setEmail(''); setName(''); setConsent(false);
      setNotice('Learner linked. The guardian can now reserve a pilot class.');
    } catch {
      setNotice('Could not link this learner. Check that the guardian accepted their OnlineOja email invitation.');
    } finally { setWorking(false); }
  }

  return <form className="card" onSubmit={link}>
    <h2>Link a pilot learner</h2>
    <p>Use a learner display name and the guardian’s confirmed OnlineOja email. Start with one learner for the pilot.</p>
    <label>Invited guardian email<input required type="email" value={email} onChange={event => setEmail(event.target.value)} /></label>
    <label>Learner display name<input required maxLength={120} value={name} onChange={event => setName(event.target.value)} /></label>
    <label className="consent-check"><input required type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} /> The guardian agreed to link this learner to their account.</label>
    <button className="primary" disabled={working || !consent}>Link learner</button>
    {notice && <p className="draft-feedback" role="status">{notice}</p>}
  </form>;
}
