'use client';

import { useState } from 'react';
import { m } from 'motion/react';
import { applyMoves } from '@/lib/db/mutations';
import type { LocalTask } from '@/lib/db/dexie';
import { pushDay, type Busy, type Move } from '@/lib/schedule';
import { useToast } from '@/components/shared/toast';
import { formatDuration, toDayKey, addDays } from '@/lib/time';
import { banner } from '@/lib/motion/presets';

/**
 * "You're 15m over. Push the rest of the day?"
 *
 * The banner holds a PLAN, not a change. `pushDay` is pure and has already
 * worked out where every later task would land; nothing is written until the
 * button is tapped. That is constraint 8, and it is also what makes the
 * banner safe to show while the user is mid-task — the worst it can do is be
 * ignored.
 *
 * Dismissal is local state, not a write: the overrun is still true, and
 * recording "they said no" would mean the banner could never come back after
 * a reload, which is the wrong failure.
 */
export function OverrunBanner({
  overMin,
  fromStartMin,
  tasks,
  events,
  workEndMin,
  workStartMin,
}: {
  overMin: number;
  fromStartMin: number;
  tasks: LocalTask[];
  events: Busy[];
  workStartMin: number;
  workEndMin: number;
}) {
  const toast = useToast();
  const [dismissed, setDismissed] = useState(false);
  const [busy, setBusy] = useState(false);

  const moves: Move[] = pushDay({
    fromStartMin,
    overMin,
    tasks,
    events,
    prefs: { workStartMin, workEndMin },
  });

  if (dismissed) return null;

  const toInboxCount = moves.filter((m2) => m2.action === 'to_inbox').length;
  const toTomorrow = moves.filter((m2) => m2.action === 'to_tomorrow').length;

  // Say what WILL happen, itemised. A button labelled "Push the day" that
  // quietly sends two tasks to the Inbox is the kind of thing people stop
  // trusting after it happens once.
  const consequence = [
    moves.length - toInboxCount - toTomorrow > 0
      ? `${moves.length - toInboxCount - toTomorrow} moved later`
      : null,
    toInboxCount > 0 ? `${toInboxCount} to Inbox` : null,
    toTomorrow > 0 ? `${toTomorrow} to tomorrow` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <m.section
      variants={banner}
      initial="hidden"
      animate="shown"
      role="status"
      className="mx-5 mt-4 flex flex-col gap-2.5 px-4 py-3.5"
      style={{
        background: 'var(--surface)',
        border: '1px solid var(--accent)',
        borderRadius: 'var(--radius-card)',
      }}
    >
      <div className="flex flex-col gap-1">
        <span style={{ fontSize: 'var(--text-block)', fontWeight: 600 }}>
          Running {formatDuration(overMin)} over.
        </span>
        <span style={{ fontSize: 'var(--text-meta)', color: 'var(--muted)' }}>
          {moves.length === 0
            ? 'Nothing after this to move.'
            : `Push the rest of the day? ${consequence}.`}
        </span>
      </div>

      <div className="flex gap-2">
        {moves.length > 0 ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              void applyMoves(moves, tasks, addDays(toDayKey(new Date()), 1))
                .then((n) => {
                  toast(`${n} ${n === 1 ? 'task' : 'tasks'} moved.`);
                  setDismissed(true);
                })
                .finally(() => setBusy(false));
            }}
            className="hoverable flex-1"
            style={{
              minHeight: 44,
              borderRadius: 'var(--radius-pill)',
              border: 0,
              background: 'var(--accent)',
              color: 'var(--on-accent)',
              fontSize: 'var(--text-body)',
              fontWeight: 600,
              opacity: busy ? 0.6 : 1,
            }}
          >
            Push the day
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => setDismissed(true)}
          className="hoverable px-4"
          style={{
            minHeight: 44,
            borderRadius: 'var(--radius-pill)',
            border: '1px solid var(--border)',
            background: 'transparent',
            color: 'var(--muted)',
            fontSize: 'var(--text-body)',
          }}
        >
          Leave it
        </button>
      </div>
    </m.section>
  );
}
