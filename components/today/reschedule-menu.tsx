'use client';

import { m } from 'motion/react';
import type { LocalTask } from '@/lib/db/dexie';
import { writeTask, toInbox } from '@/lib/db/mutations';
import { useToast } from '@/components/shared/toast';
import { addDays, formatMinutes, toDayKey, weekStartOf } from '@/lib/time';
import { freeGaps, suggest, taskToBusy, type Busy } from '@/lib/schedule';
import { sheet } from '@/lib/motion/presets';

/**
 * The long-press menu: Later today, Tomorrow, Next week, Pick a time.
 *
 * Every option writes, because unlike a suggestion this IS the user's tap —
 * constraint 8 is about things moving on their own, not about a menu item
 * doing what it says.
 *
 * Each row shows the time it would land on, resolved now. "Later today ·
 * 4:00" is a promise the menu can keep; "Later today" alone is a question.
 */
export function RescheduleMenu({
  task,
  scheduled,
  events,
  workStartMin,
  workEndMin,
  nowMin,
  hour12,
  onPickTime,
  onClose,
}: {
  task: LocalTask;
  scheduled: LocalTask[];
  events: Busy[];
  workStartMin: number;
  workEndMin: number;
  nowMin: number | null;
  hour12: boolean;
  onPickTime: () => void;
  onClose: () => void;
}) {
  const toast = useToast();
  const today = toDayKey(new Date());

  const busy: Busy[] = [
    ...events,
    ...scheduled
      .filter((t) => t.id !== task.id)
      .map(taskToBusy)
      .filter((b): b is Busy => b !== null),
  ];
  const laterToday =
    nowMin === null
      ? null
      : suggest(task, freeGaps(busy, { workStartMin, workEndMin }), nowMin);

  // Monday of next week, which is what "Next week" means everywhere else in
  // this app — weekStartOf is the single definition.
  const nextMonday = addDays(weekStartOf(today), 7);

  async function place(day: string, startMin: number | null, label: string) {
    await writeTask(task, { day, start_min: startMin, status: 'planned' });
    toast(`${task.title} → ${label}.`);
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-6">
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="absolute inset-0"
        style={{ background: 'color-mix(in srgb, var(--ink) 35%, transparent)', border: 0 }}
      />

      <m.div
        role="menu"
        aria-label="Reschedule"
        variants={sheet}
        initial="hidden"
        animate="shown"
        className="relative flex w-full max-w-[320px] flex-col p-1.5"
        style={{
          borderRadius: 16,
          background: 'color-mix(in srgb, var(--surface) 85%, transparent)',
          // Static, never animated — the motion rules forbid animating a
          // filter, and this one only ever has one value.
          backdropFilter: 'blur(16px)',
          WebkitBackdropFilter: 'blur(16px)',
          border: '1px solid var(--border)',
          boxShadow: 'var(--shadow-toast)',
        }}
      >
        <Item
          label="Later today"
          hint={laterToday === null ? 'No room' : formatMinutes(laterToday.startMin, hour12)}
          highlight
          disabled={laterToday === null}
          onClick={() => {
            if (laterToday === null) return;
            void place(today, laterToday.startMin, formatMinutes(laterToday.startMin, hour12));
          }}
        />
        <Item
          label="Tomorrow"
          hint={formatMinutes(workStartMin, hour12)}
          onClick={() => void place(addDays(today, 1), workStartMin, 'tomorrow')}
        />
        <Item
          label="Next week"
          hint="Mon"
          onClick={() => void place(nextMonday, workStartMin, 'Monday')}
        />
        <Item label="Pick a time" hint="" onClick={onPickTime} />
        <Item
          label="Back to Inbox"
          hint=""
          onClick={() => {
            void toInbox(task).then(() => {
              toast(`${task.title} → Inbox.`);
              onClose();
            });
          }}
        />
      </m.div>
    </div>
  );
}

function Item({
  label,
  hint,
  highlight = false,
  disabled = false,
  onClick,
}: {
  label: string;
  hint: string;
  highlight?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={onClick}
      className="hoverable flex items-center justify-between px-3.5"
      style={{
        minHeight: 46,
        border: 0,
        borderRadius: 10,
        background: highlight && !disabled ? 'var(--accent-tint)' : 'transparent',
        color: 'var(--ink)',
        fontSize: 'var(--text-body)',
        fontWeight: 500,
        opacity: disabled ? 0.45 : 1,
      }}
    >
      <span>{label}</span>
      <span style={{ fontSize: 'var(--text-meta)', color: 'var(--muted)' }}>{hint}</span>
    </button>
  );
}
