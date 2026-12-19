'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AnimatePresence, m } from 'motion/react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, enqueue, orderKeyBetween, type LocalTask } from '@/lib/db/dexie';
import { getPlanCandidates } from '@/lib/actions/plan';
import { usePrefs } from '@/hooks/use-profile';
import { useToast } from '@/components/shared/toast';
import { Illustration } from '@/components/shared/illustration';
import { PlanCard } from '@/components/plan/plan-card';
import {
  eventToBusy,
  firstFit,
  freeGaps,
  freeMinutes,
  type Busy,
} from '@/lib/schedule';
import { addDays, formatDuration, formatMinutes, toDayKey } from '@/lib/time';
import { riseIn } from '@/lib/motion/presets';

/**
 * Plan the day, one card at a time.
 *
 * NOTHING IS WRITTEN UNTIL "Start my day". Decisions accumulate in component
 * state and commit in a single transaction at the end. Three reasons:
 *   * "Change" has to be able to undo the whole session, which it cannot if
 *     each swipe has already been queued.
 *   * Abandoning halfway leaves the day exactly as it was, rather than
 *     half-planned in a way the user did not choose.
 *   * Seven swipes become one batch instead of seven queue entries.
 *
 * Placement uses firstFit against freeGaps — not suggest. suggest keeps a
 * lead time and a buffer because it interrupts someone mid-day; planning is a
 * deliberate act at the start of the day, so the only question is whether the
 * task fits.
 */

type Decision = { task: LocalTask; lengthMin: number; startMin: number | null };

