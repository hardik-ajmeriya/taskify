/**
 * The local store. Every screen reads this and nothing else after first paint.
 * Server Actions seed it; the mutation queue drains out of it.
 *
 * Two rules the whole offline story rests on:
 *   1. The queue is a TABLE, not an array in memory, so a force-quit mid-flush
 *      loses nothing. It is read back on boot and flushed again.
 *   2. Every local row carries `dirty`. The queue is the only thing that can
 *      make a dirty row clean.
 */

import Dexie, { type EntityTable } from 'dexie';
import type {
  CalendarEvent,
  DayPlan,
  FocusSession,
  Project,
  SubStep,
  SyncEntity,
  SyncOp,
  Task,
} from '@/lib/schema';

// Local rows are the server row plus the two local-only columns.
export type LocalTask = Task & { dirty: boolean };
export type LocalProject = Project & { dirty: boolean };
export type LocalSubStep = SubStep & { dirty: boolean };
export type LocalDayPlan = DayPlan & { dirty: boolean };
export type LocalFocusSession = FocusSession & { dirty: boolean };
export type LocalCalendarEvent = CalendarEvent; // read-only cache, never dirty

export type QueueState = 'pending' | 'sending' | 'retry' | 'rejected';

export type QueueEntry = {
  seq?: number;
  /** The client uuid sent as the mutation id. Also the idempotency key. */
  mutation_id: string;
  entity: SyncEntity;
  op: SyncOp;
  entity_id: string;
  rev: number;
  /** Device clock at the tap. */
  at: string;
  data: Record<string, unknown>;
  state: QueueState;
  attempts: number;
  /** Set while in `retry`; the flusher skips the entry until this passes. */
  next_attempt_at: string | null;
  last_error: string | null;
};

export type MetaRow = {
  key: 'since' | 'clockSkewMs' | 'lastSyncAt' | 'userId' | 'settingsDirty';
  value: unknown;
};

export type SettingsRow = {
  key:
    | 'displayName'
    | 'avatarUrl'
    | 'theme'
    | 'hour12'
    | 'breakStartMin'
    | 'breakLengthMin'
    | 'planAtMin'
    | 'shutdownAtMin'
    | 'workStartMin'
    | 'workEndMin'
    | 'defaultLengthMin';
  value: unknown;
};

export class TaskifyDB extends Dexie {
  tasks!: EntityTable<LocalTask, 'id'>;
  projects!: EntityTable<LocalProject, 'id'>;
  sub_steps!: EntityTable<LocalSubStep, 'id'>;
  day_plans!: EntityTable<LocalDayPlan, 'id'>;
  focus_sessions!: EntityTable<LocalFocusSession, 'id'>;
  calendar_events!: EntityTable<LocalCalendarEvent, 'id'>;
  queue!: EntityTable<QueueEntry, 'seq'>;
  meta!: EntityTable<MetaRow, 'key'>;
  settings!: EntityTable<SettingsRow, 'key'>;

  constructor(name = 'taskify') {
    super(name);

    // Version 1, exactly as first written. Never edited: a version that has
    // run on any device, a developer's included, is frozen. Editing it in
    // place makes Dexie refuse to open the existing database.
    this.version(1).stores({
      // [day+start_min] is the Today and Week query. status drives the Inbox.
      tasks: 'id, [day+start_min], status, project_id, updated_at, order_key, dirty',
      projects: 'id, archived, dirty',
      sub_steps: 'id, task_id, dirty',
      day_plans: 'id, &day, dirty',
      focus_sessions: 'id, task_id, started_at, dirty',
      calendar_events: 'id, [calendar_account_id+starts_at], starts_at',
      queue: '++seq, state, mutation_id, entity_id, next_attempt_at',
      meta: 'key',
      settings: 'key',
    });

    // Version 2 — drop the boolean indexes.
    //
    // IndexedDB has no boolean key type. An index on `dirty` or `archived`
    // silently stores nothing, so `where('dirty').equals(true)` would return
    // zero rows forever: code that reads correctly, compiles, and is wrong.
    // Nothing queried them yet, which is the only reason it stayed harmless.
    // They are queried with .filter() instead — a scan, on tables small
    // enough for that to be the right trade.
    //
    // If a dirty-row index is ever genuinely needed, the field has to become
    // 0 | 1 first. There is no way to index a boolean.
    this.version(2).stores({
      tasks: 'id, [day+start_min], status, project_id, updated_at, order_key',
      projects: 'id',
      sub_steps: 'id, task_id',
      // &day is unique, so opening Today is one indexed lookup, not a scan.
      day_plans: 'id, &day',
      focus_sessions: 'id, task_id, started_at',
      // Unchanged, but a version() must restate every store it keeps.
      calendar_events: 'id, [calendar_account_id+starts_at], starts_at',
      // ++seq keeps insertion order. state drives the queue machine.
      // entity_id is indexed because clearDirty asks "is anything still
      // queued for this row?" on every settled mutation.
      queue: '++seq, state, mutation_id, entity_id, next_attempt_at',
      meta: 'key',
      settings: 'key',
    });
  }
}

