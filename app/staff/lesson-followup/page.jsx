'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useSchoolSession } from '../../session';
import { followupPilotEnabled, replayPilotEnabled, supabaseRequest } from '../../supabase-request';

const formatDate = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });

export default function StaffLessonFollowup() {
  const { session } = useSchoolSession();
  const token = session?.access_token;
  const [allowed, setAllowed] = useState(false);
  const [classes, setClasses] = useState([]);
  const [queue, setQueue] = useState([]);
  const [selected, setSelected] = useState('');
  const [providerId, setProviderId] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');

  useEffect(() => {
    if (!followupPilotEnabled || !token) return;
    const controller = new AbortController();
    const opts = { token, signal: controller.signal };
    supabaseRequest('/rest/v1/teacher_profile_reviewers?select=user_id&limit=1', opts)
      .then(async reviewers => {
        if (controller.signal.aborted) return;
        if (!reviewers.length) { setStatus('This account has no staff access.'); return; }
        const action = { ...opts, method: 'POST', body: {} };
        const [scheduled, pending] = await Promise.all([
          supabaseRequest('/rest/v1/rpc/list_staff_pilot_classes', action),
          supabaseRequest('/rest/v1/rpc/list_pending_guardian_reviews', action)
        ]);
        if (controller.signal.aborted) return;
        const completed = scheduled.filter(item => !item.cancelled_at && Date.parse(item.starts_at) + 3600000 <= Date.now());
        setClasses(completed); setSelected(completed[0]?.id || ''); setQueue(pending); setAllowed(true);
      }).catch(() => { if (!controller.signal.aborted) setStatus('Could not load staff lesson follow-up.'); });
    return () => controller.abort();
  }, [token]);

  async function importAttendance(event) {
    event.preventDefault();
    if (busy || !allowed) return;
    setBusy(true); setStatus('');
    try {
      const response = await fetch('/api/lesson-followup/attendance', {
        method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ classId: selected, providerId: providerId.trim().toLowerCase() })
      });
      const result = await response.json();
      setStatus(response.ok ? `Attendance verified for ${result.verifiedLearners} booked learners in this class.` : result.error);
      if (response.ok) setProviderId('');
    } catch { setStatus('Could not verify attendance. Try again.'); }
    finally { setBusy(false); }
  }

  async function moderate(id, publish) {
    if (busy || !allowed) return;
    setBusy(true); setStatus('');
    try {
      await supabaseRequest('/rest/v1/rpc/moderate_guardian_review', {
        method: 'POST', token, body: { review_id: id, publish }
      });
      setQueue(previous => previous.filter(item => item.id !== id));
      setStatus(publish ? 'Verified review published.' : 'Review withheld.');
    } catch { setStatus('Could not moderate this review. Refresh the page to check the queue.'); }
    finally { setBusy(false); }
  }

  return <main className="market-main">
    <Link className="back-link" href="/staff/teacher-profiles">← Staff workspace</Link>
    <p className="eyebrow">Staff workspace</p><h1>Lesson follow-up</h1>
    {!followupPilotEnabled ? <p>Attendance and review moderation are being set up.</p> :
      !token ? <Link href="/account">Sign in as staff</Link> : <>
        {status && <p role="status">{status}</p>}
        {allowed && replayPilotEnabled && <Link className="outline action-link" href="/staff/replays">Manage lesson replays</Link>}
        {allowed && <div className="teacher-layout">
          <form className="card" onSubmit={importAttendance}>
            <h2>Verify attendance</h2>
            <p>Use the completed session ID from the 100ms dashboard. This checks the assigned room and the teacher’s presence before recording learner attendance.</p>
            <label>Completed pilot class<select required value={selected} onChange={event => setSelected(event.target.value)}>
              {!classes.length && <option value="">No completed classes</option>}
              {classes.map(item => <option key={item.id} value={item.id}>{item.title} · {formatDate.format(new Date(item.starts_at))} IST</option>)}
            </select></label>
            <label>100ms session ID<input required pattern="[a-fA-F0-9]{24}" value={providerId} onChange={event => setProviderId(event.target.value)} /></label>
            <button className="primary" disabled={busy || !selected}>Verify with 100ms</button>
          </form>
          <section className="card">
            <h2>Review moderation</h2>
            <p>Check that comments describe the lesson and omit identifying details. Publish fair criticism as well as praise.</p>
            {!queue.length && <p>No pending reviews.</p>}
            {queue.map(item => <article className="message history" key={item.id}>
              <strong>{item.teacher_name} · {item.class_title} · {item.rating}/5</strong>
              <p className="remark">{item.comments}</p>
              <div className="actions">
                <button className="primary" disabled={busy} onClick={() => moderate(item.id, true)}>Publish verified review</button>
                <button className="outline" disabled={busy} onClick={() => moderate(item.id, false)}>Withhold review</button>
              </div>
            </article>)}
          </section>
        </div>}
      </>}
  </main>;
}
