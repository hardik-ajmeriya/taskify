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
import { CacheFirst, ExpirationPlugin, NetworkOnly, Serwist } from 'serwist';

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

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

    ...defaultCache,
  ],

  /**
   * The offline fallback for a navigation.
   *
   * /today is precached, so a cold start with no connection lands on the real
   * screen reading Dexie rather than on an "you are offline" page. That is
   * the difference between an offline-first app and an app with an offline
   * page.
   */
  fallbacks: {
    entries: [
      {
        url: '/today',
        matcher: ({ request }) => request.destination === 'document',
      },
    ],
  },
});

serwist.addEventListeners();
