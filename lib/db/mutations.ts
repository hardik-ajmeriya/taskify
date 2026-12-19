'use client';

/**
 * THE write path. Every change to a task in the whole app goes through here.
 *
 * Two rules it exists to make unbreakable:
 *   1. The row and its queue entry land in ONE Dexie transaction. A crash
 *      between the two is how an offline app loses a write.
 *   2. `rev` and `user_id` are never set here. The server owns both.
 */

import { db, enqueue, orderKeyBetween, type LocalTask } from '@/lib/db/dexie';
import type { Move } from '@/lib/schedule';
import { toDayKey } from '@/lib/time';

export async function writeTask(
  task: LocalTask,
  patch: Partial<LocalTask>,
): Promise<LocalTask> {
  const nowIso = new Date().toISOString();
  const next: LocalTask = { ...task, ...patch, updated_at: nowIso, dirty: true };

  await db.transaction('rw', db.tasks, db.queue, async () => {
    await db.tasks.put(next);
    await enqueue({
      mutation_id: crypto.randomUUID(),
      entity: 'task',
      op: patch.deleted ? 'delete' : 'upsert',
      entity_id: task.id,
      rev: task.rev,
      at: nowIso,
      data: next,
    });
  });

  return next;
}

/** Soft delete. The row survives in the database and in the export. */
export const deleteTask = (task: LocalTask) => writeTask(task, { deleted: true });

/**
 * Complete. `done_at` is stamped locally so the UI is instant, and the server
 * trigger stamps it again on arrival — whichever is earlier wins the merge,
 * which is what makes a completion impossible to lose.
 */
export const completeTask = (task: LocalTask) =>
  writeTask(task, { status: 'done', done_at: new Date().toISOString() });

export const reopenTask = (task: LocalTask) =>
  writeTask(task, { status: task.day ? 'planned' : 'inbox', done_at: null });

/** Back to the Inbox: no day means no time, or the check constraint fails. */
export const toInbox = (task: LocalTask) =>
  writeTask(task, { day: null, start_min: null, status: 'inbox' });

/** Onto a day, at the end of it. No time yet — that comes from planning. */
export async function toDay(task: LocalTask, day = toDayKey(new Date())) {
  const existing = await db.tasks.filter((t) => t.day === day && !t.deleted).toArray();
  const last = existing.sort((a, b) => a.order_key - b.order_key).at(-1);
  return writeTask(task, {
    day,
    status: task.status === 'done' ? 'done' : 'planned',
    order_key: orderKeyBetween(last?.order_key ?? null, null),
  });
}

/**
 * Apply the moves that `pushDay` returned.
 *
 * SEPARATE FROM pushDay ON PURPOSE. `pushDay` is pure and returns a plan;
 * this is the only thing that writes, and it runs from a tap and nothing
 * else. Constraint 8: nothing on the day moves without the user asking.
 *
 * Writes go one at a time through `writeTask`, so each lands in the queue as
 * its own mutation. A half-applied push is therefore still a consistent day
 * rather than a lost batch.
 */
export async function applyMoves(
  moves: readonly Move[],
  tasks: readonly LocalTask[],
  tomorrow: string,
): Promise<number> {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  let applied = 0;

  for (const move of moves) {
    const task = byId.get(move.id);
    if (!task) continue;

    if (move.action === 'move') {
      await writeTask(task, { start_min: move.startMin });
    } else if (move.action === 'to_inbox') {
      await toInbox(task);
    } else {
      // Tomorrow, with no time: a pushed task has lost its slot, and inventing
      // a new one on a day we have not looked at would be a guess.
      await writeTask(task, { day: tomorrow, start_min: null, status: 'planned' });
    }
    applied += 1;
  }

  return applied;
}
