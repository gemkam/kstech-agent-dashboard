export default function manifest() {
  return {
    id: '/dashboard',
    name: 'KS Tech Leads',
    short_name: 'KS Tech',
    description: 'Lead generation and outreach dashboard by KS Tech LLC',
    start_url: '/dashboard',
    display: 'standalone',
    background_color: '#000000',
    theme_color: '#000000',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
}
