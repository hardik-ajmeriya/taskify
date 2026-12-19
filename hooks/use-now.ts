'use client';

/**
 * ONE CLOCK FOR THE WHOLE APP.
 *
 * No component calls setInterval. This module owns a single interval, started
 * when the first subscriber appears and stopped when the last one leaves, and
 * everything that needs the time subscribes to it.
 *
 * Why it matters beyond tidiness: a dozen components each ticking once a second
 * is a dozen render cascades a second, and the frame budget for whatever
 * transition is running goes with it.
 *
 * Granularity is per subscriber. The now-line only needs the minute, so it
 * re-renders 60x less often than the Focus ring, which needs the second.
 */

import { useSyncExternalStore } from 'react';

type Granularity = 'second' | 'minute';

type Clock = {
  subscribe: (listener: () => void) => () => void;
  get: () => number;
};

function createClock(periodMs: number): Clock {
  let value = Date.now();
  const listeners = new Set<() => void>();
  let timer: ReturnType<typeof setInterval> | null = null;

  const tick = () => {
    value = Date.now();
    for (const listener of listeners) listener();
  };

  const start = () => {
    if (timer !== null) return;
    // Align the first tick to the boundary so the minute clock flips when the
    // wall clock does, not up to 59s late.
    const delay = periodMs - (Date.now() % periodMs);
    timer = setTimeout(() => {
      tick();
      timer = setInterval(tick, periodMs);
    }, delay) as unknown as ReturnType<typeof setInterval>;
  };

  const stop = () => {
    if (timer === null) return;
    clearInterval(timer);
    clearTimeout(timer as unknown as ReturnType<typeof setTimeout>);
    timer = null;
  };

  return {
    subscribe(listener) {
      listeners.add(listener);
      start();
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) stop();
      };
    },
    get() {
      return value;
    },
  };
}

const clocks: Record<Granularity, Clock> = {
  second: createClock(1_000),
  minute: createClock(60_000),
};

/**
 * The current epoch milliseconds, updated at the chosen granularity.
 * Server render returns a stable value so hydration does not mismatch.
 */
export function useNow(granularity: Granularity = 'minute'): number {
  const clock = clocks[granularity];
  return useSyncExternalStore(
    clock.subscribe,
    clock.get,
    // On the server there is no clock. Returning 0 would render "12:00 am", so
    // callers treat 0 as "not yet known" and render nothing time-dependent.
    () => 0,
  );
}

/**
 * Subscribe to the clock WITHOUT re-rendering.
 *
 * For a countdown, a render per second is a render per second too many: the
 * architecture's rule is that timers never drive React state. The caller gets
 * the tick and writes to a DOM ref, so a running timer costs no reconciliation
 * and leaves the frame budget to whatever transition is actually animating.
 *
 * It is still the SAME interval every other subscriber uses — one clock.
 */
export function subscribeToClock(
  granularity: Granularity,
  onTick: (nowMs: number) => void,
): () => void {
  const clock = clocks[granularity];
  const unsubscribe = clock.subscribe(() => onTick(clock.get()));
  onTick(Date.now()); // paint the first frame without waiting a whole tick
  return unsubscribe;
}

/** Minutes from local midnight, at minute granularity. 0 before hydration. */
export function useNowMinutes(): number | null {
  const now = useNow('minute');
  if (now === 0) return null;
  const d = new Date(now);
  return d.getHours() * 60 + d.getMinutes();
}
