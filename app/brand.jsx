export function BrandMark({ className, size = 44 }) {
  return <svg className={className} width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true">
    <rect width="48" height="48" rx="14" fill="#113C31" />
    <path d="M24 34.5c-4.4-4.3-9-5.2-15-4.9V16c5.9-.4 10.7.9 15 5.1 4.3-4.2 9.1-5.5 15-5.1v13.6c-6-.3-10.6.6-15 4.9Z" fill="#D7F4DC" />
    <path d="M24 22v11.8" stroke="#113C31" strokeWidth="1.6" />
    <path d="M24 6v8M20 10h8" stroke="#FFBB8E" strokeWidth="2" strokeLinecap="round" />
  </svg>;
}

const paths = {
  menu: 'M3 6h18M3 12h18M3 18h18',
  explore: 'M12 3l8 5v8l-8 5-8-5V8l8-5Z M14.5 9.5l-1.3 3.7-3.7 1.3 1.3-3.7 3.7-1.3Z',
  search: 'M20 20l-4.4-4.4M18 11a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z',
  request: 'M20 11.5a7.5 7.5 0 0 1-7.5 7.5H8l-4 2v-6a7.5 7.5 0 1 1 16-3.5Z M9 11h6m-3-3v6',
  teach: 'M12 7v13m0-13C9 4 5 4 2.5 5v13c3.5-1.2 6.7-.7 9.5 2m0-13c3-3 7-3 9.5-2v13c-3.5-1.2-6.7-.7-9.5 2',
  account: 'M4 21v-2.5A4.5 4.5 0 0 1 8.5 14h7a4.5 4.5 0 0 1 4.5 4.5V21M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM9 9a3 3 0 1 1 4.7 2.5c-1.3.8-1.7 1.5-1.7 2.5m0 3h.01',
  arrow: 'M4 12h15m-6-6 6 6-6 6',
  left: 'M15 5l-7 7 7 7',
  right: 'm9 5 7 7-7 7',
  calendar: 'M4 6h16v15H4zM4 10h16M8 3v5m8-5v5',
  video: 'M3 6h12v12H3zM15 10l6-3v10l-6-3'
};

export function MarketIcon({ name, size = 20 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true"
    stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>;
}
