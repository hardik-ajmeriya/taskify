'use client';

import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/lib/db/dexie';
import { Illustration } from '@/components/shared/illustration';
import { TaskSheet } from '@/components/shared/task-sheet';
import { formatDuration, toDayKey } from '@/lib/time';

/**
 * Done. The last 30 days of completed tasks, newest first.
 *
 * Grouped by the day the task was FOR, not the instant it was ticked: a task
 * planned for Thursday and finished at 1am on Friday still belongs to Thursday
 * in the user's head.
 */
export function DoneScreen() {
  const [openId, setOpenId] = useState<string | null>(null);

  const tasks = useLiveQuery(
    () =>
      db.tasks
        .filter((t) => t.status === 'done' && !t.deleted)
        .toArray()
        .then((rows) =>
          rows.sort((a, b) => (b.day ?? '').localeCompare(a.day ?? '') || (b.start_min ?? 0) - (a.start_min ?? 0)),
        ),
    [],
  );

  const loading = tasks === undefined;
  const list = tasks ?? [];

  const groups = new Map<string, typeof list>();
  for (const task of list) {
    const key = task.day ?? 'No day';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(task);
  }

  const totalMin = list.reduce((s, t) => s + t.length_min, 0);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex flex-col gap-0.5 px-5 pt-11">
        <span style={{ fontSize: 'var(--text-meta)', color: 'var(--muted)', fontWeight: 500 }}>
          {loading
            ? '\u00a0'
            : list.length === 0
              ? 'Nothing finished yet'
              : `${list.length} finished · ${formatDuration(totalMin)}`}
        </span>
        <h1
          className="m-0"
          style={{
            fontSize: 'var(--text-title)',
            lineHeight: 1.1,
            letterSpacing: '-0.01em',
            fontWeight: 700,
          }}
        >
          Done
        </h1>
      </header>

      {loading ? null : list.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-5 px-8 text-center">
          <Illustration name="shutdown" width={180} height={180} />
          <div className="flex flex-col gap-1.5">
            <h2 className="m-0" style={{ fontSize: 22, fontWeight: 700, lineHeight: 1.2 }}>
              Nothing finished yet
            </h2>
            <p className="m-0" style={{ fontSize: 'var(--text-body)', color: 'var(--muted)' }}>
              Tasks you complete collect here, so a quiet week still shows its work.
            </p>
          </div>
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-4 pt-4">
          {[...groups.entries()].map(([day, rows]) => (
            <section key={day} className="mb-5">
              <h2
                className="m-0 mb-2"
                style={{ fontSize: 'var(--text-meta)', color: 'var(--muted)', fontWeight: 600 }}
              >
                {dayHeading(day)} · {formatDuration(rows.reduce((s, t) => s + t.length_min, 0))}
              </h2>
              <ul className="m-0 flex list-none flex-col gap-1 p-0">
                {rows.map((task) => (
                  <li key={task.id}>
                    <button
                      type="button"
                      onClick={() => setOpenId(task.id)}
                      className="flex w-full items-center justify-between gap-3 text-left"
                      style={{ minHeight: 40, fontSize: 'var(--text-block)' }}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Tick />
                        <span className="truncate" style={{ color: 'var(--muted)' }}>
                          {task.title}
                        </span>
                      </span>
                      <span style={{ color: 'var(--muted)', fontSize: 'var(--text-small)' }}>
                        {formatDuration(task.length_min)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      <TaskSheet taskId={openId} onClose={() => setOpenId(null)} />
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

function dayHeading(dayKey: string): string {
  if (dayKey === 'No day') return 'No day';
  if (dayKey === toDayKey(new Date())) return 'Today';
  const y = new Date();
  y.setDate(y.getDate() - 1);
  if (dayKey === toDayKey(y)) return 'Yesterday';
  const [yy, m, d] = dayKey.split('-').map(Number) as [number, number, number];
  return new Date(yy, m - 1, d).toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}
