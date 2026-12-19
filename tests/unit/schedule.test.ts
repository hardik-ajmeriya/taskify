import { describe, expect, it } from 'vitest';
import {
  BUFFER,
  MIN_GAP,
  breakToBusy,
  type Busy,
  collidesWithEvent,
  detectOverrun,
  eventToBusy,
  firstFit,
  freeGaps,
  freeMinutes,
  pushDay,
  suggest,
} from '@/lib/schedule';
import type { CalendarEvent, Task } from '@/lib/schema';

const PREFS = { workStartMin: 540, workEndMin: 1080 }; // 09:00 - 18:00
const DAY = '2026-12-18';

function task(over: Partial<Task> = {}): Task {
  return {
    id: crypto.randomUUID(),
    project_id: null,
    title: 'A task',
    notes: null,
    day: DAY,
    start_min: null,
    length_min: 60,
    status: 'planned',
    order_key: 1000,
    done_at: null,
    updated_at: '2026-12-18T10:00:00.000Z',
    rev: 1,
    deleted: false,
    ...over,
  };
}

const busy = (startMin: number, lengthMin: number): Busy => ({ startMin, lengthMin });

describe('freeGaps', () => {
  it('is the whole work window when nothing is booked', () => {
    expect(freeGaps([], PREFS)).toEqual([[540, 1080]]);
  });

  it('subtracts a single block', () => {
    expect(freeGaps([busy(660, 120)], PREFS)).toEqual([
      [540, 660],
      [780, 1080],
    ]);
  });

  it('unions overlapping blocks instead of double-subtracting', () => {
    // 10:00-11:30 and 11:00-12:00 overlap; the gap after must start at 12:00.
    expect(freeGaps([busy(600, 90), busy(660, 60)], PREFS)).toEqual([
      [540, 600],
      [720, 1080],
    ]);
  });

  it('unions blocks that merely touch', () => {
    expect(freeGaps([busy(600, 60), busy(660, 60)], PREFS)).toEqual([
      [540, 600],
      [720, 1080],
    ]);
  });

  it('swallows a block fully contained in another', () => {
    expect(freeGaps([busy(600, 180), busy(640, 20)], PREFS)).toEqual([
      [540, 600],
      [780, 1080],
    ]);
  });

  it('drops gaps shorter than MIN_GAP', () => {
    // A 10-minute slot between two meetings is not worth offering.
    const gaps = freeGaps([busy(600, 60), busy(670, 60)], PREFS);
    expect(gaps).toEqual([
      [540, 600],
      [730, 1080],
    ]);
    expect(gaps.every(([s, e]) => e - s >= MIN_GAP)).toBe(true);
  });

  it('ignores time outside the work window', () => {
    // An 07:00 gym block and a 20:00 dinner change nothing about 9-to-6.
    expect(freeGaps([busy(420, 60), busy(1200, 60)], PREFS)).toEqual([[540, 1080]]);
  });

  it('clips a block that starts before the work day', () => {
    expect(freeGaps([busy(480, 120)], PREFS)).toEqual([[600, 1080]]);
  });

  it('returns nothing when the day is full', () => {
    expect(freeGaps([busy(540, 540)], PREFS)).toEqual([]);
  });

  it('counts the free minutes', () => {
    expect(freeMinutes(freeGaps([busy(660, 120)], PREFS))).toBe(420);
  });
});

describe('eventToBusy', () => {
  function event(over: Partial<CalendarEvent> = {}): CalendarEvent {
    return {
      id: crypto.randomUUID(),
      calendar_account_id: crypto.randomUUID(),
      google_event_id: 'g1',
      starts_at: new Date(2026, 11, 18, 10, 0).toISOString(),
      ends_at: new Date(2026, 11, 18, 10, 45).toISOString(),
      title: 'Call: Parda Studio',
      is_all_day: false,
      cancelled: false,
      ...over,
    };
  }

  it('converts a timed event to minutes from local midnight', () => {
    expect(eventToBusy(event(), DAY)).toEqual({ startMin: 600, lengthMin: 45 });
  });

  it('treats an all-day event as NOT busy', () => {
    // A birthday on the calendar must not erase a working day.
    expect(eventToBusy(event({ is_all_day: true }), DAY)).toBeNull();
  });

  it('ignores a cancelled event', () => {
    expect(eventToBusy(event({ cancelled: true }), DAY)).toBeNull();
  });

  it('clips a multi-day event to this day', () => {
    const spanning = event({
      starts_at: new Date(2026, 11, 17, 22, 0).toISOString(),
      ends_at: new Date(2026, 11, 18, 2, 0).toISOString(),
    });
    expect(eventToBusy(spanning, DAY)).toEqual({ startMin: 0, lengthMin: 120 });
  });

  it('returns null for an event on another day entirely', () => {
    const other = event({
      starts_at: new Date(2026, 11, 20, 10, 0).toISOString(),
      ends_at: new Date(2026, 11, 20, 11, 0).toISOString(),
    });
    expect(eventToBusy(other, DAY)).toBeNull();
  });
});

