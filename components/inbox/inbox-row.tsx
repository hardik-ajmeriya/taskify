'use client';

import { m, useMotionValue, useTransform } from 'motion/react';
import { formatDuration } from '@/lib/time';
import { swipe } from '@/lib/motion/presets';
import type { LocalTask } from '@/lib/db/dexie';

/**
 * "Swipe right to plan for today. Swipe left to delete."
 *
 * drag="x" with motion values, so the row tracks the finger without a single
 * React render — the offset is written straight to the DOM. A state update per
 * pointermove is what makes a swipe feel heavy on a mid-range Android.
 */
export function InboxRow({
  task,
  onPlan,
  onDelete,
  onOpen,
}: {
  task: LocalTask;
  onPlan: (task: LocalTask) => void;
  onDelete: (task: LocalTask) => void;
  onOpen: (task: LocalTask) => void;
}) {
  const x = useMotionValue(0);
  // The backgrounds fade in with the gesture rather than appearing at the
  // threshold, so the user can feel how far is far enough.
  const planOpacity = useTransform(x, [0, swipe.commitPx], [0, 1]);
  const deleteOpacity = useTransform(x, [-swipe.commitPx, 0], [1, 0]);

  return (
    <li className="relative list-none">
      <m.div
        aria-hidden
        className="absolute inset-0 flex items-center justify-start px-5"
        style={{
          opacity: planOpacity,
          background: 'var(--accent-tint)',
          color: 'var(--on-tint)',
          borderRadius: 'var(--radius-card)',
          fontSize: 'var(--text-meta)',
          fontWeight: 600,
        }}
      >
        Plan for today
      </m.div>
      <m.div
        aria-hidden
        className="absolute inset-0 flex items-center justify-end px-5"
        style={{
          opacity: deleteOpacity,
          background: 'var(--sunken)',
          color: 'var(--muted)',
          borderRadius: 'var(--radius-card)',
          fontSize: 'var(--text-meta)',
          fontWeight: 600,
        }}
      >
        Delete
      </m.div>

      <m.div
        drag="x"
        style={{ x, background: 'var(--bg)', borderRadius: 'var(--radius-card)' }}
        dragConstraints={{ left: -swipe.maxPx, right: swipe.maxPx }}
        dragElastic={swipe.elastic}
        dragSnapToOrigin
        dragTransition={{ bounceStiffness: 520, bounceDamping: 38 }}
        onDragEnd={(_, info) => {
          if (info.offset.x > swipe.commitPx) onPlan(task);
          else if (info.offset.x < -swipe.commitPx) onDelete(task);
        }}
        className="relative"
      >
        <button
          type="button"
          onClick={() => onOpen(task)}
          className="flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left"
          style={{ background: 'transparent' }}
        >
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="truncate" style={{ fontSize: 'var(--text-block)', fontWeight: 600 }}>
              {task.title}
            </span>
            <span style={{ fontSize: 'var(--text-small)', color: 'var(--muted)' }}>
              {addedLabel(task.updated_at)}
              {task.dirty ? ' · not synced' : ''}
            </span>
          </span>
          <span className="shrink-0" style={{ fontSize: 'var(--text-small)', color: 'var(--muted)' }}>
            {formatDuration(task.length_min)}
          </span>
        </button>
      </m.div>
    </li>
  );
}

/** "Added yesterday", "Added 2 days ago" — the canvas's wording. */
function addedLabel(iso: string): string {
  const then = new Date(iso);
  const days = Math.floor((Date.now() - then.getTime()) / 86_400_000);
  if (days <= 0) return 'Added today';
  if (days === 1) return 'Added yesterday';
  if (days < 7) return `Added ${days} days ago`;
  if (days < 14) return 'Added 1 week ago';
  return `Added ${Math.floor(days / 7)} weeks ago`;
}
