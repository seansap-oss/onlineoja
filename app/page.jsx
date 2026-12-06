'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { teachers } from './teachers/examples';
import ProfileBuilder from './teachers/profile-builder';
import { publishedTeachers } from './teachers/directory';
import { teacherPilotEnabled } from './supabase-request';
import { MarketIcon } from './brand';
import { useSiteContent } from './site-content-context';
import { displayTeacher, publicImage } from './site-content';

const slides = [
  {
    title: 'Find the right teacher.', accent: 'Grow with every class.', label: 'Find a teacher',
    copy: 'Discover live 1-to-1 lessons and small-group classes in the language you learn best.',
    image: '/images/onlineoja-hero.jpg', theme: 'forest'
  },
  {
    title: 'Make time to learn.', accent: 'On your terms.', label: 'Request a lesson',
    copy: 'Tell teachers what you want to learn, when you’re free, and what works for your budget.',
    image: '/images/onlineoja-teachers.jpg', theme: 'terra', href: '/requests'
  },
  {
    title: 'Teach what you love.', accent: 'Reach more learners.', label: 'Teach with us',
    copy: 'Set your own rates, create your teaching profile, and run a class from your phone.',
    image: '/images/onlineoja-hero.jpg', theme: 'plum', href: '/?view=teach'
  }
];

function ReadView({ change }) {
  const params = useSearchParams();
  const teaching = params.get('view') === 'teach';
  useEffect(() => { change(teaching); }, [teaching, change]);
  return null;
}

function Hero() {
  const content = useSiteContent();
  const [current, setCurrent] = useState(0);
  const [playing, setPlaying] = useState(false);
  const touch = useRef(null);
  const defaults = slides[current];
  const { title, photo, action } = [
    { title: content.heroTitle, photo: content.heroPhoto, action: '' },
    { title: content.requestTitle, photo: content.requestPhoto, action: content.requestAction },
    { title: content.teachTitle, photo: content.teachPhoto, action: content.teachAction }
  ][current];
  const select = index => setCurrent((index + slides.length) % slides.length);

  useEffect(() => {
    const preference = matchMedia('(prefers-reduced-motion: reduce)');
    setPlaying(!preference.matches);
    function update() { if (preference.matches) setPlaying(false); }
    preference.addEventListener('change', update);
    return () => preference.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => setCurrent(value => (value + 1) % slides.length), 8500);
    return () => clearTimeout(timer);
  }, [current, playing]);

  function move(index) { setPlaying(false); select(index); }

  return <section className={'discovery-hero approved-hero hero-' + defaults.theme} aria-label="Discover OnlineOja" aria-roledescription="carousel"
    onPointerEnter={event => { if (event.pointerType === 'mouse') setPlaying(false); }}
    onTouchStart={event => { touch.current = [event.touches[0].clientX, event.touches[0].clientY]; }}
    onTouchEnd={event => {
      if (!touch.current) return;
      const dx = event.changedTouches[0].clientX - touch.current[0];
      const dy = event.changedTouches[0].clientY - touch.current[1];
      if (Math.abs(dx) >= 50 && Math.abs(dx) > Math.abs(dy)) move(current + (dx < 0 ? 1 : -1));
      touch.current = null;
    }}>
    <div className="discovery-copy">
      <p className="place-label"><span /> {content.aboutLine}</p>
      <h1>{title}</h1>
      {defaults.href && <Link className="hero-cta" href={defaults.href} onFocus={() => setPlaying(false)}>
        {action}<MarketIcon name="arrow" size={18} />
      </Link>}
    </div>
    <picture className="approved-hero-photo">
      {current === 0 && publicImage(content.heroPhotoMobile) &&
        <source media="(max-width: 630px)" srcSet={publicImage(content.heroPhotoMobile)} />}
      <img src={publicImage(photo) || defaults.image} alt={current === 0 ? content.heroAlt : ''} />
    </picture>
    <div className="carousel-controls">
      <div className="carousel-tabs" aria-label="Hero slides">{slides.map((item, index) =>
        <button key={item.label} aria-label={item.label} aria-pressed={current === index} onClick={() => move(index)}>
          <span className={index === current && playing ? 'timed' : undefined} key={current + '-' + playing} />
        </button>)}
      </div>
      <div className="carousel-steps">
        <button aria-label="Previous slide" onClick={() => move(current - 1)}><MarketIcon name="left" size={17} /></button>
        <button aria-label={playing ? 'Pause autoplay' : 'Resume autoplay'} onClick={() => setPlaying(value => !value)}>{playing ? 'Ⅱ' : '▷'}</button>
        <button aria-label="Next slide" onClick={() => move(current + 1)}><MarketIcon name="right" size={17} /></button>
      </div>
    </div>
  </section>;
}

