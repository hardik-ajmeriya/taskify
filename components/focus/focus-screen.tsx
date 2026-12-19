'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { m } from 'motion/react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, enqueue, type LocalFocusSession } from '@/lib/db/dexie';
import { completeTask } from '@/lib/db/mutations';
import { subscribeToClock } from '@/hooks/use-now';
import { useWakeLock } from '@/hooks/use-wake-lock';
import { usePrefs } from '@/hooks/use-profile';
import { useToast } from '@/components/shared/toast';
import { formatDuration, formatMinutes, minutesFromMidnight } from '@/lib/time';
import { NOW_CARD_LAYOUT_ID } from '@/lib/motion/presets';

const RADIUS = 104;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/**
 * Focus mode.
 *
 * THE TIMER NEVER TOUCHES REACT STATE. The session's start timestamp lives in
 * Dexie; the clock ticks once a second and the handler writes straight to two
 * DOM refs — the digits and the ring's stroke-dashoffset. A running timer
 * therefore costs zero renders, which is what leaves the frame budget free
 * for the shared-layout morph arriving at the same moment.
 *
 * Because the remaining time is DERIVED from a timestamp rather than counted
 * down, a locked screen, a backgrounded tab or a reload all resume exactly
 * where they should. That is also why the wake lock failing is harmless.
 */