export function PlanScreen() {
  const router = useRouter();
  const toast = useToast();
  const prefs = usePrefs();
  const day = toDayKey(new Date());

  const [index, setIndex] = useState(0);
  const [added, setAdded] = useState<Decision[]>([]);
  const [skipped, setSkipped] = useState<LocalTask[]>([]);
  const [lengths, setLengths] = useState<Record<string, number>>({});
  const [committing, setCommitting] = useState(false);
  const [loaded, setLoaded] = useState(false);

  // Seed from the server, then read Dexie — the same pattern as every screen.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const result = await getPlanCandidates(day);
      if (cancelled) {
        return;
      }
      if (result.ok) {
        await db.transaction('rw', db.tasks, async () => {
          for (const task of [...result.data.inbox, ...result.data.leftovers]) {
            const local = await db.tasks.get(task.id);
            if (local?.dirty) continue;
            await db.tasks.put({ ...task, dirty: false });
          }
        });
      }
      setLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [day]);

  const todays = useLiveQuery(
    () => db.tasks.filter((t) => t.day === day && !t.deleted).toArray(),
    [day],
    [],
  );
  const events = useLiveQuery(
    () => db.calendar_events.filter((e) => e.starts_at.startsWith(day) && !e.cancelled).toArray(),
    [day],
    [],
  );
  const candidates = useLiveQuery(
    async () => {
      const rows = await db.tasks
        .filter((t) => !t.deleted && t.status !== 'done' && (t.day === null || t.day < day))
        .toArray();
      // Leftovers first: an unfinished commitment should be answered before a
      // new one is taken on.
      return rows.sort((a, b) => {
        if ((a.day === null) !== (b.day === null)) return a.day === null ? 1 : -1;
        return (a.day ?? '').localeCompare(b.day ?? '') || a.order_key - b.order_key;
      });
    },
    [day],
    [],
  );

  const busyFromCalendar: Busy[] = useMemo(
    () => events.map((e) => eventToBusy(e, day)).filter((b): b is Busy => b !== null),
    [events, day],
  );

  /** Everything already occupying the day: events, existing tasks, and the
   *  decisions made so far in this session. */
  const busy: Busy[] = useMemo(
    () => [
      ...busyFromCalendar,
      ...todays
        .filter((t) => t.start_min !== null)
        .map((t) => ({ startMin: t.start_min!, lengthMin: t.length_min })),
      ...added
        .filter((d) => d.startMin !== null)
        .map((d) => ({ startMin: d.startMin!, lengthMin: d.lengthMin })),
    ],
    [busyFromCalendar, todays, added],
  );

  const gaps = useMemo(
    () => freeGaps(busy, { workStartMin: prefs.workStartMin, workEndMin: prefs.workEndMin }),
    [busy, prefs.workStartMin, prefs.workEndMin],
  );

  const current = candidates[index];
  const total = candidates.length;
  const addedMin = added.reduce((s, d) => s + d.lengthMin, 0);
  const stillFree = freeMinutes(gaps);
  const done = loaded && index >= total;

  function lengthOf(task: LocalTask) {
    return lengths[task.id] ?? task.length_min;
  }

  function add(task: LocalTask) {
    const lengthMin = lengthOf(task);
    const startMin = firstFit(lengthMin, gaps);
    if (startMin === null) {
      toast(`No room left today for ${formatDuration(lengthMin)}. Try a shorter length.`, 'error');
      return;
    }
    setAdded((list) => [...list, { task, lengthMin, startMin }]);
    setIndex((i) => i + 1);
  }

  function skip(task: LocalTask) {
    setSkipped((list) => [...list, task]);
    setIndex((i) => i + 1);
  }

  function restart() {
    setAdded([]);
    setSkipped([]);
    setIndex(0);
  }

  /** The single write. Every task, the day plan, and their queue entries. */
  async function commit() {
    setCommitting(true);
    const nowIso = new Date().toISOString();
    const tomorrow = addDays(day, 1);

    try {
      await db.transaction('rw', db.tasks, db.day_plans, db.queue, async () => {
        for (const { task, lengthMin, startMin } of added) {
          const next: LocalTask = {
            ...task,
            day,
            start_min: startMin,
            length_min: lengthMin,
            status: 'planned',
            order_key: orderKeyBetween(null, null) + (startMin ?? 0),
            updated_at: nowIso,
            dirty: true,
          };
          await db.tasks.put(next);
          await enqueue({
            mutation_id: crypto.randomUUID(),
            entity: 'task',
            op: 'upsert',
            entity_id: task.id,
            rev: task.rev,
            at: nowIso,
            data: next,
          });
        }

        // A skipped LEFTOVER moves to tomorrow; a skipped INBOX task stays in
        // the Inbox. Sending an undated task to tomorrow would invent a
        // commitment the user never made.
        for (const task of skipped) {
          if (task.day === null) continue;
          const next: LocalTask = {
            ...task,
            day: tomorrow,
            start_min: null,
            status: 'planned',
            updated_at: nowIso,
            dirty: true,
          };
          await db.tasks.put(next);
          await enqueue({
            mutation_id: crypto.randomUUID(),
            entity: 'task',
            op: 'upsert',
            entity_id: task.id,
            rev: task.rev,
            at: nowIso,
            data: next,
          });
        }

        const existing = await db.day_plans.where('day').equals(day).first();
        const plannedMin =
          todays.reduce((s, t) => s + t.length_min, 0) + addedMin;
        const movedCount = skipped.filter((t) => t.day !== null).length;
        const plan = {
          id: existing?.id ?? crypto.randomUUID(),
          day,
          state: 'active' as const,
          planned_min: plannedMin,
          done_min: existing?.done_min ?? 0,
          moved_count: (existing?.moved_count ?? 0) + movedCount,
          closed_at: null,
          updated_at: nowIso,
          rev: existing?.rev ?? 1,
          dirty: true,
        };
        await db.day_plans.put(plan);
        await enqueue({
          mutation_id: crypto.randomUUID(),
          entity: 'day_plan',
          op: 'upsert',
          entity_id: plan.id,
          rev: plan.rev,
          at: nowIso,
          data: plan,
        });
      });

      toast(`Your day is set. ${added.length} ${added.length === 1 ? 'task' : 'tasks'} planned.`);
      router.push('/today');
    } catch (err) {
      setCommitting(false);
      toast(err instanceof Error ? err.message : 'Could not save your plan', 'error');
    }
  }

  // ------------------------------------------------------------- render --

  if (!loaded) return null;

  if (total === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-5 px-8 text-center">
        <Illustration name="plan" width={180} height={180} />
        <div className="flex flex-col gap-1.5">
          <h1 className="m-0" style={{ fontSize: 22, fontWeight: 700 }}>
            Nothing to plan
          </h1>
          <p className="m-0" style={{ fontSize: 'var(--text-body)', color: 'var(--muted)' }}>
            Your Inbox is clear and nothing is left over. Add a task and come back.
          </p>
        </div>
      </div>
    );
  }

  if (done) {
    const placed = [
      ...todays
        .filter((t) => t.start_min !== null)
        .map((t) => ({ startMin: t.start_min!, title: t.title, lengthMin: t.length_min, kind: 'task' as const })),
      ...busyFromCalendar.map((b, i) => ({
        startMin: b.startMin,
        title: events[i]?.title ?? 'Busy',
        lengthMin: b.lengthMin,
        kind: 'event' as const,
      })),
      ...added.map((d) => ({
        startMin: d.startMin!,
        title: d.task.title,
        lengthMin: d.lengthMin,
        kind: 'task' as const,
      })),
    ].sort((a, b) => a.startMin - b.startMin);

    const movedTitles = skipped.filter((t) => t.day !== null).map((t) => t.title);

    return (
      <m.div
        variants={riseIn}
        initial="hidden"
        animate="shown"
        className="flex min-h-0 flex-1 flex-col gap-5 px-5 pt-11"
      >
        <div className="flex flex-col gap-1">
          <span style={{ fontSize: 'var(--text-meta)', color: 'var(--muted)', fontWeight: 600 }}>
            {total} of {total} sorted
          </span>
          <h1 className="m-0" style={{ fontSize: 32, lineHeight: 1.15, fontWeight: 700 }}>
            Your day is set
          </h1>
          <p className="m-0" style={{ fontSize: 'var(--text-body)', color: 'var(--muted)' }}>
            {added.length} {added.length === 1 ? 'task' : 'tasks'}, {formatDuration(addedMin)} of
            work, {formatDuration(stillFree)} free.
          </p>
        </div>

        <ul className="m-0 min-h-0 flex-1 list-none overflow-y-auto p-0">
          {placed.map((row, i) => (
            <li
              key={`${row.startMin}-${i}`}
              className="flex items-center justify-between gap-3 py-2"
              style={{ fontSize: 'var(--text-block)' }}
            >
              <span className="flex min-w-0 items-center gap-3">
                <span
                  style={{ color: 'var(--muted)', fontVariantNumeric: 'tabular-nums', width: 62 }}
                >
                  {formatMinutes(row.startMin, prefs.hour12)}
                </span>
                <span className="truncate">{row.title}</span>
              </span>
              <span style={{ color: 'var(--muted)', fontSize: 'var(--text-small)' }}>
                {formatDuration(row.lengthMin)}
                {row.kind === 'event' ? ' · calendar' : ''}
              </span>
            </li>
          ))}
        </ul>

        {movedTitles.length > 0 ? (
          <p className="m-0" style={{ fontSize: 'var(--text-small)', color: 'var(--muted)' }}>
            {movedTitles.length} {movedTitles.length === 1 ? 'task moves' : 'tasks move'} to
            tomorrow: {movedTitles.join(', ')}.
          </p>
        ) : null}

        <div className="flex gap-2.5 pb-5">
          <button
            type="button"
            onClick={restart}
            disabled={committing}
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
            Change
          </button>
          <button
            type="button"
            onClick={() => void commit()}
            disabled={committing}
            className="flex-1 disabled:opacity-60"
            style={{
              minHeight: 52,
              borderRadius: 'var(--radius-pill)',
              background: 'var(--accent)',
              color: 'var(--on-accent)',
              fontSize: 'var(--text-block)',
              fontWeight: 600,
            }}
          >
            {committing ? 'Saving…' : 'Start my day'}
          </button>
        </div>
      </m.div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-5 px-5 pt-11">
      <div className="flex flex-col gap-1">
        <span style={{ fontSize: 'var(--text-meta)', color: 'var(--muted)', fontWeight: 600 }}>
          Task {index + 1} of {total}
        </span>
        <h1 className="m-0" style={{ fontSize: 28, lineHeight: 1.2, fontWeight: 700 }}>
          Does this fit today?
        </h1>
        <p className="m-0" style={{ fontSize: 'var(--text-meta)', color: 'var(--muted)' }}>
          <strong style={{ color: 'var(--ink)' }}>{formatDuration(addedMin)}</strong> added ·{' '}
          <strong style={{ color: 'var(--ink)' }}>{formatDuration(stillFree)}</strong> still free
        </p>
      </div>

      <div className="relative min-h-0 flex-1">
        <AnimatePresence mode="wait">
          {current ? (
            <m.div
              key={current.id}
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.97 }}
              transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
            >
              <PlanCard
                task={{ ...current, length_min: lengthOf(current) }}
                origin={originLabel(current, day)}
                onAdd={() => add(current)}
                onSkip={() => skip(current)}
                onLength={(min) => setLengths((m2) => ({ ...m2, [current.id]: min }))}
              />
            </m.div>
          ) : null}
        </AnimatePresence>
      </div>

      <div className="flex flex-col gap-2 pb-5">
        <div className="flex gap-2.5">
          <button
            type="button"
            onClick={() => current && skip(current)}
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
            Not today
          </button>
          <button
            type="button"
            onClick={() => current && add(current)}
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
            Add to today
          </button>
        </div>
        <p
          className="m-0 text-center"
          style={{ fontSize: 'var(--text-small)', color: 'var(--muted)' }}
        >
          Or swipe the card left or right
        </p>
      </div>
    </div>
  );
}

/** "From Inbox · added 2 days ago" or "Left over from Thursday". */
function originLabel(task: LocalTask, today: string): string {
  if (task.day === null) {
    const days = Math.floor((Date.now() - Date.parse(task.updated_at)) / 86_400_000);
    if (days <= 0) return 'From Inbox · added today';
    if (days === 1) return 'From Inbox · added yesterday';
    if (days < 7) return `From Inbox · added ${days} days ago`;
    return 'From Inbox · added a while ago';
  }
  const [y, m, d] = task.day.split('-').map(Number) as [number, number, number];
  const date = new Date(y, m - 1, d);
  const yesterday = addDays(today, -1);
  if (task.day === yesterday) return 'Left over from yesterday';
  return `Left over from ${date.toLocaleDateString('en-GB', { weekday: 'long' })}`;
}
