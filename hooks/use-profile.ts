'use client';

/**
 * The user's preferences, read from Dexie so every screen has them offline and
 * instantly, and pushed to the server when there is a connection.
 *
 * Defaults match the database's, so a screen rendering before the profile has
 * loaded shows the same thing it will show after — no flicker from 9-to-6 to
 * someone's real hours.
 */

import { useCallback, useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/lib/db/dexie';
import type { ThemeName } from '@/lib/theme';
import { getProfile, saveProfile, type ProfilePatch } from '@/lib/actions/profile';
import type { Profile } from '@/lib/schema';

export type Prefs = {
  displayName: string | null;
  avatarUrl: string | null;
  tz: string;
  theme: ThemeName;
  hour12: boolean;
  breakStartMin: number;
  breakLengthMin: number;
  workStartMin: number;
  workEndMin: number;
  planAtMin: number;
  shutdownAtMin: number;
  defaultLengthMin: number;
};

export const DEFAULT_PREFS: Prefs = {
  displayName: null,
  avatarUrl: null,
  tz: 'Asia/Kolkata',
  theme: 'graphite',
  hour12: true,
  breakStartMin: 780,
  breakLengthMin: 0,
  workStartMin: 540,
  workEndMin: 1080,
  planAtMin: 540,
  shutdownAtMin: 1050,
  defaultLengthMin: 30,
};

const KEYS = [
  'displayName',
  'avatarUrl',
  'theme',
  'hour12',
  'breakStartMin',
  'breakLengthMin',
  'planAtMin',
  'shutdownAtMin',
  'workStartMin',
  'workEndMin',
  'defaultLengthMin',
] as const;

function fromProfile(p: Profile): Prefs {
  return {
    displayName: p.display_name,
    avatarUrl: p.avatar_url,
    tz: p.tz,
    theme: p.theme,
    hour12: p.hour12,
    breakStartMin: p.break_start_min,
    breakLengthMin: p.break_length_min,
    workStartMin: p.work_start_min,
    workEndMin: p.work_end_min,
    planAtMin: p.plan_at_min,
    shutdownAtMin: p.shutdown_at_min,
    defaultLengthMin: p.default_length_min,
  };
}

const toColumns = (patch: Partial<Prefs>): ProfilePatch => ({
  ...(patch.displayName !== undefined && { display_name: patch.displayName }),
  ...(patch.avatarUrl !== undefined && { avatar_url: patch.avatarUrl }),
  ...(patch.tz !== undefined && { tz: patch.tz }),
  ...(patch.theme !== undefined && { theme: patch.theme }),
  ...(patch.hour12 !== undefined && { hour12: patch.hour12 }),
  ...(patch.breakStartMin !== undefined && { break_start_min: patch.breakStartMin }),
  ...(patch.breakLengthMin !== undefined && { break_length_min: patch.breakLengthMin }),
  ...(patch.workStartMin !== undefined && { work_start_min: patch.workStartMin }),
  ...(patch.workEndMin !== undefined && { work_end_min: patch.workEndMin }),
  ...(patch.planAtMin !== undefined && { plan_at_min: patch.planAtMin }),
  ...(patch.shutdownAtMin !== undefined && { shutdown_at_min: patch.shutdownAtMin }),
  ...(patch.defaultLengthMin !== undefined && { default_length_min: patch.defaultLengthMin }),
});

async function writeLocal(patch: Partial<Prefs>): Promise<void> {
  await db.settings.bulkPut(
    Object.entries(patch)
      .filter(([k]) => (KEYS as readonly string[]).includes(k))
      .map(([key, value]) => ({ key: key as (typeof KEYS)[number], value })),
  );
}

export function useProfileState(onToast?: (message: string, tone?: 'ok' | 'error') => void) {
  const rows = useLiveQuery(() => db.settings.toArray(), [], []);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const prefs: Prefs = { ...DEFAULT_PREFS };
  for (const row of rows) {
    (prefs as Record<string, unknown>)[row.key] = row.value;
  }

  // Pull once on mount. The server is the source of truth across devices; Dexie
  // is how this device reads it offline and before the round trip lands.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const result = await getProfile();
      if (cancelled || !result.ok) return;
      await writeLocal(fromProfile(result.profile));
      await db.meta.put({ key: 'settingsDirty', value: false });
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  /**
   * Local first, then the server. The UI never waits on a round trip, and a
   * change made offline survives — `settingsDirty` is retried after the next
   * successful sync rather than being silently lost.
   */
  const update = useCallback(
    async (patch: Partial<Prefs>, label?: string) => {
      setError(null);
      setSaving(true);
      await writeLocal(patch);
      try {
        const result = await saveProfile(toColumns(patch));
        if (!result.ok) {
          await db.meta.put({ key: 'settingsDirty', value: true });
          if (result.reason === 'unauthenticated') {
            onToast?.('Saved on this device. Sign in to sync it.', 'ok');
          } else {
            const message = result.message ?? 'Could not save that.';
            setError(message);
            onToast?.(message, 'error');
          }
        } else {
          await writeLocal(fromProfile(result.profile));
          await db.meta.put({ key: 'settingsDirty', value: false });
          // Named, not just "Saved": a confirmation that does not say WHAT was
          // saved is noise, and with several controls on one screen it leaves
          // the user unsure which change landed.
          onToast?.(label ? `${label} saved` : 'Saved', 'ok');
        }
      } catch {
        // No connection. The local write already happened, so this is a
        // delay rather than a loss, and it should not read as a failure.
        await db.meta.put({ key: 'settingsDirty', value: true });
        onToast?.('Saved on this device. It will sync when you are back online.', 'ok');
      } finally {
        setSaving(false);
      }
    },
    [onToast],
  );

  return { prefs, update, saving, error };
}

/** Read-only prefs, for the screens that only need to render with them. */
export function usePrefs(): Prefs {
  const rows = useLiveQuery(() => db.settings.toArray(), [], []);
  const prefs: Prefs = { ...DEFAULT_PREFS };
  for (const row of rows) (prefs as Record<string, unknown>)[row.key] = row.value;
  return prefs;
}
