'use client';

import { useEffect } from 'react';
import { claimDeviceFor, db } from '@/lib/db/dexie';

/**
 * Runs once per session, before anything can flush. Mounted in the app layout
 * above SyncProvider so the local store is known to belong to this user before
 * a single mutation is sent.
 */
export function DeviceClaim({ userId }: { userId: string }) {
  useEffect(() => {
    void claimDeviceFor(userId, db);
  }, [userId]);
  return null;
}
