/**
 * The queue state machine, end to end. These are the five scenarios the whole
 * offline architecture exists for, and they were written before the sync code.
 *
 * Nothing here mocks Dexie — fake-indexeddb is a real IndexedDB, so a
 * transaction that would fail in a browser fails here too.
 */

import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { TaskifyDB, enqueue, getSince } from '@/lib/db/dexie';
import { flush, recoverStuckSending } from '@/lib/sync/flush';
import type { SyncRequest, SyncResponse, Task } from '@/lib/schema';

const TASK_A = '11111111-1111-4111-8111-111111111111';
const TASK_B = '22222222-2222-4222-8222-222222222222';

let db: TaskifyDB;
const NOW = new Date('2026-12-18T10:00:00.000Z');
const now = () => NOW;

beforeEach(async () => {
  db = new TaskifyDB(`sync-test-${Math.random().toString(36).slice(2)}`);
  await db.open();
});

function localTask(id: string, over: Partial<Task> = {}) {
  return {
    id,
    project_id: null,
    title: 'Build checkout page',
    notes: null,
    day: '2026-12-18',
    start_min: 660,
    length_min: 120,
    status: 'planned' as const,
    order_key: 1000,
    done_at: null,
    updated_at: NOW.toISOString(),
    rev: 1,
    deleted: false,
    dirty: true,
    ...over,
  };
}

/** A transport that records every request it was given. */
function recordingTransport(reply: (req: SyncRequest) => SyncResponse) {
  const calls: SyncRequest[] = [];
  const fn = async (req: SyncRequest): Promise<SyncResponse> => {
    calls.push(structuredClone(req));
    return reply(req);
  };
  return { fn, calls };
}

const okReply =
  (serverRev = 100, changes: SyncResponse['changes'] = []) =>
  (req: SyncRequest): SyncResponse => ({
    serverRev,
    applied: req.mutations.map((m) => m.id),
    rejected: [],
    changes,
    serverTime: NOW.toISOString(),
  });

async function writeOffline(id: string, over: Partial<Task> = {}) {
  const row = localTask(id, over);
  await db.transaction('rw', db.tasks, db.queue, async () => {
    await db.tasks.put(row);
    await enqueue(
      {
        mutation_id: crypto.randomUUID(),
        entity: 'task',
        op: 'upsert',
        entity_id: id,
        rev: row.rev,
        at: NOW.toISOString(),
        data: row,
      },
      db,
    );
  });
  return row;
}

// --------------------------------------------------------- 1. offline ------

describe('1. a write made with no network', () => {
  it('lands in Dexie and in the queue, in one transaction', async () => {
    await writeOffline(TASK_A);
    expect(await db.tasks.count()).toBe(1);
    expect(await db.queue.count()).toBe(1);
    const entry = (await db.queue.toArray())[0]!;
    expect(entry.state).toBe('pending');
    expect((await db.tasks.get(TASK_A))!.dirty).toBe(true);
  });

  it('is still there after the app is closed and reopened', async () => {
    await writeOffline(TASK_A);
    const name = db.name;
    db.close();

    const reopened = new TaskifyDB(name);
    await reopened.open();
    expect(await reopened.queue.count()).toBe(1);
    expect(await reopened.tasks.count()).toBe(1);
  });
});

// ------------------------------------------------------- 2. reconnect -----

describe('2. reconnect and flush', () => {
  it('sends the queue, clears it, and marks the rows clean', async () => {
    await writeOffline(TASK_A);
    await writeOffline(TASK_B);

    const t = recordingTransport(okReply(184260));
    const result = await flush({ db, transport: t.fn, now });

    expect(t.calls).toHaveLength(1);
    expect(t.calls[0]!.mutations).toHaveLength(2);
    expect(result.applied).toBe(2);
    expect(await db.queue.count()).toBe(0);
    expect((await db.tasks.get(TASK_A))!.dirty).toBe(false);
    expect((await db.tasks.get(TASK_B))!.dirty).toBe(false);
  });

  it('sends `since` and stores the new serverRev', async () => {
    await db.meta.put({ key: 'since', value: 184221 });
    await writeOffline(TASK_A);

    const t = recordingTransport(okReply(184260));
    await flush({ db, transport: t.fn, now });

    expect(t.calls[0]!.since).toBe(184221);
    expect(await getSince(db)).toBe(184260);
  });

  it('pushes and pulls in one round trip', async () => {
    await writeOffline(TASK_A);
    const incoming = localTask(TASK_B, { title: 'From another phone' });
    const t = recordingTransport(
      okReply(184260, [{ entity: 'task', op: 'upsert', data: incoming }]),
    );

    await flush({ db, transport: t.fn, now });

    expect(t.calls).toHaveLength(1); // not two
    const pulled = await db.tasks.get(TASK_B);
    expect(pulled!.title).toBe('From another phone');
    expect(pulled!.dirty).toBe(false);
  });

  it('records clock skew from serverTime', async () => {
    await writeOffline(TASK_A);
    // The device is 20 minutes ahead of the server.
    const deviceNow = () => new Date(NOW.getTime() + 20 * 60_000);
    const t = recordingTransport(okReply(1));
    await flush({ db, transport: t.fn, now: deviceNow });

    const skew = (await db.meta.get('clockSkewMs'))!.value as number;
    expect(skew).toBeGreaterThan(19 * 60_000);
    expect(skew).toBeLessThan(21 * 60_000);
  });

  it('does nothing and makes no request when the queue is empty and nothing is due', async () => {
    const t = recordingTransport(okReply(1));
    const result = await flush({ db, transport: t.fn, now, pullWhenEmpty: false });
    expect(t.calls).toHaveLength(0);
    expect(result.sent).toBe(0);
  });
});

