-- Taskify — 0001 init
-- Stage 1: tables, enums, indexes. No policies here (0002), no triggers (0003).
--
-- Conventions that the whole app depends on:
--   * Times are MINUTES FROM LOCAL MIDNIGHT (start_min, length_min), never
--     timestamps. Only calendar_events, which are real instants, use timestamptz.
--   * Every syncable row carries updated_at / rev / deleted.
--   * Soft delete everywhere. There is no hard delete in any product code path.
--   * Every mutation's user_id comes from the session, never from a payload.

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------- enums ----
create type theme_name       as enum ('paper', 'graphite', 'daylight');
create type task_status      as enum ('inbox', 'planned', 'done');
create type day_plan_state   as enum ('planning', 'active', 'closed');
create type calendar_provider as enum ('google', 'outlook');
create type focus_source     as enum ('now_card', 'focus_mode');
create type sync_op          as enum ('upsert', 'delete');
create type notify_kind      as enum ('plan', 'shutdown', 'review');

-- One monotonic counter for the whole sync log. The device sends the last
-- server_rev it has seen as `since`; the server returns everything above it.
create sequence sync_rev_seq as bigint start 1;

-- ------------------------------------------------------------- profiles ----
create table profiles (
  id                uuid primary key references auth.users (id) on delete cascade,
  tz                text        not null default 'Asia/Kolkata',
  locale            text        not null default 'en-IN',
  theme             theme_name  not null default 'daylight',
  hour12            boolean     not null default true,
  work_start_min    int         not null default 540   check (work_start_min  between 0 and 1440),  -- 09:00
  work_end_min      int         not null default 1080  check (work_end_min    between 0 and 1440),  -- 18:00
  plan_at_min       int         not null default 540   check (plan_at_min     between 0 and 1439),  -- 09:00
  shutdown_at_min   int         not null default 1050  check (shutdown_at_min between 0 and 1439),  -- 17:30
  default_length_min int        not null default 30    check (default_length_min between 5 and 480),
  deleted_at        timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint profiles_work_window check (work_end_min > work_start_min)
);

comment on column profiles.tz is
  'IANA zone. The notify cron filters on this, so there is no per-user schedule to maintain.';

-- ------------------------------------------------------------- projects ----
create table projects (
  id         uuid        primary key default gen_random_uuid(),
  user_id    uuid        not null references auth.users (id) on delete cascade,
  name       text        not null check (length(trim(name)) between 1 and 80),
  color      text        not null default 'accent',
  archived   boolean     not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  rev        int         not null default 1,
  deleted    boolean     not null default false
);

create index projects_user_active_idx on projects (user_id) where not archived and not deleted;

-- ------------------------------------------------------------ day_plans ----
create table day_plans (
  id          uuid           primary key default gen_random_uuid(),
  user_id     uuid           not null references auth.users (id) on delete cascade,
  day         date           not null,
  state       day_plan_state not null default 'planning',
  planned_min int            not null default 0 check (planned_min >= 0),
  done_min    int            not null default 0 check (done_min    >= 0),
  moved_count int            not null default 0 check (moved_count >= 0),
  closed_at   timestamptz,
  created_at  timestamptz    not null default now(),
  updated_at  timestamptz    not null default now(),
  rev         int            not null default 1,
  constraint day_plans_user_day_uniq unique (user_id, day)
);

create index day_plans_user_day_idx on day_plans (user_id, day);

-- ---------------------------------------------------------------- tasks ----
create table tasks (
  id         uuid        primary key default gen_random_uuid(),
  user_id    uuid        not null references auth.users (id) on delete cascade,
  project_id uuid        references projects (id) on delete set null,
  title      text        not null check (length(trim(title)) between 1 and 200),
  notes      text,
  day        date,
  start_min  int         check (start_min  between 0 and 1439),
  length_min int         not null default 30 check (length_min between 5 and 1440),
  status     task_status not null default 'inbox',
  -- Fractional index. A reorder writes one float between its neighbours, so two
  -- offline reorders merge without renumbering any other row.
  order_key  double precision not null default 1000,
  done_at    timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  rev        int         not null default 1,
  deleted    boolean     not null default false,
  -- A task with a time must have a day. Enforced here, not in a handler.
  constraint tasks_start_needs_day check (start_min is null or day is not null),
  -- status and day must agree: inbox means unscheduled, planned/done mean scheduled.
  constraint tasks_status_day check (
    (status = 'inbox' and day is null) or (status <> 'inbox' and day is not null)
  ),
  constraint tasks_fits_in_day check (
    start_min is null or start_min + length_min <= 1440
  )
);

create index tasks_user_day_idx  on tasks (user_id, day, start_min) where not deleted;
create index tasks_user_inbox_idx on tasks (user_id, order_key) where day is null and not deleted;
create index tasks_user_project_idx on tasks (user_id, project_id) where not deleted;
create index tasks_user_updated_idx on tasks (user_id, updated_at);

comment on column tasks.start_min is
  'Minutes from LOCAL midnight. A 3pm task stays 3pm after a flight. Conversion lives only in lib/time/.';

-- ------------------------------------------------------------ sub_steps ----
create table sub_steps (
  id         uuid        primary key default gen_random_uuid(),
  task_id    uuid        not null references tasks (id) on delete cascade,
  title      text        not null check (length(trim(title)) between 1 and 200),
  done       boolean     not null default false,
  position   double precision not null default 1000,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  rev        int         not null default 1,
  deleted    boolean     not null default false
);

