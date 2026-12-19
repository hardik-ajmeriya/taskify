'use client';

/**
 * The service worker caches rendered pages, and a rendered page belongs to
 * the user it was rendered for: it carries their name in the greeting and
 * their day in the markup. Leaving it behind means the next person to sign
 * in on this device sees a flash of someone else's Today before hydration
 * replaces it.
 *
 * Kept next to the Dexie claim, which clears the local database for the same
 * reason.
 */
export const PAGE_CACHE = 'taskify-pages';

export async function clearPageCache(): Promise<void> {
  if (typeof window === 'undefined' || !('caches' in window)) return;
  try {
    await caches.delete(PAGE_CACHE);
  } catch {
    // A cache that cannot be cleared is not worth failing a sign-out over.
  }
}
