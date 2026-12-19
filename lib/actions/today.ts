'use server';

/**
 * Reads are Server Actions. Writes never are — every write enters the Dexie
 * queue and reaches the server only through POST /api/sync.
 *
 * Each action returns the screen already shaped, not generic resources to
 * stitch together on the client. On a cold load the result seeds Dexie; after
 * that the screen reads Dexie and this is only a background refresh.
 */

import { createClient } from '@/lib/supabase/server';
import type { CalendarEvent, DayPlan, Task } from '@/lib/schema';

export type TodayPayload = {
  day: string;
  dayPlan: DayPlan | null;
  tasks: Task[];
  events: CalendarEvent[];
  inboxCount: number;
};

/**
 * Not signed in is an ordinary state for this app, not a failure: the device
 * works offline and syncs later. Throwing made Next return a 500 for every
 * signed-out page load, which would fill production logs with noise and make
 * a real outage impossible to spot. It is a return value instead.
 */
export type TodayResult =
  | { ok: true; payload: TodayPayload }
  | { ok: false; reason: 'unauthenticated' | 'unavailable' };

export async function getToday(day: string): Promise<TodayResult> {
  const supabase = await createClient();

  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { ok: false, reason: 'unauthenticated' };

  // RLS scopes every one of these to the session's user. No user_id filter is
  // written here on purpose: adding one would imply the database needed the
  // help, and the next query someone writes would forget it.
  const [plan, tasks, events, inbox] = await Promise.all([
    supabase.from('day_plans').select('*').eq('day', day).maybeSingle(),
    supabase
      .from('tasks')
      .select('*')
      .eq('day', day)
      .eq('deleted', false)
      .order('start_min', { ascending: true, nullsFirst: false }),
    supabase
      .from('calendar_events')
      .select('*')
      .gte('starts_at', `${day}T00:00:00`)
      .lte('starts_at', `${day}T23:59:59`)
      .eq('cancelled', false),
    supabase
      .from('tasks')
      .select('id')
      .is('day', null)
      .eq('deleted', false),
  ]);

  const strip = <T extends Record<string, unknown>>(row: T) => {
    const { user_id: _drop, ...rest } = row;
    return rest;
  };

  return {
    ok: true,
    payload: {
      day,
      dayPlan: plan.data ? (strip(plan.data) as unknown as DayPlan) : null,
      tasks: ((tasks.data ?? []) as Record<string, unknown>[]).map(strip) as unknown as Task[],
      events: ((events.data ?? []) as Record<string, unknown>[]).map(
        strip,
      ) as unknown as CalendarEvent[],
      inboxCount: inbox.data?.length ?? 0,
    },
  };
}
