export default function manifest() {
  return {
    id: '/', name: 'OnlineOja', short_name: 'OnlineOja', start_url: '/', scope: '/',
    display: 'standalone', background_color: '#f7f6ef', theme_color: '#f7f6ef',
    icons: [192, 512].map(size => ({ src: '/classroom-icon/' + size, sizes: size + 'x' + size, type: 'image/png', purpose: 'any' }))
  };
}
