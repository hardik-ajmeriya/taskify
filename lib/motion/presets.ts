/**
 * Every duration, easing and variant in the app. No component types a duration
 * by hand.
 *
 * THESE ARE A PROPOSAL. The design canvas has no motion spec — its two
 * "(animated)" frames are static stills, with no durations or easings
 * anywhere — so these are derived from the stage-5 motion table's intent
 * rather than copied from a source. Change them here and the whole app moves.
 *
 * Two hard rules, from the architecture:
 *   1. Only transform, opacity and clip-path. Never width, height, top, left,
 *      margin or filter.
 *   2. Nothing runs longer than 1s.
 */

import type { Transition, Variants } from 'motion/react';

/** Named durations, in seconds, because that is what motion takes. */
export const duration = {
  /** A state flip the user should not perceive as motion. */
  instant: 0.12,
  /** Chips, toggles, a card lifting under a finger. */
  fast: 0.18,
  /** The default. Sheets, list items, most entrances. */
  base: 0.24,
  /** A screen-level change the user should follow with their eye. */
  slow: 0.36,
  /** The one celebratory beat: Day closed. Still under the 1s ceiling. */
  reveal: 0.52,
} as const;

/**
 * Easings as cubic-beziers rather than names, so they are identical in CSS and
 * in motion. `standard` decelerates: things arrive calmly and leave quickly,
 * which is the whole tone of this product.
 */
export const ease = {
  standard: [0.2, 0, 0, 1],
  accelerate: [0.3, 0, 1, 1],
  decelerate: [0, 0, 0, 1],
} as const satisfies Record<string, [number, number, number, number]>;

export const transition = {
  fast: { duration: duration.fast, ease: ease.standard },
  base: { duration: duration.base, ease: ease.standard },
  slow: { duration: duration.slow, ease: ease.standard },
  reveal: { duration: duration.reveal, ease: ease.decelerate },
  /**
   * A spring for anything released under a finger. NOTE: motion's
   * `dragTransition` takes inertia options, not a tween, so a drag uses
   * `{ bounceStiffness, bounceDamping }` with these numbers rather than this
   * object. Use this one for springs on non-drag properties.
   */
  snap: { type: 'spring', stiffness: 520, damping: 38, mass: 0.9 },
} as const satisfies Record<string, Transition>;

// --------------------------------------------------------------- variants --

/** List items and cards entering. translateY only — never top or margin. */
export const riseIn: Variants = {
  hidden: { opacity: 0, y: 8 },
  shown: { opacity: 1, y: 0, transition: transition.base },
  exit: { opacity: 0, y: 4, transition: transition.fast },
};

/** A bottom sheet. transform only, so it composites. */
export const sheet: Variants = {
  hidden: { y: '100%' },
  shown: { y: 0, transition: transition.slow },
  exit: { y: '100%', transition: { duration: duration.base, ease: ease.accelerate } },
};

/** The offline banner. Height would relayout the screen; scaleY does not. */
export const banner: Variants = {
  hidden: { opacity: 0, y: -8 },
  shown: { opacity: 1, y: 0, transition: transition.base },
  exit: { opacity: 0, y: -8, transition: transition.fast },
};

/**
 * Day closed. clip-path reveals the drawing, then the text rises. Sequenced,
 * never simultaneous, and no filter change anywhere near it.
 */
export const dayClosed: Variants = {
  hidden: { clipPath: 'inset(100% 0 0 0)' },
  shown: { clipPath: 'inset(0% 0 0 0)', transition: transition.reveal },
};

/** A task completing. One small path, drawn. */
export const tick: Variants = {
  hidden: { pathLength: 0, opacity: 0 },
  shown: {
    pathLength: 1,
    opacity: 1,
    transition: { duration: duration.slow, ease: ease.decelerate },
  },
};

/**
 * The Now card to Focus mode morph. Only this one card carries `layout` — no
 * other list item does, which is what usually kills a long list.
 */
export const NOW_CARD_LAYOUT_ID = 'now-card';

/** Swipe thresholds, in px, for drag="x" on a task row. */
export const swipe = {
  /** Past this, releasing commits the action. */
  commitPx: 96,
  /** The row stops moving here, so the gesture has a floor. */
  maxPx: 140,
  elastic: 0.08,
} as const;
