'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useSchoolSession } from '../session';
import { followupPilotEnabled, lessonPilotEnabled, replayPilotEnabled, requestPilotEnabled, supabaseRequest, teacherPilotEnabled } from '../supabase-request';

export default function Account() {
  const { session, setSession } = useSchoolSession();
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const fragment = new URLSearchParams(window.location.hash.slice(1));
    const accessToken = fragment.get('access_token');
    if (!accessToken && !fragment.has('error')) return;
    window.history.replaceState(null, '', window.location.pathname);
    if (!accessToken || !teacherPilotEnabled) {
      setStatus('This sign-in link is unavailable. Request another link from OnlineOja.');
      return;
    }
    setBusy(true);
    supabaseRequest('/auth/v1/user', { token: accessToken })
      .then(user => { setSession({ user, access_token: accessToken }); setStatus(''); })
      .catch(error => setStatus(error.message))
      .finally(() => setBusy(false));
    // The fragment is consumed once. The root provider holds the verified session.
  }, [setSession]);

  async function signIn(event) {
    event.preventDefault();
    if (!teacherPilotEnabled || busy) return;
    setBusy(true);
    setStatus('');
    try {
      const redirect = new URL('/account', window.location.origin).href;
      await supabaseRequest(`/auth/v1/otp?redirect_to=${encodeURIComponent(redirect)}`, {
        method: 'POST', body: { email: email.trim(), create_user: false }
      });
      setStatus('If this email has an invitation, check your inbox for a sign-in link.');
    } catch {
      setStatus('If this email has an invitation, check your inbox for a sign-in link. You can request a new link after a short wait.');
    } finally { setBusy(false); }
  }

  return <main className="market-main account-screen">
    <Link className="back-link" href="/">← OnlineOja</Link>
    <div className="card">
      <p className="eyebrow">OnlineOja account</p><h1>{session ? 'Your account' : 'Sign in to OnlineOja'}</h1>
      {session ? <>
        <p>Signed in as {session.user.email || session.user.phone || 'your OnlineOja account'}.</p>
        <div className="actions">
          <Link className="primary action-link" href="/?view=teach">Teacher profile</Link>
          <Link className="outline action-link" href="/progress">Learner reports</Link>
          <Link className="outline action-link" href="/staff/teacher-profiles">Staff review</Link>
          {lessonPilotEnabled && <Link className="outline action-link" href="/pilot">Pilot classes</Link>}
          {requestPilotEnabled && <Link className="outline action-link" href="/requests">Learning requests</Link>}
          {followupPilotEnabled && <><Link className="outline action-link" href="/materials">Lesson PDFs</Link>
            <Link className="outline action-link" href="/reviews">Review a completed class</Link></>}
          {replayPilotEnabled && <Link className="outline action-link" href="/replays">Lesson replays and recording permission</Link>}
          <button className="outline" onClick={() => { setSession(null); setStatus('Signed out on this device.'); }}>Sign out</button>
        </div>
      </> : teacherPilotEnabled ? <form onSubmit={signIn}>
        <p>Use the email address invited by OnlineOja.</p>
        <label>Email address<input required type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} /></label>
        <button className="primary" disabled={busy}>Send sign-in link</button>
      </form> : <p>Invitation sign-in is being set up. <Link href="/?view=teach">Open the teacher profile preview.</Link></p>}
      {status && <p className="draft-feedback" role="status">{status}</p>}
    </div>
  </main>;
}
