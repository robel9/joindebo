import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** @type {import('next').NextConfig} */
const nextConfig = {
  basePath: '/owner',
  reactStrictMode: true,
  poweredByHeader: false,
  output: 'standalone',
  // Trace from the repo root so the standalone build includes the workspace packages.
  outputFileTracingRoot: path.join(path.dirname(fileURLToPath(import.meta.url)), '../..'),
  // Development only: send /api to a local API (in Docker and on the VPS, Caddy does this).
  // As its own Vercel project, the bare address has no page: send it to the app. (In Docker and on
  // the VPS, Caddy sends / to the customer site, so this never runs there.)
  async redirects() {
    return [{ source: '/', destination: '/owner', basePath: false, permanent: false }];
  },
  // The same security headers Caddy adds on the VPS (deploy/Caddyfile), for hosts without it (Vercel).
  // Map tiles come from OpenStreetMap and the phone's location may be asked (shop locations, DECISIONS 2026-12-10).
  // Production only: the dev server's hot reload needs eval, which this policy blocks.
  async headers() {
    if (process.env.NODE_ENV !== 'production') return [];
    return [{
      source: '/:path*',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=(self)' },
        { key: 'Content-Security-Policy', value: "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https://tile.openstreetmap.org; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'" },
      ],
    }];
  },
  async rewrites() {
    return process.env.API_ORIGIN
      ? [{ source: '/api/:path*', destination: process.env.API_ORIGIN + '/api/:path*', basePath: false }]
      : [];
  },
};

export default nextConfig;
