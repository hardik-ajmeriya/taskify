/**
 * The queue flusher. The only thing in the app that turns a dirty row clean.
 *
 * It is deliberately transport-agnostic: `flush` takes a function, not a URL,
 * so the whole state machine is testable without a server and without mocking
 * fetch. `postSync` below is the real transport.
 */

import {
  BACKOFF_MS,
  type LocalDayPlan,
  type LocalProject,
  type LocalSubStep,
  type LocalTask,
  type QueueEntry,
  type TaskifyDB,
  db as defaultDb,
  getClockSkewMs,
  readyQueue,
  setSince,
} from '@/lib/db/dexie';
import { mergeDayPlan, mergeProject, mergeSubStep, mergeTask } from '@/lib/sync/merge';
import {
  type DayPlan,
  type FocusSession,
  type Project,
  type SubStep,
  SyncResponse as SyncResponseSchema,
  type SyncRequest,
  type SyncResponse,
  type Task,
} from '@/lib/schema';

export type SyncTransport = (req: SyncRequest) => Promise<SyncResponse>;

export type FlushOptions = {
  db?: TaskifyDB;
  transport: SyncTransport;
  now?: () => Date;
  /** Shown once per rejection. The user is told, and never asked to act. */
  onToast?: (message: string) => void;
  /** Make a request even with an empty queue, to pull. Default true. */
  pullWhenEmpty?: boolean;
  /** Pick up entries that have exhausted their backoff. Set on an `online` event. */
  includeIdle?: boolean;
  /** Mutations per request. Matches the SyncRequest schema's cap. */
  maxBatch?: number;
};

export type FlushResult = {
  sent: number;
  applied: number;
  rejected: number;
  pulled: number;
  serverRev: number | null;
  error?: string;
};

const EMPTY: FlushResult = {
  sent: 0,
  applied: 0,
  rejected: 0,
  pulled: 0,
  serverRev: null,
};

/**
 * One flush per database at a time. Two overlapping flushes would send the
 * same mutations twice — harmless on the server thanks to the idempotency key,
 * but it doubles the traffic and makes the queue states race.
 */
const inFlight = new Map<string, Promise<FlushResult>>();

/**
 * Entries left in `sending` when the app died mid-request. Call this once on
 * boot, before the first flush. Without it those mutations are stranded: the
 * row stays dirty forever and nothing ever tells the user.
 */
export async function recoverStuckSending(database: TaskifyDB = defaultDb): Promise<number> {
  const stuck = await database.queue.where('state').equals('sending').toArray();
  await Promise.all(
    stuck.map((e) =>
      database.queue.update(e.seq!, {
        state: 'pending' as const,
        next_attempt_at: null,
      }),
    ),
  );
  return stuck.length;
}

export async function flush(options: FlushOptions): Promise<FlushResult> {
  const database = options.db ?? defaultDb;
  const key = database.name;
  const running = inFlight.get(key);
  if (running) {
    await running.catch(() => {});
    return EMPTY;
  }
  const run = flushOnce(options, database);
  inFlight.set(key, run);
  try {
    return await run;
  } finally {
    inFlight.delete(key);
  }
}

async function flushOnce(options: FlushOptions, database: TaskifyDB): Promise<FlushResult> {
  const now = options.now ?? (() => new Date());
  const maxBatch = options.maxBatch ?? 500;
  const pullWhenEmpty = options.pullWhenEmpty ?? true;
  const at = now();

  const all = await readyQueue(at.toISOString(), database, options.includeIdle ?? false);
  const batch = all.slice(0, maxBatch);

  if (batch.length === 0 && !pullWhenEmpty) return EMPTY;

  const sinceRow = await database.meta.get('since');
  const since = typeof sinceRow?.value === 'number' ? sinceRow.value : 0;

  // Claim the batch before the request leaves. If the app dies now, these sit
  // in `sending` and recoverStuckSending finds them on the next boot.
  await database.transaction('rw', database.queue, async () => {
    for (const entry of batch) {
      await database.queue.update(entry.seq!, { state: 'sending' as const });
    }
  });

  const request: SyncRequest = {
    since,
    mutations: batch.map((e) => ({
      id: e.mutation_id,
      entity: e.entity,
      op: e.op,
      rev: e.rev,
      at: e.at,
      data: e.data,
    })),
  };

  let response: SyncResponse;
  try {
    response = SyncResponseSchema.parse(await options.transport(request));
  } catch (err) {
    await markRetry(database, batch, at, err);
    return {
      ...EMPTY,
      sent: batch.length,
      error: err instanceof Error ? err.message : String(err),
    };
  }

  // Clock skew, measured before anything is merged. Without it a phone whose
  // clock is twenty minutes fast silently wins every conflict.
  const skewMs = now().getTime() - Date.parse(response.serverTime);
  await database.meta.put({ key: 'clockSkewMs', value: skewMs });
  await database.meta.put({ key: 'lastSyncAt', value: at.toISOString() });

  const appliedIds = new Set(response.applied);
  const rejectedById = new Map(response.rejected.map((r) => [r.id, r.reason]));

  const settled = batch.filter(
    (e) => appliedIds.has(e.mutation_id) || rejectedById.has(e.mutation_id),
  );

  await database.transaction('rw', database.queue, async () => {
    for (const entry of settled) {
      await database.queue.delete(entry.seq!);
    }
  });

  // Anything the server neither applied nor rejected is still ours to send.
  const unsettled = batch.filter((e) => !appliedIds.has(e.mutation_id) && !rejectedById.has(e.mutation_id));
  if (unsettled.length > 0) await markRetry(database, unsettled, at, new Error('no verdict'));

  const pulled = await applyChanges(database, response.changes, await getClockSkewMs(database));
  await clearDirty(database, settled);
  await setSince(response.serverRev, database);

  if (options.onToast) {
    for (const [, reason] of rejectedById) {
      options.onToast(`One change could not be saved: ${reason}. The server copy is shown.`);
    }
  }

  return {
    sent: batch.length,
    applied: response.applied.length,
    rejected: response.rejected.length,
    pulled,
    serverRev: response.serverRev,
  };
}

