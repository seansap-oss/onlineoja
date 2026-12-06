'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useSchoolSession } from '../../session';
import { supabaseKey, supabaseRequest, supabaseUrl } from '../../supabase-request';
import { baseContent, contentProject } from '../../site-content-context';
import { companyLink, guideFields, homeFields, kitFields, publicImage, teacherFields } from '../../site-content';
import { teachers } from '../../teachers/examples';
import Plans from '../../teaching-tools/plans';

const contentPath = '/rest/v1/site_public_content?id=eq.1&select=version,content';
const rpc = (name, token, body = {}) => supabaseRequest('/rest/v1/rpc/' + name, { method: 'POST', token, body });

export default function WebsiteEditor() {
  const { session, setSession } = useSchoolSession();
  const [email, setEmail] = useState('');
  const [notice, setNotice] = useState('');
  const [working, setWorking] = useState(false);
  useEffect(() => {
    const fragment = new URLSearchParams(window.location.hash.slice(1));
    const token = fragment.get('access_token');
    if (!contentProject || !token) return;
    window.history.replaceState(null, '', window.location.pathname);
    setWorking(true);
    supabaseRequest('/auth/v1/user', { token }).then(user => setSession({ user, access_token: token }))
      .catch(() => setNotice('That link has expired. Request a new sign-in link.'))
      .finally(() => setWorking(false));
  }, [setSession]);

  async function signIn(event) {
    event.preventDefault(); setWorking(true);
    try {
      const redirect = new URL('/staff/site-content', window.location.origin).href;
      await supabaseRequest('/auth/v1/otp?redirect_to=' + encodeURIComponent(redirect), {
        method: 'POST', body: { email: email.trim(), create_user: false }
      });
    } catch { /* A generic response does not reveal which accounts exist. */ }
    finally {
      setNotice('If your email has staff access, check your inbox for a sign-in link.');
      setWorking(false);
    }
  }

  return <main className="market-main premium-main">
    <h1>Website editor</h1>
    {!contentProject ? <p>The editor needs the designated OnlineOja project connection.</p> : session ?
      <Editor key={session.user.id} session={session} /> :
      <form className="card editor-login" onSubmit={signIn}>
        <h2>Sign in as staff</h2>
        <label>Invited staff email<input required type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} /></label>
        <button className="primary" disabled={working}>Email me a sign-in link</button>
        {notice && <p role="status">{notice}</p>}
      </form>}
  </main>;
}

