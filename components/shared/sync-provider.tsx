'use client';

import { createContext, useContext, type ReactNode } from 'react';
import { useSync, type SyncState } from '@/hooks/use-sync';
import { useToast } from '@/components/shared/toast';

/**
 * One sync loop for the app, mounted in the app layout. A second useSync()
 * anywhere would mean two intervals and two flushes racing — the single-flight
 * guard in flush() would make it safe, but not free.
 */
const SyncContext = createContext<SyncState>({
  online: true,
  queued: 0,
  lastSyncAt: null,
  syncing: false,
});

export function SyncProvider({ children }: { children: ReactNode }) {
  // flush() has always taken an onToast for rejected mutations. Until now
  // nothing passed one, so the server's "this could not be saved" went
  // nowhere and the change simply vanished from the user's day.
  const toast = useToast();
  const state = useSync(true, toast);
  return <SyncContext.Provider value={state}>{children}</SyncContext.Provider>;
}

export const useSyncState = () => useContext(SyncContext);
