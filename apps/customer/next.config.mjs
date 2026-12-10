import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  output: 'standalone',
  // Trace from the repo root so the standalone build includes the workspace packages.
  outputFileTracingRoot: path.join(path.dirname(fileURLToPath(import.meta.url)), '../..'),
  // Send /api to the API and /staff, /owner, /administrator to their own apps when their address is
  // set: API_ORIGIN, STAFF_ORIGIN, OWNER_ORIGIN, ADMIN_ORIGIN (on Vercel, each app is its own project).
  // In development the three apps default to their local dev servers. In Docker and on the VPS none
  // are set and Caddy does the routing.
  // The same security headers Caddy adds on the VPS (deploy/Caddyfile), for hosts without it (Vercel).
  // Map tiles come from OpenStreetMap and the phone's location may be asked (shop locations, DECISIONS 2026-12-10).
  // Production only: the dev server's hot reload needs eval, which this policy blocks.
  async headers() {
    if (process.env.NODE_ENV !== 'production') return [];
    const csp = (frames) => "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https://tile.openstreetmap.org; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors " + frames;
    return [{
      source: '/:path*',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=(self)' },
        { key: 'Content-Security-Policy', value: csp("'self' https://web.telegram.org") },
      ],
    }, {
      // The owner, staff and admin apps forwarded under this site may not be framed at all (as in Caddy).
      source: '/:app(owner|staff|administrator)/:path*',
      headers: [{ key: 'Content-Security-Policy', value: csp("'none'") }],
    }, {
      source: '/:app(owner|staff|administrator)',
      headers: [{ key: 'Content-Security-Policy', value: csp("'none'") }],
    }];
  },
  async rewrites() {
    const dev = process.env.NODE_ENV !== 'production';
    const apps = [
      ['/staff', process.env.STAFF_ORIGIN ?? (dev ? 'http://localhost:3002' : '')],
      ['/owner', process.env.OWNER_ORIGIN ?? (dev ? 'http://localhost:3003' : '')],
      ['/administrator', process.env.ADMIN_ORIGIN ?? (dev ? 'http://localhost:3004' : '')],
    ].filter(([, origin]) => origin);
    return [
      ...(process.env.API_ORIGIN ? [{ source: '/api/:path*', destination: process.env.API_ORIGIN + '/api/:path*', basePath: false }] : []),
      ...apps.flatMap(([base, origin]) => [
        { source: base, destination: origin + base, basePath: false },
        { source: base + '/:path*', destination: origin + base + '/:path*', basePath: false },
      ]),
    ];
  },
};

export default nextConfig;