describe('suggest', () => {
  const gaps = freeGaps([busy(600, 60)], PREFS); // [[540,600],[660,1080]]

  it('finds the first gap the task fits in, with buffer', () => {
    const t = task({ length_min: 60 });
    expect(suggest(t, gaps, 540)).toEqual({ taskId: t.id, startMin: 660 });
  });

  it('skips a gap that is too small once BUFFER is counted', () => {
    // The first gap is exactly 60 minutes; 60 + BUFFER does not fit.
    const t = task({ length_min: 60 });
    const result = suggest(t, [[540, 600], [660, 1080]], 400);
    expect(result?.startMin).toBe(660);
    expect(600 - 540).toBeLessThan(60 + BUFFER);
  });

  it('never suggests a slot in the past', () => {
    const t = task({ length_min: 60 });
    const result = suggest(t, gaps, 900); // 15:00
    expect(result!.startMin).toBeGreaterThanOrEqual(910);
  });

  it('leaves lead time so the suggestion is actionable', () => {
    const t = task({ length_min: 30 });
    const result = suggest(t, [[540, 1080]], 600);
    expect(result!.startMin).toBe(610); // now + 10, rounded to 5
  });

  it('returns null when nothing fits', () => {
    const t = task({ length_min: 480 });
    expect(suggest(t, gaps, 540)).toBeNull();
  });

  it('only ever returns a slot that freeGaps produced', () => {
    const t = task({ length_min: 45 });
    const result = suggest(t, gaps, 540);
    const inside = gaps.some(([s, e]) => result!.startMin >= s && result!.startMin + 45 <= e);
    expect(inside).toBe(true);
  });
});

describe('detectOverrun', () => {
  const started = new Date(2026, 11, 18, 11, 0);
  const t = task({ length_min: 120 });

  it('says nothing while the task is within its estimate', () => {
    expect(
      detectOverrun(t, { started_at: started.toISOString(), paused_ms: 0 }, new Date(2026, 11, 18, 12, 30)),
    ).toBeNull();
  });

  it('says nothing for a small overrun', () => {
    expect(
      detectOverrun(t, { started_at: started.toISOString(), paused_ms: 0 }, new Date(2026, 11, 18, 13, 5)),
    ).toBeNull();
  });

  it('reports a real overrun, rounded to 5', () => {
    const out = detectOverrun(
      t,
      { started_at: started.toISOString(), paused_ms: 0 },
      new Date(2026, 11, 18, 13, 22),
    );
    expect(out).toEqual({ taskId: t.id, overMin: 20 });
  });

  it('does not count paused time as work', () => {
    // 22 minutes over, but 20 of them were paused.
    expect(
      detectOverrun(
        t,
        { started_at: started.toISOString(), paused_ms: 20 * 60_000 },
        new Date(2026, 11, 18, 13, 22),
      ),
    ).toBeNull();
  });
});

describe('pushDay', () => {
  const events = [busy(840, 60)]; // 14:00-15:00 meeting

  it('returns moves and writes nothing', () => {
    const a = task({ start_min: 660, length_min: 120 }); // the overrunning one
    const b = task({ start_min: 780, length_min: 30 });
    const before = JSON.stringify([a, b]);

    const moves = pushDay({
      fromStartMin: 660,
      overMin: 20,
      tasks: [a, b],
      events: [],
      prefs: PREFS,
    });

    expect(moves).toEqual([{ id: b.id, action: 'move', startMin: 800 }]);
    expect(JSON.stringify([a, b])).toBe(before); // untouched
  });

  it('leaves the overrunning task and anything before it alone', () => {
    const earlier = task({ start_min: 600, length_min: 30 });
    const current = task({ start_min: 660, length_min: 120 });
    const moves = pushDay({
      fromStartMin: 660,
      overMin: 30,
      tasks: [earlier, current],
      events: [],
      prefs: PREFS,
    });
    expect(moves).toEqual([]);
  });

  it('sends a task to the Inbox rather than onto a meeting', () => {
    const t = task({ start_min: 800, length_min: 30 }); // would land at 13:50+30
    const moves = pushDay({
      fromStartMin: 660,
      overMin: 60,
      tasks: [t],
      events,
      prefs: PREFS,
    });
    expect(moves).toEqual([{ id: t.id, action: 'to_inbox' }]);
  });

  it('sends a task to tomorrow when it would run past the work day', () => {
    const t = task({ start_min: 1020, length_min: 60 }); // 17:00-18:00
    const moves = pushDay({
      fromStartMin: 660,
      overMin: 30,
      tasks: [t],
      events: [],
      prefs: PREFS,
    });
    expect(moves).toEqual([{ id: t.id, action: 'to_tomorrow' }]);
  });

  it('ignores done and deleted tasks', () => {
    const done = task({ start_min: 780, status: 'done' });
    const gone = task({ start_min: 800, deleted: true });
    expect(
      pushDay({ fromStartMin: 660, overMin: 20, tasks: [done, gone], events: [], prefs: PREFS }),
    ).toEqual([]);
  });

  it('keeps the later tasks in order', () => {
    const a = task({ start_min: 900, length_min: 30 });
    const b = task({ start_min: 780, length_min: 30 });
    const moves = pushDay({
      fromStartMin: 660,
      overMin: 15,
      tasks: [a, b],
      events: [],
      prefs: PREFS,
    });
    expect(moves.map((m) => m.id)).toEqual([b.id, a.id]);
  });
});

