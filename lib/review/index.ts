/**
 * The weekly review, as a pure function.
 *
 * No Dexie, no React, no dates beyond the day keys handed in. The screen and
 * the share card both render THIS object, so the number on the card can never
 * disagree with the number on the screen — which is the failure mode of
 * computing a share image separately from the view it came from.
 */

import type { Project, Task } from '@/lib/schema';
import { addDays } from '@/lib/time';

/** Under two planned hours, a week is quiet rather than failed. */
export const QUIET_WEEK_MIN = 120;

/** Monday first, matching weekStartOf. */
export const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'] as const;

export type DayStat = {
  day: string;
  letter: string;
  plannedMin: number;
  doneMin: number;
};

export type WeekReview = {
  weekStart: string;
  weekEnd: string;
  plannedMin: number;
  doneMin: number;
  /** 0-100, rounded. 0 when nothing was planned — never NaN, never 100. */
  percent: number;
  days: DayStat[];
  bestDay: DayStat | null;
  topProject: { name: string; doneMin: number } | null;
  movedOn: number;
  headline: string;
};

/**
 * Headlines by completion band.
 *
 * THE ONE PLACE IN THIS PROJECT WHERE COPY WAS WRITTEN RATHER THAN TAKEN FROM
 * THE DESIGN. The frame shows "A steady week" at 90% and gives no other band,
 * so the rest are a proposal — flagged for Hardik rather than quietly shipped.
 *
 * The rule they follow: never congratulate, never scold. A planner that calls
 * a bad week bad is a planner people stop opening on bad weeks.
 */
export function headlineFor(percent: number, plannedMin: number): string {
  // A week with barely anything in it did not "get away" — there was nothing
  // to lose. Seen in testing: one unfinished hour produced "The week got
  // away", which is both untrue and the sort of line that makes people stop
  // opening the app. Below two hours planned, the week was quiet, whatever
  // the percentage says.
  if (plannedMin < QUIET_WEEK_MIN) return 'A quiet week';
  if (percent >= 95) return 'You cleared the week';
  if (percent >= 75) return 'A steady week';
  if (percent >= 40) return 'Half the week landed';
  return 'The week got away';
}

export function buildReview(args: {
  weekStart: string;
  tasks: readonly Task[];
  projects: readonly Project[];
}): WeekReview {
  const { weekStart, tasks, projects } = args;

  const dayKeys = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const weekEnd = dayKeys[6]!;
  const inWeek = new Set(dayKeys);

  const live = tasks.filter((t) => !t.deleted);
  const ofWeek = live.filter((t) => t.day !== null && inWeek.has(t.day));

  const days: DayStat[] = dayKeys.map((day, i) => {
    const forDay = ofWeek.filter((t) => t.day === day);
    return {
      day,
      letter: LETTERS[i]!,
      plannedMin: forDay.reduce((sum, t) => sum + t.length_min, 0),
      doneMin: forDay
        .filter((t) => t.status === 'done')
        .reduce((sum, t) => sum + t.length_min, 0),
    };
  });

  const plannedMin = days.reduce((sum, d) => sum + d.plannedMin, 0);
  const doneMin = days.reduce((sum, d) => sum + d.doneMin, 0);
  const percent = plannedMin === 0 ? 0 : Math.round((doneMin / plannedMin) * 100);

  // A week where nothing was finished has no best day. Naming Monday because
  // it sorts first would be a lie told by an argmax with no guard.
  const bestDay = days.reduce<DayStat | null>(
    (best, d) => (d.doneMin > 0 && (best === null || d.doneMin > best.doneMin) ? d : best),
    null,
  );

  const byProject = new Map<string, number>();
  for (const t of ofWeek) {
    if (t.status !== 'done' || t.project_id === null) continue;
    byProject.set(t.project_id, (byProject.get(t.project_id) ?? 0) + t.length_min);
  }
  let topProject: { name: string; doneMin: number } | null = null;
  for (const [id, mins] of byProject) {
    if (topProject !== null && mins <= topProject.doneMin) continue;
    const project = projects.find((p) => p.id === id);
    if (project === undefined) continue;
    topProject = { name: project.name, doneMin: mins };
  }

  /**
   * "Moved to next week."
   *
   * There is no move history in the model, and Task has no `created_at`, so
   * this is a DERIVED count rather than a log: a task last touched during
   * this week that now sits on a later day, still unfinished. pushDay's
   * `to_tomorrow` is exactly that shape.
   *
   * Known limits, both acceptable: a task the user drags forward by hand
   * counts too, and a task moved out and then moved back is not counted.
   * Both read as "did not get done this week, and is now later", which is
   * what the line claims.
   */
  const movedOn = live.filter(
    (t) =>
      t.status !== 'done' &&
      t.day !== null &&
      t.day > weekEnd &&
      t.updated_at.slice(0, 10) >= weekStart &&
      t.updated_at.slice(0, 10) <= weekEnd,
  ).length;

  return {
    weekStart,
    weekEnd,
    plannedMin,
    doneMin,
    percent,
    days,
    bestDay,
    topProject,
    movedOn,
    headline: headlineFor(percent, plannedMin),
  };
}

/** "14 to 20 December", as the frames write it. */
export function formatWeekRange(weekStart: string, weekEnd: string): string {
  const start = new Date(`${weekStart}T00:00:00`);
  const end = new Date(`${weekEnd}T00:00:00`);
  const month = (d: Date) => d.toLocaleDateString('en-GB', { month: 'long' });
  if (start.getMonth() === end.getMonth()) {
    return `${start.getDate()} to ${end.getDate()} ${month(end)}`;
  }
  return `${start.getDate()} ${month(start)} to ${end.getDate()} ${month(end)}`;
}

/** The full weekday name, for "Best day". */
export function weekdayName(dayKey: string): string {
  return new Date(`${dayKey}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'long' });
}
