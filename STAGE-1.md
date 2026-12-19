# Taskify — Stage 1: database, RLS, one authenticated query

No UI in this stage. Nothing is scaffolded. When `npm run verify:stage1`
prints `0 failed`, stage 1 is done and stage 2 can start.

## What is in here

| Path | What it is |
|---|---|
| `supabase/migrations/20261218090000_init.sql` | 12 tables, 7 enums, the sync counter, every index the architecture names |
| `supabase/migrations/20261218090100_rls.sql` | Grants, `enable` + `force` RLS, every policy |
| `supabase/migrations/20261218090200_triggers.sql` | Profile-on-signup, `updated_at`/`rev` stamping, `done_at` |
| `lib/time/index.ts` | The only file that converts clock time to minutes-from-midnight |
| `lib/supabase/client.ts` · `server.ts` · `admin.ts` | Browser, server, service-role clients |
| `scripts/verify-stage1.ts` | The stage gate: 30-odd assertions against the real project |

## Steps

**1. Create the Supabase project** (I can't do this part — it needs your login)

- supabase.com/dashboard → New project
- Name `taskify`, region **Mumbai (ap-south-1)** — closest to you and to your users
- Save the database password somewhere; you need it for `db push`
- Free tier is fine. Note the pause-on-inactivity risk from the risk table.

**2. Fill in the env**

```
cp .env.example .env
```

From Project Settings → API: the URL, the `anon` key, the `service_role` key.
From Project Settings → General: the reference ID.

**3. Install and link**

```
npm install
npx supabase login
npx supabase link --project-ref <your-ref>
```

**4. Push the schema**

```
npm run db:push
```

Three migrations, in order. If a push fails halfway, `npm run db:reset` wipes
the linked database and replays all three — safe right now, never again after
stage 2 has real data in it.

**5. Verify**

```
npm run verify:stage1
```

This creates two throwaway users, exercises the anon-key path as each of them,
and deletes both. It fails loudly if RLS leaks.

**6. Generate the types** (once the push is green)

```
mkdir -p lib/db && npm run db:types
```

## Two settings to change in the dashboard

| Where | Change | Why |
|---|---|---|
| Authentication → Providers → Email | Leave **password** enabled for now | `verify-stage1.ts` needs a session without a mail round trip. Turn it off in stage 7, when magic link and Google are both live. |
| Authentication → URL Configuration | Add `http://localhost:3000/api/auth/callback` | Stage 7 needs it; adding it now costs nothing. |

## Decisions I made in this stage that the board left open

| Thing | What I did | Why |
|---|---|---|
| `tasks.order_key` | Added to the Postgres table, `double precision` | Stage 4 fixes the fractional index as the ordering mechanism, but the stage-2 table box doesn't list the column. It has to exist server-side or two-device reorder can't merge. |
| `force row level security` | On every table | `enable` alone is bypassed by the table owner. Costs one line, closes a real hole. |
| `revoke all from anon, authenticated` | At the top of the RLS migration | Supabase grants these roles broad table rights by default. **Every future migration that creates a table must repeat this revoke**, or the new table is wide open until someone notices. **Corrected in migration 0006:** that revoke also stripped `service_role`, which broke every service-role read in the project. 0006 restores it and adds a `do $$` guard that fails the migration if any public table is unreadable by `service_role`. |
| `rev` is server-owned | `touch_row_rev` ignores whatever the client sends | The device owns intent, the server owns ordering. A client-controlled `rev` is a conflict-resolution bug waiting to happen. |
| `tasks_status_day` check | `inbox` ⇒ no day, `planned`/`done` ⇒ a day | The Inbox and Today queries both rely on this. A constraint is cheaper than remembering it in every handler. |
| `profiles.theme` enum | `paper` \| `graphite` \| `daylight` | Three design directions, so three values. See the question below. |
| `weekly_summaries.pct` | No upper bound in the data | 10h against a 4h plan is 250%. The bar clamps; the number stays honest. |
| `notification_log` | Created now, in stage 1 | The board calls it "an addition to stage 2". Cheaper to put it in the first migration than to add a table later. |

## Troubleshooting

| Error | Fix |
|---|---|
| `Invalid path specified in request URL` | `NEXT_PUBLIC_SUPABASE_URL` has a path on it. It must be bare — `https://<ref>.supabase.co` — not the REST endpoint `.../rest/v1/`. The verify script now checks this and says so. |
| `failed to connect to postgres` on `link` | Wrong database password. Project Settings → Database → Reset database password. |
| `Cannot find project ref` | Use only the 20-char ref, no `https://` and no `.supabase.co`. |
| `relation already exists` on push | A migration partly ran. `npm run db:reset` replays all three from clean — safe now, never after stage 2. |
| `Invalid login credentials` in verify | "Confirm email" is still on. Authentication → Sign In / Providers → Email → turn it off. |
| `supabase: command not found` | Use `npx supabase ...`, not bare `supabase`. |
