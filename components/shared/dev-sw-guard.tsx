'use client';

import { useEffect } from 'react';

/**
 * Unregister any service worker while running in development.
 *
 * The worker is disabled in dev, which stops a NEW one being built — but it
 * does nothing about one already registered on this origin. Run `npm run
 * build && npm start` once, go back to `npm run dev`, and the production
 * worker is still there on localhost:3000 answering with its precache. Dev
 * asks for /_next/static/chunks/main-app.js?v=<timestamp>, the worker serves
 * what it has, and you get a 404 and "MIME type ('text/plain') is not
 * executable" — which reads like a broken build, not a stale worker.
 *
 * Rendered only in development, so nothing of this ships.
 */
export function DevSwGuard() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;

    void (async () => {
      const registrations = await navigator.serviceWorker.getRegistrations();
      if (registrations.length === 0) return;

      await Promise.all(registrations.map((r) => r.unregister()));

      // The caches outlive the registration, so clearing one without the
      // other leaves the next worker serving the same stale chunks.
      if ('caches' in window) {
        const names = await caches.keys();
        await Promise.all(names.map((n) => caches.delete(n)));
      }

      console.info('[dev] Unregistered a leftover service worker. Reloading.');
      window.location.reload();
    })();
  }, []);

  return null;
}
