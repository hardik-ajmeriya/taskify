'use client';

import { m } from 'motion/react';
import Link from 'next/link';
import { riseIn } from '@/lib/motion/presets';
import { Illustration } from '@/components/shared/illustration';

/**
 * "Nothing planned yet · 6 tasks are waiting in your Inbox."
 *
 * The open planner is one of the nine ink illustrations, recoloured for the
 * active theme at build time. It replaced a placeholder I drew when the design
 * canvas turned out to reference no images at all.
 */
export function EmptyDay({
  inboxCount,
  notice,
}: {
  inboxCount: number;
  /** A quiet footnote under the empty state, e.g. "you're not signed in".
   *  It never replaces the empty state: an empty day is still an empty day. */
  notice?: string;
}) {
  return (
    <m.div
      variants={riseIn}
      initial="hidden"
      animate="shown"
      className="flex flex-1 flex-col items-center justify-center gap-5 px-8 text-center"
    >
      <Illustration name="today-empty" width={200} height={200} />

      <div className="flex flex-col gap-1.5">
        <h2 className="m-0" style={{ fontSize: 22, fontWeight: 700, lineHeight: 1.2 }}>
          Nothing planned yet
        </h2>
        <p className="m-0" style={{ fontSize: 'var(--text-body)', color: 'var(--muted)' }}>
          {inboxCount > 0
            ? `${inboxCount} ${inboxCount === 1 ? 'task is' : 'tasks are'} waiting in your Inbox.`
            : 'Type a task below and it lands on your day.'}
        </p>
      </div>

      {notice ? (
        <p
          className="m-0 max-w-[260px]"
          style={{ fontSize: 'var(--text-small)', color: 'var(--muted)' }}
        >
          {notice}
        </p>
      ) : null}

      {inboxCount > 0 ? (
        <Link
          href="/plan"
          className="flex items-center justify-center px-6 no-underline"
          style={{
            minHeight: 44,
            borderRadius: 'var(--radius-pill)',
            background: 'var(--accent)',
            color: 'var(--on-accent)',
            fontSize: 'var(--text-block)',
            fontWeight: 600,
          }}
        >
          Plan my day
        </Link>
      ) : null}
    </m.div>
  );
}
