'use client';

import Link from 'next/link';
import { MarketIcon } from '../brand';
import { useSiteContent } from '../site-content-context';

export default function Guide() {
  const content = useSiteContent();
  return <main className="market-main premium-main guide-page">
    <header className="guide-hero" id="about">
      <p className="place-label"><span /> Manipur first</p>
      <h1>{content.guideTitle}</h1>
      <p>{content.guideIntro}</p>
      <div className="actions"><Link className="hero-cta" href="/">Explore teachers <MarketIcon name="arrow" size={18} /></Link>
        <a className="hero-link" href="#teach">Teacher setup</a></div>
    </header>
    <div className="guide-grid">
      <section className="card" id="families">
        <MarketIcon name="account" size={26} /><h2>For parents and learners</h2>
        <ol>{content.guideFamily.split('\n').filter(Boolean).map((step, index) => <li key={index}>{step}</li>)}</ol>
        <Link href="/live">Open My classroom</Link>
      </section>
      <section className="card" id="teach">
        <MarketIcon name="teach" size={26} /><h2>For teachers</h2>
        <ol>{content.guideTeacher.split('\n').filter(Boolean).map((step, index) => <li key={index}>{step}</li>)}</ol>
        <Link href="/?view=teach">Set up your profile</Link>
      </section>
      <section className="card" id="devices">
        <MarketIcon name="video" size={26} /><h2>Audio and video setup</h2>
        <ul>{content.guideDevices.split('\n').filter(Boolean).map((step, index) => <li key={index}>{step}</li>)}</ul>
      </section>
      <section className="card" id="install">
        <MarketIcon name="explore" size={26} /><h2>Add OnlineOja to your phone</h2>
        {content.guideInstall.split('\n').filter(Boolean).map((step, index) => <p key={index}>{step}</p>)}
        <p>When device alerts are available, turn them on from the classroom to get a notification when an assigned lesson starts.</p>
      </section>
    </div>
  </main>;
}
