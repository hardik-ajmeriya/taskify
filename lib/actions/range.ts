'use server';

/**
 * A date range, for every screen that is not Today.
 *
 * This existed nowhere until now, and its absence was a real bug rather than
 * a gap in the demo: `getToday` seeds Dexie with ONE day, and Week, Done and
 * the weekly review all read Dexie. On a device that had not created the rows
 * itself — a new phone, a reinstall, a second browser — those screens were
 * simply empty while the database was full.
 *
 * Projects come back too. Nothing fetched them before, so the review's
 * "Most time on" could never name one.
 */

import { createClient } from '@/lib/supabase/server';
import type { CalendarEvent, DayPlan, FocusSession, Project, Task } from '@/lib/schema';

export type RangePayload = {
  from: string;
  to: string;
  tasks: Task[];
  events: CalendarEvent[];
  dayPlans: DayPlan[];
  projects: Project[];
  focusSessions: FocusSession[];
};

export type RangeResult =
  | { ok: true; payload: RangePayload }
  | { ok: false; reason: 'unauthenticated' | 'unavailable' };

export async function getRange(from: string, to: string): Promise<RangeResult> {
  const supabase = await createClient();

  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { ok: false, reason: 'unauthenticated' };

  // RLS scopes all of these to the session's user. No user_id filter is
  // written here on purpose — see the note in getToday.
  const [tasks, events, plans, projects, sessions] = await Promise.all([
    supabase
      .from('tasks')
      .select('*')
      .gte('day', from)
      .lte('day', to)
      .eq('deleted', false)
      .order('start_min', { ascending: true, nullsFirst: false }),
    supabase
      .from('calendar_events')
      .select('*')
      .gte('starts_at', `${from}T00:00:00`)
      .lte('starts_at', `${to}T23:59:59`)
      .eq('cancelled', false),
    supabase.from('day_plans').select('*').gte('day', from).lte('day', to),
    supabase.from('projects').select('*').eq('deleted', false),
    supabase
      .from('focus_sessions')
      .select('*')
      .gte('started_at', `${from}T00:00:00`)
      .lte('started_at', `${to}T23:59:59`),
  ]);

  if (tasks.error) return { ok: false, reason: 'unavailable' };

  const strip = <T extends Record<string, unknown>>(row: T) => {
    const { user_id: _drop, ...rest } = row;
    return rest;
  };
  const many = <T>(rows: unknown) =>
    ((rows ?? []) as Record<string, unknown>[]).map(strip) as unknown as T[];

  return {
    ok: true,
    payload: {
      from,
      to,
      tasks: many<Task>(tasks.data),
      events: many<CalendarEvent>(events.data),
      dayPlans: many<DayPlan>(plans.data),
      projects: many<Project>(projects.data),
      focusSessions: many<FocusSession>(sessions.data),
    },
  };
}
