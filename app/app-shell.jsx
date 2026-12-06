'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { Suspense, useEffect } from 'react';
import { MarketIcon } from './brand';
import { useSchoolSession } from './session';
import { useSiteContent } from './site-content-context';
import { SiteBrand } from './site-footer';

const links = [
  { href: '/', key: 'exploreNav', icon: 'explore' },
  { href: '/requests', key: 'requestsNav', icon: 'request' },
  { href: '/?view=teach', key: 'teachNav', icon: 'teach' },
  { href: '/guide', key: 'guideNav', icon: 'help' }
];

function Navigation({ path, teaching, signedIn }) {
  const content = useSiteContent();
  const selected = link => link.icon === 'explore' ? path === '/' && !teaching || path.startsWith('/teachers/') :
    link.icon === 'teach' ? path === '/' && teaching : path === link.href;
  return <>
    <header className="app-header">
      <div className="app-header-inner">
        <SiteBrand />
        <nav className="app-top-nav" aria-label="Main navigation">
          {links.map(link => <Link key={link.href} href={link.href} aria-current={selected(link) ? 'page' : undefined}>{content[link.key]}</Link>)}
        </nav>
        <div className="header-actions">
          <Link href="/account" className="app-account"><MarketIcon name="account" size={16} />{signedIn ? content.accountNav : content.signInLabel}</Link>
          <details className="app-menu" key={path + teaching}>
            <summary aria-label="Open navigation menu"><MarketIcon name="menu" size={25} /></summary>
            <nav aria-label="More pages">
              {links.map(link => <Link key={link.href} href={link.href} onClick={event => event.currentTarget.closest('details').open = false}>{content[link.key]}</Link>)}
              <Link href="/kits" onClick={event => event.currentTarget.closest('details').open = false}>{content.kitNav}</Link>
              <Link href="/account" onClick={event => event.currentTarget.closest('details').open = false}>{content.accountNav}</Link>
            </nav>
          </details>
        </div>
      </div>
    </header>
    <nav className="app-dock" aria-label="Mobile navigation">
      {[...links, { href: '/account', key: 'accountNav', icon: 'account' }].map(link =>
        <Link key={link.href} href={link.href} aria-current={selected(link) ? 'page' : undefined}>
          <MarketIcon name={link.icon} size={21} /><span>{content[link.key]}</span>
        </Link>)}
    </nav>
  </>;
}

function ActiveNavigation({ signedIn, path }) {
  const params = useSearchParams();
  return <Navigation path={path} teaching={params.get('view') === 'teach'} signedIn={signedIn} />;
}

export default function AppShell() {
  const path = usePathname();
  const { session } = useSchoolSession();
  useEffect(() => {
    if ('serviceWorker' in navigator && window.isSecureContext) {
      navigator.serviceWorker.register('/classroom-worker.js').catch(() => {});
    }
  }, []);
  return <Suspense fallback={<Navigation path={path} signedIn={!!session} />}>
    <ActiveNavigation path={path} signedIn={!!session} />
  </Suspense>;
}
