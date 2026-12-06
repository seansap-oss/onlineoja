'use client';

import Link from 'next/link';
import { MarketIcon } from '../brand';
import { useSiteContent } from '../site-content-context';
import { displayTeacher, publicImage } from '../site-content';
import { lessonPilotEnabled } from '../supabase-request';
import LessonRequest from './lesson-request';

const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const ist = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short',
  hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });

export default function ProfileView({ source, reviews, slots }) {
  const teacher = displayTeacher(source, useSiteContent());
  const photograph = publicImage(teacher.photo);
  return <main className="market-main premium-main premium-profile">
      <Link className="back-link" href="/">← Explore teachers</Link>
      <div className="profile-banner">
        <div className="profile-portrait">
          {photograph ? <img className="custom-teacher-photo" src={photograph} alt={teacher.name} /> : teacher.published ? <div className="teacher-placeholder" aria-hidden="true">{Array.from(teacher.name)[0]}</div> :
            <div className={`teacher-portrait portrait-${teacher.position}`} role="img" aria-label={`Illustrative portrait for ${teacher.name}`} />}
        </div>
        <div>
          {!teacher.published && <span className="portrait-label">Fictional teacher example</span>}
          <p className="profile-category">{teacher.subject}</p>
          <h1>{teacher.name}</h1><p className="profile-title">{teacher.title}</p>
          <div className="tags">{[teacher.level, ...teacher.languages].map(tag => <span key={tag}>{tag}</span>)}</div>
        </div>
      </div>
      <nav className="profile-links" aria-label="On this profile">
        <a href="#about-teacher">About</a><a href="#availability">Availability</a><a href="#teacher-reviews">Reviews</a>
      </nav>
      <div className="profile-columns">
        <div className="profile-sections">
          <section className="card" id="about-teacher">
            <h2>About {teacher.name}</h2><p>{teacher.bio}</p>
            <h3>What you’ll learn</h3><p>{teacher.lesson}</p>
          </section>
          <section className="card" id="availability">
            <div className="profile-section-title"><MarketIcon name="calendar" size={24} /><h2>{teacher.published ? 'Availability' : 'Example weekly timetable'}</h2></div>
            {teacher.days && <ol className="week-strip" aria-label="Example teaching days">{weekdays.map(day =>
              <li key={day} className={teacher.days.includes(day) ? 'teaching-day' : undefined}><span>{day}</span>
                <small>{teacher.days.includes(day) ? 'Class' : '—'}</small></li>)}</ol>}
            <p>{teacher.cadence}</p>
            {slots?.length > 0 && <ul className="lesson-slots">{slots.map(slot =>
              <li key={slot.id}><time dateTime={slot.starts_at}>{ist.format(new Date(slot.starts_at))} IST</time></li>)}</ul>}
            {slots === null && <p className="small-note">Upcoming dates are temporarily unavailable.</p>}
            {teacher.published && slots?.length === 0 && <p className="small-note">No dates are currently listed for online booking.</p>}
          </section>
          <section className="card" id="teacher-reviews">
            <h2>Verified class reviews</h2>
            {reviews === null ? <p>Reviews are temporarily unavailable.</p> : reviews.length ? <div className="history">
              {reviews.map(review => <article key={review.id} className="message">
                <p><strong>{review.rating}/5</strong> · Verified guardian</p><p className="remark">{review.comments}</p>
              </article>)}
            </div> : <p>{teacher.published ? 'Reviews appear after a verified class.' : 'Fictional profiles have no learner reviews.'}</p>}
          </section>
        </div>
        <aside className="card booking-panel">
          <p className="eyebrow">{teacher.published ? 'Online lessons' : 'Example pricing'}</p>
          <h2>Choose a lesson</h2>
          <dl className="lesson-prices">
            {teacher.group !== null && <div><dt>Group lesson</dt><dd>₹{teacher.group} / class</dd></div>}
            {teacher.individual !== null && <div><dt>1-to-1 lesson</dt><dd>₹{teacher.individual} / class</dd></div>}
          </dl>
          {teacher.published ? (
            lessonPilotEnabled ? <Link className="primary action-link" href={`/pilot?teacher=${teacher.slug}`}>Find a free pilot class</Link> :
              <p className="small-note">Online booking is not open yet.</p>
          ) : <p className="small-note">This example shows how lesson options will appear.</p>}
          <LessonRequest teacher={{ published: teacher.published }} />
        </aside>
      </div>
  </main>;
}
