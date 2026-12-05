'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useSchoolSession } from '../session';
import { followupPilotEnabled, supabaseRequest } from '../supabase-request';

export default function GuardianReviews() {
  const { session } = useSchoolSession();
  const token = session?.access_token;
  const [classes, setClasses] = useState([]);
  const [editing, setEditing] = useState('');
  const [rating, setRating] = useState('5');
  const [comments, setComments] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!followupPilotEnabled || !token) return;
    const controller = new AbortController();
    supabaseRequest('/rest/v1/rpc/list_guardian_reviews', { method: 'POST', body: {}, token, signal: controller.signal })
      .then(rows => {
        if (!controller.signal.aborted) { setClasses(rows); if (!rows.length) setNotice('No verified classes are available to review yet.'); }
      }).catch(() => { if (!controller.signal.aborted) setNotice('Could not load your eligible classes.'); });
    return () => controller.abort();
  }, [token]);

  async function submit(event, lesson) {
    event.preventDefault();
    if (busy || !token) return;
    setBusy(true); setNotice('');
    try {
      await supabaseRequest('/rest/v1/rpc/submit_guardian_review', {
        method: 'POST', token, body: { class_id: lesson.session_id, learner: lesson.learner_id, stars: Number(rating), review_text: comments.trim() }
      });
      setClasses(previous => previous.map(item => item.session_id === lesson.session_id && item.learner_id === lesson.learner_id
        ? { ...item, review_status: 'pending' } : item));
      setComments(''); setEditing(''); setNotice('Review submitted for moderation.');
    } catch { setNotice('Could not submit your review. Check the length and remove links or contact details.'); }
    finally { setBusy(false); }
  }

  return <main className="market-main account-screen">
    <Link className="back-link" href="/account">← OnlineOja account</Link>
    <p className="eyebrow">Verified class feedback</p><h1>Review a class</h1>
    {!followupPilotEnabled ? <p>The verified-review pilot is being set up.</p> : !token ? <Link href="/account">Sign in as a guardian</Link> : <>
      <p>Leave feedback after verified attendance. Your rating and comments can appear publicly. Keep names and identifying details out of the comments.</p>
      {notice && <p role="status">{notice}</p>}
      <div className="history">{classes.map(lesson => {
        const key = lesson.session_id + lesson.learner_id;
        return <article className="card" key={key}>
          <h2>{lesson.class_title}</h2><p>{lesson.learner_name}</p>
          {lesson.review_status ? <p>{{ pending: 'Awaiting moderation', published: 'Published', withheld: 'Withheld by moderation' }[lesson.review_status]}</p> :
            editing === key ? <form onSubmit={event => submit(event, lesson)}>
              <label>Rating<select value={rating} onChange={event => setRating(event.target.value)}>{[5, 4, 3, 2, 1].map(stars => <option key={stars}>{stars}</option>)}</select></label>
              <label>Comments<textarea required minLength={10} maxLength={400} value={comments} onChange={event => setComments(event.target.value)} placeholder="What worked well, or what could improve? Please omit identifying details." /></label>
              <div className="actions"><button className="primary" disabled={busy}>Submit review</button><button type="button" onClick={() => setEditing('')} disabled={busy}>Cancel</button></div>
            </form> : <button className="outline" onClick={() => { setRating('5'); setComments(''); setEditing(key); }}>Write review</button>}
        </article>;
      })}</div>
    </>}
  </main>;
}
