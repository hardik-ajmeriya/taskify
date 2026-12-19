'use client';

import { useState } from 'react';
import { AnimatePresence } from 'motion/react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type LocalTask } from '@/lib/db/dexie';
import { deleteTask, toDay } from '@/lib/db/mutations';
import { TaskSheet } from '@/components/shared/task-sheet';
import { Illustration } from '@/components/shared/illustration';
import { InboxRow } from '@/components/inbox/inbox-row';
import { formatDuration } from '@/lib/time';
import { AvatarLink } from '@/components/shared/avatar-link';

/**
 * The Inbox. Tasks typed without a time land here, ready for tomorrow's plan.
 *
 * Reads Dexie only. Every action writes Dexie and the queue in one
 * transaction, exactly as quick-add does — there is no other write path.
 */
export function InboxScreen() {
  const tasks = useLiveQuery(
    () =>
      db.tasks
        .filter((t) => t.day === null && !t.deleted)
        .toArray()
        .then((rows) => rows.sort((a, b) => a.order_key - b.order_key)),
    [],
  );

  const loading = tasks === undefined;
  const list = tasks ?? [];
  const totalMin = list.reduce((sum, t) => sum + t.length_min, 0);

  const [openId, setOpenId] = useState<string | null>(null);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex items-end justify-between px-5 pt-11">
        <div className="flex flex-col gap-0.5">
          <span style={{ fontSize: 'var(--text-meta)', color: 'var(--muted)', fontWeight: 500 }}>
            {loading
              ? '\u00a0'
              : list.length === 0
                ? '0 tasks'
                : `${list.length} ${list.length === 1 ? 'task' : 'tasks'}, ${formatDuration(totalMin)} in total`}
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
            Inbox
          </h1>
        </div>
        <AvatarLink />
      </header>

      {loading ? null : list.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-5 px-8 text-center">
          <Illustration name="inbox-empty" width={220} height={147} />
          <div className="flex flex-col gap-1.5">
            <h2 className="m-0" style={{ fontSize: 22, fontWeight: 700, lineHeight: 1.2 }}>
              Inbox is clear
            </h2>
            <p className="m-0" style={{ fontSize: 'var(--text-body)', color: 'var(--muted)' }}>
              Tasks you type without a time land here, ready for tomorrow&rsquo;s plan.
            </p>
          </div>
        </div>
      ) : (
        <>
          <p
            className="mx-5 mt-3 mb-1"
            style={{ fontSize: 'var(--text-small)', color: 'var(--muted)' }}
          >
            Swipe right to plan for today. Swipe left to delete.
          </p>
          <ul className="m-0 min-h-0 flex-1 overflow-y-auto p-0 pb-4">
            <AnimatePresence initial={false}>
              {list.map((task) => (
                <InboxRow
                  key={task.id}
                  task={task}
                  onPlan={(t) => void toDay(t)}
                  onDelete={(t) => void deleteTask(t)}
                  onOpen={(t) => setOpenId(t.id)}
                />
              ))}
            </AnimatePresence>
          </ul>
        </>
      )}

      <TaskSheet taskId={openId} onClose={() => setOpenId(null)} />
    </div>
  );
}