create index sub_steps_task_idx on sub_steps (task_id, position) where not deleted;

-- ------------------------------------------------------- focus_sessions ----
-- Append-only. Never edited, never merged. Two devices timing the same task
-- produce two rows and the weekly review sums them, which is correct.
create table focus_sessions (
  id         uuid         primary key default gen_random_uuid(),
  user_id    uuid         not null references auth.users (id) on delete cascade,
  task_id    uuid         not null references tasks (id) on delete cascade,
  started_at timestamptz  not null,
  ended_at   timestamptz,
  paused_ms  int          not null default 0 check (paused_ms >= 0),
  source     focus_source not null default 'now_card',
  created_at timestamptz  not null default now(),
  updated_at timestamptz  not null default now(),
  constraint focus_sessions_order check (ended_at is null or ended_at >= started_at)
);

create index focus_sessions_user_started_idx on focus_sessions (user_id, started_at);
create index focus_sessions_task_idx on focus_sessions (task_id);

-- ---------------------------------------------------- calendar_accounts ----
-- access_token / refresh_token are AES-GCM ciphertext, encrypted in the route
-- handler before insert. They never reach the browser and are never logged.
create table calendar_accounts (
  id            uuid              primary key default gen_random_uuid(),
  user_id       uuid              not null references auth.users (id) on delete cascade,
  provider      calendar_provider not null default 'google',
  email         text              not null,
  access_token  text,
  refresh_token text,
  sync_token    text,
  expires_at    timestamptz,
  needs_reauth  boolean           not null default false,
  last_synced_at timestamptz,
  created_at    timestamptz       not null default now(),
  updated_at    timestamptz       not null default now(),
  constraint calendar_accounts_uniq unique (user_id, provider, email)
);

create index calendar_accounts_user_idx on calendar_accounts (user_id);

-- ------------------------------------------------------ calendar_events ----
-- Read-only cache of Google. Google always wins; the local copy is discarded.
create table calendar_events (
  id                  uuid        primary key default gen_random_uuid(),
  calendar_account_id uuid        not null references calendar_accounts (id) on delete cascade,
  google_event_id     text        not null,
  etag                text,
  starts_at           timestamptz not null,
  ends_at             timestamptz not null,
  title               text,
  is_all_day          boolean     not null default false,
  cancelled           boolean     not null default false,
  fetched_at          timestamptz not null default now(),
  constraint calendar_events_uniq unique (calendar_account_id, google_event_id),
  constraint calendar_events_order check (ends_at >= starts_at)
);

create index calendar_events_account_start_idx on calendar_events (calendar_account_id, starts_at);

-- --------------------------------------------------- push_subscriptions ----
create table push_subscriptions (
  id            uuid        primary key default gen_random_uuid(),
  user_id       uuid        not null references auth.users (id) on delete cascade,
  endpoint      text        not null unique,
  p256dh        text        not null,
  auth          text        not null,
  platform      text,
  installed_pwa boolean     not null default false,
  failed_count  int         not null default 0 check (failed_count >= 0),
  created_at    timestamptz not null default now(),
  last_used_at  timestamptz
);

create index push_subscriptions_user_idx on push_subscriptions (user_id) where failed_count < 5;

-- ----------------------------------------------------- notification_log ----
-- What makes the 15-minute cron idempotent: one row per user, per kind, per
-- LOCAL date. A cron that fires twice still sends one notification.
create table notification_log (
  id      bigint generated always as identity primary key,
  user_id uuid        not null references auth.users (id) on delete cascade,
  kind    notify_kind not null,
  sent_on date        not null,
  sent_at timestamptz not null default now(),
  constraint notification_log_uniq unique (user_id, kind, sent_on)
);

-- ---------------------------------------------------- weekly_summaries ----
create table weekly_summaries (
  id              uuid        primary key default gen_random_uuid(),
  user_id         uuid        not null references auth.users (id) on delete cascade,
  week_start      date        not null,
  planned_min     int         not null default 0 check (planned_min >= 0),
  done_min        int         not null default 0 check (done_min    >= 0),
  pct             int         not null default 0 check (pct >= 0),   -- uncapped on purpose
  best_day        date,
  top_project_id  uuid        references projects (id) on delete set null,
  per_day         jsonb       not null default '[]'::jsonb,
  moved_count     int         not null default 0 check (moved_count >= 0),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint weekly_summaries_uniq unique (user_id, week_start)
);

comment on column weekly_summaries.pct is
  'Not clamped. 10h against a 4h plan is 250%; the bar clamps for display, the number stays honest.';

-- --------------------------------------------------------------- sync_log --
create table sync_log (
  id          bigint  generated always as identity primary key,
  user_id     uuid    not null references auth.users (id) on delete cascade,
  entity      text    not null,
  entity_id   uuid    not null,
  op          sync_op not null,
  client_rev  int,
  server_rev  bigint  not null default nextval('sync_rev_seq'),
  mutation_id uuid,                       -- client uuid, doubles as idempotency key
  applied_at  timestamptz not null default now(),
  constraint sync_log_mutation_uniq unique (user_id, mutation_id)
);

create index sync_log_user_rev_idx on sync_log (user_id, server_rev);
