import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import ServiceWorkerRegister from '@/components/ServiceWorkerRegister';
import { SETTINGS_STORAGE_KEY } from '@/lib/settings/store';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'نظارات ذكية | Smart Glasses', template: '%s | Smart Glasses' },
  description: 'مساعد رؤية بالذكاء الاصطناعي للمكفوفين وضعاف البصر. AI vision assistant for blind and low-vision users.',
  applicationName: 'Smart Glasses',
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'Smart Glasses', statusBarStyle: 'black-translucent' },
  formatDetection: { telephone: false },
  icons: { icon: '/icons/icon.svg', apple: '/icons/apple-touch-icon.png' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#080c15' },
    { media: '(prefers-color-scheme: light)', color: '#f3f6fb' },
  ],
};

// Applies saved language/contrast/text size before hydration to avoid a flash.
const bootScript = `(function(){try{var s=JSON.parse(localStorage.getItem('${SETTINGS_STORAGE_KEY}')||'{}');var i=s.interface||{};var l=i.language==='en'?'en':'ar';var d=document.documentElement;d.lang=l;d.dir=l==='ar'?'rtl':'ltr';d.dataset.contrast=i.highContrast?'high':'normal';d.dataset.text=i.largeText?'large':'normal';}catch(e){}})();`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: bootScript }} />
      </head>
      <body>
        {children}
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
