'use client';

import { useState } from 'react';
import { m } from 'motion/react';
import { writeTask } from '@/lib/db/mutations';
import type { LocalTask } from '@/lib/db/dexie';
import { freeGaps, suggest, taskToBusy, type Busy, type Interval } from '@/lib/schedule';
import { useToast } from '@/components/shared/toast';
import { formatDuration, formatMinutes } from '@/lib/time';
import { riseIn } from '@/lib/motion/presets';

/**
 * Tasks that are on today but have no time yet.
 *
 * Before this existed they were invisible: the strip and Up next both filter
 * on `start_min !== null`, so anything sent to the day without a time sat in
 * the database and nowhere on the screen.
 *
 * Each row carries a SUGGESTION, which is an object `suggest()` returned and
 * nothing more. The time is written when the chip is tapped. Constraint 8 is
 * the whole design of this component: it would have been less code to place
 * them automatically, and that is exactly the thing not to do.
 */
export function NeedsTime({
  tasks,
  scheduled,
  events,
  workStartMin,
  workEndMin,
  nowMin,
  hour12,
  onOpen,
}: {
  tasks: LocalTask[];
  scheduled: LocalTask[];
  events: Busy[];
  workStartMin: number;
  workEndMin: number;
  nowMin: number | null;
  hour12: boolean;
  onOpen: (id: string) => void;
}) {
  const toast = useToast();
  const [placing, setPlacing] = useState<string | null>(null);

  if (tasks.length === 0) return null;

  // Each suggestion has to account for the ones above it, or three 1-hour
  // tasks all get offered the same 4pm slot and two of them are a lie.
  const taken: Busy[] = [
    ...events,
    ...scheduled.map(taskToBusy).filter((b): b is Busy => b !== null),
  ];
  const rows = tasks.map((task) => {
    const gaps: Interval[] = freeGaps(taken, { workStartMin, workEndMin });
    const s = nowMin === null ? null : suggest(task, gaps, nowMin);
    if (s !== null) taken.push({ startMin: s.startMin, lengthMin: task.length_min });
    return { task, startMin: s?.startMin ?? null };
  });

  return (
    <m.section variants={riseIn} initial="hidden" animate="shown" className="mx-5 mb-4 mt-6">
      <h2
        className="m-0 mb-2"
        style={{ fontSize: 'var(--text-meta)', color: 'var(--muted)', fontWeight: 600 }}
      >
        Needs a time · {rows.length}
      </h2>
      <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
        {rows.map(({ task, startMin }) => (
          <li key={task.id} className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => onOpen(task.id)}
              className="hoverable flex min-w-0 flex-1 items-center gap-3 text-left"
              style={{ fontSize: 'var(--text-block)', minHeight: 36 }}
            >
              <span className="truncate">{task.title}</span>
              <span style={{ color: 'var(--muted)', fontSize: 'var(--text-small)' }}>
                {formatDuration(task.length_min)}
              </span>
            </button>

            {startMin === null ? (
              <span style={{ color: 'var(--muted)', fontSize: 'var(--text-small)' }}>
                No room today
              </span>
            ) : (
              <button
                type="button"
                disabled={placing === task.id}
                onClick={() => {
                  setPlacing(task.id);
                  void writeTask(task, { start_min: startMin, status: 'planned' })
                    .then(() => toast(`${task.title} at ${formatMinutes(startMin, hour12)}.`))
                    .finally(() => setPlacing(null));
                }}
                className="hoverable"
                style={{
                  minHeight: 32,
                  padding: '0 12px',
                  borderRadius: 'var(--radius-pill)',
                  border: '1px solid var(--accent)',
                  background: 'transparent',
                  color: 'var(--accent)',
                  fontSize: 'var(--text-small)',
                  fontWeight: 600,
                  whiteSpace: 'nowrap',
                  fontVariantNumeric: 'tabular-nums',
                  opacity: placing === task.id ? 0.6 : 1,
                }}
              >
                Fits {formatMinutes(startMin, hour12)}
              </button>
            )}
          </li>
        ))}
      </ul>
    </m.section>
  );
}
