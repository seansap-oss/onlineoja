'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useSchoolSession } from '../session';
import { followupPilotEnabled, supabaseRequest } from '../supabase-request';

const formatDate = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });

export default function LessonMaterials() {
  const { session } = useSchoolSession();
  const token = session?.access_token;
  const [classes, setClasses] = useState([]);
  const [busy, setBusy] = useState(null);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    if (!followupPilotEnabled || !token) return;
    const controller = new AbortController();
    supabaseRequest('/rest/v1/rpc/list_lesson_pdf_classes', { method: 'POST', body: {}, token, signal: controller.signal })
      .then(rows => {
        if (!controller.signal.aborted) { setClasses(rows); if (!rows.length) setNotice('No lesson materials for this account yet.'); }
      }).catch(() => { if (!controller.signal.aborted) setNotice('Could not load your lesson materials.'); });
    return () => controller.abort();
  }, [token]);

  async function upload(event, item) {
    event.preventDefault();
    if (busy || !token) return;
    const form = new FormData(event.currentTarget);
    form.append('classId', item.id);
    setBusy(item.id); setNotice('');
    try {
      const result = await fetch('/api/lesson-followup/pdf', {
        method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form
      });
      const data = await result.json();
      if (!result.ok) { setNotice(data.error); return; }
      setClasses(previous => previous.map(row => row.id === item.id ? { ...row, has_pdf: true } : row));
      setNotice('Lesson PDF published. Eligible families can download a watermarked copy after class.');
    } catch { setNotice('Could not upload the lesson PDF.'); }
    finally { setBusy(null); }
  }

  async function download(item) {
    if (busy || !token) return;
    setBusy(item.id); setNotice('');
    try {
      const result = await fetch(`/api/lesson-followup/pdf?classId=${item.id}`, { headers: { Authorization: `Bearer ${token}` } });
      if (!result.ok) { setNotice((await result.json()).error); return; }
      const localUrl = URL.createObjectURL(await result.blob());
      const link = document.createElement('a');
      link.href = localUrl; link.download = 'OnlineOja-lesson.pdf'; link.click();
      setTimeout(() => URL.revokeObjectURL(localUrl), 1000);
    } catch { setNotice('Could not download the lesson PDF.'); }
    finally { setBusy(null); }
  }

  return <main className="market-main">
    <Link className="back-link" href="/account">← OnlineOja account</Link>
    <p className="eyebrow">After class</p><h1>Lesson PDFs</h1>
    {!followupPilotEnabled ? <p>The lesson materials pilot is being set up.</p> : !token ? <Link href="/account">Sign in to see your lesson PDFs</Link> : <>
      {notice && <p role="status">{notice}</p>}
      <div className="cards">{classes.map(item => <article key={item.id} className="card">
        <h2>{item.title}</h2><p>{formatDate.format(new Date(item.starts_at))} IST</p>
        {item.has_pdf && (item.can_upload || Date.parse(item.ends_at) <= Date.now()) ?
          <button className="outline" disabled={!!busy} onClick={() => download(item)}>Download watermarked PDF</button> :
          <p>{item.has_pdf ? 'Download opens after class.' : 'No PDF has been published for this class.'}</p>}
        {item.can_upload && <form className="history" onSubmit={event => upload(event, item)}>
          <label>Lesson PDF (up to 3 MB)<input type="file" name="file" accept="application/pdf" required /></label>
          <button className="primary" disabled={!!busy}>{item.has_pdf ? 'Replace lesson PDF' : 'Publish lesson PDF'}</button>
        </form>}
      </article>)}</div>
    </>}
  </main>;
}
