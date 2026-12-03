export default function manifest() {
  return {
    name: 'KS Tech Leads',
    short_name: 'KS Tech',
    description: 'Lead generation and outreach dashboard by KS Tech LLC',
    start_url: '/dashboard',
    display: 'standalone',
    background_color: '#FAF9F5',
    theme_color: '#D97757',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
}
