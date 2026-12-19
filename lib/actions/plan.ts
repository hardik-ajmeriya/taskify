'use server';

import { createClient } from '@/lib/supabase/server';
import type { Task } from '@/lib/schema';

/**
 * What the planning flow has to choose from.
 *
 * Two sources, and the distinction matters to the user: Inbox tasks were never
 * given a day, while leftovers were planned for a day that has passed and not
 * finished. The canvas labels them differently — "Added 2 days ago" versus
 * "Left over from Thursday" — because the second carries a small obligation
 * the first does not.
 */

export type PlanData = {
  inbox: Task[];
  leftovers: Task[];
};

export type PlanResult =
  | { ok: true; data: PlanData }
  | { ok: false; reason: 'unauthenticated' | 'unavailable' };

export async function getPlanCandidates(day: string): Promise<PlanResult> {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { ok: false, reason: 'unauthenticated' };

  const strip = <T extends Record<string, unknown>>(row: T) => {
    const { user_id: _drop, ...rest } = row;
    return rest;
  };

  const [inbox, leftovers] = await Promise.all([
    supabase
      .from('tasks')
      .select('*')
      .is('day', null)
      .eq('deleted', false)
      .order('order_key', { ascending: true }),
    // Unfinished and in the past. Bounded to a fortnight: a task abandoned a
    // month ago is not something to confront someone with every morning.
    supabase
      .from('tasks')
      .select('*')
      .lt('day', day)
      .gte('day', shiftDays(day, -14))
      .neq('status', 'done')
      .eq('deleted', false)
      .order('day', { ascending: false }),
  ]);

  if (inbox.error || leftovers.error) return { ok: false, reason: 'unavailable' };

  return {
    ok: true,
    data: {
      inbox: ((inbox.data ?? []) as Record<string, unknown>[]).map(strip) as unknown as Task[],
      leftovers: ((leftovers.data ?? []) as Record<string, unknown>[]).map(strip) as unknown as Task[],
    },
  };
}

function shiftDays(dayKey: string, days: number): string {
  const [y, m, d] = dayKey.split('-').map(Number) as [number, number, number];
  const date = new Date(Date.UTC(y, m - 1, d));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
