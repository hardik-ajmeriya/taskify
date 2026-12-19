'use client';

/**
 * Drives the mutation queue. Mount once, in the app layout.
 *
 * Four triggers, and no others:
 *   1. Boot          — after recovering anything stranded in `sending`
 *   2. online event  — including entries that exhausted their backoff
 *   3. Every 60s     — only while the tab is visible
 *   4. visibilitychange back to visible
 *
 * There is no background sync. iOS does not have it, so nothing is ever
 * promised to happen while the app is closed — the architecture's rule, and
 * the honest one.
 */

import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/lib/db/dexie';
import { flush, postSync, recoverStuckSending } from '@/lib/sync/flush';

const EVERY_MS = 60_000;

export type SyncState = {
  online: boolean;
  queued: number;
  lastSyncAt: string | null;
  syncing: boolean;
};

export function useSync(
  enabled = true,
  onToast?: (message: string, tone?: 'ok' | 'error') => void,
): SyncState {
  const [online, setOnline] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const running = useRef(false);

  const queued = useLiveQuery(() => db.queue.count(), [], 0);
  const lastSync = useLiveQuery(() => db.meta.get('lastSyncAt'), [], undefined);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;

    const run = async (includeIdle: boolean) => {
      if (running.current || cancelled) return;
      running.current = true;
      setSyncing(true);
      try {
        await flush({
          db,
          transport: postSync,
          includeIdle,
          pullWhenEmpty: true,
          // A rejected mutation is the one sync outcome the user must hear
          // about: their change is gone and the server's copy is showing.
          onToast: onToast ? (message) => onToast(message, 'error') : undefined,
        });
      } catch {
        // flush already moved the batch to retry with a backoff. Nothing to do
        // here, and nothing to tell the user: the banner and the queue count
        // are the signal.
      } finally {
        running.current = false;
        if (!cancelled) setSyncing(false);
      }
    };

    void (async () => {
      // Anything left in `sending` by a force-quit, before the first flush.
      await recoverStuckSending(db);
      await run(false);
    })();

    const goOnline = () => {
      setOnline(true);
      void run(true); // an online event is what wakes an idle entry
    };
    const goOffline = () => setOnline(false);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void run(false);
    };

    setOnline(navigator.onLine);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    document.addEventListener('visibilitychange', onVisible);

    const timer = setInterval(() => {
      // Only while visible. A hidden tab polling every minute is a battery
      // cost with nobody watching the result.
      if (document.visibilityState === 'visible') void run(false);
    }, EVERY_MS);

    return () => {
      cancelled = true;
      clearInterval(timer);
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [enabled, onToast]);

  return {
    online,
    queued,
    syncing,
    lastSyncAt: typeof lastSync?.value === 'string' ? lastSync.value : null,
  };
}
