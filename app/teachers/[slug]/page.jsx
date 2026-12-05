import Link from 'next/link';
import { notFound } from 'next/navigation';
import { findTeacher, teachers } from '../examples';
import { publishedTeachers } from '../directory';
import { followupPilotEnabled, lessonPilotEnabled, supabaseRequest } from '../../supabase-request';

async function loadTeacher(slug) {
  if (!/^t-[a-f0-9]{32}$/.test(slug)) return findTeacher(slug);
  return (await publishedTeachers({ slug }))[0];
}

export function generateStaticParams() {
  return teachers.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }) {
  const teacher = await loadTeacher((await params).slug);
  return { title: teacher ? `${teacher.name} · ${teacher.published ? 'Teacher profile' : 'Sample teacher profile'} | OnlineOja` : 'Teacher profile | OnlineOja' };
}

export default async function TeacherProfile({ params }) {
  const teacher = await loadTeacher((await params).slug);
  if (!teacher) notFound();
  const reviews = teacher.published && followupPilotEnabled ? await supabaseRequest(
    `/rest/v1/teacher_verified_reviews?select=id,rating,comments&teacher_slug=eq.${teacher.slug}&order=published_at.desc&limit=12`
  ).catch(() => null) : [];
  return <>
    <header className="top"><Link className="brand" href="/"><span className="brand-mark" aria-hidden="true">O</span> OnlineOja</Link><Link className="outline action-link" href="/?view=teach">Build your profile</Link></header>
    <main className="market-main">
      <Link className="back-link" href="/">← Explore classes</Link>
      <div className="teacher-layout">
        <section className="teacher-profile card">
          {teacher.published ? <div className="teacher-placeholder" aria-hidden="true">{Array.from(teacher.name)[0]}</div> :
            <div className={`teacher-portrait portrait-${teacher.position}`} role="img" aria-label={`AI-generated sample portrait for ${teacher.name}`} />}
          <div className="profile-copy">
            {!teacher.published && <span className="sample-label">Fictional teacher example</span>}
            <h1>{teacher.name}</h1>
            <p className="profile-title">{teacher.title}</p>
            <div className="tags">{[teacher.level, ...teacher.languages].map(tag => <span key={tag}>{tag}</span>)}</div>
            <h2>About this teacher</h2><p>{teacher.bio}</p>
            <h2>What a lesson looks like</h2><p>{teacher.lesson}</p>
            <h2>Reviews</h2>
            {reviews === null ? <p>Reviews are temporarily unavailable.</p> : reviews.length ? <div className="history">
              {reviews.map(review => <article key={review.id} className="message">
                <p><strong>{review.rating}/5</strong> · Verified guardian</p><p className="remark">{review.comments}</p>
              </article>)}
            </div> : <p>{teacher.published ? 'No verified reviews yet.' : 'This example has no verified learner reviews.'}</p>}
          </div>
        </section>
        <aside className="card teacher-booking">
          <p className="eyebrow">{teacher.published ? 'Lesson options' : 'Example lesson options'}</p>
          <h2>{teacher.title}</h2><p>{teacher.summary}</p>
          <dl className="lesson-prices">
            {teacher.group !== null && <div><dt>Group lesson</dt><dd>₹{teacher.group} / class</dd></div>}
            {teacher.individual !== null && <div><dt>1-to-1 lesson</dt><dd>₹{teacher.individual} / class</dd></div>}
          </dl>
          <p>{teacher.cadence}</p>
          {teacher.published ? (
            lessonPilotEnabled ? <Link className="primary action-link" href={`/pilot?teacher=${teacher.slug}`}>Find a free pilot class</Link> :
              <p className="small-note">Online booking is not open yet.</p>
          ) : <>
            <p className="small-note">The portrait and profile were made for this preview. This teacher is unavailable for booking.</p>
            <Link className="primary action-link" href="/?view=teach">Use this as a profile example</Link>
          </>}
        </aside>
      </div>
    </main>
  </>;
}
