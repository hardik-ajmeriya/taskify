'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { m } from 'motion/react';
import { db, type LocalTask } from '@/lib/db/dexie';
import { getToday } from '@/lib/actions/today';
import { useNowMinutes } from '@/hooks/use-now';
import { usePrefs } from '@/hooks/use-profile';
import Link from 'next/link';
import { AvatarLink } from '@/components/shared/avatar-link';
import { formatDuration, formatMinutes, toDayKey } from '@/lib/time';
import { DayStrip } from '@/components/today/day-strip';
import { NowCard } from '@/components/today/now-card';
import { QuickAdd } from '@/components/today/quick-add';
import { PullToAdd } from '@/components/today/pull-to-add';
import { RescheduleMenu } from '@/components/today/reschedule-menu';
import { useLongPress } from '@/hooks/use-long-press';
import { EmptyDay } from '@/components/today/empty-day';
import { TaskSheet } from '@/components/shared/task-sheet';
import { riseIn } from '@/lib/motion/presets';
import { breakToBusy, detectOverrun, eventToBusy, type Busy } from '@/lib/schedule';
import { OverrunToast } from '@/components/today/overrun-toast';
import { SuggestionCard } from '@/components/today/suggestion-card';

/**
 * Today. The screen that must be fast, so it carries no Focus timer and no
 * share-card renderer — those are their own route chunks.
 *
 * Data flow, once: the Server Action seeds Dexie, then the screen reads Dexie
 * and never the network again. That is why a repeat open is instant and why
 * there is no "saving..." state anywhere.
 */
