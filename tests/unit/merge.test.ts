import { describe, expect, it } from 'vitest';
import { mergeDayPlan, mergeTask, newerOf } from '@/lib/sync/merge';
import type { DayPlan, Task } from '@/lib/schema';

const ID = '11111111-1111-4111-8111-111111111111';

function task(over: Partial<Task> = {}): Task {
  return {
    id: ID,
    project_id: null,
    title: 'Build checkout page',
    notes: null,
    day: '2026-12-18',
    start_min: 660,
    length_min: 120,
    status: 'planned',
    order_key: 1000,
    done_at: null,
    updated_at: '2026-12-18T10:00:00.000Z',
    rev: 1,
    deleted: false,
    ...over,
  };
}

const T = (iso: string) => iso;

describe('newerOf, corrected for clock skew', () => {
  it('prefers the later updated_at', () => {
    expect(newerOf(T('2026-12-18T10:00:00Z'), T('2026-12-18T10:05:00Z'), 0)).toBe('b');
    expect(newerOf(T('2026-12-18T10:05:00Z'), T('2026-12-18T10:00:00Z'), 0)).toBe('a');
  });

  it('corrects a fast device clock before comparing', () => {
    // The device is 20 minutes ahead. Without the correction it wins every
    // conflict forever, which is exactly what serverTime exists to prevent.
    const local = T('2026-12-18T10:20:00Z'); // really 10:00
    const remote = T('2026-12-18T10:05:00Z');
    expect(newerOf(local, remote, 0)).toBe('a');
    expect(newerOf(local, remote, 20 * 60_000)).toBe('b');
  });

  it('breaks an exact tie for the remote, so two devices converge', () => {
    const same = T('2026-12-18T10:00:00Z');
    expect(newerOf(same, same, 0)).toBe('b');
  });
});

describe('tasks: day, start_min, length_min — last write wins', () => {
  it('the later reschedule is what the user meant', () => {
    const local = task({ start_min: 660, updated_at: T('2026-12-18T10:00:00Z') });
    const remote = task({ start_min: 900, updated_at: T('2026-12-18T10:05:00Z') });
    expect(mergeTask(local, remote, 0).start_min).toBe(900);
  });

  it('keeps the local value when the local edit is later', () => {
    const local = task({ start_min: 660, updated_at: T('2026-12-18T10:05:00Z') });
    const remote = task({ start_min: 900, updated_at: T('2026-12-18T10:00:00Z') });
    expect(mergeTask(local, remote, 0).start_min).toBe(660);
  });
});

describe('tasks.status — done beats not-done', () => {
  it('a remote completion wins over a newer local edit', () => {
    // Losing a completion is the one that makes the app feel broken.
    const local = task({ status: 'planned', updated_at: T('2026-12-18T11:00:00Z') });
    const remote = task({
      status: 'done',
      done_at: T('2026-12-18T10:00:00Z'),
      updated_at: T('2026-12-18T10:00:00Z'),
    });
    const out = mergeTask(local, remote, 0);
    expect(out.status).toBe('done');
    expect(out.done_at).toBe(T('2026-12-18T10:00:00Z'));
  });

  it('a local completion wins over a newer remote edit', () => {
    const local = task({
      status: 'done',
      done_at: T('2026-12-18T10:00:00Z'),
      updated_at: T('2026-12-18T10:00:00Z'),
    });
    const remote = task({ status: 'planned', updated_at: T('2026-12-18T11:00:00Z') });
    expect(mergeTask(local, remote, 0).status).toBe('done');
  });

  it('keeps the earlier done_at when both sides completed it', () => {
    const local = task({ status: 'done', done_at: T('2026-12-18T10:30:00Z') });
    const remote = task({ status: 'done', done_at: T('2026-12-18T10:00:00Z') });
    expect(mergeTask(local, remote, 0).done_at).toBe(T('2026-12-18T10:00:00Z'));
  });

  it('an explicit un-done still applies when nothing else claims done', () => {
    const local = task({ status: 'planned', updated_at: T('2026-12-18T11:00:00Z') });
    const remote = task({ status: 'planned', updated_at: T('2026-12-18T10:00:00Z') });
    expect(mergeTask(local, remote, 0).status).toBe('planned');
  });
});

describe('tasks.deleted — delete beats any concurrent edit', () => {
  it('a remote delete wins over a newer local edit', () => {
    const local = task({ title: 'Renamed', updated_at: T('2026-12-18T11:00:00Z') });
    const remote = task({ deleted: true, updated_at: T('2026-12-18T10:00:00Z') });
    expect(mergeTask(local, remote, 0).deleted).toBe(true);
  });

  it('a local delete wins over a newer remote edit', () => {
    const local = task({ deleted: true, updated_at: T('2026-12-18T10:00:00Z') });
    const remote = task({ title: 'Renamed', updated_at: T('2026-12-18T11:00:00Z') });
    expect(mergeTask(local, remote, 0).deleted).toBe(true);
  });

  it('delete outranks done, so a deleted task does not come back as complete', () => {
    const local = task({ status: 'done', done_at: T('2026-12-18T11:00:00Z') });
    const remote = task({ deleted: true, updated_at: T('2026-12-18T10:00:00Z') });
    expect(mergeTask(local, remote, 0).deleted).toBe(true);
  });
});

describe('tasks.order_key — the fractional index survives both sides', () => {
  it('takes the later key rather than renumbering', () => {
    const local = task({ order_key: 1500, updated_at: T('2026-12-18T10:00:00Z') });
    const remote = task({ order_key: 1250, updated_at: T('2026-12-18T10:05:00Z') });
    expect(mergeTask(local, remote, 0).order_key).toBe(1250);
  });
});

describe('day_plans.state — the server wins once a day is closed', () => {
  function plan(over: Partial<DayPlan> = {}): DayPlan {
    return {
      id: ID,
      day: '2026-12-18',
      state: 'active',
      planned_min: 255,
      done_min: 0,
      moved_count: 0,
      closed_at: null,
      updated_at: T('2026-12-18T10:00:00Z'),
      rev: 1,
      ...over,
    };
  }

  it('a closed day is a record, not a draft', () => {
    const local = plan({ state: 'active', updated_at: T('2026-12-18T19:00:00Z') });
    const remote = plan({
      state: 'closed',
      closed_at: T('2026-12-18T17:40:00Z'),
      updated_at: T('2026-12-18T17:40:00Z'),
    });
    const out = mergeDayPlan(local, remote, 0);
    expect(out.state).toBe('closed');
    expect(out.closed_at).toBe(T('2026-12-18T17:40:00Z'));
  });

  it('a local close is not undone by a newer remote active', () => {
    const local = plan({ state: 'closed', closed_at: T('2026-12-18T17:40:00Z') });
    const remote = plan({ state: 'active', updated_at: T('2026-12-18T19:00:00Z') });
    expect(mergeDayPlan(local, remote, 0).state).toBe('closed');
  });

  it('otherwise it is last write wins', () => {
    const local = plan({ state: 'planning', updated_at: T('2026-12-18T10:00:00Z') });
    const remote = plan({ state: 'active', updated_at: T('2026-12-18T10:05:00Z') });
    expect(mergeDayPlan(local, remote, 0).state).toBe('active');
  });
});

describe('a row the device has never seen', () => {
  it('is taken as-is', () => {
    const remote = task({ title: 'From another phone' });
    expect(mergeTask(undefined, remote, 0).title).toBe('From another phone');
  });
});
