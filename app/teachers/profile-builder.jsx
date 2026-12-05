'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { teachers } from './examples';

const empty = { name: '', subject: '', level: '', languages: '', bio: '', lesson: '', schedule: '', rate: '' };
const fields = [
  ['name', 'Display name', 'How learners should address you'],
  ['subject', 'Subject or skill', 'Example: Class 7 Maths'],
  ['level', 'Who you teach', 'Example: Classes 6–8'],
  ['languages', 'Teaching languages', 'Example: Manipuri, English'],
  ['schedule', 'Availability (IST)', 'Example: Mondays and Wednesdays at 5 PM'],
  ['rate', 'Starting price per learner (₹)', 'Example: 200']
];

export default function ProfileBuilder({ showTeacherDemo }) {
  const [draft, setDraft] = useState(empty);
  const [message, setMessage] = useState('');
  const [ready, setReady] = useState(false);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('onlineoja-teacher-draft') || 'null');
      if (saved) setDraft(Object.fromEntries(Object.keys(empty).map(key => [key, typeof saved[key] === 'string' ? saved[key] : ''])));
    } catch { /* The draft form still works without browser storage. */ }
    setReady(true);
  }, []);

  function change(key, value) {
    setDraft(previous => ({ ...previous, [key]: value })); setMessage('');
  }

  function save(event) {
    event.preventDefault();
    try {
      localStorage.setItem('onlineoja-teacher-draft', JSON.stringify(draft));
      setMessage('Draft saved in this browser.');
    } catch {
      setMessage('This browser could not save the draft.');
    }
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
        <h2>Your profile draft</h2><p className="small-note">Your draft stays in this browser. Publishing requires a teacher account and approval.</p>
        <div className="metrics">{fields.map(([key, label, placeholder]) => <label key={key}>{label}
          <input type={key === 'rate' ? 'number' : 'text'} min={key === 'rate' ? 0 : undefined} maxLength={key === 'rate' ? undefined : 120} placeholder={placeholder} value={draft[key]} onChange={event => change(key, event.target.value)} />
        </label>)}</div>
        <label>Short biography<textarea maxLength={550} value={draft.bio} placeholder="Explain your teaching approach and the learners you work with." onChange={event => change('bio', event.target.value)} /></label>
        <label>What happens in the first lesson?<textarea maxLength={400} value={draft.lesson} placeholder="Describe an activity and what the learner will take away." onChange={event => change('lesson', event.target.value)} /></label>
        <button className="primary" disabled={!ready}>Save draft</button>
        {message && <p className="draft-feedback" role="status">{message}</p>}
      </form>
      <aside className="card draft-preview">
        <p className="eyebrow">Profile preview</p><h2>{draft.name || 'Your display name'}</h2>
        <p className="profile-title">{draft.subject || 'Your subject'}</p>
        {[draft.level, draft.languages, draft.schedule].filter(Boolean).map((value, index) => <p key={index}>{value}</p>)}
        {draft.rate && <p><strong>₹{draft.rate} / class</strong></p>}
        {draft.bio && <><h3>About me</h3><p className="remark">{draft.bio}</p></>}
        {draft.lesson && <><h3>First lesson</h3><p className="remark">{draft.lesson}</p></>}
        <button className="outline" onClick={showTeacherDemo}>Try the teacher report demo</button>
      </aside>
    </section>
  </>;
}
