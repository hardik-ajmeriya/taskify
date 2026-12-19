'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { AnimatePresence, m } from 'motion/react';
import { Illustration } from '@/components/shared/illustration';
import { saveProfile } from '@/lib/actions/profile';
import { formatMinutes } from '@/lib/time';
import { riseIn } from '@/lib/motion/presets';

/**
 * The two post-login steps: calendar, then reminders.
 *
 * Both are skippable and say so. A new account that declines everything still
 * ends up with a working app, which is the whole reason the calendar scope is
 * a separate consent from sign-in.
 */
export function SetupSteps({
  initialPlanAtMin,
  initialShutdownAtMin,
  hour12,
}: {
  initialPlanAtMin: number;
  initialShutdownAtMin: number;
  hour12: boolean;
}) {
  const router = useRouter();
  const [step, setStep] = useState<1 | 2>(1);
  const [planAt, setPlanAt] = useState(initialPlanAtMin);
  const [shutdownAt, setShutdownAt] = useState(initialShutdownAtMin);
  const [pending, startTransition] = useTransition();

  function finish(patch: Record<string, unknown> = {}) {
    startTransition(async () => {
      await saveProfile({ ...patch, onboarded_at: new Date().toISOString() });
      router.push('/today');
      router.refresh();
    });
  }

  return (
    <main
      className="mx-auto flex min-h-dvh w-full max-w-[420px] flex-col px-6"
      style={{ paddingTop: 'max(44px, env(safe-area-inset-top))', paddingBottom: 24 }}
    >
      <div className="flex items-center justify-between">
        <span style={{ fontSize: 'var(--text-meta)', color: 'var(--muted)', fontWeight: 600 }}>
          Step {step} of 2
        </span>
        <button
          type="button"
          onClick={() => finish()}
          disabled={pending}
          style={{
            minHeight: 44,
            background: 'none',
            color: 'var(--muted)',
            fontSize: 'var(--text-block)',
            fontWeight: 600,
          }}
        >
          Skip
        </button>
      </div>

      <AnimatePresence mode="wait">
        {step === 1 ? (
          <m.section
            key="calendar"
            variants={riseIn}
            initial="hidden"
            animate="shown"
            exit="exit"
            className="flex flex-1 flex-col items-center justify-center gap-7 text-center"
          >
            <Illustration name="calendar" width={210} height={210} />
            <div className="flex flex-col gap-2.5">
              <h1 className="m-0" style={{ fontSize: 28, lineHeight: 1.2, fontWeight: 700 }}>
                See your meetings on your day
              </h1>
              <p className="m-0" style={{ fontSize: 'var(--text-body)', color: 'var(--muted)' }}>
                Taskify only reads your calendar. Meetings show as fixed blocks, so your free time
                is real.
              </p>
            </div>
          </m.section>
        ) : (
          <m.section
            key="reminders"
            variants={riseIn}
            initial="hidden"
            animate="shown"
            exit="exit"
            className="flex flex-1 flex-col items-center justify-center gap-7 text-center"
          >
            <Illustration name="reminders" width={210} height={210} />
            <div className="flex flex-col gap-2.5">
              <h1 className="m-0" style={{ fontSize: 28, lineHeight: 1.2, fontWeight: 700 }}>
                A small nudge to plan each morning
              </h1>
              <p className="m-0" style={{ fontSize: 'var(--text-body)', color: 'var(--muted)' }}>
                One reminder a day. No streaks, no nagging.
              </p>
            </div>

            <div className="flex w-full flex-col gap-3">
              <TimeRow label="Plan reminder" value={planAt} onChange={setPlanAt} hour12={hour12} />
              <TimeRow
                label="Shutdown reminder"
                value={shutdownAt}
                onChange={setShutdownAt}
                hour12={hour12}
              />
            </div>
          </m.section>
        )}
      </AnimatePresence>

      <div className="flex flex-col gap-3">
        {step === 1 ? (
          <>
            <button
              type="button"
              disabled
              title="Calendar connection arrives in a later release"
              className="disabled:opacity-50"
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
              Google Calendar · coming soon
            </button>
            <button
              type="button"
              onClick={() => setStep(2)}
              style={{
                minHeight: 52,
                borderRadius: 'var(--radius-pill)',
                background: 'var(--accent)',
                color: 'var(--on-accent)',
                fontSize: 'var(--text-block)',
                fontWeight: 600,
              }}
            >
              I&rsquo;ll do this later
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => finish({ plan_at_min: planAt, shutdown_at_min: shutdownAt })}
              disabled={pending}
              className="disabled:opacity-60"
              style={{
                minHeight: 52,
                borderRadius: 'var(--radius-pill)',
                background: 'var(--accent)',
                color: 'var(--on-accent)',
                fontSize: 'var(--text-block)',
                fontWeight: 600,
              }}
            >
              {pending ? 'Saving…' : 'Save these times'}
            </button>
            <p
              className="m-0 text-center"
              style={{ fontSize: 'var(--text-small)', color: 'var(--muted)' }}
            >
              The notifications themselves arrive in a later release. These are the times they
              will use, and you can change them in Settings.
            </p>
          </>
        )}
      </div>
    </main>
  );
}

function TimeRow({
  label,
  value,
  onChange,
  hour12,
}: {
  label: string;
  value: number;
  onChange: (min: number) => void;
  hour12: boolean;
}) {
  const id = label.replace(/\s+/g, '-').toLowerCase();
  return (
    <div
      className="flex items-center justify-between gap-3 px-4 py-3"
      style={{
        background: 'var(--surface)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--radius-card)',
      }}
    >
      <label htmlFor={id} style={{ fontSize: 'var(--text-block)' }}>
        {label}
      </label>
      <input
        id={id}
        type="time"
        value={`${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`}
        onChange={(e) => {
          const v = e.target.value;
          if (!v) return;
          const [h, m] = v.split(':').map(Number) as [number, number];
          onChange(h * 60 + m);
        }}
        aria-label={`${label}, currently ${formatMinutes(value, hour12)}`}
        className="px-3"
        style={{
          minHeight: 40,
          borderRadius: 'var(--radius-control)',
          border: '1px solid var(--border)',
          background: 'var(--bg)',
          color: 'var(--ink)',
          fontSize: 'var(--text-block)',
        }}
      />
    </div>
  );
}