// ------------------------------------------------------- 3. duplicate -----

describe('3. a duplicate POST is harmless', () => {
  it('replaying the same mutations twice leaves one row and an empty queue', async () => {
    await writeOffline(TASK_A);
    const first = (await db.queue.toArray())[0]!;

    const t = recordingTransport(okReply(100));
    await flush({ db, transport: t.fn, now });
    // A service worker retry: the same payload goes out again.
    await t.fn(t.calls[0]!);

    expect(await db.tasks.count()).toBe(1);
    expect(await db.queue.count()).toBe(0);
    // The mutation id is stable across retries — that is the idempotency key.
    expect(t.calls[0]!.mutations[0]!.id).toBe(first.mutation_id);
    expect(t.calls[1]!.mutations[0]!.id).toBe(first.mutation_id);
  });

  it('two flushes running at once send the queue only once', async () => {
    await writeOffline(TASK_A);
    let inFlight = 0;
    let maxInFlight = 0;
    const transport = async (req: SyncRequest): Promise<SyncResponse> => {
      maxInFlight = Math.max(maxInFlight, ++inFlight);
      await new Promise((r) => setTimeout(r, 10));
      inFlight--;
      return okReply(100)(req);
    };

    await Promise.all([
      flush({ db, transport, now }),
      flush({ db, transport, now }),
    ]);

    expect(maxInFlight).toBe(1);
    expect(await db.queue.count()).toBe(0);
  });
});

// -------------------------------------------------------- 4. rejected -----

describe('4. a rejected mutation', () => {
  it('drops the entry, keeps the server state, and tells the user once', async () => {
    await writeOffline(TASK_A);
    const toasts: string[] = [];

    const transport = async (req: SyncRequest): Promise<SyncResponse> => ({
      serverRev: 100,
      applied: [],
      rejected: [{ id: req.mutations[0]!.id, reason: 'parent task was deleted' }],
      // The server sends the truth back with the rejection.
      changes: [
        { entity: 'task', op: 'upsert', data: { ...localTask(TASK_A), deleted: true } },
      ],
      serverTime: NOW.toISOString(),
    });

    const result = await flush({
      db,
      transport,
      now,
      onToast: (m) => toasts.push(m),
    });

    expect(result.rejected).toBe(1);
    expect(await db.queue.count()).toBe(0); // never retried forever
    expect((await db.tasks.get(TASK_A))!.deleted).toBe(true);
    expect(toasts).toHaveLength(1);
    expect(toasts[0]).toContain('deleted');
  });

  it('does not block the mutations that were accepted alongside it', async () => {
    await writeOffline(TASK_A);
    await writeOffline(TASK_B);

    const transport = async (req: SyncRequest): Promise<SyncResponse> => ({
      serverRev: 100,
      applied: [req.mutations[1]!.id],
      rejected: [{ id: req.mutations[0]!.id, reason: 'stale' }],
      changes: [],
      serverTime: NOW.toISOString(),
    });

    const result = await flush({ db, transport, now, onToast: () => {} });
    expect(result.applied).toBe(1);
    expect(result.rejected).toBe(1);
    expect(await db.queue.count()).toBe(0);
    expect((await db.tasks.get(TASK_B))!.dirty).toBe(false);
  });
});

// ---------------------------------------------- 5. failure and backoff ----

