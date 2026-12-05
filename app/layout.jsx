import './site.css';
import { SessionProvider } from './session';

export const metadata = {
  title: 'OnlineOja | Live classes and tutors in Manipur',
  description: 'Find the right teacher. Grow with every class.'
};

export default function Layout({ children }) {
  return <html lang="en"><body><SessionProvider>{children}</SessionProvider></body></html>;
}
