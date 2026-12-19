'use client';

/**
 * Pull a date range from the server once, into Dexie.
 *
 * The same shape as Today's seed, and the same rule: A LOCAL ROW THAT IS
 * DIRTY IS NEVER OVERWRITTEN. An unsynced edit losing to a background refresh
 * is the classic offline-first data loss, and it is silent.
 *
 * Screens call this and then read Dexie. They never render from the result.
 */

import { useEffect, useState } from 'react';
import { db } from '@/lib/db/dexie';
import { getRange } from '@/lib/actions/range';

export type SeedState = 'loading' | 'ready' | 'auth' | 'network';

export function useSeedRange(from: string, to: string): SeedState {
  const [state, setState] = useState<SeedState>('loading');

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      try {
        const result = await getRange(from, to);
        if (cancelled) return;
        if (!result.ok) {
          setState(result.reason === 'unauthenticated' ? 'auth' : 'network');
          return;
        }

        const { payload } = result;
        await db.transaction(
          'rw',
          db.tasks,
          db.projects,
          db.day_plans,
          db.calendar_events,
          db.focus_sessions,
          async () => {
            for (const task of payload.tasks) {
              const local = await db.tasks.get(task.id);
              if (local?.dirty) continue;
              await db.tasks.put({ ...task, dirty: false });
            }
            for (const project of payload.projects) {
              const local = await db.projects.get(project.id);
              if (local?.dirty) continue;
              await db.projects.put({ ...project, dirty: false });
            }
            for (const plan of payload.dayPlans) {
              const local = await db.day_plans.get(plan.id);
              if (local?.dirty) continue;
              await db.day_plans.put({ ...plan, dirty: false });
            }
            for (const session of payload.focusSessions) {
              const local = await db.focus_sessions.get(session.id);
              if (local?.dirty) continue;
              await db.focus_sessions.put({ ...session, dirty: false });
            }
            for (const event of payload.events) await db.calendar_events.put(event);
          },
        );
        if (!cancelled) setState('ready');
      } catch {
        if (!cancelled) setState('network');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [from, to]);

  return state;
}
