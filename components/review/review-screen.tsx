'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { m } from 'motion/react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/lib/db/dexie';
import { useSeedRange } from '@/hooks/use-seed-range';
import { buildReview, formatWeekRange, weekdayName } from '@/lib/review';
import { addDays, formatDuration, toDayKey, weekStartOf } from '@/lib/time';
import { WeekBars } from '@/components/review/week-bars';
import { ShareCard } from '@/components/review/share-card';
import { riseIn } from '@/lib/motion/presets';

/**
 * The weekly review.
 *
 * Reads Dexie like every other screen, and hands the whole week to
 * `buildReview`, which is pure and tested. Nothing is computed inline here —
 * the share card renders the SAME object, so the number on the image cannot
 * drift from the number on the screen.
 */
export function ReviewScreen() {
  const router = useRouter();
  const [weekStart] = useState(() => weekStartOf(toDayKey(new Date())));
  const [sharing, setSharing] = useState(false);

  const weekEnd = addDays(weekStart, 6);

  // Pull the week, plus a fortnight past it so "moved to next week" can see
  // the tasks that were pushed out of it.
  useSeedRange(weekStart, addDays(weekStart, 20));

  /**
   * `day` is only half of the compound [day+start_min] index, so there is no
   * `where('day')` to use — this filters, like the Week screen does.
   *
   * The upper bound is deliberately open: "moved to next week" counts tasks
   * that now sit AFTER this week, so bounding the query to the week would
   * make that number permanently zero.
   */
  const tasks = useLiveQuery(
    async () => db.tasks.filter((t) => t.day !== null && t.day >= weekStart && !t.deleted).toArray(),
    [weekStart],
  );
  const projects = useLiveQuery(async () => db.projects.toArray(), [], []);

  const review = useMemo(
    () => buildReview({ weekStart, tasks: tasks ?? [], projects }),
    [weekStart, tasks, projects],
  );

  return (
    <m.main
      variants={riseIn}
      initial="hidden"
      animate="shown"
      className="mx-auto flex min-h-dvh w-full max-w-[420px] flex-col"
      style={{ paddingTop: 'max(44px, env(safe-area-inset-top))' }}
    >
      <header className="flex items-center justify-between px-5">
        <button
          type="button"
          aria-label="Close"
          onClick={() => router.back()}
          className="hoverable flex items-center justify-center"
          style={{
            width: 44,
            height: 44,
            borderRadius: '50%',
            border: '1px solid var(--border)',
            background: 'var(--surface)',
            color: 'var(--ink)',
          }}
        >
          <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
        <span style={{ fontSize: 'var(--text-meta)', color: 'var(--muted)', fontWeight: 600 }}>
          Sunday review
        </span>
      </header>

      <div className="flex flex-col gap-1 px-5 pt-4">
        <span style={{ fontSize: 'var(--text-meta)', color: 'var(--muted)', fontWeight: 500 }}>
          {formatWeekRange(review.weekStart, review.weekEnd)}
        </span>
        <h1
          className="m-0"
          style={{
            fontFamily: 'var(--font-heading)',
            fontWeight: 'var(--weight-heading)',
            letterSpacing: '-0.01em',
            fontSize: 28,
            lineHeight: 1.1,
          }}
        >
          {review.headline}
        </h1>
      </div>

      <div className="mt-[18px] flex gap-2.5 px-5">
        <Stat
          value={formatDuration(review.doneMin)}
          caption={`done of ${formatDuration(review.plannedMin)} planned`}
        />
        <Stat value={`${review.percent}%`} caption="of your plan finished" />
      </div>

      <section
        className="mx-5 mt-3 flex flex-col gap-3 p-4"
        style={{
          background: 'var(--surface)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--radius-review)',
        }}
      >
        <div className="flex items-center justify-between">
          <span style={{ fontSize: 'var(--text-meta)', fontWeight: 600 }}>Hours per day</span>
          <span className="flex gap-3" style={{ fontSize: 'var(--text-small)', color: 'var(--muted)' }}>
            <Key tone="var(--border)">Planned</Key>
            <Key tone="var(--accent)">Done</Key>
          </span>
        </div>
        <WeekBars days={review.days} barAreaHeight={120} />
      </section>

      <ul className="m-0 mt-3 list-none p-0 px-5">
        <Row label="Best day" value={
          review.bestDay === null
            ? 'None yet'
            : `${weekdayName(review.bestDay.day)}, ${formatDuration(review.bestDay.doneMin)}`
        } />
        <Row label="Most time on" value={
          review.topProject === null
            ? 'No project yet'
            : `${review.topProject.name}, ${formatDuration(review.topProject.doneMin)}`
        } />
        <Row label="Moved to next week" value={
          `${review.movedOn} ${review.movedOn === 1 ? 'task' : 'tasks'}`
        } />
      </ul>

      <div
        className="mt-auto flex gap-3 px-5"
        style={{ paddingBottom: 'max(40px, env(safe-area-inset-bottom))' }}
      >
        <button
          type="button"
          onClick={() => setSharing(true)}
          className="hoverable flex flex-1 items-center justify-center gap-2"
          style={{
            minHeight: 52,
            borderRadius: 'var(--radius-now-action)',
            border: '1px solid var(--border)',
            background: 'var(--surface)',
            color: 'var(--ink)',
            fontSize: 'var(--text-body)',
            fontWeight: 600,
          }}
        >
          <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 3v12M7 8l5-5 5 5" />
            <path d="M5 13v6h14v-6" />
          </svg>
          Share
        </button>
        <button
          type="button"
          onClick={() => router.push('/plan')}
          className="hoverable hoverable-on-accent flex items-center justify-center gap-2"
          style={{
            flex: 2,
            minHeight: 52,
            borderRadius: 'var(--radius-now-action)',
            border: 0,
            background: 'var(--accent)',
            color: 'var(--on-accent)',
            fontSize: 'var(--text-body)',
            fontWeight: 600,
          }}
        >
          Plan next week
        </button>
      </div>

      {sharing ? <ShareCard review={review} onClose={() => setSharing(false)} /> : null}
    </m.main>
  );
}

function Stat({ value, caption }: { value: string; caption: string }) {
  return (
    <div
      className="flex flex-1 flex-col gap-0.5 p-3.5"
      style={{
        background: 'var(--surface)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--radius-review)',
      }}
    >
      <span
        style={{
          fontFamily: 'var(--font-heading)',
          fontWeight: 'var(--weight-heading)',
          letterSpacing: '-0.01em',
          fontSize: 24,
        }}
      >
        {value}
      </span>
      <span style={{ fontSize: 'var(--text-small)', color: 'var(--muted)' }}>{caption}</span>
    </div>
  );
}

function Key({ tone, children }: { tone: string; children: React.ReactNode }) {
  return (
    <span className="flex items-center gap-1.5">
      <span aria-hidden style={{ width: 10, height: 10, borderRadius: 3, background: tone }} />
      {children}
    </span>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <li
      className="flex items-center justify-between"
      style={{
        minHeight: 44,
        borderBottom: '1px solid var(--border)',
        fontSize: 'var(--text-block)',
      }}
    >
      <span style={{ color: 'var(--muted)' }}>{label}</span>
      <span style={{ fontWeight: 600 }}>{value}</span>
    </li>
  );
}
