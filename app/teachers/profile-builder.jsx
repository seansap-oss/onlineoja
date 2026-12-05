'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { teachers } from './examples';
import { supabaseRequest, teacherPilotEnabled } from '../supabase-request';
import { useSchoolSession } from '../session';

const empty = { name: '', subject: '', category: 'School', level: '', languages: '', bio: '', lesson: '', schedule: '', rate: '', individual: '' };
const categories = ['School', 'College', 'Exams', 'Arts', 'Technology', 'Languages', 'Other'];
const fields = [
  ['name', 'Display name', 'How learners should address you'],
  ['subject', 'Subject or skill', 'Example: Class 7 Maths'],
  ['level', 'Who you teach', 'Example: Classes 6–8'],
  ['languages', 'Teaching languages', 'Example: Manipuri, English'],
  ['schedule', 'Availability (IST)', 'Example: Mondays and Wednesdays at 5 PM'],
  ['rate', 'Group class per learner (₹)', 'Leave blank if unavailable'],
  ['individual', '1-to-1 class (₹)', 'Leave blank if unavailable']
];
const profileFields = value => Object.fromEntries(Object.entries(empty).map(([key, fallback]) =>
  [key, typeof value?.[key] === 'string' ? value[key] : fallback]
));

export default function ProfileBuilder({ showTeacherDemo }) {
  const { session } = useSchoolSession();
  const accountEnabled = teacherPilotEnabled && !!session;
  const [draft, setDraft] = useState(empty);
  const [message, setMessage] = useState('');
  const [ready, setReady] = useState(false);
  const [pending, setPending] = useState(false);
  const [review, setReview] = useState(null);
  const [remoteLoaded, setRemoteLoaded] = useState(false);
  useEffect(() => {
    if (accountEnabled) return;
    try {
      const saved = JSON.parse(localStorage.getItem('onlineoja-teacher-draft') || 'null');
      setDraft(profileFields(saved));
    } catch { /* The draft form still works without browser storage. */ }
    setReady(true);
  }, [accountEnabled]);

  useEffect(() => {
    setRemoteLoaded(false);
    setReview(null);
    if (!accountEnabled) return;
    const controller = new AbortController();
    const token = session.access_token;
    setReady(false);
    Promise.all([
      supabaseRequest('/rest/v1/teacher_profile_drafts?select=profile&limit=1', { token, signal: controller.signal }),
      supabaseRequest(`/rest/v1/teacher_profile_submissions?select=status,review_note,submitted_at&user_id=eq.${session.user.id}&order=submitted_at.desc&limit=1`,
        { token, signal: controller.signal })
    ]).then(([drafts, submissions]) => {
      if (controller.signal.aborted) return;
      setDraft(profileFields(drafts[0]?.profile));
      setReview(submissions[0] || null);
      setRemoteLoaded(true);
    }).catch(() => {
      if (!controller.signal.aborted) setMessage('Could not load your saved teacher profile. Reload and try again.');
    }).finally(() => { if (!controller.signal.aborted) setReady(true); });
    return () => controller.abort();
  }, [accountEnabled, session]);

  function change(key, value) {
    setDraft(previous => ({ ...previous, [key]: value })); setMessage('');
  }

  async function save(event) {
    event.preventDefault();
    const submitting = event.nativeEvent.submitter?.value === 'submit';
    try {
      if (accountEnabled) {
        if (!remoteLoaded || pending) return;
        const profile = Object.fromEntries(Object.entries(draft).map(([key, value]) => [key, value.trim()]));
        const validRate = /^(|0|[1-9][0-9]{0,4})$/;
        if (submitting && (Object.entries(profile).some(([key, value]) => !['rate', 'individual'].includes(key) && !value)
          || (!profile.rate && !profile.individual) || !validRate.test(profile.rate) || !validRate.test(profile.individual))) {
          setMessage('Complete the profile and enter a price for at least one lesson type. Use whole rupees up to ₹99,999.');
          return;
        }
        setPending(true);
        const token = session.access_token;
        await supabaseRequest('/rest/v1/teacher_profile_drafts?on_conflict=user_id', {
          method: 'POST', token, body: { user_id: session.user.id, profile }, prefer: 'resolution=merge-duplicates'
        });
        if (submitting) {
          await supabaseRequest('/rest/v1/teacher_profile_submissions', { method: 'POST', token, body: { profile } });
          setReview({ status: 'pending' });
        }
        setMessage(submitting ? 'Submitted for staff review.' : 'Private draft saved to your OnlineOja account.');
        return;
      }
      localStorage.setItem('onlineoja-teacher-draft', JSON.stringify(draft));
      setMessage('Draft saved in this browser.');
    } catch {
      setMessage(accountEnabled ? 'The profile could not be saved or submitted. Try again after checking your account.' : 'This browser could not save the draft.');
    } finally { setPending(false); }
  }
  return <>
    <section className="hero teaching-hero">
      <div><p className="eyebrow">Teach with OnlineOja</p><h1>Create your teacher profile.</h1>
        <p className="intro">Tell families who you teach, how your lessons work, and what a first class costs.</p>
        <a className="primary action-link" href="#teacher-draft">Start a draft</a>
      </div>
      <div className="teaching-examples"><h2>See how a profile comes together</h2>
        {teachers.map(teacher => <Link key={teacher.slug} href={`/teachers/${teacher.slug}`}><strong>{teacher.name}</strong><span>{teacher.title} →</span></Link>)}
        <small>AI-created examples. Profiles and portraits are fictional.</small>
      </div>
    </section>
    <section className="teacher-layout" id="teacher-draft">
      <form className="card teacher-form" onSubmit={save}>
        <h2>Your profile draft</h2>
        <p className="small-note">{accountEnabled ? 'Only approved submissions are published. Saving a new draft does not change an approved profile.' : 'Your draft stays in this browser. Publishing requires a teacher account and approval.'}</p>
        {teacherPilotEnabled && !session && <p><Link href="/account">Sign in to save to your OnlineOja account</Link></p>}
        {review && <p className="review-state"><strong>{{ pending: 'Awaiting review', approved: 'Last submission approved', changes_requested: 'Changes requested' }[review.status]}</strong>{review.review_note && <> · {review.review_note}</>}</p>}
        <div className="metrics">{fields.map(([key, label, placeholder]) => <label key={key}>{label}
          <input type={['rate', 'individual'].includes(key) ? 'number' : 'text'} min={['rate', 'individual'].includes(key) ? 0 : undefined} maxLength={120} placeholder={placeholder} value={draft[key]} onChange={event => change(key, event.target.value)} />
        </label>)}<label>Subject category<select value={draft.category} onChange={event => change('category', event.target.value)}>{categories.map(category => <option key={category}>{category}</option>)}</select></label></div>
        <label>Short biography<textarea maxLength={550} value={draft.bio} placeholder="Explain your teaching approach and the learners you work with." onChange={event => change('bio', event.target.value)} /></label>
        <label>What happens in the first lesson?<textarea maxLength={400} value={draft.lesson} placeholder="Describe an activity and what the learner will take away." onChange={event => change('lesson', event.target.value)} /></label>
        <div className="actions"><button className="primary" disabled={!ready || pending || (accountEnabled && !remoteLoaded)}>Save draft</button>
          {accountEnabled && <button className="outline" value="submit" disabled={!remoteLoaded || pending || review?.status === 'pending'}>Submit for review</button>}
        </div>
        {message && <p className="draft-feedback" role="status">{message}</p>}
      </form>
      <aside className="card draft-preview">
        <p className="eyebrow">Profile preview</p><h2>{draft.name || 'Your display name'}</h2>
        <p className="profile-title">{draft.subject || 'Your subject'}</p>
        {[draft.level, draft.languages, draft.schedule].filter(Boolean).map((value, index) => <p key={index}>{value}</p>)}
        {draft.rate && <p><strong>Group · ₹{draft.rate} / class</strong></p>}
        {draft.individual && <p><strong>1-to-1 · ₹{draft.individual} / class</strong></p>}
        {draft.bio && <><h3>About me</h3><p className="remark">{draft.bio}</p></>}
        {draft.lesson && <><h3>First lesson</h3><p className="remark">{draft.lesson}</p></>}
        <button className="outline" onClick={showTeacherDemo}>Try the teacher report demo</button>
      </aside>
    </section>
  </>;
}
