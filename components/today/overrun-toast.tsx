'use client';

import { useState } from 'react';
import { m } from 'motion/react';
import { applyMoves } from '@/lib/db/mutations';
import type { LocalTask } from '@/lib/db/dexie';
import { pushDay, type Busy, type Move } from '@/lib/schedule';
import { useToast } from '@/components/shared/toast';
import { addDays, formatDuration, toDayKey } from '@/lib/time';
import { banner } from '@/lib/motion/presets';

/**
 * "Checkout page is running 20m over. Push the rest of the day by 20m?"
 *
 * A toast floating above the tab bar, inverted — ink ground, background-
 * coloured text — exactly as the PSuggest frame draws it. It was a bordered
 * card in the flow before, which was my invention and read as part of the
 * page rather than as something that had just happened.
 *
 * It holds a PLAN, not a change. `pushDay` has already worked out where every
 * later task would land; nothing is written until Push is tapped.
 *
 * Dismissal is local state, not a write: the overrun is still true, and
 * recording "they said no" would mean the toast could never come back after
 * a reload, which is the wrong failure.
 */
export function OverrunToast({
  title,
  overMin,
  fromStartMin,
  tasks,
  events,
  workStartMin,
  workEndMin,
}: {
  title: string;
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

  const over = formatDuration(overMin);
  const toInbox = moves.filter((m2) => m2.action === 'to_inbox').length;
  const toTomorrow = moves.filter((m2) => m2.action === 'to_tomorrow').length;

  // Say what WILL happen before it happens. A button labelled "Push" that
  // quietly sends two tasks to the Inbox is trusted exactly once.
  const consequence =
    toInbox + toTomorrow === 0
      ? null
      : [
          toInbox > 0 ? `${toInbox} to Inbox` : null,
          toTomorrow > 0 ? `${toTomorrow} to tomorrow` : null,
        ]
          .filter(Boolean)
          .join(', ');

  return (
    <m.div
      role="status"
      variants={banner}
      initial="hidden"
      animate="shown"
      className="fixed left-4 right-4 z-40 mx-auto flex items-center gap-3 py-3 pl-4 pr-3"
      style={{
        // Clear of the tab bar, which is 48px plus its own padding.
        bottom: 'calc(92px + env(safe-area-inset-bottom))',
        maxWidth: 420,
        background: 'var(--ink)',
        color: 'var(--bg)',
        borderRadius: 'var(--radius-toast)',
        boxShadow: 'var(--shadow-toast)',
      }}
    >
      <span className="flex-1" style={{ fontSize: 'var(--text-block)', lineHeight: 1.4 }}>
        {title} is running {over} over.{' '}
        {moves.length === 0
          ? 'Nothing after it to move.'
          : `Push the rest of the day by ${over}?`}
        {consequence !== null ? (
          <span style={{ opacity: 0.7 }}> {consequence}.</span>
        ) : null}
      </span>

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
          className="hoverable hoverable-on-accent"
          style={{
            minHeight: 40,
            padding: '0 14px',
            borderRadius: 'var(--radius-toast-action)',
            border: 0,
            background: 'var(--bg)',
            color: 'var(--ink)',
            fontSize: 'var(--text-block)',
            fontWeight: 600,
            opacity: busy ? 0.6 : 1,
          }}
        >
          Push
        </button>
      ) : null}

      <button
        type="button"
        aria-label="Dismiss"
        onClick={() => setDismissed(true)}
        className="hoverable hoverable-on-accent flex items-center justify-center"
        style={{
          width: 32,
          minHeight: 32,
          borderRadius: 'var(--radius-toast-action)',
          border: 0,
          background: 'transparent',
          color: 'var(--bg)',
          opacity: 0.7,
        }}
      >
        <svg
          aria-hidden
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        >
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    </m.div>
  );
}
