'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { teachers } from './teachers/examples';
import ProfileBuilder from './teachers/profile-builder';
import { publishedTeachers } from './teachers/directory';
import { teacherPilotEnabled } from './supabase-request';
const metrics = ['Punctuality', 'Homework', 'Class participation', 'Understanding', 'Progress'];
const grades = ['Not assessed', 'Needs support', 'Developing', 'On track', 'Strong'];
const views = ['Explore', 'Learner profile', 'Classroom', 'Teach with us'];
const demoRoles = ['Student', 'Parent', 'Teacher'];
const initialReport = Object.fromEntries(metrics.map(key => [key, grades[0]]));
const time = value => new Date(value).toLocaleString('en-IN');

export default function Home() {
  const [view, setView] = useState('Explore');
  const [role, setRole] = useState('Parent');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All');
  const [format, setFormat] = useState('Group');
  const [language, setLanguage] = useState('All languages');
  const [published, setPublished] = useState([]);
  const [directoryFailed, setDirectoryFailed] = useState(false);
  const [reports, setReports] = useState([]);
  const [assessment, setAssessment] = useState(initialReport);
  const [remark, setRemark] = useState('');
  const [audio, setAudio] = useState('');
  const [recording, setRecording] = useState(false);
  const [notice, setNotice] = useState('');
  const [ready, setReady] = useState(false);
  const [demoDialog, setDemoDialog] = useState(false);
  const recorder = useRef(null);
  const thread = useRef(null);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('view') === 'teach') setView('Teach with us');
    try { setReports(JSON.parse(localStorage.getItem('onlineoja-demo-reports') || '[]')); }
    catch { setReports([]); }
    setReady(true);
    function sync(event) {
      if (event.key === 'onlineoja-demo-reports') {
        try { setReports(JSON.parse(event.newValue || '[]')); } catch { /* Keep current state. */ }
      }
    }
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  useEffect(() => {
    if (view !== 'Explore' || !teacherPilotEnabled) return;
    const controller = new AbortController();
    publishedTeachers({ signal: controller.signal }).then(rows => {
      if (!controller.signal.aborted) { setPublished(rows); setDirectoryFailed(false); }
    }).catch(() => { if (!controller.signal.aborted) setDirectoryFailed(true); });
    return () => controller.abort();
  }, [view]);

  function save(next) {
    try {
      localStorage.setItem('onlineoja-demo-reports', JSON.stringify(next));
      setReports(next);
      return true;
    } catch {
      setNotice('This browser could not save the update. Try a shorter recording.');
      return false;
    }
  }

  function navigate(next) {
    stopRecording();
    setView(next);
    setNotice('');
    if (window.location.search) window.history.replaceState(null, '', window.location.pathname);
    window.scrollTo({ top: 0 });
  }

  async function startRecording() {
    if (recording) return;
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const captured = [];
      const active = new MediaRecorder(stream);
      recorder.current = active;
      active.ondataavailable = event => captured.push(event.data);
      active.onstop = () => {
        clearTimeout(active.limit);
        stream.getTracks().forEach(track => track.stop());
        setRecording(false);
        const reader = new FileReader();
        reader.onload = () => setAudio(String(reader.result));
        reader.readAsDataURL(new Blob(captured, { type: active.mimeType }));
      };
      active.start();
      setRecording(true);
      active.limit = setTimeout(() => { if (active.state === 'recording') active.stop(); }, 30000);
    } catch {
      stream?.getTracks().forEach(track => track.stop());
      setNotice('Microphone unavailable. Check browser permissions or write a note.');
    }
  }

  function stopRecording() {
    if (recorder.current?.state === 'recording') recorder.current.stop();
  }

  function publish(event) {
    event.preventDefault();
    if (role !== 'Teacher' || recording) return;
    if (!remark.trim() && !audio && Object.values(assessment).every(value => value === grades[0])) {
      setNotice('Add one assessment, written remark, or voice note.'); return;
    }
    const entry = { id: crypto.randomUUID(), sentAt: Date.now(), remark: remark.trim(), audio, assessment, receipts: {} };
    if (save([entry, ...reports])) {
      setRemark(''); setAudio(''); setAssessment(initialReport);
      setNotice('Report sent to the guardian inbox.'); thread.current?.scrollIntoView({ block: 'nearest' });
    }
  }

  function receipt(id, type) {
    if (role !== 'Parent') return;
    const entry = reports.find(report => report.id === id);
    if (!entry || entry.receipts[type]) return;
    const now = Date.now();
    const receipts = { delivered: entry.receipts.delivered || now, read: entry.receipts.read || now, ...entry.receipts };
    if (type === 'acknowledged') receipts.acknowledged = now;
    save(reports.map(report => report.id === id ? { ...report, receipts } : report));
  }

  function receive() {
    if (role !== 'Parent' || !reports.some(report => !report.receipts.delivered)) return;
    const now = Date.now();
    save(reports.map(report => ({ ...report, receipts: { delivered: now, ...report.receipts } })));
  }

  const catalogue = published.length ? published : teachers;
  const subjectFilters = [...new Set(catalogue.map(teacher => teacher.subject))];
  const languageFilters = [...new Set(catalogue.flatMap(teacher => teacher.languages))].sort();
  const matches = catalogue.filter(teacher =>
    (category === 'All' || teacher.subject === category) &&
    (language === 'All languages' || teacher.languages.includes(language)) &&
    (format === 'Group' ? teacher.group !== null : teacher.individual !== null) &&
    `${teacher.title} ${teacher.name} ${teacher.subject} ${teacher.languages.join(' ')}`.toLowerCase().includes(query.trim().toLowerCase())
  );

  return (
    <>
      <header className="top">
        <button className="brand" onClick={() => navigate('Explore')}><span className="brand-mark" aria-hidden="true">O</span> OnlineOja</button>
        <nav aria-label="Main navigation">{views.map(value => <button key={value} aria-current={view === value ? 'page' : undefined} onClick={() => navigate(value)}>{value}</button>)}</nav>
        <button className="outline" onClick={() => setDemoDialog(true)}>Demo access</button>
      </header>
      <main className={view === 'Explore' || view === 'Teach with us' ? 'market-main' : undefined}>
        {view === 'Explore' && <>
          <section className="market-hero">
            <div className="market-hero-copy"><p className="market-kicker">Manipur first</p><h1>Find the right teacher.<br />Grow with every class.</h1>
              <p className="intro">Explore live 1-to-1 lessons and small group classes in the language you learn best.</p>
              <form className="market-search" onSubmit={event => { event.preventDefault(); document.getElementById('browse-heading')?.focus(); }}>
                <label className="search"><span aria-hidden="true">⌕</span><input placeholder="Try Class 7 Maths" value={query} onChange={event => setQuery(event.target.value)} aria-label="Search classes and teachers" /></label>
                <button className="primary">Find a class</button>
              </form>
            </div>
            <div className="market-photo" aria-hidden="true" />
          </section>
          <section className="market-browse" aria-labelledby="browse-heading">
            <div className="section-head"><div><h2 id="browse-heading" tabIndex={-1}>Explore classes</h2>
              {!published.length && <p className="small-note">Fictional teachers and example prices for the preview.</p>}
              {directoryFailed && <p className="small-note" role="status">The live teacher directory is temporarily unavailable.</p>}
            </div>
              <div className="format-switch" aria-label="Lesson format">{['Group', '1-to-1'].map(value => <button key={value} aria-pressed={format === value} onClick={() => setFormat(value)}>{value}</button>)}</div>
            </div>
            <div className="browse-filters">
              <div className="chips" aria-label="Subject filters">{['All', ...subjectFilters].map(value => <button key={value} aria-pressed={category === value} onClick={() => setCategory(value)}>{value === 'All' ? 'All subjects' : value}</button>)}</div>
              <label className="language-filter"><span>Language</span><select value={language} onChange={event => setLanguage(event.target.value)}>{['All languages', ...languageFilters].map(value => <option key={value}>{value}</option>)}</select></label>
            </div>
            <div className="cards teacher-cards">{matches.map(teacher => <article key={teacher.slug} className="teacher-card">
              {teacher.published ? <div className="teacher-placeholder" aria-hidden="true">{Array.from(teacher.name)[0]}</div> :
                <div className={`teacher-portrait portrait-${teacher.position}`} role="img" aria-label={`AI-generated sample portrait for ${teacher.name}`} />}
              <div className="teacher-card-copy">
                <div className="teacher-card-meta">{!teacher.published && <span className="sample-label">Sample profile</span>}<span>{teacher.level}</span></div>
                <h3>{teacher.title}</h3><p className="tutor-name">{teacher.name} · {teacher.languages.join(', ')}</p>
                <p>{teacher.summary}</p>
                <div className="card-foot"><span><strong>₹{format === 'Group' ? teacher.group : teacher.individual}</strong> / class</span>
                  <Link className="outline action-link" href={`/teachers/${teacher.slug}`} aria-label={`View profile for ${teacher.name}`}>View profile</Link></div>
              </div>
            </article>)}</div>
            {!matches.length && <div className="card"><p>No classes match these filters.</p><button className="outline" onClick={() => { setQuery(''); setCategory('All'); setLanguage('All languages'); }}>Clear filters</button></div>}
          </section>
        </>}
        {view === 'Learner profile' && <>
          <div className="section-head"><div><p className="eyebrow">School learner · Sample profile</p><h1>Ningol’s progress</h1></div><button className="outline" onClick={() => setDemoDialog(true)}>Viewing as {role}</button></div>
          <div className="profile-grid">
            <aside className="card"><h3>Class 7 Maths</h3><p>Oza Rina · Mon, Wed, Fri</p><p>One shared learner record with separate student, guardian, and assigned teacher views.</p><p><a href="/progress">Sign in to a private learner profile</a></p><button className="outline" onClick={() => navigate('Classroom')}>Open classroom preview</button></aside>
            <section className="card" aria-labelledby="report-heading">
              <h2 id="report-heading">Progress reports</h2>
              {role === 'Teacher' && <form onSubmit={publish} className="report-form">
                <p>Send an optional weekly report or an update whenever the family needs one.</p>
                <div className="metrics">{metrics.map(key => <label key={key}>{key}<select value={assessment[key]} onChange={event => setAssessment({ ...assessment, [key]: event.target.value })}>{grades.map(grade => <option key={grade}>{grade}</option>)}</select></label>)}</div>
                <label>What went well and what to practise<textarea value={remark} onChange={event => setRemark(event.target.value)} maxLength={1600} placeholder="Ningol explains fractions clearly. Next, practise adding fractions with different denominators." /></label>
                <div className="actions">
                  <button type="button" className="outline" onClick={recording ? stopRecording : startRecording}>{recording ? '■ Stop recording' : '● Record voice note'}</button>
                  <button disabled={!ready || recording} className="primary">Send report</button>
                </div>
                {audio && <div className="actions"><audio controls src={audio} /><button type="button" className="outline" onClick={() => setAudio('')}>Remove recording</button></div>}
                <small>Voice notes are capped at 30 seconds in this preview.</small>
              </form>}
              {role === 'Parent' && reports.some(report => !report.receipts.delivered) && <button className="primary" onClick={receive}>Receive latest updates</button>}
              {notice && <p role="status">{notice}</p>}
              {role === 'Student' ? <p>Families receive the teacher’s private progress updates in their guardian view.</p> :
                <div ref={thread} className="history">{reports.length === 0 && <p>No reports yet. Use the Teacher demo view to send one.</p>}
                  {reports.map(report => <article key={report.id} className="message">
                    <p className="eyebrow">Oza Rina · {time(report.sentAt)}</p>
                    {(role === 'Teacher' || report.receipts.read) && <>
                      <ul>{Object.entries(report.assessment).filter(([, grade]) => grade !== grades[0]).map(([key, grade]) => <li key={key}>{key} · {grade}</li>)}</ul>
                      {report.remark && <p className="remark">{report.remark}</p>}
                      {report.audio && <audio controls src={report.audio} />}
                    </>}
                    {role === 'Parent' && !report.receipts.read && <button className="outline" onClick={() => receipt(report.id, 'read')}>Read report</button>}
                    {role === 'Parent' && report.receipts.read && !report.receipts.acknowledged && <button className="primary" onClick={() => receipt(report.id, 'acknowledged')}>Acknowledge</button>}
                    <div className="statuses">
                      {['delivered', 'read', 'acknowledged'].filter(key => report.receipts[key]).map(key => <span key={key}>{key} · {time(report.receipts[key])}</span>)}
                      {!report.receipts.delivered && <span>Sent</span>}
                    </div>
                  </article>)}
                </div>}
            </section>
          </div>
        </>}
        {view === 'Classroom' && <Classroom role={role} />}
        {view === 'Teach with us' && <ProfileBuilder showTeacherDemo={() => { setRole('Teacher'); navigate('Learner profile'); }} />}
      </main>
      <footer><strong>OnlineOja</strong><span>Manipur first · Interactive preview</span></footer>
      {demoDialog && <div className="backdrop"><section className="dialog" role="dialog" aria-modal="true" aria-label="Choose demo access"><h2>Choose a demo view</h2><p>These roles share sample data in this browser. Use fictional information only.</p><div className="actions">{demoRoles.map(value => <button key={value} className={role === value ? 'primary' : 'outline'} onClick={() => { stopRecording(); setRole(value); setDemoDialog(false); navigate('Learner profile'); }}>{value}</button>)}</div><button className="quiet" onClick={() => setDemoDialog(false)}>Close</button></section></div>}
    </>
  );
}

