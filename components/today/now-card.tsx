'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { m, useMotionValue } from 'motion/react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type LocalTask } from '@/lib/db/dexie';
import { completeTask } from '@/lib/db/mutations';
import { subscribeToClock } from '@/hooks/use-now';
import { useToast } from '@/components/shared/toast';
import { dayKeyAndMinutesToDate, formatMinutes, formatStopwatch } from '@/lib/time';
import { NOW_CARD_LAYOUT_ID } from '@/lib/motion/presets';

/**
 * The task you are on, as the biggest thing on the screen.
 *
 * `layoutId` is on this card and NOTHING ELSE in the app. Framer measures it
 * once and animates a transform into Focus mode; giving `layout` to list items
 * as well is what usually turns a long list to treacle.
 *
 * 24px corners in both themes — the one element whose shape does not change
 * with the theme.
 */
export function NowCard({ task, hour12 }: { task: LocalTask; hour12: boolean }) {
  const toast = useToast();

  const project = useLiveQuery(
    async () => (task.project_id ? await db.projects.get(task.project_id) : undefined),
    [task.project_id],
  );

  const start = task.start_min ?? 0;

  // The ticking parts of this card are a DOM ref and a motion value, never
  // state. A countdown that re-rendered every second would re-render the
  // card — and its shared `layoutId` — sixty times a minute, which is the one
  // thing guaranteed to make the morph into Focus mode stutter.
  const timeRef = useRef<HTMLSpanElement>(null);
  const progress = useMotionValue(0);

  const day = task.day;

  useEffect(() => {
    // A task reaches this card only from the day list, so `day` is never null
    // in practice — but the type allows it (Inbox tasks have none) and a
    // non-null assertion here would be a lie waiting to crash the clock.
    if (day === null) return;
    const startMs = dayKeyAndMinutesToDate(day, start).getTime();
    const totalMs = task.length_min * 60_000;

    // Derived from a timestamp, not counted down: a backgrounded tab, a locked
    // screen or a reload all resume at the correct number.
    return subscribeToClock('second', (nowMs) => {
      const elapsedMs = Math.max(0, Math.min(totalMs, nowMs - startMs));
      const node = timeRef.current;
      if (node !== null) {
        node.textContent = `${formatStopwatch(elapsedMs)} done · ${formatStopwatch(totalMs - elapsedMs)} left`;
      }
      progress.set(totalMs === 0 ? 0 : elapsedMs / totalMs);
    });
  }, [day, start, task.length_min, progress]);

  return (
    <m.section
      layoutId={NOW_CARD_LAYOUT_ID}
      aria-label="Now"
      className="mx-5 mt-5 flex flex-col gap-3.5 px-5 pb-5 pt-[22px]"
      style={{
        borderRadius: 'var(--radius-now)',
        background: 'var(--accent)',
        color: 'var(--on-accent)',
      }}
    >
      <div
        className="flex justify-between gap-3"
        style={{ fontSize: 'var(--text-meta)', fontWeight: 600, opacity: 0.9 }}
      >
        <span>
          NOW · {formatMinutes(start, hour12)} to {formatMinutes(start + task.length_min, hour12)}
        </span>
        {project ? <span className="truncate">{project.name}</span> : null}
      </div>

      <h2
        className="m-0"
        style={{ fontSize: 29, lineHeight: 1.1, letterSpacing: '-0.02em' }}
      >
        {task.title}
      </h2>

      <div className="flex flex-col gap-2">
        <div
          aria-hidden
          className="overflow-hidden"
          style={{ height: 6, borderRadius: 3, background: 'color-mix(in srgb, var(--on-accent) 25%, transparent)' }}
        >
          {/* scaleX driven by a motion value, never width: the bar advances
              every second on the compositor, with no React render and no
              layout pass. A width change here would relayout the card 60x a
              minute. */}
          <m.div
            className="h-full origin-left"
            style={{ background: 'var(--on-accent)', borderRadius: 3, scaleX: progress }}
          />
        </div>
        <span
          ref={timeRef}
          // aria-live is deliberately absent: a screen reader announcing the
          // countdown every second would be unusable. The figure is readable
          // on demand, and Focus mode announces at the milestones instead.
          style={{ fontSize: 'var(--text-meta)', opacity: 0.9, fontVariantNumeric: 'tabular-nums' }}
        />
      </div>

      <div className="mt-1 flex gap-2.5">
        <button
          type="button"
          onClick={() => {
            void completeTask(task).then(() => toast(`${task.title}, done.`));
          }}
          className="hoverable flex flex-1 items-center justify-center gap-2"
          style={{
            minHeight: 48,
            borderRadius: 'var(--radius-now-action)',
            border: 0,
            background: 'var(--on-accent)',
            color: 'var(--on-tint)',
            fontSize: 'var(--text-body)',
            fontWeight: 600,
          }}
        >
          <svg
            aria-hidden
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M5 12l5 5 9-10" />
          </svg>
          Mark done
        </button>
        <Link
          href={`/focus/${task.id}`}
          aria-label={`Focus on ${task.title}`}
          className="hoverable hoverable-on-accent flex items-center justify-center px-5 no-underline"
          style={{
            minHeight: 48,
            borderRadius: 'var(--radius-now-action)',
            border: '1px solid color-mix(in srgb, var(--on-accent) 35%, transparent)',
            color: 'var(--on-accent)',
            fontSize: 'var(--text-body)',
            fontWeight: 600,
          }}
        >
          Focus
        </Link>
      </div>
    </m.section>
  );
}
