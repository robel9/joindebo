import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { FONTS_HREF } from '@temelash/ui';
import '@temelash/ui/tokens.css';
import '@temelash/ui/motion.css';

export const metadata: Metadata = {
  title: 'Join Debo · Owner',
  description: 'Run your loyalty programme',
  // Installed on iPhone (Share → Add to Home Screen): full screen, with the Debo icon.
  appleWebApp: { capable: true, title: 'Debo Owner', statusBarStyle: 'default' },
  icons: { icon: { url: '/owner/icon.svg', type: 'image/svg+xml' }, apple: '/owner/app-icon/180?maskable=1' },
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#0f3d3a' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link rel="stylesheet" href={FONTS_HREF} />
      </head>
      <body>{children}</body>
    </html>
  );
}
