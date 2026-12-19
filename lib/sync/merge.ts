/**
 * Conflict resolution, per field rather than per row.
 *
 * Precedence, highest first:
 *   1. delete  — beats any concurrent edit
 *   2. done    — beats not-done, whichever side is newer
 *   3. last write wins, on updated_at corrected for clock skew
 *
 * A NOTE ON "PER FIELD": the data model carries one `updated_at` per row, so a
 * true per-field merge is not possible for the symmetric fields — title, notes,
 * day, start_min, length_min all move together to whichever side is newer. The
 * rules that genuinely are per field are the asymmetric ones above, and those
 * are the ones that matter: they are the cases where losing a value is harmful
 * rather than merely annoying. Per-field timestamps would be the fix if the
 * symmetric fields ever start colliding in practice; they are not worth their
 * cost for a single-user app today.
 */

import type { DayPlan, Project, SubStep, Task } from '@/lib/schema';

/**
 * Which side is newer. `a` is the local row, whose timestamp came off the
 * device clock; `skewMs` is how far ahead of the server that clock runs.
 *
 * An exact tie goes to the remote, so two devices seeing the same pair of
 * timestamps converge on the same answer instead of each keeping its own.
 */
export function newerOf(aIso: string, bIso: string, skewMs: number): 'a' | 'b' {
  const a = Date.parse(aIso) - skewMs;
  const b = Date.parse(bIso);
  return a > b ? 'a' : 'b';
}

function pickWinner<T extends { updated_at: string }>(
  local: T,
  remote: T,
  skewMs: number,
): T {
  return newerOf(local.updated_at, remote.updated_at, skewMs) === 'a' ? local : remote;
}

/** The earliest of two optional timestamps. A fact keeps its first moment. */
function earliest(a: string | null, b: string | null): string | null {
  if (!a) return b;
  if (!b) return a;
  return Date.parse(a) <= Date.parse(b) ? a : b;
}

export function mergeTask(
  local: Task | undefined,
  remote: Task,
  skewMs: number,
): Task {
  if (!local) return remote;

  const out: Task = { ...pickWinner(local, remote, skewMs) };

  // 1. Delete beats everything. It is a soft delete, so the row survives in the
  //    database and in the export — nothing is actually lost.
  if (local.deleted || remote.deleted) {
    out.deleted = true;
    return out;
  }

  // 2. Done beats not-done. Un-doing by accident is one tap to fix; losing a
  //    completion is the thing that makes the app feel broken.
  if (local.status === 'done' || remote.status === 'done') {
    out.status = 'done';
    out.done_at = earliest(local.done_at, remote.done_at) ?? out.done_at;
    // A done task must carry a day, or it violates the tasks_status_day check.
    if (out.day === null) out.day = local.day ?? remote.day;
    if (out.day !== null && out.status === 'done' && out.start_min === null) {
      out.start_min = local.start_min ?? remote.start_min;
    }
  }

  return out;
}

export function mergeDayPlan(
  local: DayPlan | undefined,
  remote: DayPlan,
  skewMs: number,
): DayPlan {
  if (!local) return remote;

  const out: DayPlan = { ...pickWinner(local, remote, skewMs) };

  // A closed day is a record, not a draft. Reopening it is a deliberate
  // action, never the result of a merge.
  if (local.state === 'closed' || remote.state === 'closed') {
    out.state = 'closed';
    out.closed_at = earliest(local.closed_at, remote.closed_at) ?? out.closed_at;
  }

  return out;
}

export function mergeSubStep(
  local: SubStep | undefined,
  remote: SubStep,
  skewMs: number,
): SubStep {
  if (!local) return remote;
  const out: SubStep = { ...pickWinner(local, remote, skewMs) };
  if (local.deleted || remote.deleted) out.deleted = true;
  // Ticking a step off is the same asymmetry as completing a task.
  if (local.done || remote.done) out.done = true;
  return out;
}

export function mergeProject(
  local: Project | undefined,
  remote: Project,
  skewMs: number,
): Project {
  if (!local) return remote;
  const out: Project = { ...pickWinner(local, remote, skewMs) };
  if (local.deleted || remote.deleted) out.deleted = true;
  return out;
}

/**
 * focus_sessions are append-only and never merged. Each session is a separate
 * fact; two devices timing the same task produce two rows and the weekly
 * review sums them, which is correct.
 *
 * calendar_events are not here either: the scope is read-only, Google always
 * wins, and the local copy is discarded.
 */
export const NEVER_MERGED = ['focus_session', 'calendar_event'] as const;