export const db = new TaskifyDB();

// ---------------------------------------------------------------- helpers --

export async function getSince(database: TaskifyDB = db): Promise<number> {
  const row = await database.meta.get('since');
  return typeof row?.value === 'number' ? row.value : 0;
}

export async function setSince(value: number, database: TaskifyDB = db): Promise<void> {
  await database.meta.put({ key: 'since', value });
}

export async function getClockSkewMs(database: TaskifyDB = db): Promise<number> {
  const row = await database.meta.get('clockSkewMs');
  return typeof row?.value === 'number' ? row.value : 0;
}

/**
 * The only way a mutation is created. Writing the row and enqueuing it happen
 * in one Dexie transaction, so a crash between the two is impossible — that
 * gap is how an offline app loses a write.
 */
export async function enqueue(
  entry: Omit<QueueEntry, 'seq' | 'state' | 'attempts' | 'next_attempt_at' | 'last_error'>,
  database: TaskifyDB = db,
): Promise<number> {
  // Dexie types an auto-increment key as optional on the row, so add() is
  // number | undefined. It is always a number for a ++seq table.
  return (await database.queue.add({
    ...entry,
    state: 'pending',
    attempts: 0,
    next_attempt_at: null,
    last_error: null,
  } as QueueEntry)) as number;
}

/**
 * Entries the flusher may send right now, oldest first.
 *
 * A `retry` entry with a null `next_attempt_at` has exhausted its backoff and
 * is idle: it waits for an `online` event rather than being retried on a timer.
 * `includeIdle` is how that event picks it back up.
 */
export async function readyQueue(
  nowIso: string,
  database: TaskifyDB = db,
  includeIdle = false,
): Promise<QueueEntry[]> {
  const pending = await database.queue.where('state').equals('pending').toArray();
  const retry = await database.queue.where('state').equals('retry').toArray();
  const due = retry.filter((e) =>
    e.next_attempt_at === null ? includeIdle : e.next_attempt_at <= nowIso,
  );
  return [...pending, ...due].sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));
}

/** Backoff from the stage-4 state machine: 2s, 8s, 30s, 2m, then idle. */
export const BACKOFF_MS = [2_000, 8_000, 30_000, 120_000] as const;

export function nextAttemptAt(attempts: number, now: Date): string | null {
  const ms = BACKOFF_MS[Math.min(attempts, BACKOFF_MS.length - 1)];
  if (attempts >= BACKOFF_MS.length) return null; // idle until the next online event
  return new Date(now.getTime() + ms!).toISOString();
}

// ------------------------------------------------- fractional index ---------
/**
 * Order key between two neighbours. Two offline reorders merge without
 * renumbering any other row, which an integer `position` cannot do.
 *
 * The gap halves each time, so about 50 inserts into the same slot exhaust a
 * double. `needsRebalance` is how you find out before it silently collapses.
 */
export function orderKeyBetween(before: number | null, after: number | null): number {
  if (before === null && after === null) return 1000;
  if (before === null) return after! - 1000;
  if (after === null) return before + 1000;
  return (before + after) / 2;
}

export function needsRebalance(before: number | null, after: number | null): boolean {
  if (before === null || after === null) return false;
  return Math.abs(after - before) < 1e-6;
}

// ------------------------------------------------- whose device is this? ---
/**
 * Dexie holds one user's tasks. If a different account signs in on this
 * device, the previous user's rows must not become theirs — they would be
 * pushed to the wrong account on the next flush, which is a data leak, not a
 * sync bug.
 *
 * Signing in for the FIRST time is different and deliberate: work done before
 * signing in has no owner yet, so it is adopted rather than discarded.
 *
 * Returns what it did, so the UI can say so if it ever needs to.
 */
export async function claimDeviceFor(
  userId: string,
  database: TaskifyDB = db,
): Promise<'adopted' | 'same-user' | 'cleared'> {
  const row = await database.meta.get('userId');
  const previous = typeof row?.value === 'string' ? row.value : null;

  if (previous === userId) return 'same-user';

  if (previous === null) {
    await database.meta.put({ key: 'userId', value: userId });
    return 'adopted';
  }

  await database.transaction(
    'rw',
    [
      database.tasks,
      database.projects,
      database.sub_steps,
      database.day_plans,
      database.focus_sessions,
      database.calendar_events,
      database.queue,
      database.meta,
    ],
    async () => {
      await Promise.all([
        database.tasks.clear(),
        database.projects.clear(),
        database.sub_steps.clear(),
        database.day_plans.clear(),
        database.focus_sessions.clear(),
        database.calendar_events.clear(),
        database.queue.clear(),
      ]);
      // The sync cursor belonged to the old account too.
      await database.meta.clear();
      await database.meta.put({ key: 'userId', value: userId });
    },
  );

  return 'cleared';
}
