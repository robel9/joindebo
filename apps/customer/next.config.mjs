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
