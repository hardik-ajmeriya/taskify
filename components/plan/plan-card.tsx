'use client';

import { m, useMotionValue, useTransform } from 'motion/react';
import { formatDuration } from '@/lib/time';
import { swipe } from '@/lib/motion/presets';
import type { LocalTask } from '@/lib/db/dexie';

const LENGTHS = [30, 60, 90, 120] as const;

/**
 * One candidate. "Does this fit today?"
 *
 * Swipe right to add, left to skip, or use the buttons — the canvas offers
 * both and says so on the card, because a swipe-only flow is undiscoverable
 * and a button-only one is slow when there are seven of them.
 */
export function PlanCard({
  task,
  origin,
  onAdd,
  onSkip,
  onLength,
}: {
  task: LocalTask;
  origin: string;
  onAdd: () => void;
  onSkip: () => void;
  onLength: (min: number) => void;
}) {
  const x = useMotionValue(0);
  const addOpacity = useTransform(x, [0, swipe.commitPx], [0, 1]);
  const skipOpacity = useTransform(x, [-swipe.commitPx, 0], [1, 0]);
  // A few degrees of tilt. It reads as a card being dealt rather than a row
  // sliding, which is the difference between this and the Inbox gesture.
  const rotate = useTransform(x, [-swipe.maxPx, swipe.maxPx], [-4, 4]);

  return (
    <m.article
      drag="x"
      style={{ x, rotate, background: 'var(--surface)', borderRadius: 'var(--radius-card)' }}
      dragConstraints={{ left: -swipe.maxPx, right: swipe.maxPx }}
      dragElastic={swipe.elastic}
      dragSnapToOrigin
      dragTransition={{ bounceStiffness: 520, bounceDamping: 38 }}
      onDragEnd={(_, info) => {
        if (info.offset.x > swipe.commitPx) onAdd();
        else if (info.offset.x < -swipe.commitPx) onSkip();
      }}
      className="relative flex flex-col gap-4 border px-5 py-5"
      /* The border colour cannot live in `style` above or it would be
         overwritten by the motion values; Tailwind's border-border it is. */
      data-plan-card
    >
      <m.span
        aria-hidden
        className="absolute right-5 top-5"
        style={{
          opacity: addOpacity,
          color: 'var(--accent)',
          fontSize: 'var(--text-meta)',
          fontWeight: 700,
          letterSpacing: '.06em',
        }}
      >
        TODAY
      </m.span>
      <m.span
        aria-hidden
        className="absolute left-5 top-5"
        style={{
          opacity: skipOpacity,
          color: 'var(--muted)',
          fontSize: 'var(--text-meta)',
          fontWeight: 700,
          letterSpacing: '.06em',
        }}
      >
        NOT TODAY
      </m.span>

      <span style={{ fontSize: 'var(--text-small)', color: 'var(--muted)' }}>{origin}</span>

      <h2 className="m-0" style={{ fontSize: 24, lineHeight: 1.2, fontWeight: 700 }}>
        {task.title}
      </h2>

      {task.notes ? (
        <p className="m-0" style={{ fontSize: 'var(--text-body)', color: 'var(--muted)' }}>
          {task.notes}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {LENGTHS.map((min) => {
          const active = task.length_min === min;
          return (
            <button
              key={min}
              type="button"
              aria-pressed={active}
              onClick={() => onLength(min)}
              className="px-4"
              style={{
                minHeight: 44,
                borderRadius: 'var(--radius-pill)',
                border: `1px solid ${active ? 'var(--accent)' : 'var(--border)'}`,
                background: active ? 'var(--accent)' : 'var(--bg)',
                color: active ? 'var(--on-accent)' : 'var(--ink)',
                fontSize: 'var(--text-block)',
                fontWeight: 600,
              }}
            >
              {formatDuration(min)}
            </button>
          );
        })}
      </div>
    </m.article>
  );
}
