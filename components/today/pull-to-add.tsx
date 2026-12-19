'use client';

import { useRef, useState } from 'react';
import { m, useMotionValue, useTransform } from 'motion/react';

/**
 * Pull down at the top of the day to add a task.
 *
 * "Release to add a task", on an accent-tint ground, exactly as the
 * PGestures frame draws it.
 *
 * The banner is always in the DOM at a fixed height and revealed by moving
 * the content DOWN with a transform — nothing's height animates, which is
 * the motion rule, and it also means no layout on any frame of the drag.
 *
 * Only arms when the scroller is already at the top. Otherwise a flick
 * upward through a long list ends with the add sheet open.
 */

const BANNER_H = 64;
/** How far you must pull before release counts. */
const TRIGGER_PX = 56;
/** Beyond this the pull stops following the finger, so it cannot be dragged
 *  halfway down the screen. */
const MAX_PX = 96;

export function PullToAdd({
  onTrigger,
  children,
}: {
  onTrigger: () => void;
  children: React.ReactNode;
}) {
  const y = useMotionValue(0);
  const [armed, setArmed] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const start = useRef<number | null>(null);

  // The banner fades in as you pull rather than appearing at full strength.
  const bannerOpacity = useTransform(y, [0, TRIGGER_PX], [0, 1]);
  const arrowRotate = useTransform(y, [0, TRIGGER_PX], [0, 180]);

  function onPointerDown(e: React.PointerEvent) {
    if ((scroller.current?.scrollTop ?? 0) > 0) return;
    start.current = e.clientY;
  }

  function onPointerMove(e: React.PointerEvent) {
    if (start.current === null) return;
    const delta = e.clientY - start.current;
    if (delta <= 0) {
      y.set(0);
      setArmed(false);
      return;
    }
    // Rubber band: the further you pull, the less it follows.
    const pulled = Math.min(MAX_PX, delta ** 0.85);
    y.set(pulled);
    setArmed(pulled >= TRIGGER_PX);
  }

  function release() {
    if (start.current === null) return;
    const fire = armed;
    start.current = null;
    setArmed(false);
    y.set(0);
    if (fire) {
      navigator.vibrate?.(12);
      onTrigger();
    }
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
      <m.div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 flex flex-col items-center justify-end gap-1.5 pb-3"
        style={{
          height: BANNER_H,
          background: 'var(--accent-tint)',
          color: 'var(--on-tint)',
          opacity: bannerOpacity,
        }}
      >
        <m.span style={{ rotate: arrowRotate, display: 'flex' }}>
          <svg
            aria-hidden
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M12 5v14M6 13l6 6 6-6" />
          </svg>
        </m.span>
        <span style={{ fontSize: 'var(--text-small)', fontWeight: 600 }}>
          {armed ? 'Release to add a task' : 'Pull to add a task'}
        </span>
      </m.div>

      <m.div
        ref={scroller}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
        style={{ y }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={release}
        onPointerCancel={release}
      >
        {children}
      </m.div>
    </div>
  );
}
