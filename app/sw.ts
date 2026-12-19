/// <reference lib="webworker" />
// The worker runs off the DOM, so it needs the WebWorker lib. Pulled in here
// rather than added to tsconfig's `lib`, which would hand ServiceWorker
// globals to every component in the app and let one be referenced by mistake.

/**
 * The service worker.
 *
 * Taskify's whole claim is that it works with no connection, and until now a
 * cold start offline showed the browser's dinosaur. Dexie had the data the
 * entire time; there was simply nothing to serve the app shell.
 *
 * WHAT THIS DOES NOT DO, and why:
 *
 *   It does not cache POST /api/sync, or retry it, or queue it. Background
 *   Sync looks like the obvious fit and is the wrong tool here: the queue
 *   already lives in Dexie with its own backoff, ordering and idempotency
 *   keys, and a second retry mechanism that does not share that state would
 *   reorder mutations and double-apply them. The service worker's job is to
 *   serve the shell. The app's job is to sync.
 *
 *   It does not cache Server Action responses. They are POSTs, they carry the
 *   session, and a stale one would seed Dexie with another user's day after
 *   a sign-out. Reads go to the network or they do not happen, and the screen
 *   falls back to Dexie — which is the designed behaviour, not a failure.
 */

import { defaultCache } from '@serwist/next/worker';
import type { PrecacheEntry, SerwistGlobalConfig } from 'serwist';
import { CacheFirst, ExpirationPlugin, NetworkFirst, NetworkOnly, Serwist } from 'serwist';

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

/** Named here so the app can clear exactly this cache on sign-out. */
const PAGE_CACHE = 'taskify-pages';

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,

  runtimeCaching: [
    /**
     * Never cache anything that writes or carries a session.
     *
     * Listed FIRST because Serwist takes the first matching route, and
     * defaultCache below is broad enough to swallow these otherwise.
     */
    {
      matcher: ({ url, request }) =>
        request.method !== 'GET' || url.pathname.startsWith('/api/'),
      handler: new NetworkOnly(),
    },

    /**
     * The ink illustrations. Content-addressed by theme in the filename and
     * never edited in place, so CacheFirst is safe and a theme switch offline
     * still draws. Four themes x nine illustrations is the whole set.
     */
    {
      matcher: ({ url, request }) =>
        request.destination === 'image' && url.pathname.startsWith('/ink/'),
      handler: new CacheFirst({
        cacheName: 'taskify-ink',
        plugins: [
          new ExpirationPlugin({ maxEntries: 48, maxAgeSeconds: 60 * 60 * 24 * 90 }),
        ],
      }),
    },

    /**
     * Navigations: the network, then the last copy of this page.
     *
     * This replaces a `fallbacks` entry pointing at /today, which could never
     * work and was the source of
     *
     *     Uncaught (in promise) no-response :: [{"url":".../today"}]
     *
     * A fallback must be PRECACHED, and no page in this app can be. Every
     * route is dynamic: the root layout reads headers() for the CSP nonce, so
     * nothing is statically generated for the build to precache. The fallback
     * therefore resolved to nothing, the strategy had no response, and it
     * threw on every navigation the network did not answer.
     *
     * NetworkFirst needs no precache. The first online visit caches the
     * document; the next offline one serves it, and the page boots and reads
     * Dexie exactly as it would have. Cleared on sign-out — see
     * `clearPageCache`, because this HTML is rendered for one signed-in user.
     */
    {
      matcher: ({ request, url }) =>
        request.mode === 'navigate' && url.origin === self.location.origin,
      handler: new NetworkFirst({
        cacheName: PAGE_CACHE,
        networkTimeoutSeconds: 5,
        plugins: [new ExpirationPlugin({ maxEntries: 16, maxAgeSeconds: 60 * 60 * 24 * 7 })],
      }),
    },

    ...defaultCache,
  ],

});

serwist.addEventListeners();
