import './site.css';
import { SessionProvider } from './session';
import buildInfo from './build-info.generated.json';

export const metadata = {
  title: 'OnlineOja | Live classes and tutors in Manipur',
  description: 'Find the right teacher. Grow with every class.'
};

export default function Layout({ children }) {
  const buildTime = new Intl.DateTimeFormat('en-IN', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hourCycle: 'h23', timeZone: 'Asia/Kolkata'
  }).format(new Date(buildInfo.builtAt));

  return <html lang="en"><body>
    <SessionProvider>{children}</SessionProvider>
    <footer className="site-footer">
      <strong>OnlineOja</strong>
      <span>Manipur first · Interactive preview</span>
      <span className="version-info">v{buildInfo.version} · Built <time dateTime={buildInfo.builtAt}>{buildTime} IST</time></span>
    </footer>
  </body></html>;
}