export function FocusScreen({ taskId }: { taskId: string }) {
  const router = useRouter();
  const toast = useToast();
  const prefs = usePrefs();

  const timeRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<SVGCircleElement>(null);
  const [paused, setPaused] = useState(false);

  const task = useLiveQuery(async () => db.tasks.get(taskId), [taskId]);
  const steps = useLiveQuery(
    async () =>
      (await db.sub_steps.filter((s) => s.task_id === taskId && !s.deleted).toArray()).sort(
        (a, b) => a.position - b.position,
      ),
    [taskId],
    [],
  );
  /**
   * `undefined` means NOT LOADED YET. `null` means LOADED, AND THERE IS NONE.
   *
   * Collapsing those two into a bare `undefined` is what stopped the timer:
   * the effect below bails while the query is in flight, so a task that had
   * never been focused looked permanently "still loading" and no session was
   * ever written — leaving a frozen 30:00 and no way to start it.
   */
  const session = useLiveQuery(
    async (): Promise<LocalFocusSession | null> => {
      const rows = await db.focus_sessions.where('task_id').equals(taskId).toArray();
      return rows.sort((a, b) => b.started_at.localeCompare(a.started_at))[0] ?? null;
    },
    [taskId],
  );

  const { unsupported } = useWakeLock(!paused);
  const [sawUnsupported, setSawUnsupported] = useState(false);

  useEffect(() => {
    if (unsupported && !sawUnsupported) {
      setSawUnsupported(true);
      toast('Keep your screen on — this browser cannot do it for you.');
    }
  }, [unsupported, sawUnsupported, toast]);

  // Start a session on entry if there is not an open one. Append-only: a
  // second visit makes a second row, and the weekly review sums them.
  useEffect(() => {
    if (!task || session === undefined) return;
    if (session && !session.ended_at) return;

    const nowIso = new Date().toISOString();
    const row: LocalFocusSession = {
      id: crypto.randomUUID(),
      task_id: taskId,
      started_at: nowIso,
      ended_at: null,
      paused_ms: 0,
      source: 'focus_mode',
      updated_at: nowIso,
      dirty: true,
    };
    void db.transaction('rw', db.focus_sessions, db.queue, async () => {
      await db.focus_sessions.put(row);
      await enqueue({
        mutation_id: crypto.randomUUID(),
        entity: 'focus_session',
        op: 'upsert',
        entity_id: row.id,
        rev: 1,
        at: nowIso,
        data: row,
      });
    });
  }, [task, session, taskId]);

  // The tick. No setState anywhere in here, on purpose.
  const pausedAtRef = useRef<number | null>(null);
  useEffect(() => {
    if (!task || !session) return;
    const startedAt = Date.parse(session.started_at);
    const totalMs = task.length_min * 60_000;

    return subscribeToClock('second', (nowMs) => {
      const frozenAt = pausedAtRef.current;
      const elapsed = (frozenAt ?? nowMs) - startedAt - session.paused_ms;
      const remaining = Math.max(0, totalMs - elapsed);

      if (timeRef.current) timeRef.current.textContent = clock(remaining);
      if (ringRef.current) {
        const progress = totalMs === 0 ? 1 : Math.min(1, elapsed / totalMs);
        ringRef.current.style.strokeDashoffset = String(CIRCUMFERENCE * (1 - progress));
      }
    });
  }, [task, session]);

  async function togglePause() {
    if (!session) return;
    if (!paused) {
      pausedAtRef.current = Date.now();
      setPaused(true);
      return;
    }
    // Resuming: the time spent paused is added to the session so it never
    // counts as work. detectOverrun subtracts it for the same reason.
    const pausedFor = Date.now() - (pausedAtRef.current ?? Date.now());
    pausedAtRef.current = null;
    setPaused(false);
    const next = {
      ...session,
      paused_ms: session.paused_ms + pausedFor,
      updated_at: new Date().toISOString(),
      dirty: true,
    };
    await db.focus_sessions.put(next);
  }

  async function finish() {
    if (!task) return;
    const nowIso = new Date().toISOString();
    if (session && !session.ended_at) {
      const ended = { ...session, ended_at: nowIso, updated_at: nowIso, dirty: true };
      await db.transaction('rw', db.focus_sessions, db.queue, async () => {
        await db.focus_sessions.put(ended);
        await enqueue({
          mutation_id: crypto.randomUUID(),
          entity: 'focus_session',
          op: 'upsert',
          entity_id: ended.id,
          rev: 1,
          at: nowIso,
          data: ended,
        });
      });
    }
    await completeTask(task);
    toast(`${task.title}, done.`);
    router.push('/today');
  }

  if (!task) return null;

  // Option C: the session is not the schedule.
  //
  // The NOW card counts the task's PLANNED slot; this screen counts THIS
  // SITTING, which begins when you open it. Open a 30-minute task ten minutes
  // late and you still get thirty minutes — that is the point of the screen.
  //
  // So the end time shown here has to come from the session, not from
  // start_min, or the screen contradicts its own countdown. The task itself is
  // left alone: moving it silently would break constraint 8, and the drift is
  // picked up by detectOverrun, which offers the move for the user to tap.
  const endsAt =
    session && !paused
      ? formatMinutes(
          minutesFromMidnight(
            new Date(Date.parse(session.started_at) + session.paused_ms + task.length_min * 60_000),
          ),
          prefs.hour12,
        )
      : null;

  return (
    <div
      className="flex min-h-dvh flex-col items-center justify-between px-6"
      style={{ paddingTop: 'max(44px, env(safe-area-inset-top))', paddingBottom: 28 }}
    >
      <span style={{ fontSize: 'var(--text-small)', color: 'var(--muted)' }}>
        Focus · screen stays on
      </span>

      <m.div
        layoutId={NOW_CARD_LAYOUT_ID}
        className="flex flex-col items-center gap-7 text-center"
      >
        <div className="flex flex-col gap-1.5">
          <span
            style={{
              fontSize: 'var(--text-small)',
              color: 'var(--muted)',
              letterSpacing: '.08em',
              textTransform: 'uppercase',
              fontWeight: 600,
            }}
          >
            {task.day ? 'Today' : 'Inbox'}
          </span>
          <h1 className="m-0" style={{ fontSize: 26, lineHeight: 1.2, fontWeight: 700 }}>
            {task.title}
          </h1>
        </div>

        <div className="relative" style={{ width: 232, height: 232 }}>
          <svg width="232" height="232" viewBox="0 0 232 232" aria-hidden>
            <circle cx="116" cy="116" r={RADIUS} fill="none" stroke="var(--border)" strokeWidth="6" />
            <circle
              ref={ringRef}
              cx="116"
              cy="116"
              r={RADIUS}
              fill="none"
              stroke="var(--accent)"
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray={CIRCUMFERENCE}
              strokeDashoffset={CIRCUMFERENCE}
              transform="rotate(-90 116 116)"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1">
            <div
              ref={timeRef}
              role="timer"
              aria-live="off"
              style={{
                fontSize: 38,
                fontWeight: 700,
                fontVariantNumeric: 'tabular-nums',
                letterSpacing: '-0.02em',
              }}
            >
              {clock(task.length_min * 60_000)}
            </div>
            <span style={{ fontSize: 'var(--text-small)', color: 'var(--muted)' }}>
              left of {formatDuration(task.length_min)}
              {paused ? ' · paused' : endsAt ? ` · ends ${endsAt}` : ''}
            </span>
          </div>
        </div>
      </m.div>

      {steps.length > 0 ? (
        <section className="w-full max-w-[360px]">
          <h2
            className="m-0 mb-2"
            style={{
              fontSize: 'var(--text-small)',
              color: 'var(--muted)',
              letterSpacing: '.08em',
              textTransform: 'uppercase',
              fontWeight: 600,
            }}
          >
            Steps
          </h2>
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {steps.map((step) => (
              <li key={step.id}>
                <button
                  type="button"
                  onClick={() =>
                    void db.sub_steps.put({
                      ...step,
                      done: !step.done,
                      updated_at: new Date().toISOString(),
                      dirty: true,
                    })
                  }
                  className="flex w-full items-center gap-2.5 text-left"
                  style={{
                    minHeight: 40,
                    fontSize: 'var(--text-block)',
                    color: step.done ? 'var(--muted)' : 'var(--ink)',
                    textDecoration: step.done ? 'line-through' : 'none',
                  }}
                >
                  <span
                    aria-hidden
                    style={{
                      width: 18,
                      height: 18,
                      flex: 'none',
                      borderRadius: 9,
                      border: `1.5px solid ${step.done ? 'var(--accent)' : 'var(--border)'}`,
                      background: step.done ? 'var(--accent)' : 'transparent',
                    }}
                  />
                  {step.title}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <span />
      )}

      <div className="flex w-full max-w-[360px] gap-2.5">
        <button
          type="button"
          onClick={() => void togglePause()}
          className="flex-1"
          style={{
            minHeight: 52,
            borderRadius: 'var(--radius-pill)',
            border: '1px solid var(--border)',
            background: 'var(--surface)',
            color: 'var(--ink)',
            fontSize: 'var(--text-block)',
            fontWeight: 600,
          }}
        >
          {paused ? 'Resume' : 'Pause'}
        </button>
        <button
          type="button"
          onClick={() => void finish()}
          className="flex-1"
          style={{
            minHeight: 52,
            borderRadius: 'var(--radius-pill)',
            background: 'var(--accent)',
            color: 'var(--on-accent)',
            fontSize: 'var(--text-block)',
            fontWeight: 600,
          }}
        >
          Mark done
        </button>
      </div>
    </div>
  );
}

/** 1:19:42, or 19:42 under an hour. */
function clock(ms: number): string {
  const total = Math.ceil(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}
