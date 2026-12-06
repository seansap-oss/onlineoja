'use client';

import Link from 'next/link';
import { useSessionTeacher } from './teacher-access';
import { useSiteContent } from '../site-content-context';
import { MarketIcon } from '../brand';
import { useSchoolSession } from '../session';
import Plans from './plans';
import TeacherSchedule from './schedule';
import { teacherSchedulingEnabled } from '../supabase-request';

export default function TeachingTools() {
  const content = useSiteContent();
  const access = useSessionTeacher();
  const { session } = useSchoolSession();

  return <main className="market-main premium-main">
    <h1>{content.teachingToolsTitle}</h1>
    {access === 'sign-in' ? <Link className="primary action-link" href="/account">Sign in as a teacher</Link> : access === 'loading' ?
      <p role="status">Checking your teacher account…</p> : access !== 'teacher' ?
      <p><Link href="/?view=teach">Submit a teacher profile</Link> to access your teaching workspace.</p> :
      <>{teacherSchedulingEnabled && <TeacherSchedule token={session.access_token} />}<div className="guide-grid teaching-grid">
        <section className="card"><div className="kit-visual kit-photo-2" aria-hidden="true" />
          <h2>{content.kitNav}</h2><Link className="primary action-link" href="/kits">Browse kits <MarketIcon name="arrow" size={18} /></Link></section>
        <section className="card"><h2>{content.pdfTitle}</h2><p>{content.pdfIntro}</p>
          <Link href="/guide#devices">Prepare your lesson materials</Link><br />
          <Link href="/materials">Upload a watermarked PDF</Link><br /><Link href="/live">Open live classroom</Link>
        </section>
        <section className="card"><h2>{content.reportTitle}</h2>
          <Link className="outline action-link" href="/progress">Write a learner update</Link>
        </section>
      </div><Plans token={session.access_token} /></>}
  </main>;
}
