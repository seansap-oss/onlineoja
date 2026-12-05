import './site.css';

export const metadata = {
  title: 'OnlineOja | Live classes and tutors in Manipur',
  description: 'Find the right teacher. Grow with every class.'
};

export default function Layout({ children }) {
  return <html lang="en"><body>{children}</body></html>;
}
