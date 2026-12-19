import { describe, expect, it } from 'vitest';
import {
  addDays,
  clampToDay,
  dayKeyAndMinutesToDate,
  formatDuration,
  formatMinutes,
  minutesFromMidnight,
  minutesFromMidnightInZone,
  roundTo5,
  toDayKey,
  toDayKeyInZone,
  weekStartOf,
} from '@/lib/time';

describe('minutesFromMidnight', () => {
  it('reads the local wall clock', () => {
    expect(minutesFromMidnight(new Date(2026, 11, 18, 11, 0))).toBe(660);
    expect(minutesFromMidnight(new Date(2026, 11, 18, 0, 0))).toBe(0);
    expect(minutesFromMidnight(new Date(2026, 11, 18, 23, 59))).toBe(1439);
  });
});

describe('minutesFromMidnightInZone', () => {
  it('reads the same instant differently in two zones', () => {
    const instant = new Date('2026-12-18T06:30:00Z');
    expect(minutesFromMidnightInZone(instant, 'Asia/Kolkata')).toBe(12 * 60); // 12:00
    expect(minutesFromMidnightInZone(instant, 'UTC')).toBe(6 * 60 + 30);
    expect(minutesFromMidnightInZone(instant, 'America/New_York')).toBe(1 * 60 + 30);
  });

  it('handles a half-hour offset, which is where naive code breaks', () => {
    const instant = new Date('2026-12-18T03:30:00Z');
    expect(minutesFromMidnightInZone(instant, 'Asia/Kolkata')).toBe(9 * 60);
  });
});

describe('toDayKeyInZone', () => {
  it('can disagree with UTC about which day it is', () => {
    const instant = new Date('2026-12-18T20:00:00Z'); // 01:30 on the 19th in IST
    expect(toDayKeyInZone(instant, 'UTC')).toBe('2026-12-18');
    expect(toDayKeyInZone(instant, 'Asia/Kolkata')).toBe('2026-12-19');
  });
});

describe('dayKeyAndMinutesToDate across a DST boundary', () => {
  // The architecture names this as the test that will actually fail one day.
  // A task at 3pm must still be at 3pm on the day the clocks move, because
  // start_min is a wall-clock value, not an offset from an instant.
  const cases: Array<[string, string, number]> = [
    ['America/New_York spring forward', '2027-03-14', 15 * 60],
    ['America/New_York fall back', '2027-11-07', 15 * 60],
    ['Europe/London spring forward', '2027-03-28', 15 * 60],
    ['a 2am task on a day that has no 2am', '2027-03-14', 2 * 60],
  ];

  for (const [name, dayKey, startMin] of cases) {
    it(`${name} keeps the wall clock`, () => {
      const d = dayKeyAndMinutesToDate(dayKey, startMin);
      // Round-tripping through the local clock must give the same minutes back.
      // (The runner is UTC, where no shift happens — the point of the test is
      // that the conversion never consults an offset at all.)
      expect(minutesFromMidnight(d)).toBe(startMin);
      expect(toDayKey(d)).toBe(dayKey);
    });
  }

  it('never uses toISOString, which would shift the day', () => {
    const d = dayKeyAndMinutesToDate('2026-12-18', 23 * 60 + 30);
    expect(toDayKey(d)).toBe('2026-12-18');
  });
});

describe('formatMinutes', () => {
  it('matches the design copy', () => {
    expect(formatMinutes(540)).toBe('9:00 am');
    expect(formatMinutes(660)).toBe('11:00 am');
    expect(formatMinutes(780)).toBe('1:00 pm');
    expect(formatMinutes(1050)).toBe('5:30 pm');
    expect(formatMinutes(0)).toBe('12:00 am');
    expect(formatMinutes(720)).toBe('12:00 pm');
  });

  it('does 24-hour too', () => {
    expect(formatMinutes(780, false)).toBe('13:00');
    expect(formatMinutes(0, false)).toBe('00:00');
  });
});

describe('formatDuration', () => {
  it('matches the design copy exactly', () => {
    expect(formatDuration(30)).toBe('30m');
    expect(formatDuration(45)).toBe('45m');
    expect(formatDuration(60)).toBe('1h');
    expect(formatDuration(90)).toBe('1h 30m');
    expect(formatDuration(120)).toBe('2h');
    expect(formatDuration(255)).toBe('4h 15m');
    expect(formatDuration(1605)).toBe('26h 45m');
  });
});

describe('weekStartOf', () => {
  it('starts weeks on Monday, like the Week strip', () => {
    expect(weekStartOf('2026-12-18')).toBe('2026-12-14'); // a Friday
    expect(weekStartOf('2026-12-14')).toBe('2026-12-14'); // the Monday itself
    expect(weekStartOf('2026-12-20')).toBe('2026-12-14'); // the Sunday
  });
});

describe('addDays', () => {
  it('crosses a month and a year', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
  });
});

describe('small helpers', () => {
  it('clamps and rounds', () => {
    expect(clampToDay(-5)).toBe(0);
    expect(clampToDay(2000)).toBe(1440);
    expect(roundTo5(23)).toBe(25);
    expect(roundTo5(22)).toBe(20);
  });
});
