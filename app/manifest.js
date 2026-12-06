export default function manifest() {
  return {
    id: '/', name: 'OnlineOja', short_name: 'OnlineOja', start_url: '/live', scope: '/',
    display: 'standalone', background_color: '#fffaf0', theme_color: '#173f34',
    icons: [192, 512].map(size => ({ src: '/classroom-icon/' + size, sizes: size + 'x' + size, type: 'image/png', purpose: 'any' }))
  };
}
