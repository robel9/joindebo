import type { MetadataRoute } from 'next';

/**
 * Makes the app installable ("Download the app" in the front page footer, or the browser's Install
 * menu). Icons are drawn by app-icon/[size], so no public folder is needed on Vercel or in Docker.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/owner',
    name: 'Join Debo · Owner',
    short_name: 'Debo Owner',
    description: 'Run your loyalty programme',
    start_url: '/owner',
    scope: '/owner',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#0f3d3a',
    icons: [192, 512].flatMap((size) => [
      { src: `/owner/app-icon/${size}`, sizes: `${size}x${size}`, type: 'image/png', purpose: 'any' as const },
      { src: `/owner/app-icon/${size}?maskable=1`, sizes: `${size}x${size}`, type: 'image/png', purpose: 'maskable' as const },
    ]),
  };
}
