'use client';

/**
 * Long press, for touch and mouse.
 *
 * Deliberately not a library. The whole behaviour is: start a timer on press,
 * cancel it if the finger moves more than a few pixels or lifts early, and
 * fire once if it does not.
 *
 * The movement threshold is the part people leave out. Without it, starting
 * to scroll with a finger resting on a row fires the long press, and the
 * menu opens in your face mid-scroll.
 */

import { useCallback, useRef } from 'react';

const HOLD_MS = 450;
/** Past this, the gesture was a scroll, not a press. */
const SLOP_PX = 8;

export function useLongPress(onLongPress: () => void) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const origin = useRef<{ x: number; y: number } | null>(null);
  const fired = useRef(false);

  const clear = useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    origin.current = null;
  }, []);

  const start = useCallback(
    (x: number, y: number) => {
      fired.current = false;
      origin.current = { x, y };
      timer.current = setTimeout(() => {
        fired.current = true;
        // A press that opens a menu should feel like something happened, on
        // the hardware that can say so. Absent elsewhere, which is fine.
        navigator.vibrate?.(12);
        onLongPress();
      }, HOLD_MS);
    },
    [onLongPress],
  );

  const move = useCallback(
    (x: number, y: number) => {
      const from = origin.current;
      if (from === null) return;
      if (Math.abs(x - from.x) > SLOP_PX || Math.abs(y - from.y) > SLOP_PX) clear();
    },
    [clear],
  );

  return {
    /** Spread onto the pressable element. */
    handlers: {
      onPointerDown: (e: React.PointerEvent) => start(e.clientX, e.clientY),
      onPointerMove: (e: React.PointerEvent) => move(e.clientX, e.clientY),
      onPointerUp: clear,
      onPointerCancel: clear,
      onPointerLeave: clear,
      // Without this, a long press on touch raises the browser's own
      // selection/callout menu on top of ours.
      onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    },
    /** True if the last press became a long press, so the click can be ignored. */
    didLongPress: () => fired.current,
    cancel: clear,
  };
}
