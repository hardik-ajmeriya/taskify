'use client';

import { useEffect } from 'react';
import { claimDeviceFor, db } from '@/lib/db/dexie';
import { clearPageCache } from '@/lib/sw-cache';

/**
 * Runs once per session, before anything can flush. Mounted in the app layout
 * above SyncProvider so the local store is known to belong to this user before
 * a single mutation is sent.
 */
export function DeviceClaim({ userId }: { userId: string }) {
  useEffect(() => {
    void (async () => {
      const result = await claimDeviceFor(userId, db);
      // Only when the device actually changed hands. Clearing on every mount
      // would throw away the cached shell the offline cold start depends on.
      if (result === 'cleared') await clearPageCache();
    })();
  }, [userId]);
  return null;
}
