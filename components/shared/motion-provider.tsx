'use client';

import { LazyMotion, MotionConfig, domAnimation } from 'motion/react';
import type { ReactNode } from 'react';

/**
 * `LazyMotion` with `domAnimation` plus `m` instead of `motion` in components
 * is what keeps the motion code in the first bundle at roughly 6 KB instead of
 * 34 KB. Importing `motion` anywhere undoes it for the whole app, so the rule
 * is: components import `m`.
 *
 * `reducedMotion="user"` honours the OS setting without a single branch in
 * component code.
 */
export function MotionProvider({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </LazyMotion>
  );
}
