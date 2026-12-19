'use client';

import { m } from 'motion/react';
import { useNowMinutes } from '@/hooks/use-now';
import { formatDuration, formatMinutes } from '@/lib/time';
import type { CalendarEvent, Task } from '@/lib/schema';

/**
 * The day ribbon. 72px per hour, so one minute is 1.2px and every position is
 * arithmetic — no layout measurement anywhere, which is what lets the now-line
 * be a pure transform.
 *
 * A block's height is `length_min * 1.2 - 4`. The 4px is the visual gutter
 * between consecutive blocks; it is in every frame in the canvas, so it is
 * intentional rather than rounding.
 */

const PX_PER_MIN = 1.2;
const GUTTER = 4;
const BLOCK_LEFT = 56;
const LABEL_W = 44;
const LABEL_GAP = 12;
const NOWLINE_LEFT = 48;
/** Below this a block cannot fit two lines, so it uses the compact layout. */
const COMPACT_BELOW = 36;

export type RibbonItem =
  | { kind: 'task'; task: Task }
  | { kind: 'event'; event: CalendarEvent };

export function DayRibbon({
  fromMin,
  toMin,
  tasks,
  events,
  nowTaskId,
  hour12 = true,
  onSelect,
}: {
  fromMin: number;
  toMin: number;
  tasks: Task[];
  events: CalendarEvent[];
  nowTaskId?: string | null;
  hour12?: boolean;
  onSelect?: (taskId: string) => void;
}) {
  const nowMin = useNowMinutes();
  const top = (min: number) => (min - fromMin) * PX_PER_MIN;

  const hours: number[] = [];
  for (let h = Math.floor(fromMin / 60) * 60; h <= toMin; h += 60) hours.push(h);

  return (
    <div
      className="relative mx-5 mt-7"
      style={{ height: (toMin - fromMin) * PX_PER_MIN }}
    >
      {hours.map((min) => (
        <div
          key={min}
          aria-hidden
          className="absolute inset-x-0 flex items-start"
          style={{ top: top(min), gap: LABEL_GAP }}
        >
          <span
            className="text-right"
            style={{
              width: LABEL_W,
              fontSize: 'var(--text-small)',
              color: 'var(--muted)',
              transform: 'translateY(-7px)',
            }}
          >
            {formatMinutes(min, hour12).replace(':00', ':00')}
          </span>
          <span className="flex-1" style={{ borderTop: '1px solid var(--border)' }} />
        </div>
      ))}

      {events.map((event) => {
        const start = minutesOf(event.starts_at);
        const end = minutesOf(event.ends_at);
        return (
          <Block
            key={event.id}
            top={top(start)}
            height={(end - start) * PX_PER_MIN - GUTTER}
            title={event.title ?? 'Busy'}
            meta={`${formatMinutes(start, hour12)} to ${formatMinutes(end, hour12)} · Google Calendar`}
            tone="event"
          />
        );
      })}

      {tasks
        .filter((t) => t.start_min !== null)
        .map((task) => (
          <Block
            key={task.id}
            top={top(task.start_min!)}
            height={task.length_min * PX_PER_MIN - GUTTER}
            title={task.title}
            meta={
              task.length_min >= 60
                ? `${formatMinutes(task.start_min!, hour12)} to ${formatMinutes(task.start_min! + task.length_min, hour12)} · ${formatDuration(task.length_min)}`
                : `${formatMinutes(task.start_min!, hour12)} · ${formatDuration(task.length_min)}`
            }
            tone={task.id === nowTaskId ? 'now' : task.status === 'done' ? 'done' : 'task'}
            onClick={onSelect ? () => onSelect(task.id) : undefined}
          />
        ))}

      {nowMin !== null && nowMin >= fromMin && nowMin <= toMin ? (
        <m.div
          aria-hidden
          className="absolute flex items-center"
          style={{ left: NOWLINE_LEFT, right: 0, top: 0 }}
          /* translateY only. Animating `top` would reflow every block behind
             it, 1440 times a day. */
          animate={{ y: top(nowMin) }}
          transition={{ duration: 0.3, ease: [0.2, 0, 0, 1] }}
        >
          <span
            className="rounded-full"
            style={{ width: 9, height: 9, background: 'var(--ink)' }}
          />
          <span className="flex-1" style={{ height: 1.5, background: 'var(--ink)' }} />
        </m.div>
      ) : null}
    </div>
  );
}

function Block({
  top,
  height,
  title,
  meta,
  tone,
  onClick,
}: {
  top: number;
  height: number;
  title: string;
  meta: string;
  tone: 'task' | 'event' | 'now' | 'done';
  onClick?: () => void;
}) {
  const compact = height < COMPACT_BELOW;
  const style = TONES[tone];
  const Tag = onClick ? 'button' : 'div';

  return (
    <Tag
      onClick={onClick}
      className="absolute flex items-start overflow-hidden text-left"
      style={{
        left: BLOCK_LEFT,
        right: 0,
        top,
        height: Math.max(height, 24),
        minHeight: 0,
        boxSizing: 'border-box',
        borderRadius: 'var(--radius-block)',
        padding: compact ? '6px 10px' : '10px 12px',
        gap: 8,
        ...style,
      }}
    >
      {tone !== 'event' ? (
        <span
          aria-hidden
          className="shrink-0 rounded-full"
          style={{
            width: 16,
            height: 16,
            border: '1.5px solid currentColor',
            marginTop: 1,
          }}
        />
      ) : null}
      <span
        className={compact ? 'flex min-w-0 flex-row items-center gap-2' : 'flex min-w-0 flex-col items-start gap-0.5'}
      >
        <span
          className="truncate"
          style={{ fontSize: 'var(--text-block)', fontWeight: 600 }}
        >
          {title}
        </span>
        <span className="truncate" style={{ fontSize: 'var(--text-small)', opacity: 0.85 }}>
          {meta}
        </span>
      </span>
    </Tag>
  );
}

const TONES: Record<string, React.CSSProperties> = {
  task: {
    background: 'var(--accent-tint)',
    color: 'var(--on-tint)',
    border: '1px solid var(--accent-tint)',
  },
  now: {
    background: 'var(--accent)',
    color: 'var(--on-accent)',
    border: '1px solid var(--accent)',
  },
  event: {
    background: 'var(--surface)',
    color: 'var(--ink)',
    border: '1px solid var(--border)',
  },
  done: {
    background: 'var(--sunken)',
    color: 'var(--muted)',
    border: '1px dashed var(--border)',
  },
};

function minutesOf(iso: string): number {
  const d = new Date(iso);
  return d.getHours() * 60 + d.getMinutes();
}