async function markRetry(
  database: TaskifyDB,
  entries: QueueEntry[],
  at: Date,
  err: unknown,
): Promise<void> {
  const message = err instanceof Error ? err.message : String(err);
  await database.transaction('rw', database.queue, async () => {
    for (const entry of entries) {
      // The backoff is picked from the attempt count BEFORE this failure, so
      // the first failure waits 2s rather than skipping straight to 8s.
      const waitMs = BACKOFF_MS[entry.attempts];
      await database.queue.update(entry.seq!, {
        state: 'retry' as const,
        attempts: entry.attempts + 1,
        next_attempt_at:
          waitMs === undefined ? null : new Date(at.getTime() + waitMs).toISOString(),
        last_error: message,
      });
    }
  });
}

/** Drop `dirty` only when nothing is still queued for that row. */
async function clearDirty(database: TaskifyDB, settled: QueueEntry[]): Promise<void> {
  const byEntity = new Map<string, Set<string>>();
  for (const e of settled) {
    if (!byEntity.has(e.entity)) byEntity.set(e.entity, new Set());
    byEntity.get(e.entity)!.add(e.entity_id);
  }

  for (const [entity, ids] of byEntity) {
    const table = tableFor(database, entity);
    if (!table) continue;
    for (const id of ids) {
      const stillQueued = await database.queue.where('entity_id').equals(id).count();
      if (stillQueued > 0) continue;
      const row = await table.get(id);
      if (row) await table.update(id, { dirty: false } as never);
    }
  }
}

function tableFor(database: TaskifyDB, entity: string) {
  switch (entity) {
    case 'task':
      return database.tasks;
    case 'project':
      return database.projects;
    case 'sub_step':
      return database.sub_steps;
    case 'day_plan':
      return database.day_plans;
    case 'focus_session':
      return database.focus_sessions;
    default:
      return null;
  }
}

/** Fold the server's changes into Dexie through the merge rules. */
async function applyChanges(
  database: TaskifyDB,
  changes: SyncResponse['changes'],
  skewMs: number,
): Promise<number> {
  let count = 0;

  for (const change of changes) {
    switch (change.entity) {
      case 'task': {
        const remote = change.data as unknown as Task;
        const local = (await database.tasks.get(remote.id)) as LocalTask | undefined;
        const merged = mergeTask(local, remote, skewMs);
        await database.tasks.put({ ...merged, dirty: local?.dirty ?? false });
        count++;
        break;
      }
      case 'project': {
        const remote = change.data as unknown as Project;
        const local = (await database.projects.get(remote.id)) as LocalProject | undefined;
        const merged = mergeProject(local, remote, skewMs);
        await database.projects.put({ ...merged, dirty: local?.dirty ?? false });
        count++;
        break;
      }
      case 'sub_step': {
        const remote = change.data as unknown as SubStep;
        const local = (await database.sub_steps.get(remote.id)) as LocalSubStep | undefined;
        const merged = mergeSubStep(local, remote, skewMs);
        await database.sub_steps.put({ ...merged, dirty: local?.dirty ?? false });
        count++;
        break;
      }
      case 'day_plan': {
        const remote = change.data as unknown as DayPlan;
        const local = (await database.day_plans.get(remote.id)) as LocalDayPlan | undefined;
        const merged = mergeDayPlan(local, remote, skewMs);
        await database.day_plans.put({ ...merged, dirty: local?.dirty ?? false });
        count++;
        break;
      }
      case 'focus_session': {
        // Append-only: taken as sent, never merged.
        const remote = change.data as unknown as FocusSession;
        await database.focus_sessions.put({ ...remote, dirty: false });
        count++;
        break;
      }
    }
  }

  return count;
}

/** The real transport. Kept apart from the state machine on purpose. */
export const postSync: SyncTransport = async (req) => {
  const res = await fetch('/api/sync', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(req),
  });
  if (!res.ok) throw new Error(`sync failed: ${res.status}`);
  return (await res.json()) as SyncResponse;
};
