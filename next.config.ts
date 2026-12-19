import type { NextConfig } from 'next';
import withSerwistInit from '@serwist/next';

/**
 * The service worker is built from app/sw.ts into public/sw.js.
 *
 * Disabled in development on purpose: a worker that precaches the dev
 * bundle serves yesterday's JavaScript after every edit, and the hour you
 * lose to that is always spent blaming something else.
 */
const withSerwist = withSerwistInit({
  swSrc: 'app/sw.ts',
  swDest: 'public/sw.js',
  disable: process.env.NODE_ENV === 'development',
  reloadOnOnline: true,
});

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Every write goes through /api/sync, so no Server Action needs a larger body.
  experimental: { serverActions: { bodySizeLimit: '1mb' } },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'DENY' },
        ],
      },
    ];
  },
};

export default withSerwist(nextConfig);
