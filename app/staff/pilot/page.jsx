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
        const rows = await supabaseRequest('/rest/v1/teacher_public_profiles?select=slug,profile&order=published_at.desc', opts);
        if (controller.signal.aborted) return;
        setTeachers(rows); setTeacher(rows[0]?.slug || ''); setAllowed(true);
      }).catch(() => { if (!controller.signal.aborted) setNotice('Could not load staff access or the approved teachers.'); });
    return () => controller.abort();
  }, [token]);

  async function submit(event) {
    event.preventDefault();
    if (!allowed || working) return;
    setWorking(true); setNotice('');
    try {
      await supabaseRequest('/rest/v1/rpc/schedule_pilot_class', {
        method: 'POST', token,
        body: { profile_slug: teacher, class_start: new Date(`${startsAt}+05:30`).toISOString(), seat_limit: Number(capacity), provider_room_id: room.trim() }
      });
      setRoom(''); setStartsAt('');
      setNotice('Pilot class published. Guardians can now reserve seats.');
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
          <label>Approved teacher<select required value={teacher} onChange={event => setTeacher(event.target.value)}>
            {!teachers.length && <option value="">No approved teachers</option>}
            {teachers.map(item => <option key={item.slug} value={item.slug}>{item.profile.name} · {item.profile.subject}</option>)}
          </select></label>
          <label>Start time (India Standard Time)<input required type="datetime-local" value={startsAt} onChange={event => setStartsAt(event.target.value)} /></label>
          <label>Seats<input required type="number" min="1" max="10" value={capacity} onChange={event => setCapacity(event.target.value)} /></label>
          <label>100ms room ID<input required pattern="[A-Za-z0-9_\-]{6,100}" value={room} onChange={event => setRoom(event.target.value)} /></label>
          <button className="primary" disabled={!teacher || working}>Publish pilot class</button>
        </form><PilotLearnerLink token={token} /></div>}
    {notice && <p role="status">{notice}</p>}
  </main>;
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
