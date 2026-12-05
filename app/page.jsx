'use client';

import { useEffect, useRef, useState } from 'react';

const courses = [
  { title: 'Class 7 Maths', tutor: 'Oza Rina', subject: 'School', price: 200, icon: '÷', detail: 'Fractions, algebra, and problem solving in small groups.' },
  { title: 'Manipuri Dance', tutor: 'Oza Meena', subject: 'Arts', price: 350, icon: '♪', detail: 'Learn foundational movements and practise with a teacher.' },
  { title: 'Python for Beginners', tutor: 'Oza Suresh', subject: 'Technology', price: 600, icon: '{ }', detail: 'Write and run your first programs with live guidance.' }
];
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
  const [selected, setSelected] = useState(null);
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

  function navigate(next) { setView(next); setNotice(''); setSelected(null); }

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

  const matches = courses.filter(course =>
    (category === 'All' || course.subject === category) &&
    `${course.title} ${course.tutor} ${course.subject}`.toLowerCase().includes(query.trim().toLowerCase())
  );

  return (
    <>
      <header className="top">
        <button className="brand" onClick={() => navigate('Explore')}><span aria-hidden="true">✦</span> OnlineOja</button>
        <nav aria-label="Main navigation">{views.map(value => <button key={value} aria-current={view === value ? 'page' : undefined} onClick={() => navigate(value)}>{value}</button>)}</nav>
        <button className="outline" onClick={() => setDemoDialog(true)}>Demo access</button>
      </header>
      <main>
        {view === 'Explore' && <>
          <section className="hero">
            <div><p className="eyebrow">Manipur first</p><h1>Find the right teacher.<br />Grow with every class.</h1>
              <p className="intro">Explore live tutoring, small group classes, and feedback from families who attended. Browsing and learner accounts are free.</p>
              <label className="search"><span aria-hidden="true">⌕</span><input placeholder="Try Class 7 Maths" value={query} onChange={event => setQuery(event.target.value)} aria-label="Search classes and teachers" /></label>
            </div>
            <div className="hero-art" aria-hidden="true"><div>✦</div><span>Learn together</span><strong>आ + ꯑ</strong></div>
          </section>
          <section aria-labelledby="browse-heading">
            <div className="section-head"><h2 id="browse-heading">Explore classes</h2><div className="chips">{['Group', '1-to-1'].map(value => <button key={value} aria-pressed={format === value} onClick={() => setFormat(value)}>{value}</button>)}</div></div>
            <div className="chips filters">{['All', 'School', 'Arts', 'Technology'].map(value => <button key={value} aria-pressed={category === value} onClick={() => setCategory(value)}>{value}</button>)}</div>
            <div className="cards">{matches.map(course => <article key={course.title} className="card">
              <span className="glyph" aria-hidden="true">{course.icon}</span><p className="eyebrow">{course.subject}</p>
              <h3>{course.title}</h3><p>{course.tutor} · {format}</p>
              <button className="outline" onClick={() => setSelected(course)}>View class · ₹{format === 'Group' ? course.price : course.price * 2}</button>
            </article>)}</div>
            {!matches.length && <p>No classes match these filters.</p>}
            <small>Sample listings for this preview.</small>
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
        {view === 'Teach with us' && <section className="hero"><div><p className="eyebrow">Teach with OnlineOja</p><h1>Teach from your phone.</h1><p className="intro">Set your own lesson price, teach groups of up to 10, and keep parents involved with progress reports.</p><p>Students pay for lessons. OnlineOja takes its agreed commission from the teacher’s lesson proceeds.</p><button className="primary" onClick={() => { setRole('Teacher'); navigate('Learner profile'); }}>Try the teacher dashboard</button></div></section>}
      </main>
      <footer><strong>OnlineOja</strong><span>Manipur first · Interactive preview</span></footer>
      {selected && <div className="backdrop"><section className="dialog" role="dialog" aria-modal="true" aria-label={selected.title}><h2>{selected.title}</h2><p>{selected.detail}</p><p>{selected.tutor} · {format} · ₹{format === 'Group' ? selected.price : selected.price * 2} per lesson</p><p>Bookings and live payments will be available after provider setup.</p><button className="primary" onClick={() => setSelected(null)}>Close</button></section></div>}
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