describe('5. the network fails', () => {
  it('moves entries to retry with a backoff, and does not lose them', async () => {
    await writeOffline(TASK_A);
    const transport = async () => {
      throw new Error('Failed to fetch');
    };

    const result = await flush({ db, transport, now });

    expect(result.error).toBeTruthy();
    expect(await db.queue.count()).toBe(1);
    const entry = (await db.queue.toArray())[0]!;
    expect(entry.state).toBe('retry');
    expect(entry.attempts).toBe(1);
    expect(new Date(entry.next_attempt_at!).getTime()).toBe(NOW.getTime() + 2_000);
    expect((await db.tasks.get(TASK_A))!.dirty).toBe(true);
  });

  it('holds the entry back until the backoff has passed, then sends it', async () => {
    await writeOffline(TASK_A);
    let fail = true;
    const transport = async (req: SyncRequest): Promise<SyncResponse> => {
      if (fail) throw new Error('offline');
      return okReply(100)(req);
    };

    await flush({ db, transport, now });
    fail = false;

    // Too early: the entry is not due yet, so nothing is sent.
    const early = await flush({ db, transport, now: () => new Date(NOW.getTime() + 500) });
    expect(early.sent).toBe(0);
    expect(await db.queue.count()).toBe(1);

    const late = await flush({ db, transport, now: () => new Date(NOW.getTime() + 5_000) });
    expect(late.applied).toBe(1);
    expect(await db.queue.count()).toBe(0);
  });

  it('goes idle after the fourth failure rather than hammering', async () => {
    await writeOffline(TASK_A);
    const transport = async () => {
      throw new Error('offline');
    };

    let t = NOW.getTime();
    for (let i = 0; i < 5; i++) {
      await flush({ db, transport, now: () => new Date(t) });
      t += 10 * 60_000;
    }

    const entry = (await db.queue.toArray())[0]!;
    expect(entry.attempts).toBeGreaterThanOrEqual(4);
    expect(entry.next_attempt_at).toBeNull(); // idle until an online event
  });
});

// ------------------------------------------- 6. force-quit mid-flush ------

describe('6. a force-quit mid-flush', () => {
  it('leaves entries stuck in sending, and boot recovers them', async () => {
    await writeOffline(TASK_A);
    const name = db.name;

    // The request goes out, the user kills the app before the reply lands.
    const transport = async (): Promise<SyncResponse> => {
      db.close();
      throw new Error('app was killed');
    };
    await flush({ db, transport, now }).catch(() => {});

    const reopened = new TaskifyDB(name);
    await reopened.open();

    const stuck = await reopened.queue.where('state').equals('sending').count();
    expect(stuck).toBe(1); // this is the state a crash leaves behind

    const recovered = await recoverStuckSending(reopened);
    expect(recovered).toBe(1);
    expect(await reopened.queue.where('state').equals('pending').count()).toBe(1);

    // And it flushes cleanly on the next connection.
    const t = recordingTransport(okReply(100));
    const result = await flush({ db: reopened, transport: t.fn, now });
    expect(result.applied).toBe(1);
    expect(await reopened.queue.count()).toBe(0);
  });

  it('the row is never left dirty with no queue entry to clean it', async () => {
    await writeOffline(TASK_A);
    const transport = async () => {
      throw new Error('killed');
    };
    await flush({ db, transport, now }).catch(() => {});

    const row = await db.tasks.get(TASK_A);
    const entries = await db.queue.where('entity_id').equals(TASK_A).count();
    // A dirty row with no entry is an orphan: that write would never reach the
    // server and nothing would ever tell the user.
    expect(row!.dirty && entries === 0).toBe(false);
  });
});

// ------------------------------------------------------- 7. ordering ------

describe('7. ordering and payload limits', () => {
  it('sends mutations in the order they were made', async () => {
    for (const title of ['first', 'second', 'third']) {
      await writeOffline(crypto.randomUUID(), { title });
    }
    const t = recordingTransport(okReply(100));
    await flush({ db, transport: t.fn, now });

    expect(t.calls[0]!.mutations.map((m) => (m.data as Task).title)).toEqual([
      'first',
      'second',
      'third',
    ]);
  });

  it('caps one request at 500 mutations and leaves the rest queued', async () => {
    const rows = Array.from({ length: 520 }, () => crypto.randomUUID());
    await db.transaction('rw', db.queue, async () => {
      for (const id of rows) {
        await enqueue(
          {
            mutation_id: crypto.randomUUID(),
            entity: 'task',
            op: 'upsert',
            entity_id: id,
            rev: 1,
            at: NOW.toISOString(),
            data: {},
          },
          db,
        );
      }
    });

    const t = recordingTransport(okReply(100));
    await flush({ db, transport: t.fn, now });

    expect(t.calls[0]!.mutations).toHaveLength(500);
    expect(await db.queue.count()).toBe(20);
  });
});
