'use client';

import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { BrandMark } from './brand';
import { useSiteContent } from './site-content-context';
import { companyLink, publicImage } from './site-content';

export function SiteBrand({ size = 32 }) {
  const { brandName, brandLogo } = useSiteContent();
  const logo = publicImage(brandLogo);
  return <Link href="/" className="app-brand" aria-label={brandName + ' home'}>
    {logo ? <img src={logo} width={size} height={size} alt="" /> : <BrandMark size={size} />}
    <span>{brandName}</span>
  </Link>;
}

export default function SiteFooter({ version, builtAt, buildTime }) {
  const content = useSiteContent();
  const timer = useRef(null);
  const dialog = useRef(null);
  const cancel = () => { clearTimeout(timer.current); timer.current = null; };
  function start() {
    if (timer.current !== null) return;
    timer.current = setTimeout(() => {
      timer.current = null;
      if (!dialog.current?.open) dialog.current?.showModal();
    }, 5000);
  }
  useEffect(() => () => clearTimeout(timer.current), []);
  const website = companyLink(content.companyUrl);
  return <footer className="site-footer">
    <div className="footer-inner">
      <SiteBrand />
      <nav aria-label="Footer"><Link href="/guide#about">About</Link><Link href="/guide">How it works</Link>
        <Link href="/kits">{content.kitNav}</Link></nav>
      <div className="copyright-line">
        <button type="button" className="copyright-trigger" aria-label="Copyright" onPointerDown={event => {
          if (event.isPrimary && event.button === 0) start();
        }} onPointerUp={cancel} onPointerLeave={cancel} onPointerCancel={cancel} onBlur={cancel}
          onContextMenu={event => event.preventDefault()} onKeyDown={event => {
            if (event.key === ' ' || event.key === 'Enter') { event.preventDefault(); start(); }
          }} onKeyUp={cancel}>©</button>
        <span>{new Date(builtAt).getUTCFullYear()} {content.copyrightName}</span>
        {content.companyName && <span className="company-credit">Created by {website ?
          <a href={website}>{content.companyName}</a> : content.companyName}</span>}
      </div>
      <span className="version-info">v{version} · Built <time dateTime={builtAt}>{buildTime} IST</time></span>
    </div>
    <dialog className="dialog staff-shortcut" ref={dialog} aria-labelledby="site-staff-title">
      <h2 id="site-staff-title">Staff access</h2>
      <Link className="primary action-link" href="/staff/site-content" onClick={() => dialog.current?.close()}>Open site editor</Link>
      <form method="dialog"><button className="outline">Close</button></form>
    </dialog>
  </footer>;
}