describe('collidesWithEvent', () => {
  const events = [busy(600, 60)]; // 10:00-11:00

  it('is false when the task ends exactly as the event starts', () => {
    expect(collidesWithEvent(570, 30, events)).toBe(false);
  });

  it('is false when the task starts exactly as the event ends', () => {
    expect(collidesWithEvent(660, 30, events)).toBe(false);
  });

  it('is true for any real overlap', () => {
    expect(collidesWithEvent(590, 30, events)).toBe(true);
    expect(collidesWithEvent(650, 30, events)).toBe(true);
    expect(collidesWithEvent(610, 10, events)).toBe(true);
    expect(collidesWithEvent(540, 180, events)).toBe(true);
  });
});

describe('firstFit', () => {
  it('takes the first gap that fits, with no buffer and no regard for now', () => {
    expect(firstFit(30, [[540, 600], [660, 1080]])).toBe(540);
    expect(firstFit(600, [[540, 600], [660, 1080]])).toBeNull();
  });

  it('differs from suggest by exactly BUFFER', () => {
    // A 60-minute task in a 60-minute gap: it fits, so planning offers it.
    // suggest refuses the same gap, because a suggestion that leaves no
    // breathing room is a suggestion the user will immediately regret.
    const gaps: Array<[number, number]> = [
      [540, 600],
      [660, 1080],
    ];
    expect(firstFit(60, gaps)).toBe(540);
    expect(suggest({ id: 'x', length_min: 60 }, gaps, 0)?.startMin).toBe(660);
    expect(600 - 540).toBeLessThan(60 + BUFFER);
  });
});

describe('breakToBusy', () => {
  it('returns null when the length is zero, so the default carves out nothing', () => {
    expect(breakToBusy({ breakStartMin: 780, breakLengthMin: 0 })).toBeNull();
  });

  it('returns the span when a length is set', () => {
    expect(breakToBusy({ breakStartMin: 780, breakLengthMin: 60 })).toEqual({
      startMin: 780,
      lengthMin: 60,
    });
  });

  it('returns null rather than a span that runs past midnight', () => {
    expect(breakToBusy({ breakStartMin: 1430, breakLengthMin: 60 })).toBeNull();
  });

  it('removes the break from the free gaps', () => {
    const lunch = breakToBusy({ breakStartMin: 780, breakLengthMin: 60 });
    expect(lunch).not.toBeNull();
    const gaps = freeGaps([lunch!], { workStartMin: 540, workEndMin: 1080 });
    expect(gaps).toEqual([
      [540, 780],
      [840, 1080],
    ]);
  });

  it('stops suggest offering the break to a task that would fit there', () => {
    const lunch = breakToBusy({ breakStartMin: 780, breakLengthMin: 60 })!;
    // 09:00-13:00 is already full, so the only room left is after the break.
    const busy = [{ startMin: 540, lengthMin: 240 }, lunch];
    const gaps = freeGaps(busy, { workStartMin: 540, workEndMin: 1080 });
    const s = suggest({ id: 't', length_min: 30 }, gaps, 700);
    expect(s).not.toBeNull();
    expect(s!.startMin).toBeGreaterThanOrEqual(840);
  });
});

describe('suggest rounding', () => {
  it('never eats into the lead time by rounding down', () => {
    // 17:52 + 10 = 18:02. Rounding to the NEAREST five gives 18:00, which is
    // only eight minutes away. It must round up to 18:05.
    const result = suggest({ id: 't', length_min: 30 }, [[540, 1380]], 1072);
    expect(result!.startMin).toBe(1085);
    expect(result!.startMin).toBeGreaterThanOrEqual(1072 + 10);
  });

  it('checks the fit against the rounded start, not the raw one', () => {
    // Gap ends at 1085. Raw start 1072+10 = 1082; 1085 - 1082 = 3, no fit
    // either way — but the rounded start 1085 must not be returned as if it
    // fitted a zero-width remainder.
    expect(suggest({ id: 't', length_min: 30 }, [[1000, 1085]], 1072)).toBeNull();
  });

  it('leaves an exact multiple of five alone', () => {
    const result = suggest({ id: 't', length_min: 30 }, [[540, 1080]], 600);
    expect(result!.startMin).toBe(610);
  });
});
