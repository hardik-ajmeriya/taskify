'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { m } from 'motion/react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, enqueue, type LocalTask } from '@/lib/db/dexie';
import { usePrefs } from '@/hooks/use-profile';
import { useToast } from '@/components/shared/toast';
import { Illustration } from '@/components/shared/illustration';
import { addDays, formatDuration, toDayKey } from '@/lib/time';
import { dayClosed, riseIn } from '@/lib/motion/presets';

type Choice = 'tomorrow' | 'inbox' | 'delete';
const CHOICES: Array<{ value: Choice; label: string }> = [
  { value: 'tomorrow', label: 'Tomorrow' },
  { value: 'inbox', label: 'Inbox' },
  { value: 'delete', label: 'Delete' },
];

/**
 * Close the day.
 *
 * Every unfinished task gets an answer before the day can close — that is the
 * whole point of the ritual. The default is Tomorrow because it is the honest
 * common case; Inbox is for "this had no business being today" and Delete for
 * "this stopped mattering".
 *
 * As with planning, nothing is written until the button. A half-closed day is
 * not a state anyone asked for.
 */
export function ShutdownScreen() {
  const toast = useToast();
  const prefs = usePrefs();
  const day = toDayKey(new Date());
  const tomorrow = addDays(day, 1);

  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const [closing, setClosing] = useState(false);
  const [closed, setClosed] = useState(false);

  const tasks = useLiveQuery(
    () => db.tasks.filter((t) => t.day === day && !t.deleted).toArray(),
    [day],
  );
  const plan = useLiveQuery(() => db.day_plans.where('day').equals(day).first(), [day]);
  const tomorrowCount = useLiveQuery(
    () => db.tasks.filter((t) => t.day === tomorrow && !t.deleted).count(),
    [tomorrow],
    0,
  );

  const loading = tasks === undefined;
  const list = tasks ?? [];
  const done = useMemo(() => list.filter((t) => t.status === 'done'), [list]);
  const notDone = useMemo(
    () => list.filter((t) => t.status !== 'done').sort((a, b) => (a.start_min ?? 0) - (b.start_min ?? 0)),
    [list],
  );
  const doneMin = done.reduce((s, t) => s + t.length_min, 0);

  const alreadyClosed = plan?.state === 'closed';

  async function close() {
    setClosing(true);
    const nowIso = new Date().toISOString();

    try {
      await db.transaction('rw', db.tasks, db.day_plans, db.queue, async () => {
        for (const task of notDone) {
          const choice = choices[task.id] ?? 'tomorrow';
          const next: LocalTask =
            choice === 'delete'
              ? { ...task, deleted: true, updated_at: nowIso, dirty: true }
              : choice === 'inbox'
                ? {
                    ...task,
                    day: null,
                    start_min: null,
                    status: 'inbox',
                    updated_at: nowIso,
                    dirty: true,
                  }
                : {
                    ...task,
                    day: tomorrow,
                    // The time does not carry over: tomorrow's shape is not
                    // today's, and planning places it properly.
                    start_min: null,
                    status: 'planned',
                    updated_at: nowIso,
                    dirty: true,
                  };

          await db.tasks.put(next);
          await enqueue({
            mutation_id: crypto.randomUUID(),
            entity: 'task',
            op: choice === 'delete' ? 'delete' : 'upsert',
            entity_id: task.id,
            rev: task.rev,
            at: nowIso,
            data: next,
          });
        }

        const row = {
          id: plan?.id ?? crypto.randomUUID(),
          day,
          state: 'closed' as const,
          planned_min: plan?.planned_min ?? list.reduce((s, t) => s + t.length_min, 0),
          done_min: doneMin,
          moved_count:
            (plan?.moved_count ?? 0) +
            notDone.filter((t) => (choices[t.id] ?? 'tomorrow') === 'tomorrow').length,
          closed_at: nowIso,
          updated_at: nowIso,
          rev: plan?.rev ?? 1,
          dirty: true,
        };
        await db.day_plans.put(row);
        await enqueue({
          mutation_id: crypto.randomUUID(),
          entity: 'day_plan',
          op: 'upsert',
          entity_id: row.id,
          rev: row.rev,
          at: nowIso,
          data: row,
        });
      });

      setClosed(true);
    } catch (err) {
      setClosing(false);
      toast(err instanceof Error ? err.message : 'Could not close the day', 'error');
    }
  }

  if (loading) return null;

  if (closed || alreadyClosed) {
    return (
      <m.div
        variants={riseIn}
        initial="hidden"
        animate="shown"
        className="flex flex-1 flex-col items-center justify-center gap-6 px-8 text-center"
      >
        {/* clip-path, then the text. Sequenced, never simultaneous, and no
            filter anywhere near it. */}
        <m.div variants={dayClosed} initial="hidden" animate="shown">
          <Illustration name="shutdown" width={190} height={190} />
        </m.div>

        <div className="flex flex-col gap-2">
          <h1 className="m-0" style={{ fontSize: 30, lineHeight: 1.15, fontWeight: 700 }}>
            Day closed
          </h1>
          <p className="m-0" style={{ fontSize: 'var(--text-body)', color: 'var(--muted)' }}>
            {done.length} {done.length === 1 ? 'task' : 'tasks'} done in {formatDuration(doneMin)}.
            {tomorrowCount > 0
              ? ` Tomorrow already has ${tomorrowCount} ${tomorrowCount === 1 ? 'task' : 'tasks'} waiting.`
              : ' Tomorrow is clear.'}
          </p>
        </div>

        <Link
          href="/week"
          className="flex items-center justify-center px-6 no-underline"
          style={{
            minHeight: 48,
            borderRadius: 'var(--radius-pill)',
            background: 'var(--accent)',
            color: 'var(--on-accent)',
            fontSize: 'var(--text-block)',
            fontWeight: 600,
          }}
        >
          See tomorrow
        </Link>
      </m.div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-5 px-5 pt-11">
      <div className="flex flex-col gap-1">
        <span style={{ fontSize: 'var(--text-meta)', color: 'var(--muted)', fontWeight: 500 }}>
          {new Date().toLocaleDateString('en-GB', { weekday: 'long' })},{' '}
          {new Date().toLocaleTimeString('en-GB', {
            hour: 'numeric',
            minute: '2-digit',
            hour12: prefs.hour12,
          })}
        </span>
        <h1
          className="m-0"
          style={{ fontSize: 'var(--text-title)', lineHeight: 1.1, letterSpacing: '-0.01em', fontWeight: 700 }}
        >
          Close the day
        </h1>
        <p className="m-0" style={{ fontSize: 'var(--text-body)', color: 'var(--muted)' }}>
          {done.length === 0
            ? 'Nothing finished today. That happens.'
            : `You finished ${done.length} ${done.length === 1 ? 'task' : 'tasks'} in ${formatDuration(doneMin)}.`}
        </p>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {done.length > 0 ? (
          <section className="mb-6">
            <h2
              className="m-0 mb-2"
              style={{ fontSize: 'var(--text-meta)', color: 'var(--muted)', fontWeight: 600 }}
            >
              Done
            </h2>
            <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
              {done.map((task) => (
                <li
                  key={task.id}
                  className="flex items-center gap-2.5"
                  style={{ fontSize: 'var(--text-block)', color: 'var(--muted)' }}
                >
                  <Tick />
                  <span className="truncate">{task.title}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {notDone.length > 0 ? (
          <section className="mb-4">
            <h2
              className="m-0 mb-2"
              style={{ fontSize: 'var(--text-meta)', color: 'var(--muted)', fontWeight: 600 }}
            >
              Not done
            </h2>
            <ul className="m-0 flex list-none flex-col gap-3 p-0">
              {notDone.map((task) => {
                const choice = choices[task.id] ?? 'tomorrow';
                return (
                  <li
                    key={task.id}
                    className="flex flex-col gap-2 px-4 py-3"
                    style={{
                      background: 'var(--surface)',
                      border: '1px solid var(--border)',
                      borderRadius: 'var(--radius-card)',
                    }}
                  >
                    <div className="flex items-baseline justify-between gap-3">
                      <span
                        className="truncate"
                        style={{ fontSize: 'var(--text-block)', fontWeight: 600 }}
                      >
                        {task.title}
                      </span>
                      <span style={{ fontSize: 'var(--text-small)', color: 'var(--muted)' }}>
                        {formatDuration(task.length_min)}
                      </span>
                    </div>
                    <div
                      role="radiogroup"
                      aria-label={`What happens to ${task.title}`}
                      className="flex gap-2"
                    >
                      {CHOICES.map(({ value, label }) => {
                        const active = choice === value;
                        return (
                          <button
                            key={value}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            onClick={() => setChoices((c) => ({ ...c, [task.id]: value }))}
                            className="flex-1 px-3"
                            style={{
                              minHeight: 40,
                              borderRadius: 'var(--radius-pill)',
                              border: `1px solid ${active ? 'var(--accent)' : 'var(--border)'}`,
                              background: active ? 'var(--accent)' : 'var(--bg)',
                              color: active ? 'var(--on-accent)' : 'var(--ink)',
                              fontSize: 'var(--text-meta)',
                              fontWeight: 600,
                            }}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}

        {done.length === 0 && notDone.length === 0 ? (
          <p className="m-0 py-6 text-center" style={{ fontSize: 'var(--text-body)', color: 'var(--muted)' }}>
            Nothing was planned for today.
          </p>
        ) : null}
      </div>

      <button
        type="button"
        onClick={() => void close()}
        disabled={closing}
        className="mb-5 disabled:opacity-60"
        style={{
          minHeight: 52,
          borderRadius: 'var(--radius-pill)',
          background: 'var(--accent)',
          color: 'var(--on-accent)',
          fontSize: 'var(--text-block)',
          fontWeight: 600,
        }}
      >
        {closing ? 'Closing…' : 'Close the day'}
      </button>
    </div>
  );
}

function Tick() {
  return (
    <svg
      aria-hidden
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="var(--accent)"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ flex: 'none' }}
    >
      <path d="M5 13l4 4L19 7" />
    </svg>
  );
}