export function TodayScreen({ day }: { day: string }) {
  const prefs = usePrefs();
  const hour12 = prefs.hour12;
  const [seedError, setSeedError] = useState<'auth' | 'network' | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [pressedId, setPressedId] = useState<string | null>(null);
  const quickAddRef = useRef<HTMLInputElement | null>(null);
  const nowMin = useNowMinutes();

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const result = await getToday(day);
        if (cancelled) return;
        if (!result.ok) {
          setSeedError(result.reason === 'unauthenticated' ? 'auth' : 'network');
          return;
        }
        const { payload } = result;
        await db.transaction('rw', db.tasks, db.day_plans, db.calendar_events, async () => {
          // Seeding must not clobber a local edit that has not synced yet.
          for (const task of payload.tasks) {
            const local = await db.tasks.get(task.id);
            if (local?.dirty) continue;
            await db.tasks.put({ ...task, dirty: false });
          }
          if (payload.dayPlan) {
            const local = await db.day_plans.get(payload.dayPlan.id);
            if (!local?.dirty) await db.day_plans.put({ ...payload.dayPlan, dirty: false });
          }
          for (const event of payload.events) await db.calendar_events.put(event);
        });
      } catch {
        // Only a genuine transport failure reaches here now. Offline is not an
        // error: Dexie already holds the last known day and the banner says so.
        if (!cancelled) setSeedError('network');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [day]);

  const tasks = useLiveQuery(
    () => db.tasks.filter((t) => t.day === day && !t.deleted).toArray(),
    [day],
  );
  const events = useLiveQuery(
    () => db.calendar_events.filter((e) => e.starts_at.startsWith(day) && !e.cancelled).toArray(),
    [day],
    [],
  );
  const inboxCount = useLiveQuery(
    () => db.tasks.filter((t) => t.day === null && !t.deleted).count(),
    [],
    0,
  );
  // Inbox tasks plus anything unfinished from a past day — the same set the
  // planning flow offers, so the pill never leads to an empty screen.
  const unplannedCount = useLiveQuery(
    () =>
      db.tasks
        .filter((t) => !t.deleted && t.status !== 'done' && (t.day === null || t.day < day))
        .count(),
    [day],
    0,
  );

  // Dexie resolving is the ONLY thing the first render waits on. Gating this
  // on the server round trip is what left the screen blank with no session,
  // and it would have broken the offline cold start the same way. Every screen
  // reads Dexie, never the network, after first paint.
  const loading = tasks === undefined;
  const list = (tasks ?? []).slice().sort(byStart);

  const plannedMin = list
    .filter((t) => t.start_min !== null)
    .reduce((sum, t) => sum + t.length_min, 0);

  const nowTask =
    nowMin === null
      ? null
      : (list.find(
          (t) =>
            t.start_min !== null &&
            t.status !== 'done' &&
            nowMin >= t.start_min &&
            nowMin < t.start_min + t.length_min,
        ) ?? null);

  // On the day, but with no time yet. These were invisible until now: both
  // the strip and Up next filter on `start_min !== null`.
  const needsTime = list.filter((t) => t.start_min === null && t.status !== 'done');
  const scheduled = list.filter((t) => t.start_min !== null && t.status !== 'done');

  const upNext = list.filter(
    (t) => t.start_min !== null && t.status !== 'done' && t.id !== nowTask?.id && (nowMin === null || t.start_min >= nowMin),
  );

  // The user's own hours, not a guess. freeGaps, suggest and pushDay all take
  // the same two numbers, so a nine-to-six assumption here would quietly
  // wrong-foot the whole planning flow.
  const lunchBusy: Busy | null = useMemo(
    () =>
      breakToBusy({
        breakStartMin: prefs.breakStartMin,
        breakLengthMin: prefs.breakLengthMin,
      }),
    [prefs.breakStartMin, prefs.breakLengthMin],
  );

  const busyEvents: Busy[] = useMemo(() => {
    const fromCalendar = events
      .map((e) => eventToBusy(e, day))
      .filter((b): b is Busy => b !== null);
    // The recurring break is busy like anything else: it blocks suggestions,
    // it draws on the strip, and pushDay will not land a task on top of it.
    return lunchBusy === null ? fromCalendar : [...fromCalendar, lunchBusy];
  }, [events, day, lunchBusy]);

  /**
   * The running focus session, if there is one.
   *
   * Overrun is computed on Today rather than inside Focus mode on purpose:
   * the person who has lost track of time is not looking at the timer, they
   * have wandered off. The banner has to be waiting when they come back.
   */
  const openSession = useLiveQuery(
    async () => {
      const rows = await db.focus_sessions.filter((s2) => s2.ended_at === null).toArray();
      return rows.sort((a, b) => b.started_at.localeCompare(a.started_at))[0] ?? null;
    },
    [],
    null,
  );

  const overrunTask = openSession === null ? null : (list.find((t) => t.id === openSession.task_id) ?? null);
  // nowMin is in the deps so this re-evaluates once a minute, on the one clock.
  const overrun = useMemo(
    () =>
      overrunTask === null || openSession === null || nowMin === null
        ? null
        : detectOverrun(overrunTask, openSession, new Date()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [overrunTask, openSession, nowMin],
  );

  const windowFrom = prefs.workStartMin;
  const windowTo = prefs.workEndMin;

  // The strip is a picture of the day, not of the work window. If something is
  // scheduled outside the user's hours — an early call, a late push — clamping
  // to 9-to-6 would hide a task that exists, which is worse than a wider bar.
  // The free-capacity maths above deliberately stays on the real window.
  const [stripFrom, stripTo] = useMemo(() => {
    let from = windowFrom;
    let to = windowTo;
    for (const t of list) {
      if (t.start_min === null) continue;
      if (t.start_min < from) from = t.start_min;
      if (t.start_min + t.length_min > to) to = t.start_min + t.length_min;
    }
    for (const b of busyEvents) {
      if (b.startMin < from) from = b.startMin;
      if (b.startMin + b.lengthMin > to) to = b.startMin + b.lengthMin;
    }
    if (nowMin !== null && nowMin >= 0 && nowMin <= 1440) {
      if (nowMin < from) from = nowMin;
      if (nowMin > to) to = nowMin;
    }
    // Round out to the hour so the three-hourly labels still land on the bar.
    return [Math.max(0, Math.floor(from / 60) * 60), Math.min(1440, Math.ceil(to / 60) * 60)];
  }, [windowFrom, windowTo, list, busyEvents, nowMin]);

  // The shutdown ritual has to be offered, not just reminded about. A push
  // notification that nobody enabled is the only other way in, and on iOS
  // that needs the PWA installed — so the screen has to carry it too.
  const dayPlan = useLiveQuery(() => db.day_plans.where('day').equals(day).first(), [day]);
  const offerShutdown =
    nowMin !== null &&
    nowMin >= prefs.shutdownAtMin &&
    dayPlan?.state !== 'closed' &&
    list.length > 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex items-end justify-between px-5 pt-11">
        <div className="flex flex-col gap-0.5">
          <span style={{ fontSize: 'var(--text-meta)', color: 'var(--muted)', fontWeight: 500 }}>
            {longDate(day)}
          </span>
          <h1
            className="m-0"
            /* 25px and -0.02em, straight off the Option 1 frames. The 36px
               --text-title is the Inbox/Week/Done heading; Today's greeting
               is deliberately smaller because the NOW card is the hero. */
            style={{ fontSize: 25, lineHeight: 1.15, letterSpacing: '-0.02em' }}
          >
            {greeting(nowMin)}
            {prefs.displayName ? `, ${prefs.displayName.split(' ')[0]}` : ''}
          </h1>
        </div>
        <div className="flex items-center gap-2">
          {/* DEVIATION FROM THE CANVAS, noted deliberately: Option 1's Today
              header is the greeting alone, and "Plan my day" lives only in the
              empty state. That leaves a half-planned day with no way back into
              planning. The pill appears only when there is something to plan,
              so a fully planned day still matches the design. */}
          {unplannedCount > 0 ? (
            <Link
              href="/plan"
              className="flex items-center px-4 no-underline"
              style={{
                minHeight: 36,
                borderRadius: 'var(--radius-pill)',
                border: '1px solid var(--border)',
                background: 'var(--surface)',
                color: 'var(--ink)',
                fontSize: 'var(--text-meta)',
                fontWeight: 600,
              }}
            >
              Plan
            </Link>
          ) : null}
          <AvatarLink />
        </div>
      </header>

      {loading ? null : list.length === 0 ? (
        <EmptyDay
          inboxCount={inboxCount}
          notice={
            seedError === 'auth'
              ? 'You’re not signed in, so this day is only on this device. Anything you add syncs once you sign in.'
              : undefined
          }
        />
      ) : (
        <>
          <DayStrip
            fromMin={stripFrom}
            toMin={stripTo}
            tasks={list}
            events={busyEvents}
            nowTaskId={nowTask?.id ?? null}
            hour12={hour12}
            breakMin={lunchBusy}
          />

          {nowTask ? (
            <NowCard task={nowTask} hour12={hour12} />
          ) : (
            <div
              className="mx-5 mt-5 flex flex-col gap-2.5 px-5 py-4"
              style={{
                background: 'var(--surface)',
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius-card)',
              }}
            >
              <div className="flex justify-between" style={{ fontSize: 'var(--text-meta)' }}>
                <span style={{ fontWeight: 600 }}>{formatDuration(plannedMin)} planned</span>
                <span style={{ color: 'var(--muted)' }}>
                  of {formatDuration(windowTo - windowFrom)} free
                </span>
              </div>
              <div
                aria-hidden
                className="overflow-hidden"
                style={{ height: 6, borderRadius: 3, background: 'var(--border)' }}
              >
                <m.div
                  className="h-full origin-left"
                  style={{ background: 'var(--accent)', borderRadius: 3 }}
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: Math.min(1, plannedMin / (windowTo - windowFrom)) }}
                  transition={{ duration: 0.36, ease: [0.2, 0, 0, 1] }}
                />
              </div>
            </div>
          )}

          <SuggestionCard
            tasks={needsTime}
            scheduled={scheduled}
            events={busyEvents}
            workStartMin={windowFrom}
            workEndMin={windowTo}
            nowMin={nowMin}
            hour12={hour12}
            onOpen={setOpenId}
          />

          <PullToAdd
            onTrigger={() => {
              quickAddRef.current?.focus();
              quickAddRef.current?.scrollIntoView({ block: 'nearest' });
            }}
          >
            {upNext.length > 0 ? (
              <m.section
                variants={riseIn}
                initial="hidden"
                animate="shown"
                className="mx-5 mb-4 mt-6"
              >
                <div className="mb-1.5 flex items-baseline justify-between">
                  <h2
                    className="m-0"
                    style={{
                      fontFamily: 'var(--font-heading)',
                      fontWeight: 'var(--weight-heading)',
                      letterSpacing: '-0.01em',
                      fontSize: 19,
                    }}
                  >
                    Up next
                  </h2>
                  <span style={{ fontSize: 'var(--text-meta)', color: 'var(--muted)' }}>
                    {upNext.length} {upNext.length === 1 ? 'task' : 'tasks'} ·{' '}
                    {formatDuration(upNext.reduce((s, t) => s + t.length_min, 0))}
                  </span>
                </div>
                <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                  {upNext.map((task) => (
                    <li key={task.id} className="list-none">
                      <UpNextRow
                        task={task}
                        hour12={hour12}
                        onOpen={() => setOpenId(task.id)}
                        onLongPress={() => setPressedId(task.id)}
                      />
                    </li>
                  ))}
                </ul>
              </m.section>
            ) : null}
          </PullToAdd>
        </>
      )}


      {offerShutdown ? (
        <m.div variants={riseIn} initial="hidden" animate="shown" className="mx-5 mb-2">
          <Link
            href="/shutdown"
            className="flex items-center justify-between gap-3 px-4 py-3 no-underline"
            style={{
              background: 'var(--accent-tint)',
              color: 'var(--on-tint)',
              borderRadius: 'var(--radius-card)',
              fontSize: 'var(--text-meta)',
              fontWeight: 600,
            }}
          >
            <span>
              Close the day · {list.filter((t) => t.status === 'done').length} of {list.length} done
            </span>
            <span aria-hidden>›</span>
          </Link>
        </m.div>
      ) : null}

      <QuickAdd hour12={hour12} defaultLengthMin={prefs.defaultLengthMin} inputRef={quickAddRef} />

      <TaskSheet taskId={openId} onClose={() => setOpenId(null)} />
    </div>
  );
}

