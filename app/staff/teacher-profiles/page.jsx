'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useSchoolSession } from '../../session';
import { followupPilotEnabled, lessonPilotEnabled, supabaseRequest, teacherPilotEnabled, testCheckoutEnabled } from '../../supabase-request';

export default function TeacherReviews() {
  const { session } = useSchoolSession();
  const [queue, setQueue] = useState([]);
  const [allowed, setAllowed] = useState(null);
  const [feedback, setFeedback] = useState({});
  const [working, setWorking] = useState(null);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    if (!teacherPilotEnabled || !session) return;
    const controller = new AbortController();
    const opts = { token: session.access_token, signal: controller.signal };
    supabaseRequest('/rest/v1/teacher_profile_reviewers?select=user_id&limit=1', opts)
      .then(async reviewers => {
        if (!reviewers.length) { setAllowed(false); return; }
        const rows = await supabaseRequest('/rest/v1/teacher_profile_submissions?select=id,profile,submitted_at&status=eq.pending&order=submitted_at.asc&limit=30', opts);
        if (!controller.signal.aborted) { setQueue(rows); setAllowed(true); }
      }).catch(() => { if (!controller.signal.aborted) setNotice('Could not load the review queue. Check your session and try again.'); });
    return () => controller.abort();
  }, [session]);

  async function review(id, decision) {
    if (working || !session || !allowed) return;
    const note = feedback[id]?.trim() || '';
    if (decision === 'changes_requested' && !note) { setNotice('Write a private note to explain the requested changes.'); return; }
    setWorking(id);
    setNotice('');
    try {
      await supabaseRequest('/rest/v1/rpc/review_teacher_profile', {
        method: 'POST', token: session.access_token, body: { submission_id: id, decision, feedback: note }
      });
      setQueue(previous => previous.filter(item => item.id !== id));
      setNotice(decision === 'approved' ? 'Approved. The profile is now in the public directory.' : 'Changes requested. The note is visible to the teacher.');
    } catch {
      setNotice('Review could not be saved. Refresh the queue to check its current status.');
    } finally { setWorking(null); }
  }

  return <main className="market-main">
    <Link className="back-link" href="/account">← OnlineOja account</Link>
    <p className="eyebrow">Staff workspace</p><h1>Teacher profile review</h1>
    {!teacherPilotEnabled ? <p>The teacher review pilot is being set up.</p> : !session ? <Link href="/account">Sign in to view the review queue</Link> :
      allowed === false ? <p>This account has no teacher review access.</p> : allowed && <>
        {lessonPilotEnabled && <p><Link href="/staff/pilot">Schedule a free pilot class</Link></p>}
        {testCheckoutEnabled && <p><Link href="/staff/test-checkout">Review the test payment ledger</Link></p>}
        {followupPilotEnabled && <p><Link href="/staff/lesson-followup">Verify attendance and moderate reviews</Link></p>}
        <p>Check teaching details and remove any private contact or learner information before publishing.</p>
        {queue.length === 0 && <p>No pending teacher profiles.</p>}
        <div className="history">{queue.map(({ id, profile }) => <article key={id} className="card">
          <h2>{profile.name} · {profile.subject}</h2>
          <p>{profile.category} · {profile.level} · {profile.languages}</p>
          <p>{profile.schedule}{profile.rate !== '' && <> · Group ₹{profile.rate}</>}{profile.individual !== '' && <> · 1-to-1 ₹{profile.individual}</>}</p>
          <h3>Biography</h3><p className="remark">{profile.bio}</p>
          <h3>First lesson</h3><p className="remark">{profile.lesson}</p>
          <label>Private feedback<textarea maxLength={600} value={feedback[id] || ''} onChange={event => {
            const value = event.target.value;
            setFeedback(previous => ({ ...previous, [id]: value }));
          }} /></label>
          <div className="actions">
            <button className="primary" disabled={!!working} onClick={() => review(id, 'approved')}>Approve and publish</button>
            <button className="outline" disabled={!!working} onClick={() => review(id, 'changes_requested')}>Request changes</button>
          </div>
        </article>)}</div>
      </>}
    {notice && <p role="status">{notice}</p>}
  </main>;
}
