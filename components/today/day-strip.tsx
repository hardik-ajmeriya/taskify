'use client';

import { m } from 'motion/react';
import { useNowMinutes } from '@/hooks/use-now';
import { formatMinutes } from '@/lib/time';
import type { LocalTask } from '@/lib/db/dexie';
import type { Busy } from '@/lib/schedule';

/**
 * The day at a glance: a 20px strip from the start of the work day to the end,
 * with an hour label every three hours.
 *
 * This is NOT the 72px-an-hour ribbon. Option 1 puts the whole day in one
 * glanceable bar and gives the vertical space to the NOW card instead — the
 * ribbon lives on Week, where comparing days is the point.
 *
 * Positions are percentages rather than the canvas's pixel offsets, so the
 * strip survives a 320px phone and a 430px one. At 390px they come out
 * identical to the frames.
 */
export function DayStrip({
  fromMin,
  toMin,
  tasks,
  events,
  nowTaskId,
  hour12,
}: {
  fromMin: number;
  toMin: number;
  tasks: LocalTask[];
  events: Busy[];
  nowTaskId: string | null;
  hour12: boolean;
}) {
  const nowMin = useNowMinutes();
  const span = Math.max(1, toMin - fromMin);
  const pct = (min: number) => ((min - fromMin) / span) * 100;

  // A label every three hours, as in the frames: 9, 12, 3, 6.
  const labels: number[] = [];
  for (let m2 = Math.ceil(fromMin / 180) * 180; m2 <= toMin; m2 += 180) labels.push(m2);

  const blocks = [
    ...events.map((e) => ({
      key: `e-${e.startMin}`,
      startMin: e.startMin,
      lengthMin: e.lengthMin,
      tone: 'event' as const,
    })),
    ...tasks
      .filter((t) => t.start_min !== null)
      .map((t) => ({
        key: t.id,
        startMin: t.start_min!,
        lengthMin: t.length_min,
        tone:
          t.id === nowTaskId ? ('now' as const) : t.status === 'done' ? ('done' as const) : ('todo' as const),
      })),
  ].filter((b) => b.startMin + b.lengthMin > fromMin && b.startMin < toMin);

  return (
    <div className="mx-5 mt-[18px] flex flex-col gap-1.5">
      <div
        role="img"
        aria-label={`Day overview, ${formatMinutes(fromMin, hour12)} to ${formatMinutes(toMin, hour12)}`}
        className="relative"
        style={{ height: 20 }}
      >
        {blocks.map((b) => (
          <span
            key={b.key}
            className="absolute"
            style={{
              left: `${Math.max(0, pct(b.startMin))}%`,
              width: `${Math.min(100, pct(b.startMin + b.lengthMin)) - Math.max(0, pct(b.startMin))}%`,
              top: 0,
              bottom: 0,
              borderRadius: 4,
              background: TONE[b.tone],
              opacity: b.tone === 'done' ? 0.5 : 1,
            }}
          />
        ))}

        {nowMin !== null && nowMin >= fromMin && nowMin <= toMin ? (
          <m.span
            aria-hidden
            className="absolute"
            style={{
              left: `${pct(nowMin)}%`,
              top: -4,
              bottom: -4,
              width: 2,
              borderRadius: 1,
              background: 'var(--ink)',
            }}
            initial={false}
            animate={{ opacity: 1 }}
          />
        ) : null}
      </div>

      <div className="relative" style={{ height: 14 }}>
        {labels.map((min) => (
          <span
            key={min}
            className="absolute"
            style={{
              left: `${pct(min)}%`,
              transform: 'translateX(-50%)',
              fontSize: 11,
              color: 'var(--muted)',
            }}
          >
            {hour12 ? ((Math.floor(min / 60) % 12) || 12) : Math.floor(min / 60)}
          </span>
        ))}
      </div>
    </div>
  );
}

const TONE = {
  now: 'var(--accent)',
  todo: 'var(--accent-tint)',
  done: 'var(--accent-tint)',
  event: 'var(--busy)',
} as const;
