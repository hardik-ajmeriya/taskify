/**
 * The scheduling algorithms. All four are pure: same inputs, same outputs, no
 * clock of their own and no writes.
 *
 * The rule the whole module exists to enforce: SUGGESTIONS AND PUSHES RETURN
 * OBJECTS, NEVER WRITES. Nothing moves on the user's day without their tap.
 * That is expressed here as a function signature rather than as a convention
 * somebody has to remember.
 */

import type { CalendarEvent, Task } from '@/lib/schema';

/** A closed-open span of minutes from local midnight: [start, end). */
export type Interval = [number, number];

export type Prefs = {
  workStartMin: number;
  workEndMin: number;
};

export type BreakPrefs = { breakStartMin: number; breakLengthMin: number };

/**
 * The user's recurring break, as a busy span — or null when there is none.
 *
 * A length of 0 means no break, so the default (13:00, 0 minutes) carves
 * nothing out of anyone's day until they ask for it.
 *
 * This is deliberately a CONVERTER rather than an argument to freeGaps.
 * freeGaps already takes a list of busy spans; teaching it about a second
 * kind of busy would mean every caller passes prefs it does not otherwise
 * need, and the function that is easiest to test is the one that knows least.
 */
export function breakToBusy(prefs: BreakPrefs): Busy | null {
  if (prefs.breakLengthMin <= 0) return null;
  if (prefs.breakStartMin + prefs.breakLengthMin > 1440) return null;
  return { startMin: prefs.breakStartMin, lengthMin: prefs.breakLengthMin };
}

/** Anything that occupies time, reduced to the one shape the maths needs. */
export type Busy = { startMin: number; lengthMin: number };

/** Gaps shorter than this are not worth offering. */
export const MIN_GAP = 15;
/** Breathing room left after a suggested task. */
export const BUFFER = 5;
/** Below this, running late is not yet "running late". */
export const OVERRUN_MIN = 10;
/** A suggestion must start at least this far from now, so it is actionable. */
export const LEAD_MIN = 10;

// ------------------------------------------------------------ conversion --

/**
 * A calendar event as minutes on a given local day.
 *
 * All-day events are deliberately NOT busy. "Diwali" or someone's birthday
 * sitting on the calendar should not erase a working day — and an all-day
 * event that genuinely does block the day is one the user can see on the
 * ribbon and plan around.
 *
 * An event that starts before the day or ends after it is clipped, so a
 * multi-day event occupies only the part that falls on this day.
 */
export function eventToBusy(event: CalendarEvent, dayKey: string): Busy | null {
  if (event.is_all_day || event.cancelled) return null;

  const start = new Date(event.starts_at);
  const end = new Date(event.ends_at);
  const dayStart = startOfLocalDay(dayKey);
  const dayEnd = dayStart + 1440 * 60_000;

  const from = Math.max(start.getTime(), dayStart);
  const to = Math.min(end.getTime(), dayEnd);
  if (to <= from) return null;

  const startMin = Math.floor((from - dayStart) / 60_000);
  const lengthMin = Math.max(1, Math.round((to - from) / 60_000));
  return { startMin, lengthMin };
}

function startOfLocalDay(dayKey: string): number {
  const [y, m, d] = dayKey.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d, 0, 0, 0, 0).getTime();
}

export function taskToBusy(task: Task): Busy | null {
  if (task.start_min === null || task.deleted) return null;
  return { startMin: task.start_min, lengthMin: task.length_min };
}

// -------------------------------------------------------------- freeGaps --

/**
 * The free spans in a day, as a union of everything busy subtracted from the
 * work window.
 *
 * This is arithmetic and it stays arithmetic forever. It is the ground truth
 * that `suggest` is only allowed to pick from, which is what makes the LLM
 * seam in stage 5 safe: a model that cannot invent a slot cannot break the
 * schedule.
 */
export function freeGaps(busy: readonly Busy[], prefs: Prefs): Interval[] {
  const spans: Interval[] = busy
    .filter((b) => b.lengthMin > 0)
    .map((b) => [b.startMin, b.startMin + b.lengthMin] as Interval)
    .sort((a, b) => a[0] - b[0]);

  // Union of overlapping and touching spans.
  const merged: Interval[] = [];
  for (const [s, e] of spans) {
    const last = merged.at(-1);
    if (last && s <= last[1]) last[1] = Math.max(last[1], e);
    else merged.push([s, e]);
  }

  const gaps: Interval[] = [];
  let cursor = prefs.workStartMin;
  for (const [s, e] of merged) {
    if (s - cursor >= MIN_GAP) gaps.push([cursor, Math.min(s, prefs.workEndMin)]);
    cursor = Math.max(cursor, e);
    if (cursor >= prefs.workEndMin) break;
  }
  if (prefs.workEndMin - cursor >= MIN_GAP) gaps.push([cursor, prefs.workEndMin]);

  return gaps.filter(([s, e]) => e - s >= MIN_GAP);
}

