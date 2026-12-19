'use client';

import { m } from 'motion/react';
import type { DayStat } from '@/lib/review';

/**
 * Seven days, two bars each: planned behind, done in front.
 *
 * Shared by the review screen and the share card so the two can never show a
 * different shape for the same week — which is the usual failure when a share
 * image is drawn by separate code from the view it came from.
 *
 * Bars animate with scaleY, never height: a height transition relayouts the
 * card on every frame, and there are fourteen of them.
 */
export function WeekBars({
  days,
  barAreaHeight,
  animate = true,
}: {
  days: readonly DayStat[];
  /** 120 on the review screen, 140 on the share card. Straight from the frames. */
  barAreaHeight: number;
  animate?: boolean;
}) {
  // One scale for all fourteen bars, so Wednesday being the tallest is a fact
  // about the week rather than an artefact of per-day scaling.
  const peak = Math.max(1, ...days.map((d) => Math.max(d.plannedMin, d.doneMin)));
  const px = (min: number) => Math.round((min / peak) * barAreaHeight);

  return (
    <div
      role="img"
      aria-label={summarise(days)}
      className="flex"
      style={{ gap: 4 }}
    >
      {days.map((d, i) => (
        <div key={d.day} className="flex flex-1 flex-col items-center" style={{ gap: 6 }}>
          <div
            className="flex w-full items-end justify-center"
            style={{ height: barAreaHeight, gap: 3 }}
          >
            <Bar height={px(d.plannedMin)} tone="var(--border)" animate={animate} delay={i * 0.03} />
            <Bar height={px(d.doneMin)} tone="var(--accent)" animate={animate} delay={i * 0.03 + 0.04} />
          </div>
          <span style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 600 }}>{d.letter}</span>
        </div>
      ))}
    </div>
  );
}

function Bar({
  height,
  tone,
  animate,
  delay,
}: {
  height: number;
  tone: string;
  animate: boolean;
  delay: number;
}) {
  return (
    <m.span
      className="origin-bottom"
      style={{ width: 10, height, borderRadius: 3, background: tone }}
      initial={animate ? { scaleY: 0 } : false}
      animate={animate ? { scaleY: 1 } : undefined}
      transition={{ duration: 0.4, ease: [0.2, 0, 0, 1], delay }}
    />
  );
}

function summarise(days: readonly DayStat[]): string {
  const best = days.reduce<DayStat | null>(
    (b, d) => (d.doneMin > 0 && (b === null || d.doneMin > b.doneMin) ? d : b),
    null,
  );
  if (best === null) return 'Hours planned and done per day: nothing finished this week.';
  const hours = (min: number) => `${Math.round((min / 60) * 10) / 10}`;
  return `Hours planned and done per day. Best day ${hours(best.doneMin)} of ${hours(best.plannedMin)} hours.`;
}
