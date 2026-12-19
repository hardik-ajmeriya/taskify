/**
 * The one schema file. Imported by the on-device parser, the Dexie layer, the
 * Server Actions and the /api/sync route handler, so the client and the server
 * cannot disagree about what a task is. A drift becomes a type error at build
 * time instead of a 400 in production.
 */

import { z } from 'zod';

// ------------------------------------------------------------- primitives --

/** Minutes from LOCAL midnight. A start is 0..1439; see lib/time/. */
export const StartMin = z.int().min(0).max(1439);

/** A duration in minutes. 5 minutes to a full day. */
export const LengthMin = z.int().min(5).max(1440);

/** 'YYYY-MM-DD' in the user's own zone. Never an ISO timestamp. */
export const DayKey = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'expected YYYY-MM-DD')
  .refine((s) => {
    const [y, m, d] = s.split('-').map(Number) as [number, number, number];
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }, 'not a real calendar date');

export const Uuid = z.uuid();

// ------------------------------------------------------------------ enums --

export const Theme = z.enum(['daylight', 'graphite', 'meadow', 'forest']);
export const TaskStatus = z.enum(['inbox', 'planned', 'done']);
export const DayPlanState = z.enum(['planning', 'active', 'closed']);
export const FocusSource = z.enum(['now_card', 'focus_mode']);
export const SyncOp = z.enum(['upsert', 'delete']);
export const NotifyKind = z.enum(['plan', 'shutdown', 'review']);
export const SyncEntity = z.enum(['task', 'sub_step', 'project', 'day_plan', 'focus_session']);

// ------------------------------------------------------------------ rows ---
// user_id is absent from every one of these on purpose. It comes from the
// session on the server and is never accepted from a payload.

export const Project = z.object({
  id: Uuid,
  name: z.string().trim().min(1).max(80),
  color: z.string().default('accent'),
  archived: z.boolean().default(false),
  updated_at: z.string(),
  rev: z.int().default(1),
  deleted: z.boolean().default(false),
});

export const Task = z
  .object({
    id: Uuid,
    project_id: Uuid.nullable().default(null),
    title: z.string().trim().min(1).max(200),
    notes: z.string().max(10_000).nullable().default(null),
    day: DayKey.nullable().default(null),
    start_min: StartMin.nullable().default(null),
    length_min: LengthMin.default(30),
    status: TaskStatus.default('inbox'),
    order_key: z.number().default(1000),
    done_at: z.string().nullable().default(null),
    updated_at: z.string(),
    rev: z.int().default(1),
    deleted: z.boolean().default(false),
  })
  // These three mirror the CHECK constraints in migration 0001. Keeping them
  // here too means a bad task is rejected on the device, before it ever
  // reaches the queue — the user sees the problem, not a failed sync.
  .refine((t) => t.start_min === null || t.day !== null, {
    message: 'a task with a time must have a day',
    path: ['day'],
  })
  .refine((t) => (t.status === 'inbox') === (t.day === null), {
    message: 'inbox means no day; planned and done mean a day',
    path: ['status'],
  })
  .refine((t) => t.start_min === null || t.start_min + t.length_min <= 1440, {
    message: 'a task cannot run past midnight',
    path: ['length_min'],
  });

export const SubStep = z.object({
  id: Uuid,
  task_id: Uuid,
  title: z.string().trim().min(1).max(200),
  done: z.boolean().default(false),
  position: z.number().default(1000),
  updated_at: z.string(),
  rev: z.int().default(1),
  deleted: z.boolean().default(false),
});

export const DayPlan = z.object({
  id: Uuid,
  day: DayKey,
  state: DayPlanState.default('planning'),
  planned_min: z.int().min(0).default(0),
  done_min: z.int().min(0).default(0),
  moved_count: z.int().min(0).default(0),
  closed_at: z.string().nullable().default(null),
  updated_at: z.string(),
  rev: z.int().default(1),
});