export default function Home() {
  const content = useSiteContent();
  const [teaching, setTeaching] = useState(false);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All');
  const [format, setFormat] = useState('All classes');
  const [language, setLanguage] = useState('All languages');
  const [published, setPublished] = useState([]);
  const [directoryFailed, setDirectoryFailed] = useState(false);

  useEffect(() => {
    if (teaching || !teacherPilotEnabled) return;
    const controller = new AbortController();
    publishedTeachers({ signal: controller.signal }).then(rows => {
      if (!controller.signal.aborted) { setPublished(rows); setDirectoryFailed(false); }
    }).catch(() => { if (!controller.signal.aborted) setDirectoryFailed(true); });
    return () => controller.abort();
  }, [teaching]);

  const catalogue = (published.length ? published : teachers).map(teacher => displayTeacher(teacher, content));
  const subjects = [...new Set(catalogue.map(teacher => teacher.subject))];
  const languages = [...new Set(catalogue.flatMap(teacher => teacher.languages))].sort();
  const matches = catalogue.filter(teacher =>
    (category === 'All' || teacher.subject === category) &&
    (language === 'All languages' || teacher.languages.includes(language)) &&
    (format === 'All classes' || (format === 'Group' ? teacher.group !== null : teacher.individual !== null)) &&
    `${teacher.title} ${teacher.name} ${teacher.subject} ${teacher.level} ${teacher.languages.join(' ')}`.toLowerCase().includes(query.trim().toLowerCase())
  );

  return <main className="market-main premium-main">
    <Suspense><ReadView change={setTeaching} /></Suspense>
    {teaching ? <ProfileBuilder /> : <>
      <Hero />
      <section className="directory" aria-labelledby="browse-heading">
        <form className="directory-search" onSubmit={event => { event.preventDefault(); document.getElementById('browse-heading')?.focus(); }}>
          <label><MarketIcon name="search" /><input aria-label={content.searchPlaceholder} value={query}
            placeholder={content.searchPlaceholder} onChange={event => setQuery(event.target.value)} /></label>
          <button className="primary">{content.searchAction}</button>
        </form>
        <div className="directory-head">
          <div>
            <h2 id="browse-heading" tabIndex={-1}>{content.exploreTitle}</h2>
            <p>{content.exploreNote}</p>
          </div>
          <div className="format-switch" aria-label="Lesson format">{['All classes', 'Group', '1-to-1'].map(value =>
            <button key={value} aria-pressed={format === value} onClick={() => setFormat(value)}>{value}</button>)}</div>
        </div>
        <div className="directory-filters">
          <div className="chips subject-filters" aria-label="Subject filters">{['All', ...subjects].map(value =>
            <button key={value} aria-pressed={category === value} onClick={() => setCategory(value)}>{value === 'All' ? 'All subjects' : value}</button>)}</div>
          <label className="language-filter"><span>Language</span><select value={language} onChange={event => setLanguage(event.target.value)}>
            {['All languages', ...languages].map(value => <option key={value}>{value}</option>)}
          </select></label>
        </div>
        {directoryFailed && <p className="small-note" role="status">The live teacher directory is temporarily unavailable.</p>}
        <div className="teacher-results" aria-label="Teacher results">{matches.map(teacher => {
          const price = format === 'Group' ? teacher.group : format === '1-to-1' ? teacher.individual :
            Math.min(...[teacher.group, teacher.individual].filter(value => value !== null));
          return <article key={teacher.slug} className="premium-teacher">
            <div className="teacher-image-wrap">
              {publicImage(teacher.photo) ? <img className="custom-teacher-photo" src={publicImage(teacher.photo)} alt={teacher.name} /> :
                teacher.published ? <div className="teacher-placeholder" aria-hidden="true">{Array.from(teacher.name)[0]}</div> :
                <div className={`teacher-portrait portrait-${teacher.position}`} role="img" aria-label={`Illustrative portrait for ${teacher.name}`} />}
              {!teacher.published && <span className="portrait-label">Fictional profile</span>}
            </div>
            <div className="premium-teacher-copy">
              <div className="teacher-subject">{teacher.subject} <span>·</span> {teacher.level}</div>
              <h3>{teacher.name}</h3>
              <p className="teacher-course">{teacher.title}</p>
              <p className="teacher-language">{teacher.languages.join(' · ')}</p>
              <p className="teacher-summary">{teacher.summary}</p>
              <div className="premium-card-foot">
                <span>{Number.isFinite(price) ? <>{format === 'All classes' ? 'From ' : ''}<strong>₹{price}</strong> / class</> : 'Ask for pricing'}</span>
                <Link href={`/teachers/${teacher.slug}`} aria-label={`View profile for ${teacher.name}`}>View profile <MarketIcon name="arrow" size={16} /></Link>
              </div>
            </div>
          </article>;
        })}</div>
        {!matches.length && <div className="card"><p>No teachers match these filters.</p><button className="outline" onClick={() => {
          setQuery(''); setCategory('All'); setLanguage('All languages'); setFormat('All classes');
        }}>Clear filters</button></div>}
      </section>
      <section className="custom-lesson">
        <div className="custom-icon"><MarketIcon name="calendar" size={27} /></div>
        <div><h2>Need a different time?</h2><p>Share your subject, preferred time, and budget. Compare offers from approved teachers.</p></div>
        <Link href="/requests">Request a lesson <MarketIcon name="arrow" size={18} /></Link>
      </section>
      <Link className="kit-home-link" href="/kits"><MarketIcon name="teach" size={25} /><span>{content.kitNav}</span>
        <MarketIcon name="arrow" size={20} /></Link>
    </>}
  </main>;
}
