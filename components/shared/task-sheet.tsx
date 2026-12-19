'use client';

import { useEffect, useState } from 'react';
import { AnimatePresence, m } from 'motion/react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type LocalTask } from '@/lib/db/dexie';
import { completeTask, deleteTask, toInbox, writeTask } from '@/lib/db/mutations';
import { formatDuration, formatMinutes, toDayKey } from '@/lib/time';
import { sheet, transition } from '@/lib/motion/presets';
import { usePrefs } from '@/hooks/use-profile';

const LENGTHS = [30, 60, 90, 120] as const;

/**
 * The task sheet, from the canvas: project, title, Day, Start, Length, Notes,
 * then Complete and To Inbox.
 *
 * It slides on transform only — a sheet animated with `height` or `bottom`
 * relayouts the screen behind it on every frame.
 */
export function TaskSheet({
  taskId,
  onClose,
}: {
  taskId: string | null;
  onClose: () => void;
}) {
  const hour12 = usePrefs().hour12;
  const task = useLiveQuery(
    async () => (taskId ? await db.tasks.get(taskId) : undefined),
    [taskId],
  );
  const project = useLiveQuery(
    async () => (task?.project_id ? await db.projects.get(task.project_id) : undefined),
    [task?.project_id],
  );

  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (task) {
      setTitle(task.title);
      setNotes(task.notes ?? '');
    }
  }, [task?.id]);

  // Escape closes, like any dialog.
  useEffect(() => {
    if (!taskId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [taskId, onClose]);

  async function commitText(t: LocalTask) {
    const trimmed = title.trim();
    if (!trimmed) return; // the schema forbids an empty title; keep the old one
    if (trimmed === t.title && notes === (t.notes ?? '')) return;
    await writeTask(t, { title: trimmed, notes: notes.trim() || null });
  }

  return (
    <AnimatePresence>
      {taskId && task ? (
        <>
          <m.div
            key="scrim"
            className="fixed inset-0 z-40"
            style={{ background: 'rgba(0,0,0,.45)' }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: transition.base }}
            exit={{ opacity: 0, transition: transition.fast }}
            onClick={() => {
              void commitText(task).then(onClose);
            }}
          />
          <m.div
            key="sheet"
            role="dialog"
            aria-label={task.title}
            aria-modal="true"
            variants={sheet}
            initial="hidden"
            animate="shown"
            exit="exit"
            drag="y"
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.4 }}
            onDragEnd={(_, info) => {
              if (info.offset.y > 120) void commitText(task).then(onClose);
            }}
            className="fixed inset-x-0 bottom-0 z-50 flex flex-col gap-4 px-5 pt-3"
            style={{
              background: 'var(--bg)',
              borderTopLeftRadius: 24,
              borderTopRightRadius: 24,
              borderTop: '1px solid var(--border)',
              paddingBottom: 'max(20px, env(safe-area-inset-bottom))',
            }}
          >
            <span
              aria-hidden
              className="mx-auto"
              style={{ width: 40, height: 4, borderRadius: 2, background: 'var(--border)' }}
            />

            {project ? (
              <span style={{ fontSize: 'var(--text-meta)', color: 'var(--muted)', fontWeight: 600 }}>
                {project.name}
              </span>
            ) : null}

            <label className="sr-only" htmlFor="sheet-title">
              Title
            </label>
            <input
              id="sheet-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={() => void commitText(task)}
              className="w-full border-0 bg-transparent outline-none"
              style={{ fontSize: 22, fontWeight: 700, color: 'var(--ink)' }}
            />

            <Row label="Day">
              <Chip
                active={task.day !== null}
                onClick={() =>
                  void writeTask(task, {
                    day: task.day ? null : toDayKey(new Date()),
                    status: task.day ? 'inbox' : 'planned',
                    start_min: task.day ? null : task.start_min,
                  })
                }
              >
                {task.day ? dayLabel(task.day) : 'Inbox'}
              </Chip>
            </Row>

            {task.day ? (
              <Row label="Start">
                <input
                  type="time"
                  value={task.start_min === null ? '' : toTimeValue(task.start_min)}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (!v) return void writeTask(task, { start_min: null });
                    const [h, m2] = v.split(':').map(Number) as [number, number];
                    void writeTask(task, { start_min: h * 60 + m2 });
                  }}
                  className="px-3"
                  style={{
                    minHeight: 40,
                    borderRadius: 'var(--radius-control)',
                    border: '1px solid var(--border)',
                    background: 'var(--surface)',
                    color: 'var(--ink)',
                    fontSize: 'var(--text-block)',
                  }}
                />
                {task.start_min !== null ? (
                  <span style={{ fontSize: 'var(--text-small)', color: 'var(--muted)' }}>
                    ends {formatMinutes(task.start_min + task.length_min, hour12)}
                  </span>
                ) : null}
              </Row>
            ) : null}

            <Row label="Length">
              {LENGTHS.map((min) => (
                <Chip
                  key={min}
                  active={task.length_min === min}
                  onClick={() => void writeTask(task, { length_min: min })}
                >
                  {formatDuration(min)}
                </Chip>
              ))}
            </Row>

            <label className="sr-only" htmlFor="sheet-notes">
              Notes
            </label>
            <textarea
              id="sheet-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              onBlur={() => void commitText(task)}
              placeholder="Notes"
              rows={3}
              className="w-full resize-none px-4 py-3 outline-none"
              style={{
                borderRadius: 'var(--radius-card)',
                border: '1px solid var(--border)',
                background: 'var(--surface)',
                color: 'var(--ink)',
                fontSize: 'var(--text-block)',
              }}
            />

            <div className="flex gap-2.5 pb-1">
              <button
                type="button"
                onClick={() => {
                  void (task.status === 'done' ? Promise.resolve() : completeTask(task)).then(onClose);
                }}
                disabled={task.status === 'done'}
                className="flex-1 disabled:opacity-50"
                style={{
                  minHeight: 48,
                  borderRadius: 'var(--radius-pill)',
                  background: 'var(--accent)',
                  color: 'var(--on-accent)',
                  fontSize: 'var(--text-block)',
                  fontWeight: 600,
                }}
              >
                {task.status === 'done' ? 'Completed' : 'Complete'}
              </button>
              <button
                type="button"
                onClick={() => void toInbox(task).then(onClose)}
                className="flex-1"
                style={{
                  minHeight: 48,
                  borderRadius: 'var(--radius-pill)',
                  border: '1px solid var(--border)',
                  background: 'var(--surface)',
                  color: 'var(--ink)',
                  fontSize: 'var(--text-block)',
                  fontWeight: 600,
                }}
              >
                To Inbox
              </button>
            </div>

            <button
              type="button"
              onClick={() => void deleteTask(task).then(onClose)}
              className="self-center"
              style={{
                minHeight: 40,
                background: 'none',
                color: 'var(--muted)',
                fontSize: 'var(--text-meta)',
              }}
            >
              Delete task
            </button>
          </m.div>
        </>
      ) : null}
    </AnimatePresence>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <span
        className="shrink-0"
        style={{ width: 64, fontSize: 'var(--text-meta)', color: 'var(--muted)', fontWeight: 600 }}
      >
        {label}
      </span>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className="px-3.5"
      style={{
        minHeight: 40,
        borderRadius: 'var(--radius-pill)',
        border: `1px solid ${active ? 'var(--accent)' : 'var(--border)'}`,
        background: active ? 'var(--accent)' : 'var(--surface)',
        color: active ? 'var(--on-accent)' : 'var(--ink)',
        fontSize: 'var(--text-block)',
        fontWeight: 600,
      }}
    >
      {children}
    </button>
  );
}

const toTimeValue = (min: number) =>
  `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

function dayLabel(dayKey: string): string {
  if (dayKey === toDayKey(new Date())) return 'Today';
  const t = new Date();
  t.setDate(t.getDate() + 1);
  if (dayKey === toDayKey(t)) return 'Tomorrow';
  const [y, m, d] = dayKey.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}
