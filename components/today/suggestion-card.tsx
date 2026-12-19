'use client';

import { useMemo, useState } from 'react';
import { m } from 'motion/react';
import { writeTask } from '@/lib/db/mutations';
import type { LocalTask } from '@/lib/db/dexie';
import { freeGaps, suggest, taskToBusy, type Busy, type Interval } from '@/lib/schedule';
import { useToast } from '@/components/shared/toast';
import { formatDuration, formatMinutes } from '@/lib/time';
import { riseIn } from '@/lib/motion/presets';

/**
 * "Update portfolio (1h) fits in your free time at 4:00."
 *
 * ONE suggestion at a time, as the PSuggest frame shows — not a list of every
 * unscheduled task with a time next to it. A planner that offers six
 * suggestions at once has stopped making a suggestion and started making a
 * backlog.
 *
 * The card holds an object `suggest()` returned. Nothing is written until
 * "Add at 4:00" is tapped: constraint 8.
 *
 * "Not now" skips to the next unscheduled task rather than hiding the card,
 * so a user can walk the whole list if they want to, one decision at a time.
 * It is local state, not a write — the task still needs a time tomorrow.
 */
export function SuggestionCard({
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
  const [skipped, setSkipped] = useState<string[]>([]);
  const [placing, setPlacing] = useState(false);

  const candidate = useMemo(() => {
    if (nowMin === null) return null;

    const busy: Busy[] = [
      ...events,
      ...scheduled.map(taskToBusy).filter((b): b is Busy => b !== null),
    ];
    const gaps: Interval[] = freeGaps(busy, { workStartMin, workEndMin });

    for (const task of tasks) {
      if (skipped.includes(task.id)) continue;
      const s = suggest(task, gaps, nowMin);
      if (s !== null) return { task, startMin: s.startMin };
    }
    return null;
  }, [tasks, scheduled, events, workStartMin, workEndMin, nowMin, skipped]);

  const remaining = tasks.filter((t) => !skipped.includes(t.id)).length;

  // Nothing unscheduled, or nothing fits what is left of the day. Neither is
  // worth a card saying so.
  if (candidate === null) return null;

  const { task, startMin } = candidate;
  const when = formatMinutes(startMin, hour12);
  // The frame's button reads "Add at 4:00" — no meridiem. With it, "Add at
  // 6:40 pm" wraps to two lines next to the other two buttons at 375px, and
  // the sentence directly above has already said pm.
  const shortWhen = when.replace(/\s?(am|pm)$/i, '');

  return (
    <m.section
      key={task.id}
      variants={riseIn}
      initial="hidden"
      animate="shown"
      aria-label="Suggestion"
      className="mx-5 mt-4 flex flex-col gap-2.5 px-4 py-3.5"
      style={{
        background: 'var(--surface)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--radius-suggestion)',
        boxShadow: 'var(--shadow-raised)',
      }}
    >
      <div
        className="flex items-center gap-2"
        style={{
          fontSize: 'var(--text-small)',
          fontWeight: 600,
          letterSpacing: '.06em',
          color: 'var(--on-tint)',
        }}
      >
        <SparkIcon />
        SUGGESTION
        {remaining > 1 ? (
          <span style={{ marginLeft: 'auto', letterSpacing: 0, color: 'var(--muted)' }}>
            {remaining} waiting
          </span>
        ) : null}
      </div>

      <p className="m-0" style={{ fontSize: 'var(--text-body)', lineHeight: 1.45 }}>
        <strong>{task.title}</strong> ({formatDuration(task.length_min)}) fits in your free time at{' '}
        <strong>{when}</strong>.
      </p>

      <div className="flex gap-2">
        <button
          type="button"
          disabled={placing}
          onClick={() => {
            setPlacing(true);
            void writeTask(task, { start_min: startMin, status: 'planned' })
              .then(() => toast(`${task.title} at ${when}.`))
              .finally(() => setPlacing(false));
          }}
          className="hoverable hoverable-on-accent"
          style={{
            minHeight: 40,
            padding: '0 16px',
            borderRadius: 'var(--radius-suggestion-action)',
            border: 0,
            background: 'var(--accent)',
            color: 'var(--on-accent)',
            fontSize: 'var(--text-block)',
            fontWeight: 600,
            whiteSpace: 'nowrap',
            opacity: placing ? 0.6 : 1,
          }}
        >
          Add at {shortWhen}
        </button>

        <button
          type="button"
          onClick={() => onOpen(task.id)}
          className="hoverable"
          style={{
            minHeight: 40,
            padding: '0 14px',
            borderRadius: 'var(--radius-suggestion-action)',
            border: '1px solid var(--border)',
            background: 'transparent',
            color: 'var(--ink)',
            fontSize: 'var(--text-block)',
            fontWeight: 600,
            whiteSpace: 'nowrap',
          }}
        >
          Other time
        </button>

        <button
          type="button"
          onClick={() => setSkipped((prev) => [...prev, task.id])}
          className="hoverable ml-auto"
          style={{
            minHeight: 40,
            padding: '0 10px',
            border: 0,
            background: 'transparent',
            color: 'var(--muted)',
            fontSize: 'var(--text-block)',
            fontWeight: 600,
            whiteSpace: 'nowrap',
          }}
        >
          Not now
        </button>
      </div>
    </m.section>
  );
}

function SparkIcon() {
  return (
    <svg
      aria-hidden
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6" />
    </svg>
  );
}
