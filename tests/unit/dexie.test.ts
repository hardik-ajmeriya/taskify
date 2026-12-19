import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  BACKOFF_MS,
  TaskifyDB,
  enqueue,
  needsRebalance,
  nextAttemptAt,
  orderKeyBetween,
  readyQueue,
} from '@/lib/db/dexie';

let db: TaskifyDB;

beforeEach(async () => {
  db = new TaskifyDB(`taskify-test-${Math.random().toString(36).slice(2)}`);
  await db.open();
});

describe('the stores open and round-trip', () => {
  it('writes and reads a task by its day index', async () => {
    await db.tasks.put({
      id: '11111111-1111-4111-8111-111111111111',
      project_id: null,
      title: 'Build checkout page',
      notes: null,
      day: '2026-12-18',
      start_min: 660,
      length_min: 120,
      status: 'planned',
      order_key: 1000,
      done_at: null,
      updated_at: new Date().toISOString(),
      rev: 1,
      deleted: false,
      dirty: true,
    });

    const today = await db.tasks
      .where('[day+start_min]')
      .between(['2026-12-18', 0], ['2026-12-18', 1440])
      .toArray();

    expect(today).toHaveLength(1);
    expect(today[0]!.start_min).toBe(660);
  });

  it('keeps day unique on day_plans', async () => {
    const base = {
      day: '2026-12-18',
      state: 'planning' as const,
      planned_min: 0,
      done_min: 0,
      moved_count: 0,
      closed_at: null,
      updated_at: new Date().toISOString(),
      rev: 1,
      dirty: false,
    };
    await db.day_plans.put({ ...base, id: '11111111-1111-4111-8111-111111111111' });
    await expect(
      db.day_plans.add({ ...base, id: '22222222-2222-4222-8222-222222222222' }),
    ).rejects.toThrow();
  });
});

describe('the queue survives and orders correctly', () => {
  it('keeps insertion order across a close and reopen', async () => {
    const name = db.name;
    for (const title of ['first', 'second', 'third']) {
      await enqueue(
        {
          mutation_id: crypto.randomUUID(),
          entity: 'task',
          op: 'upsert',
          entity_id: crypto.randomUUID(),
          rev: 1,
          at: new Date().toISOString(),
          data: { title },
        },
        db,
      );
    }
    db.close();

    // A force-quit mid-flush is this: reopen and the queue is still there.
    const reopened = new TaskifyDB(name);
    await reopened.open();
    const entries = await readyQueue(new Date().toISOString(), reopened);
    expect(entries.map((e) => e.data.title)).toEqual(['first', 'second', 'third']);
    expect(entries.every((e) => e.state === 'pending')).toBe(true);
  });

  it('holds back a retry entry until its backoff has passed', async () => {
    const seq = await enqueue(
      {
        mutation_id: crypto.randomUUID(),
        entity: 'task',
        op: 'upsert',
        entity_id: crypto.randomUUID(),
        rev: 1,
        at: new Date().toISOString(),
        data: {},
      },
      db,
    );
    await db.queue.update(seq, {
      state: 'retry',
      next_attempt_at: new Date(Date.now() + 60_000).toISOString(),
    });

    expect(await readyQueue(new Date().toISOString(), db)).toHaveLength(0);
    expect(await readyQueue(new Date(Date.now() + 90_000).toISOString(), db)).toHaveLength(1);

    // An exhausted entry goes idle and is only picked up by an online event.
    await db.queue.update(seq, { next_attempt_at: null });
    expect(await readyQueue(new Date(Date.now() + 90_000).toISOString(), db)).toHaveLength(0);
    expect(await readyQueue(new Date().toISOString(), db, true)).toHaveLength(1);
  });
});

describe('backoff', () => {
  it('follows 2s, 8s, 30s, 2m, then goes idle', () => {
    const now = new Date('2026-12-18T10:00:00Z');
    const offsets = [0, 1, 2, 3].map(
      (n) => new Date(nextAttemptAt(n, now)!).getTime() - now.getTime(),
    );
    expect(offsets).toEqual([...BACKOFF_MS]);
    expect(nextAttemptAt(4, now)).toBeNull();
  });
});

describe('fractional index', () => {
  it('places a key between two neighbours', () => {
    expect(orderKeyBetween(1000, 2000)).toBe(1500);
    expect(orderKeyBetween(null, 1000)).toBe(0);
    expect(orderKeyBetween(1000, null)).toBe(2000);
    expect(orderKeyBetween(null, null)).toBe(1000);
  });

  it('two offline reorders into the same slot do not collide', () => {
    const a = orderKeyBetween(1000, 2000);
    const b = orderKeyBetween(1000, a);
    const c = orderKeyBetween(a, 2000);
    expect(new Set([a, b, c]).size).toBe(3);
    expect(b).toBeLessThan(a);
    expect(c).toBeGreaterThan(a);
  });

  it('flags the point where a double runs out of room', () => {
    let lo = 1000;
    let hi = 1000.000001;
    expect(needsRebalance(lo, hi)).toBe(true);
    expect(needsRebalance(1000, 2000)).toBe(false);
  });
});
