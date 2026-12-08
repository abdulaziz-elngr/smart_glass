import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/dashboard',
    name: 'نظارات ذكية - Smart Glasses',
    short_name: 'نظارات ذكية',
    description: 'مساعد رؤية بالذكاء الاصطناعي للمكفوفين وضعاف البصر',
    start_url: '/dashboard',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#080c15',
    theme_color: '#080c15',
    lang: 'ar',
    dir: 'rtl',
    categories: ['accessibility', 'utilities', 'productivity'],
    icons: [
      { src: '/icons/icon-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
