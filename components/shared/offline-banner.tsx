'use client';

import { AnimatePresence, m } from 'motion/react';
import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/lib/db/dexie';
import { banner } from '@/lib/motion/presets';

/**
 * "You're offline. Changes are saved on this phone and sync later."
 *
 * Driven by navigator.onLine plus the queue depth, never by a failed fetch.
 * A failed fetch tells you one request died; the queue tells you whether the
 * user actually has unsent work, which is the thing they care about.
 */
export function OfflineBanner() {
  const [online, setOnline] = useState(true);

  useEffect(() => {
    setOnline(navigator.onLine);
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);

  const queued = useLiveQuery(() => db.queue.count(), [], 0);
  const show = !online;

  return (
    <AnimatePresence initial={false}>
      {show ? (
        <m.div
          key="offline"
          role="status"
          variants={banner}
          initial="hidden"
          animate="shown"
          exit="exit"
          className="mx-5 mt-2 px-4 py-2.5"
          style={{
            background: 'var(--surface)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius-card)',
            fontSize: 'var(--text-meta)',
            color: 'var(--muted)',
          }}
        >
          You&rsquo;re offline. Changes are saved on this phone and sync later.
          {queued > 0 ? ` ${queued} waiting.` : ''}
        </m.div>
      ) : null}
    </AnimatePresence>
  );
}