function Editor({ session }) {
  const token = session.access_token;
  const [state, setState] = useState('loading');
  const [version, setVersion] = useState(null);
  const [values, setValues] = useState({});
  const [portraitProfiles, setPortraitProfiles] = useState(teachers);
  const [tab, setTab] = useState('Marketplace');
  const [teacherIndex, setTeacherIndex] = useState(0);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [changed, setChanged] = useState(false);

  async function load(signal) {
    const allowed = await rpc('can_edit_site_content', token);
    if (signal?.aborted) return;
    if (!allowed) { setState('denied'); return; }
    const [[row], published] = await Promise.all([
      supabaseRequest(contentPath, { token, signal }),
      supabaseRequest('/rest/v1/teacher_public_profiles?select=slug,profile&limit=100', { token, signal }).catch(() => [])
    ]);
    if (signal?.aborted) return;
    if (!row) throw new Error();
    setVersion(row.version); setValues(row.content); setChanged(false); setState('ready');
    setPortraitProfiles([...teachers, ...published.map(({ slug, profile }) => ({
      slug, name: profile.name, title: profile.subject, subject: profile.category,
      level: profile.level, summary: profile.bio, bio: profile.bio, lesson: profile.lesson, cadence: profile.schedule
    }))]);
  }
  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal).catch(() => { if (!controller.signal.aborted) setState('unavailable'); });
    return () => controller.abort();
  }, [token]);

  function change(key, value) {
    setValues(previous => ({ ...previous, [key]: value }));
    setChanged(true); setStatus('');
  }
  function reset(key) {
    setValues(previous => Object.fromEntries(Object.entries(previous).filter(([name]) => key !== name)));
    setChanged(true); setStatus('');
  }

  async function upload(key, file) {
    const types = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
    if (!types[file?.type] || file.size > 5 * 1024 * 1024) {
      setStatus('Choose a JPG, PNG or WebP up to 5 MB.'); return;
    }
    setBusy(true); setStatus('');
    try {
      const path = session.user.id + '/' + crypto.randomUUID() + '.' + types[file.type];
      const response = await fetch(new URL('/storage/v1/object/site-media/' + path, supabaseUrl), {
        method: 'POST', body: file, headers: { apikey: supabaseKey, Authorization: 'Bearer ' + token, 'Content-Type': file.type }
      });
      if (!response.ok) throw new Error();
      change(key, 'upload:' + path);
      setStatus('Image uploaded. Publish changes to display it on the website.');
    } catch { setStatus('The image could not be uploaded. Check staff access and try again.'); }
    finally { setBusy(false); }
  }

  async function publish(event) {
    event.preventDefault();
    if (busy || !changed) return;
    if (values.companyUrl?.trim() && !companyLink(values.companyUrl.trim())) {
      setStatus('Enter a valid HTTPS company website.'); return;
    }
    setBusy(true); setStatus('');
    try {
      const revision = await rpc('publish_site_content', token, { expected_version: version, values_to_save: values });
      setVersion(revision); setChanged(false);
      setStatus('Website updated. Published revision ' + revision + '.');
      window.dispatchEvent(new Event('onlineoja-content-updated'));
    } catch {
      setStatus('Could not publish. Your edits are still here. Check your connection or reload if another editor published first.');
    } finally { setBusy(false); }
  }

  if (state === 'loading') return <p role="status">Checking editor access…</p>;
  if (state === 'denied') return <p>This account is signed in. A project owner must grant website editor access.</p>;
  if (state === 'unavailable') return <p>Could not open the site editor. Check the database setup, then reload.</p>;
  const footer = Object.fromEntries(Object.entries(homeFields).filter(([key]) => /^(?:company|copyright)/.test(key)));
  const marketplace = Object.fromEntries(Object.entries(homeFields).filter(([key]) => !Object.hasOwn(footer, key)));
  const sections = { Marketplace: marketplace, 'Teaching Kits': kitFields, Guide: guideFields, Footer: footer, 'Teacher profiles': teacherFields(portraitProfiles[teacherIndex]) };

  return <>
    <div className="section-head"><p>Published revision {version}</p><Link href="/">Open public website ↗</Link></div>
    <div className="chips editor-tabs" aria-label="Website sections">{[...Object.keys(sections), 'Teacher plans'].map(name =>
      <button key={name} aria-pressed={tab === name} onClick={() => setTab(name)}>{name}</button>)}</div>
    {tab === 'Teacher plans' ? <Plans token={token} edit /> : <form onSubmit={publish} className="card editor-form">
      {tab === 'Teacher profiles' && <label>Profile<select value={teacherIndex} disabled={busy}
        onChange={event => setTeacherIndex(Number(event.target.value))}>{portraitProfiles.map((teacher, index) =>
          <option key={teacher.slug} value={index}>{teacher.name}{teachers.includes(teacher) ? ' (fictional)' : ''}</option>)}</select></label>}
      {tab === 'Footer' && <p>Enter the company name and its website to show the Created by credit in the footer.</p>}
      <div className="editor-grid">{Object.entries(sections[tab]).map(([key, field]) => {
        const val = values[key] ?? baseContent[key] ?? field.initial;
        return <div className="editor-field" key={key}>
          <label>{field.label}
            {field.kind === 'image' ? <input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy}
              onChange={event => { const file = event.target.files?.[0]; if (file) upload(key, file); event.target.value = ''; }} /> :
              field.kind === 'long' ? <textarea maxLength={4000} value={val} onChange={event => change(key, event.target.value)} /> :
              <input type={field.kind === 'url' ? 'url' : 'text'} maxLength={field.kind === 'url' ? 1500 : 180}
                value={val} onChange={event => change(key, event.target.value)} />}
          </label>
          {field.kind === 'image' && publicImage(val) && <img className="editor-image" src={publicImage(val)} alt={field.label} />}
          {Object.hasOwn(values, key) && <button type="button" className="quiet" disabled={busy} onClick={() => reset(key)}>Use default</button>}
        </div>;
      })}</div>
      <div className="editor-actions"><button className="primary" disabled={busy || !changed}>Publish changes</button>
        <button className="outline" type="button" disabled={busy} onClick={() => {
          if (changed && !window.confirm('Discard your unsaved edits and reload the published version?')) return;
          load().then(() => setStatus('Reloaded the published website content.')).catch(() => setStatus('Could not reload site content.'));
        }}>Reload published</button>
        {status && <p role="status">{status}</p>}
      </div>
    </form>}
  </>;
}
