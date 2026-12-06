'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { classroomRpc } from '../live/assisted';

const inIndia = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });

export default function TeacherSchedule({ token }) {
  const [lessons, setLessons] = useState([]);
  const [classId, setClassId] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  async function refresh(signal) {
    const rows = await classroomRpc('classroom_lobby', token, {}, signal);
    if (!signal?.aborted) setLessons(rows.filter(row => row.room_role === 'teacher'));
  }

  useEffect(() => {
    const controller = new AbortController();
    refresh(controller.signal).catch(() => {
      if (!controller.signal.aborted) setNotice('Could not load your classes. Refresh this page to try again.');
    });
    return () => controller.abort();
  }, [token]);

  async function schedule(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const local = new Date(form.get('start') + '+05:30');
    if (!Number.isFinite(local.getTime())) { setNotice('Choose a date and time in IST.'); return; }
    setBusy(true); setNotice(''); setClassId('');
    try {
      const response = await fetch('/api/classroom/schedule', {
        method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ startsAt: local.toISOString(), seats: Number(form.get('seats')) })
      });
      const result = await response.json();
      if (!response.ok) { setNotice(result.error); return; }
      setClassId(result.classId);
      setNotice('Free class published. Open the class to invite a guardian.');
      await refresh().catch(() => {});
    } catch { setNotice('Could not confirm the class. Retry using the same date, time and seat count.'); }
    finally { setBusy(false); }
  }

  return <div className="guide-grid">
    <form className="card" onSubmit={schedule}>
      <h2>Schedule a free pilot lesson</h2>
      <p>Choose a time for a 60-minute class. OnlineOja creates the video room.</p>
      <div className="metrics">
        <label>Date and time (IST)<input type="datetime-local" name="start" required disabled={busy} /></label>
        <label>Learner seats<input type="number" name="seats" min="1" max="10" defaultValue="1" required disabled={busy} /></label>
      </div>
      <button className="primary" disabled={busy}>{busy ? 'Preparing classroom…' : 'Publish free class'}</button>
      {notice && <p className="draft-feedback" role="status">{notice}</p>}
      {classId && <Link href={'/live?session=' + classId}>Open class and invite guardian →</Link>}
    </form>
    <section className="card">
      <h2>Your upcoming classes</h2>
      {!lessons.length ? <p>No open classes listed.</p> : <ul>{lessons.map(lesson =>
        <li key={lesson.session_id}><Link href={'/live?session=' + lesson.session_id}>{lesson.title}</Link>
          {' · '}{inIndia.format(new Date(lesson.starts_at))} IST</li>)}</ul>}
    </section>
  </div>;
}