function Classroom({ role }) {
  const [hands, setHands] = useState([]);
  const [mic, setMic] = useState('');
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [muted, setMuted] = useState(true);
  const room = useRef(null);
  function send(event) {
    event.preventDefault();
    if (!text.trim()) return;
    setMessages([...messages, { name: role, text: text.trim() }]); setText('');
  }
  return <>
    <p className="eyebrow">Classroom preview</p><h1>Class 7 Maths</h1>
    <p><a href="/live">Sign in to the 100ms classroom</a></p>
    <div className="profile-grid classroom">
      <section className="card room" ref={room}>
        <div className="stage"><span aria-hidden="true">✦</span><strong>Oza Rina</strong><small>Sample room · No live media</small></div>
        <div className="actions">
          <button className="outline" onClick={() => setMuted(!muted)}>{muted ? 'Unmute preview' : 'Mute preview'}</button>
          <button className="outline" onClick={() => setHands(hands.includes(role) ? hands.filter(name => name !== role) : [...hands, role])}>{hands.includes(role) ? 'Lower hand' : 'Raise hand'}</button>
          <button className="outline" onClick={() => setMessages([...messages, { name: role, text: '👏' }])}>👏 React</button>
          {role === 'Teacher' && <button className="outline" onClick={() => setHands([...hands.filter(name => name !== 'Sample learner'), 'Sample learner'])} disabled={hands.includes('Sample learner')}>Add sample hand raise</button>}
        </div>
        <h3>Hand raise queue</h3>
        {hands.length === 0 && <p>No hands raised.</p>}
        <ol>{hands.map(name => <li key={name}>{name} {role === 'Teacher' && <button className="outline" onClick={() => { setMic(name); setHands(hands.filter(hand => hand !== name)); }}>Give mic</button>}</li>)}</ol>
        {mic && <p aria-live="polite">Mic granted to {mic}. {role === 'Teacher' && <button className="outline" onClick={() => setMic('')}>Return to listening</button>}</p>}
      </section>
      <section className="card"><h2>Class chat</h2><div className="history" aria-live="polite">{messages.map((message, index) => <p key={index}><strong>{message.name}</strong> · {message.text}</p>)}</div>
        <form onSubmit={send}><label>Message<input maxLength={600} value={text} onChange={event => setText(event.target.value)} /></label><button className="primary">Send</button></form>
        <h3>Class files</h3><label>Preview a local PDF<input type="file" accept="application/pdf" onChange={event => {
          const file = event.target.files?.[0];
          if (file?.type === 'application/pdf') setMessages(previous => [...previous, { name: role, text: `Selected PDF: ${file.name} (local preview only)` }]);
        }} /></label>
      </section>
    </div>
  </>;
}
