'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AnimatePresence, m } from 'motion/react';
import { transition } from '@/lib/motion/presets';

/**
 * Toasts. One line, bottom of the screen, gone in a few seconds.
 *
 * Deliberately not a dialog: nothing here needs a decision, so nothing should
 * take focus or block the app. A confirmation that interrupts you is worse
 * than no confirmation at all.
 */

export type ToastTone = 'ok' | 'error';
type Toast = { id: number; message: string; tone: ToastTone };

const DURATION = { ok: 2400, error: 5000 } as const;
/** Older toasts drop off rather than stacking down the screen. */
const MAX = 3;

const ToastContext = createContext<(message: string, tone?: ToastTone) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    setToasts((list) => list.filter((t) => t.id !== id));
    const timer = timers.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timers.current.delete(id);
    }
  }, []);

  const show = useCallback(
    (message: string, tone: ToastTone = 'ok') => {
      const id = nextId.current++;
      setToasts((list) => [...list, { id, message, tone }].slice(-MAX));
      timers.current.set(
        id,
        setTimeout(() => dismiss(id), DURATION[tone]),
      );
    },
    [dismiss],
  );

  // A pending timeout after unmount would set state on a dead tree.
  useEffect(() => {
    const map = timers.current;
    return () => {
      for (const timer of map.values()) clearTimeout(timer);
      map.clear();
    };
  }, []);

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div
        // The live region is always mounted, not created with the first toast:
        // a region added at the same moment as its content is often not
        // announced at all.
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed inset-x-0 z-[60] flex flex-col items-center gap-2 px-5"
        style={{ bottom: 'calc(84px + env(safe-area-inset-bottom))' }}
      >
        <AnimatePresence initial={false}>
          {toasts.map((toast) => (
            <m.div
              key={toast.id}
              role={toast.tone === 'error' ? 'alert' : 'status'}
              /* transform and opacity only — a toast that animates height
                 reflows whatever is under it on every frame. */
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1, transition: transition.base }}
              exit={{ opacity: 0, y: 8, scale: 0.98, transition: transition.fast }}
              onClick={() => dismiss(toast.id)}
              className="pointer-events-auto w-full max-w-[420px] px-4 py-3"
              style={{
                background: toast.tone === 'error' ? 'var(--accent-tint)' : 'var(--surface)',
                color: toast.tone === 'error' ? 'var(--on-tint)' : 'var(--ink)',
                border: `1px solid ${toast.tone === 'error' ? 'var(--accent-tint)' : 'var(--border)'}`,
                borderRadius: 'var(--radius-card)',
                fontSize: 'var(--text-meta)',
                boxShadow: '0 8px 24px rgba(0,0,0,.18)',
              }}
            >
              {toast.message}
            </m.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
