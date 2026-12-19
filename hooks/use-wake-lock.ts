'use client';

/**
 * Keep the screen on during Focus.
 *
 * It fails on plenty of browsers, and that is fine: the timer is derived from
 * a TIMESTAMP, not from a running counter, so a screen that sleeps loses
 * nothing. The fallback is to say so once and carry on, never to block.
 */

import { useEffect, useRef, useState } from 'react';

type Sentinel = { released: boolean; release: () => Promise<void> };

export function useWakeLock(active: boolean): { held: boolean; unsupported: boolean } {
  const sentinel = useRef<Sentinel | null>(null);
  const [held, setHeld] = useState(false);
  const [unsupported, setUnsupported] = useState(false);

  useEffect(() => {
    if (!active) return;

    const api = (navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<Sentinel> } })
      .wakeLock;
    if (!api) {
      setUnsupported(true);
      return;
    }

    let cancelled = false;

    const acquire = async () => {
      try {
        const lock = await api.request('screen');
        if (cancelled) {
          void lock.release();
          return;
        }
        sentinel.current = lock;
        setHeld(true);
      } catch {
        // Denied, or the tab is not visible. Neither is worth a message.
        setHeld(false);
      }
    };

    // The lock is dropped whenever the tab hides, so it has to be retaken.
    const onVisible = () => {
      if (document.visibilityState === 'visible') void acquire();
    };

    void acquire();
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      void sentinel.current?.release().catch(() => {});
      sentinel.current = null;
      setHeld(false);
    };
  }, [active]);

  return { held, unsupported };
}
