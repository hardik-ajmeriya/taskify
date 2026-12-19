'use client';

import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, enqueue, orderKeyBetween } from '@/lib/db/dexie';
import { useToast } from '@/components/shared/toast';
import { parseQuickAdd } from '@/lib/parse/quick-add';
import { formatDuration, formatMinutes } from '@/lib/time';

/**
 * "Add a task: Design review 3pm 45m"
 *
 * The parser runs on every keystroke — it is pure, cheap and never throws — and
 * the chip underneath shows what it decided. That chip is the whole contract
 * with the user: the parser is allowed to resolve a bare time to tomorrow
 * precisely because the result is visible before they commit.
 */
export function QuickAdd({
  hour12 = true,
  defaultLengthMin = 30,
  inputRef,
}: {
  hour12?: boolean;
  defaultLengthMin?: number;
  /** So pull-to-add can put the caret here without duplicating the field. */
  inputRef?: React.RefObject<HTMLInputElement | null>;
}) {
  const [text, setText] = useState('');
  // A write that lands on another day, or in the Inbox, leaves no trace on
  // Today. Without a line saying where it went, the button looks broken.
  const toast = useToast();
  const projects = useLiveQuery(
    () => db.projects.filter((p) => !p.archived && !p.deleted).toArray(),
    [],
    [],
  );

  const parsed = useMemo(
    () =>
      text.trim()
        ? parseQuickAdd(text, new Date(), {
            defaultLengthMin,
            projects: projects.map((p) => ({ id: p.id, name: p.name })),
          })
        : null,
    [text, projects, defaultLengthMin],
  );

  async function submit() {
    if (!parsed || !text.trim()) return;
    const id = crypto.randomUUID();
    const nowIso = new Date().toISOString();

    const last = await db.tasks.orderBy('order_key').last();
    const row = {
      id,
      project_id: parsed.projectId,
      title: parsed.title,
      notes: null,
      day: parsed.day,
      start_min: parsed.startMin,
      length_min: parsed.lengthMin,
      status: parsed.status,
      order_key: orderKeyBetween(last?.order_key ?? null, null),
      done_at: null,
      updated_at: nowIso,
      rev: 1,
      deleted: false,
      dirty: true,
    };

    try {
      // The row and its queue entry in ONE transaction. A crash between them
      // is how an offline app loses a write.
      await db.transaction('rw', db.tasks, db.queue, async () => {
        await db.tasks.put(row);
        await enqueue({
          mutation_id: crypto.randomUUID(),
          entity: 'task',
          op: 'upsert',
          entity_id: id,
          rev: 1,
          at: nowIso,
          data: row,
        });
      });
    } catch (err) {
      // Never swallow this. A failed local write is the worst possible silent
      // failure in an offline-first app: the user believes it is saved.
      toast(err instanceof Error ? err.message : 'Could not save that task', 'error');
      return;
    }

    toast(
      parsed.day === null
        ? `"${parsed.title}" added to your Inbox`
        : `"${parsed.title}" added to ${dayLabel(parsed.day)}${
            parsed.startMin !== null ? ` at ${formatMinutes(parsed.startMin, hour12)}` : ''
          }`,
    );
    setText('');
  }

  return (
    <div className="mx-4 mb-2 mt-auto">
      {parsed ? (
        <p
          className="mb-2 px-1"
          style={{ fontSize: 'var(--text-small)', color: 'var(--muted)' }}
        >
          {parsed.day === null ? (
            <>Lands in your Inbox · {formatDuration(parsed.lengthMin)}</>
          ) : (
            <>
              {dayLabel(parsed.day)}
              {parsed.startMin !== null ? ` ${formatMinutes(parsed.startMin, hour12)}` : ''} ·{' '}
              {formatDuration(parsed.lengthMin)}
              {parsed.lengthWasExplicit ? '' : ' (default)'}
              {parsed.projectTag && !parsed.projectId ? ` · new tag #${parsed.projectTag}` : ''}
            </>
          )}
        </p>
      ) : null}

      <div
        className="flex items-center gap-2.5 pl-4 pr-2"
        style={{
          minHeight: 52,
          background: 'var(--surface)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--radius-card)',
        }}
      >
        <label htmlFor="quick-add" className="sr-only">
          Add a task
        </label>
        <input
          id="quick-add"
          ref={inputRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void submit();
          }}
          placeholder="Add a task: Design review 3pm 45m"
          className="min-w-0 flex-1 border-0 bg-transparent outline-none"
          style={{ fontSize: 'var(--text-block)', color: 'var(--ink)' }}
        />
        <button
          type="button"
          aria-label="Add task"
          onClick={() => void submit()}
          disabled={!text.trim()}
          className="flex items-center justify-center disabled:opacity-40"
          style={{
            width: 40,
            height: 40,
            minHeight: 40,
            borderRadius: 'var(--radius-control)',
            background: 'var(--accent)',
            color: 'var(--on-accent)',
          }}
        >
          <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M12 5v14M5 12h14" />
          </svg>
        </button>
      </div>
    </div>
  );
}

function dayLabel(dayKey: string): string {
  const today = new Date();
  const y = today.getFullYear();
  const m = String(today.getMonth() + 1).padStart(2, '0');
  const d = String(today.getDate()).padStart(2, '0');
  if (dayKey === `${y}-${m}-${d}`) return 'Today';

  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const ty = tomorrow.getFullYear();
  const tm = String(tomorrow.getMonth() + 1).padStart(2, '0');
  const td = String(tomorrow.getDate()).padStart(2, '0');
  if (dayKey === `${ty}-${tm}-${td}`) return 'Tomorrow';

  const [yy, mm, dd] = dayKey.split('-').map(Number) as [number, number, number];
  return new Date(yy, mm - 1, dd).toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}
