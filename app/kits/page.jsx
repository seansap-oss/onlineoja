'use client';

import { useSiteContent } from '../site-content-context';
import { publicImage } from '../site-content';

export default function TeachingKits() {
  const content = useSiteContent();
  const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(content.kitSupportEmail || '') ? content.kitSupportEmail : '';
  return <main className="market-main premium-main kits-page">
    <header className="guide-hero"><p className="place-label"><span /> {content.kitNav}</p>
      <h1>{content.kitTitle}</h1><p>{content.kitIntro}</p></header>
    <div className="kit-grid">{[1, 2, 3].map(number => {
      const key = 'kit' + number;
      const image = publicImage(content[key + 'Photo']);
      return <article className="premium-teacher" key={key}>
        {image ? <img className="kit-visual" src={image} alt={content[key + 'Title']} /> :
          <div className={'kit-visual kit-photo-' + number} role="img" aria-label={content[key + 'Title']} />}
        <div className="premium-teacher-copy">
          <h2>{content[key + 'Title']}</h2><p>{content[key + 'Description']}</p>
          <details className="profile-request"><summary>{content.kitAction}</summary>
            <p>{content[key + 'Setup']}</p>
            {email && <a href={'mailto:' + email + '?subject=' + encodeURIComponent(content[key + 'Title'])}>Email the setup team</a>}
          </details>
        </div>
      </article>;
    })}</div>
    <section className="card"><h2>{content.kitSetupTitle}</h2><p>{content.kitSetup}</p></section>
  </main>;
}