export const FocusSession = z.object({
  id: Uuid,
  task_id: Uuid,
  started_at: z.string(),
  ended_at: z.string().nullable().default(null),
  paused_ms: z.int().min(0).default(0),
  source: FocusSource.default('now_card'),
  updated_at: z.string(),
});

export const CalendarEvent = z.object({
  id: Uuid,
  calendar_account_id: Uuid,
  google_event_id: z.string(),
  starts_at: z.string(),
  ends_at: z.string(),
  title: z.string().nullable(),
  is_all_day: z.boolean().default(false),
  cancelled: z.boolean().default(false),
});

export const Profile = z.object({
  id: Uuid,
  display_name: z.string().trim().min(1).max(80).nullable(),
  avatar_url: z.url().nullable(),
  tz: z.string(),
  locale: z.string(),
  theme: Theme,
  hour12: z.boolean(),
  break_start_min: z.int().min(0).max(1440),
  break_length_min: z.int().min(0).max(480),
  work_start_min: StartMin,
  work_end_min: z.int().min(0).max(1440),
  plan_at_min: StartMin,
  shutdown_at_min: StartMin,
  default_length_min: LengthMin,
  onboarded_at: z.string().nullable(),
});

// ------------------------------------------------------------------ sync ---

export const Mutation = z.object({
  /** Client-generated uuid. Doubles as the idempotency key. */
  id: Uuid,
  entity: SyncEntity,
  op: SyncOp,
  rev: z.int(),
  /** The device clock when the user tapped. Compared against serverTime. */
  at: z.string(),
  data: z.record(z.string(), z.unknown()),
});

export const SyncRequest = z.object({
  /** The last server_rev this device has seen. */
  since: z.int().min(0),
  mutations: z.array(Mutation).max(500),
});

export const SyncResponse = z.object({
  serverRev: z.int(),
  applied: z.array(Uuid),
  rejected: z.array(z.object({ id: Uuid, reason: z.string() })),
  changes: z.array(
    z.object({ entity: SyncEntity, op: SyncOp, data: z.record(z.string(), z.unknown()) }),
  ),
  /** Lets the device measure its own clock drift before merging on updated_at. */
  serverTime: z.string(),
});

// --------------------------------------------------------------- quick add -

export const ParsedQuickAdd = z.object({
  title: z.string().min(1),
  projectId: Uuid.nullable(),
  /** The tag as typed, when it matched no known project. Shown, never stored. */
  projectTag: z.string().nullable(),
  day: DayKey.nullable(),
  startMin: StartMin.nullable(),
  lengthMin: LengthMin,
  status: TaskStatus,
  /** True when the user stated a length, false when the default was applied. */
  lengthWasExplicit: z.boolean(),
});

// ------------------------------------------------------------------ types --

export type Project = z.infer<typeof Project>;
export type Task = z.infer<typeof Task>;
export type SubStep = z.infer<typeof SubStep>;
export type DayPlan = z.infer<typeof DayPlan>;
export type FocusSession = z.infer<typeof FocusSession>;
export type CalendarEvent = z.infer<typeof CalendarEvent>;
export type Profile = z.infer<typeof Profile>;
export type Mutation = z.infer<typeof Mutation>;
export type SyncRequest = z.infer<typeof SyncRequest>;
export type SyncResponse = z.infer<typeof SyncResponse>;
export type ParsedQuickAdd = z.infer<typeof ParsedQuickAdd>;
export type Theme = z.infer<typeof Theme>;
export type TaskStatus = z.infer<typeof TaskStatus>;
export type SyncEntity = z.infer<typeof SyncEntity>;
export type SyncOp = z.infer<typeof SyncOp>;
export type DayPlanState = z.infer<typeof DayPlanState>;
export type FocusSource = z.infer<typeof FocusSource>;
export type NotifyKind = z.infer<typeof NotifyKind>;
