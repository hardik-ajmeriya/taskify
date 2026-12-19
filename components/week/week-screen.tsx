'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useLiveQuery } from 'dexie-react-hooks';
import { m } from 'motion/react';
import { db } from '@/lib/db/dexie';
import { usePrefs } from '@/hooks/use-profile';
import { useSeedRange } from '@/hooks/use-seed-range';
import { DayRibbon } from '@/components/today/day-ribbon';
import { TaskSheet } from '@/components/shared/task-sheet';
import { addDays, formatDuration, toDayKey, weekStartOf } from '@/lib/time';

/**
 * Week. A seven-day strip with a load bar per day, and the selected day's
 * timeline underneath — the same DayRibbon that Today uses, so there is one
 * implementation of "a day drawn at 72px an hour" rather than two that drift.
 *
 * Weeks start Monday, matching lib/time's weekStartOf.
 */
const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'] as const;

export function WeekScreen() {
  const prefs = usePrefs();
  const hour12 = prefs.hour12;
  const WORK_FROM = prefs.workStartMin;
  const WORK_TO = prefs.workEndMin;
  const today = toDayKey(new Date());
  const [weekStart, setWeekStart] = useState(() => weekStartOf(today));
  const [selected, setSelected] = useState(today);
  const [openId, setOpenId] = useState<string | null>(null);

  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));

  // Without this the screen showed only what this device had created: Dexie
  // was seeded with today alone, so a new phone saw an empty week.
  useSeedRange(days[0]!, days[6]!);

  const tasks = useLiveQuery(
    () =>
      db.tasks
        .filter((t) => t.day !== null && t.day >= days[0]! && t.day <= days[6]! && !t.deleted)
        .toArray(),
    [weekStart],
    [],
  );
  const events = useLiveQuery(
    () => db.calendar_events.filter((e) => e.starts_at.startsWith(selected) && !e.cancelled).toArray(),
    [selected],
    [],
  );

  const minutesFor = (day: string) =>
    tasks.filter((t) => t.day === day).reduce((s, t) => s + t.length_min, 0);

  const capacity = WORK_TO - WORK_FROM;
  const selectedTasks = tasks.filter((t) => t.day === selected);
  const selectedMin = minutesFor(selected);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex items-end justify-between px-5 pt-11">
        <div className="flex flex-col gap-0.5">
          <span style={{ fontSize: 'var(--text-meta)', color: 'var(--muted)', fontWeight: 500 }}>
            {rangeLabel(days[0]!, days[6]!)}
          </span>
          <h1
            className="m-0"
            style={{
              fontSize: 'var(--text-title)',
              lineHeight: 1.1,
              letterSpacing: '-0.01em',
              fontWeight: 700,
            }}
          >
            Week
          </h1>
        </div>
        <div className="flex items-center gap-1.5">
          <Link
            href="/review"
            aria-label="Weekly review"
            className="flex items-center px-3 no-underline"
            style={{
              minHeight: 36,
              borderRadius: 'var(--radius-pill)',
              border: '1px solid var(--border)',
              background: 'var(--surface)',
              color: 'var(--ink)',
              fontSize: 'var(--text-meta)',
              fontWeight: 600,
            }}
          >
            Review
          </Link>
          <Step label="Previous week" onClick={() => setWeekStart(addDays(weekStart, -7))}>
            ‹
          </Step>
          <Step label="Next week" onClick={() => setWeekStart(addDays(weekStart, 7))}>
            ›
          </Step>
        </div>
      </header>

      <div className="mt-4 flex gap-1.5 px-5">
        {days.map((day, i) => {
          const planned = minutesFor(day);
          const active = day === selected;
          return (
            <button
              key={day}
              type="button"
              onClick={() => setSelected(day)}
              aria-pressed={active}
              className="flex flex-1 flex-col items-center gap-1.5 py-2"
              style={{
                borderRadius: 'var(--radius-card)',
                background: active ? 'var(--surface)' : 'transparent',
                border: `1px solid ${active ? 'var(--border)' : 'transparent'}`,
                minHeight: 0,
              }}
            >
              <span style={{ fontSize: 'var(--text-tab)', color: 'var(--muted)' }}>
                {LETTERS[i]}
              </span>
              <span
                style={{
                  fontSize: 'var(--text-block)',
                  fontWeight: day === today ? 700 : 500,
                  color: day === today ? 'var(--accent)' : 'var(--ink)',
                }}
              >
                {Number(day.slice(8))}
              </span>
              {/* scaleY on a fixed-height track: animating height would
                  relayout the whole strip seven times over. */}
              <span
                aria-hidden
                className="w-full overflow-hidden"
                style={{ height: 4, borderRadius: 2, background: 'var(--border)' }}
              >
                <m.span
                  className="block h-full origin-bottom"
                  style={{ background: 'var(--accent)', borderRadius: 2, width: '100%' }}
                  initial={false}
                  animate={{ scaleX: Math.min(1, planned / capacity) }}
                  transition={{ duration: 0.24, ease: [0.2, 0, 0, 1] }}
                />
              </span>
            </button>
          );
        })}
      </div>

      <p
        className="mx-5 mt-4 mb-0"
        style={{ fontSize: 'var(--text-meta)', color: 'var(--muted)' }}
      >
        <strong style={{ color: 'var(--ink)' }}>{longDay(selected)}</strong>{' '}
        {formatDuration(selectedMin)} of {formatDuration(capacity)} planned
      </p>

      <div className="min-h-0 flex-1 overflow-y-auto pb-4">
        {selectedTasks.length === 0 && events.length === 0 ? (
          <p
            className="mx-5 mt-8 text-center"
            style={{ fontSize: 'var(--text-body)', color: 'var(--muted)' }}
          >
            Nothing planned for this day.
          </p>
        ) : (
          <DayRibbon
            fromMin={WORK_FROM}
            toMin={WORK_TO}
            tasks={selectedTasks}
            events={events}
            hour12={hour12}
            onSelect={setOpenId}
          />
        )}
      </div>

      <TaskSheet taskId={openId} onClose={() => setOpenId(null)} />
    </div>
  );
}

function Step({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      style={{
        width: 36,
        height: 36,
        minHeight: 36,
        borderRadius: 'var(--radius-pill)',
        border: '1px solid var(--border)',
        background: 'var(--surface)',
        color: 'var(--ink)',
        fontSize: 18,
        lineHeight: 1,
      }}
    >
      {children}
    </button>
  );
}

function rangeLabel(from: string, to: string): string {
  const d = (k: string) => {
    const [y, m, day] = k.split('-').map(Number) as [number, number, number];
    return new Date(y, m - 1, day);
  };
  const a = d(from);
  const b = d(to);
  const sameMonth = a.getMonth() === b.getMonth();
  const fmt = (x: Date, withMonth: boolean) =>
    x.toLocaleDateString('en-GB', withMonth ? { day: 'numeric', month: 'long' } : { day: 'numeric' });
  return `${fmt(a, !sameMonth)} to ${fmt(b, true)}`;
}

function longDay(dayKey: string): string {
  const [y, m, d] = dayKey.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { weekday: 'long' });
}