/** How much of the work window is still free. */
export function freeMinutes(gaps: readonly Interval[]): number {
  return gaps.reduce((sum, [s, e]) => sum + (e - s), 0);
}

// -------------------------------------------------------------- suggest ---

export type Suggestion = { taskId: string; startMin: number };

/**
 * The first gap this task actually fits in, with room to breathe and far
 * enough ahead to be actionable.
 *
 * Returns a suggestion, never a write. "Update portfolio (1h) fits in your
 * free time at 4:00" is this object, rendered as a card.
 *
 * THIS is the function an LLM replaces later, not freeGaps. Whatever replaces
 * it must still return a slot that freeGaps produced.
 */
export function suggest(
  task: Pick<Task, 'id' | 'length_min'>,
  gaps: readonly Interval[],
  nowMin: number,
): Suggestion | null {
  for (const [s, e] of gaps) {
    // Round UP, and round BEFORE checking the fit.
    //
    // roundTo5 goes to the nearest five, so the old code had two faults that
    // happened to cancel out most of the time. Rounding down could hand back
    // a slot closer than LEAD_MIN — at 17:52 it suggested 18:00, eight
    // minutes' notice, when the whole point of LEAD_MIN is ten. And the fit
    // was checked against the unrounded start, so rounding afterwards could
    // push the task past the end of the gap it was just measured into.
    const start = ceilTo5(Math.max(s, nowMin + LEAD_MIN));
    if (e - start >= task.length_min + BUFFER) {
      return { taskId: task.id, startMin: start };
    }
  }
  return null;
}

/** Up to the next five minutes. Never earlier than what it was given. */
export function ceilTo5(min: number): number {
  return Math.ceil(min / 5) * 5;
}

// -------------------------------------------------------------- overrun ---

export type Overrun = { taskId: string; overMin: number };

export function detectOverrun(
  task: Pick<Task, 'id' | 'length_min'>,
  session: { started_at: string; paused_ms: number },
  now: Date,
): Overrun | null {
  const elapsed = (now.getTime() - Date.parse(session.started_at) - session.paused_ms) / 60_000;
  const over = elapsed - task.length_min;
  if (over < OVERRUN_MIN) return null;
  return { taskId: task.id, overMin: roundTo5(over) };
}

// -------------------------------------------------------------- pushDay ---

export type Move =
  | { id: string; action: 'move'; startMin: number }
  | { id: string; action: 'to_inbox' }
  | { id: string; action: 'to_tomorrow' };

/**
 * What the rest of the day would look like, pushed back by `overMin`.
 *
 * IT RETURNS MOVES. IT DOES NOT APPLY THEM. The toast shows the count; the tap
 * enqueues the mutations.
 *
 * A task never silently lands on a meeting: calendar events are immovable, so
 * a collision sends the task to the Inbox rather than overlapping it.
 */
export function pushDay(args: {
  fromStartMin: number;
  overMin: number;
  tasks: readonly Task[];
  events: readonly Busy[];
  prefs: Prefs;
}): Move[] {
  const { fromStartMin, overMin, tasks, events, prefs } = args;

  const later = tasks
    .filter(
      (t) =>
        !t.deleted &&
        t.status !== 'done' &&
        t.start_min !== null &&
        t.start_min > fromStartMin,
    )
    .sort((a, b) => a.start_min! - b.start_min!);

  const moves: Move[] = [];
  for (const task of later) {
    const next = task.start_min! + overMin;

    if (collidesWithEvent(next, task.length_min, events)) {
      moves.push({ id: task.id, action: 'to_inbox' });
    } else if (next + task.length_min > prefs.workEndMin) {
      moves.push({ id: task.id, action: 'to_tomorrow' });
    } else {
      moves.push({ id: task.id, action: 'move', startMin: next });
    }
  }

  return moves;
}

export function collidesWithEvent(
  startMin: number,
  lengthMin: number,
  events: readonly Busy[],
): boolean {
  const end = startMin + lengthMin;
  return events.some((e) => startMin < e.startMin + e.lengthMin && e.startMin < end);
}

// --------------------------------------------------------------- helpers --

export function roundTo5(min: number): number {
  return Math.round(min / 5) * 5;
}

/**
 * Where a task would land if dropped on the day, used by the Plan flow: the
 * first gap it fits, ignoring how far away "now" is.
 */
export function firstFit(lengthMin: number, gaps: readonly Interval[]): number | null {
  for (const [s, e] of gaps) {
    if (e - s >= lengthMin) return s;
  }
  return null;
}