/**
 * "Good afternoon, Hardik" — the Option 1 header, word for word.
 *
 * Before hydration `nowMin` is null and the server has no clock, so it renders
 * the neutral "Today" rather than guessing a time of day and then correcting
 * itself in front of the user.
 */
function greeting(nowMin: number | null): string {
  if (nowMin === null) return 'Today';
  if (nowMin < 12 * 60) return 'Good morning';
  if (nowMin < 17 * 60) return 'Good afternoon';
  return 'Good evening';
}

function byStart(a: { start_min: number | null }, b: { start_min: number | null }) {
  if (a.start_min === null) return 1;
  if (b.start_min === null) return -1;
  return a.start_min - b.start_min;
}

function longDate(dayKey: string): string {
  const [y, m, d] = dayKey.split('-').map(Number) as [number, number, number];
  // en-GB, not the browser default: every frame in the canvas reads
  // "Friday, 18 December", and en-US would render "Friday, December 18".
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}

export { toDayKey };

/**
 * An Up next row.
 *
 * Tap opens the sheet; press and hold opens the reschedule menu. The click
 * has to be suppressed after a long press, or letting go fires both and the
 * sheet opens behind the menu.
 */
function UpNextRow({
  task,
  hour12,
  onOpen,
  onLongPress,
}: {
  task: LocalTask;
  hour12: boolean;
  onOpen: () => void;
  onLongPress: () => void;
}) {
  const press = useLongPress(onLongPress);

  return (
    <button
      type="button"
      {...press.handlers}
      onClick={() => {
        if (press.didLongPress()) return;
        onOpen();
      }}
      className="hoverable flex w-full items-center justify-between gap-3.5 text-left"
      style={{
        fontSize: 'var(--text-body)',
        minHeight: 56,
        borderBottom: '1px solid var(--border)',
        touchAction: 'pan-y',
      }}
    >
      <span className="flex min-w-0 items-center gap-3.5">
        <span
          style={{
            width: 40,
            flex: 'none',
            color: 'var(--muted)',
            fontSize: 'var(--text-meta)',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {formatMinutes(task.start_min!, hour12)}
        </span>
        <span className="truncate">{task.title}</span>
      </span>
      <span style={{ color: 'var(--muted)', fontSize: 'var(--text-small)' }}>
        {formatDuration(task.length_min)}
      </span>
    </button>
  );
}
