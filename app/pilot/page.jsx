'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useSchoolSession } from '../session';
import { lessonPilotEnabled, supabaseRequest } from '../supabase-request';

const dateFormat = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });

export default function PilotBookings() {
  const { session } = useSchoolSession();
  const token = session?.access_token;
  const [classes, setClasses] = useState([]);
  const [learners, setLearners] = useState([]);
  const [reservations, setReservations] = useState([]);
  const [learner, setLearner] = useState('');
  const [loading, setLoading] = useState(true);
  const [active, setActive] = useState(null);
  const [notice, setNotice] = useState('');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!lessonPilotEnabled) return;
    const controller = new AbortController();
    const opts = { signal: controller.signal, token };
    const schedule = new URLSearchParams({
      select: 'id,title,teacher_slug,starts_at,ends_at,capacity',
      starts_at: `gte.${new Date().toISOString()}`, cancelled_at: 'is.null', order: 'starts_at.asc', limit: '30'
    });
    const params = new URLSearchParams(window.location.search);
    const slug = params.get('teacher');
    const needId = params.get('need');
    if (slug && /^t-[a-f0-9]{32}$/.test(slug)) schedule.set('teacher_slug', `eq.${slug}`);
    setClasses([]); setLearners([]); setReservations([]); setLearner('');
    setLoading(true); setFailed(false);
    const scheduled = async () => {
      if (needId) {
        if (!token || !/^[0-9a-f-]{36}$/i.test(needId)) return [];
        const id = await supabaseRequest('/rest/v1/rpc/matched_class_for_guardian', {
          ...opts, method: 'POST', body: { need_id: needId }
        });
        if (!id) return [];
        schedule.set('id', `eq.${id}`);
      }
      return supabaseRequest(`/rest/v1/pilot_sessions?${schedule}`, opts);
    };
    Promise.all([
      scheduled(),
      token ? supabaseRequest('/rest/v1/learner_access?select=learner_id,learners(display_name)&role=eq.guardian', opts) : [],
      token ? supabaseRequest('/rest/v1/pilot_bookings?select=session_id,learner_id,pilot_sessions(title,starts_at,cancelled_at)&order=booked_at.desc', opts) : []
    ]).then(([sessions, links, bookings]) => {
      if (controller.signal.aborted) return;
      setClasses(sessions); setLearners(links); setReservations(bookings);
      setLearner(links[0]?.learner_id || '');
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [token]);

  async function reserve(classId) {
    if (!token || !learner || active) return;
    setActive(classId); setNotice('');
    try {
      await supabaseRequest('/rest/v1/rpc/reserve_pilot_seat', {
        method: 'POST', token, body: { class_id: classId, learner, attendee: session.user.id }
      });
      setReservations(previous => [...previous, { session_id: classId, learner_id: learner }]);
      setNotice('Seat confirmed. Join from your guardian account when the classroom opens.');
    } catch {
      setNotice('The seat could not be reserved. The class may be full, or the learner may already have a reservation.');
    } finally { setActive(null); }
  }

  return <main className="market-main">
    <Link className="back-link" href="/">← Explore classes</Link>
    <p className="eyebrow">OnlineOja pilot</p><h1>Book a free pilot class</h1>
    {!lessonPilotEnabled ? <p>Pilot reservations are being set up. <Link href="/">Browse the preview.</Link></p> : <>
      <p>Each reservation gives one learner a seat. For the first pilot, the guardian joins from their own account with the learner.</p>
      {!session && <Link className="primary action-link" href="/account">Sign in as a guardian</Link>}
      {!!learners.length && <label className="language-filter">Learner<select disabled={!!active} value={learner} onChange={event => setLearner(event.target.value)}>
        {learners.map(link => <option key={link.learner_id} value={link.learner_id}>{link.learners.display_name}</option>)}
      </select></label>}
      {session && !loading && !failed && !learners.length && <p>Ask OnlineOja staff to link your learner profile before reserving.</p>}
      {loading && <p role="status">Loading pilot classes…</p>}
      {failed && <p role="alert">Could not load pilot classes. Try reloading the page.</p>}
      {notice && <p role="status">{notice}</p>}
      {!loading && !failed && !classes.length && <p>No upcoming pilot classes are scheduled.</p>}
      {reservations.filter(reservation => reservation.learner_id === learner && reservation.pilot_sessions?.cancelled_at).map(reservation =>
        <article className="card" key={reservation.session_id}><h2>{reservation.pilot_sessions.title}</h2>
          <p>Cancelled · {dateFormat.format(new Date(reservation.pilot_sessions.starts_at))} IST</p></article>
      )}
      <div className="cards">{classes.map(item => {
        const booked = reservations.some(reservation => reservation.session_id === item.id && reservation.learner_id === learner);
        return <article className="card" key={item.id}>
          <h2>{item.title}</h2>
          <p>{dateFormat.format(new Date(item.starts_at))} IST · 60 minutes</p>
          <p>Free pilot · Up to {item.capacity} learners</p>
          <p><Link href={`/teachers/${item.teacher_slug}`}>Teacher profile</Link></p>
          {booked ? <Link className="primary action-link" href={`/live?session=${item.id}`}>Seat confirmed · Open classroom</Link> :
            <button className="primary" disabled={!learner || !!active} onClick={() => reserve(item.id)}>{active === item.id ? 'Reserving…' : 'Reserve a seat'}</button>}
        </article>;
      })}</div>
    </>}
  </main>;
}
