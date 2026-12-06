import './site.css';
import './marketplace.css';
import { SessionProvider } from './session';
import AppShell from './app-shell';
import ContentProvider from './site-content-context';
import SiteFooter from './site-footer';
import buildInfo from './build-info.generated.json';

export const metadata = {
  title: 'OnlineOja | Live classes and tutors in Manipur',
  description: 'Find the right teacher. Grow with every class.',
  icons: { icon: '/classroom-icon/192', apple: '/classroom-icon/192' },
  appleWebApp: { capable: true, statusBarStyle: 'default', title: 'OnlineOja' }
};
export const viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#f7f6ef' };

export default function Layout({ children }) {
  const buildTime = new Intl.DateTimeFormat('en-IN', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hourCycle: 'h23', timeZone: 'Asia/Kolkata'
  }).format(new Date(buildInfo.builtAt));

  return <html lang="en"><body>
    <SessionProvider><ContentProvider>
      <AppShell />{children}
      <SiteFooter version={buildInfo.version} builtAt={buildInfo.builtAt} buildTime={buildTime} />
    </ContentProvider></SessionProvider>
  </body></html>;
}
