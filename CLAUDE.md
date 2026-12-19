# Taskify

A mobile-first daily-planning PWA. Solo users, no teams, cheap to run. Built by
Hardik Ajmeriya as a production-quality portfolio piece, so the standard is
"would survive a code review at a good company", not "works on my machine".

Read this file before touching anything. The rules below are expensive to
retrofit, and several of them have already been broken once and fixed.

---

## 1. How to work with Hardik

| Rule | Detail |
|---|---|
| **Keep going** | Work through the task. Do not stop after each step for approval. |
| **Stop only for decisions he owns** | Design changes, data-model changes, anything irreversible, anything that spends money. Ask once, with options in a table, then continue. |
| **Complete files, not fragments** | Never hand back a snippet with "…rest unchanged". |
| **Tables for options and trade-offs** | He reads tables. Long prose paragraphs get skimmed. |
| **English** | Not Hinglish, unless he switches. |
| **Say so when he is wrong** | Directly. A decision he made that will cause a bug is worth one paragraph of pushback. |
| **End every update with test steps** | Numbered, with the expected result for each. He tests manually; this is how. |

### What Claude cannot do in this project
- **Run `npm test`, `npm run build`, or anything using esbuild/vitest/SWC.** `node_modules` holds Windows binaries; the sandbox is Linux. Those are Hardik's to run.
- **Type passwords.** Any test that needs one is his.
- The built-in browser is **not signed in** to his Supabase account. Only public routes (`/welcome`, `/login`, `/forgot`) can be verified there. His Chrome is signed in.

### What Claude should always do
- `npx tsc --noEmit` after every change. **Full typecheck, not `typecheck:lib`** — two real bugs once hid in the gap between them.
- Edit in place with `sed`/`python`/heredocs. Never retype a file from truncated tool output.

---

## 2. The eight constraints

These are not preferences. Breaking one means a rewrite.

1. **Times are minutes from local midnight** (`start_min`, `length_min`), never timestamps. Only calendar events use `timestamptz`. **All conversion lives in `lib/time/`.**
2. **Writes never go through Server Actions.** Every write enters the Dexie queue and reaches the server only via `POST /api/sync`. Reads are Server Actions that seed Dexie; screens then read Dexie.
3. **Soft delete everywhere** (`deleted boolean`). Never a hard delete.
4. **Every mutation's `user_id` comes from the session**, never from the payload.
5. **Animate only `transform`, `opacity` and `clip-path`.** Never `width`, `height`, `top`, `left`, `margin` or `filter`.
6. **Timers never drive React state.** Start timestamps live in Dexie; update through a ref.
7. **One clock for the whole app** (`hooks/use-now.ts`). No component calls `setInterval`.
8. **Suggestions and "push the day" return objects, never writes.** Nothing moves without the user's tap.

### The design is fixed
Build to the design artifact. Do not restyle, do not invent colours, fonts or
spacing. If something in the design looks wrong, **say so — do not change it.**

- Architecture whiteboard: `https://claude.ai/artifact/RrjREuYMxmm9KsSJKoitVV`
- Design canvas (96 frames, 7 pages): `https://claude.ai/artifact/Uvst2daw6tWp3wrdSBr5r2`
- Extracted tokens: `DESIGN-TOKENS.md`

---

## 3. Stack — fixed, do not substitute

| Layer | Choice |
|---|---|
| Framework | Next.js 15, App Router |
| Language | TypeScript |
| Styling | Tailwind v4, CSS-first `@theme`, `.dark` class |
| Animation | `motion/react` — **not GSAP** |
| Database | Supabase Postgres |
| Auth | Supabase Auth |
| Local store | Dexie (IndexedDB) |
| Service worker | Serwist *(not yet installed)* |
| Hosting | Vercel |
| Validation | Zod v4 |

`chrono-node` is still in `package.json` but **deliberately unused** — see
Decisions. It can be removed.

---

## 4. Commands

```bash
npm run dev              # next dev
npm run build            # next build
npm test                 # vitest run — 129 passing, measured 2026-12-19
npm run typecheck        # tsc --noEmit  ← the one that matters
npm run db:push          # apply migrations
npm run db:types         # regenerate lib/db/database.types.ts
npm run fonts            # download the four woff2 into app/fonts (one-off)
npm run build:prod       # build into .next-prod, safe beside a running dev
npm run start:prod       # serve .next-prod on 3001
npm run seed:demo -- you@example.com [--clear]
npm run check:env        # prints env var SHAPE only, never values
npm run verify:stage1    # 30 assertions: schema, RLS, auth round trip
npm run verify:stage3    # sync endpoint end to end
npm run diagnose:admin   # service-role reachability
```

---

## 5. Architecture

### Time
Everything is `start_min` / `length_min`, minutes from local midnight, 0–1440.
`start_min + length_min` may not exceed 1440 — **a task cannot cross midnight**
(CHECK constraint). Day keys are `YYYY-MM-DD` strings.

`lib/time/index.ts` is the only file that converts. `formatMinutes`,
`formatDuration`, `formatStopwatch`, `toDayKey`, `dayKeyAndMinutesToDate`,
`minutesFromMidnight`, `weekStartOf`, `addDays`, `clampToDay`, `roundTo5`.

### The write path — one door
```
UI → lib/db/mutations.ts → Dexie row + queue entry (ONE transaction)
                        → lib/sync/flush.ts → POST /api/sync
                        → lib/sync/apply.ts → Postgres
```
`writeTask` is the only function that writes a task. `deleteTask`,
`completeTask`, `reopenTask`, `toInbox`, `toDay`, `applyMoves` all go through
it. The row and its queue entry land in a single Dexie transaction — a crash
between the two is how an offline app loses a write.

### The read path
A Server Action (`lib/actions/today.ts` etc.) fetches and seeds Dexie. Screens
then read Dexie via `useLiveQuery` and never the network again.

**Seeding must not clobber a dirty local row.** The seed checks `local.dirty`
and skips.

### Sync
Queue states: `pending → sending → applied | retry | rejected → resolved`.
Exponential backoff in `BACKOFF_MS`. Single-flight map prevents overlapping
flushes. `recoverStuckSending` reclaims rows orphaned by a tab close.

Merge is last-write-wins with clock-skew correction, plus two asymmetric
rules: **delete wins** and **done wins**.

Ordering uses fractional indexing (`order_key`, `double precision`) with
`orderKeyBetween` and `needsRebalance`.

### Scheduling — pure, tested, no writes
`lib/schedule/index.ts`: `freeGaps`, `freeMinutes`, `suggest`, `detectOverrun`,
`pushDay`, `collidesWithEvent`, `firstFit`, `eventToBusy`, `taskToBusy`.
Constants: `MIN_GAP=15`, `BUFFER=5`, `OVERRUN_MIN=10`, `LEAD_MIN=10`.

`suggest` is the function an LLM replaces later. **Whatever replaces it must
still return a slot that `freeGaps` produced.**

The only thing that writes these results is `applyMoves` in
`lib/db/mutations.ts`, and it runs from a tap.

### The clock
`hooks/use-now.ts` owns one interval per granularity (`second`, `minute`),
started on first subscriber and stopped on last.

- `useNow(granularity)` / `useNowMinutes()` — re-renders. Returns `null`/`0`
  before hydration; callers render nothing time-dependent until then.
- **`subscribeToClock(granularity, onTick)`** — no re-render. For countdowns.
  Write to a DOM ref or a motion value. Used by the NOW card and Focus mode.

---

## 6. File map

```
app/
  (app)/        today inbox week done plan shutdown settings focus/[taskId]
  (onboarding)/ welcome login forgot reset setup
  api/sync      api/auth/callback   api/auth/sign-out
components/
  shared/  motion-provider tab-bar offline-banner sync-provider device-claim
           avatar-link theme-toggle task-sheet illustration toast
  today/   today-screen day-strip now-card quick-add empty-day
           overrun-banner needs-time day-ribbon(week only)
  auth/    login-screen forgot-screen reset-screen auth-bits
           welcome-carousel setup-steps
  inbox/ week/ done/ plan/ shutdown/ settings/ focus/
hooks/     use-now use-live-query use-sync use-profile use-wake-lock
lib/
  time/ schema/ theme.ts avatar.ts motion/presets.ts
  db/      dexie.ts mutations.ts
  sync/    merge.ts flush.ts apply.ts
  schedule/index.ts
  actions/ today.ts auth.ts profile.ts plan.ts
supabase/migrations/   11 migrations
tests/     unit/ integration/     129 tests
scripts/   verify-stage1 check-env verify-stage3 diagnose-admin build-illustrations.py
```

---

## 7. Design system

Tokens live in `app/globals.css` under `@theme inline` so a theme can override
colour, radius **and** font. **Four themes**, keyed on `[data-theme]` rather
than `.dark`, because two of them are dark. `.dark` is still applied to both
dark ones so Tailwind's `dark:` variant keeps working.

| Theme | Ground | Accent | Headings | Cards |
|---|---|---|---|---|
| `daylight` | `#ffffff` | `#2357d9` | Plus Jakarta 700 | 18px |
| `graphite` | `#111315` | `#f2a93b` | Space Grotesk 600 | 10px |
| `meadow` | `#f6f3ec` | `#2f6b4f` | Newsreader 500 | 14px |
| `forest` | `#0f1512` | `#4fa97a` | Newsreader 500 | 14px |

`meadow` is design direction A, "Paper Planner" — read off the swatch panel in
`Main.dc.html`. **`forest` is the only theme with no frame behind it**: it is
meadow on a dark ground, and that is marked in the CSS.

| Token | Daylight | Graphite |
|---|---|---|
| `--radius-card` | 18px | 10px |
| `--radius-now` | 24px in every theme — the one shape that does not change |
| `--radius-pill` | 999px | 999px |
| `--weight-heading` | 700 | 600 |

Full list in `DESIGN-TOKENS.md`.

### Motion
`lib/motion/presets.ts`. `LazyMotion` + `domAnimation` + `m` (never `motion`),
`MotionConfig reducedMotion="user"`.

**`NOW_CARD_LAYOUT_ID` is the only `layoutId` in the app.** Framer measures it
once and morphs it into Focus mode. Giving `layout` to list items as well is
what turns a long list to treacle.

### Illustrations
Built by `scripts/build-illustrations.py` — recolours the masters in
`design/illustrations-src/` to each theme's `--ink` and `--accent`, outputs
WebP to `public/ink/`. **36 illustrations across four themes + 3 icons,
699 KB.** The script reads the committed masters, so it is re-runnable:
adding a theme is one entry in `THEMES` and one command.

A browser fetches only the background-image whose `[data-theme]` rule applies,
so nobody downloads the other three sets.

---

## 8. Security

| Rule | Where |
|---|---|
| RLS `enable` **and** `force` on every table | migration 0002 |
| `user_id` from the session, never the payload | `lib/sync/apply.ts` |
| `service_role` grants restored and guarded | migration 0006 |
| CSP with per-request nonce, `strict-dynamic` | `middleware.ts` + `app/layout.tsx` |
| `unsafe-eval` dev only | `middleware.ts` |
| Auth gate in middleware, not per page | `middleware.ts` |
| Open-redirect guard on the session endpoint | `safeNext` in `api/auth/callback` |
| Sign-in failures never distinguish email from password | `lib/actions/auth.ts` |
| Reset confirms success for any valid address | `requestPasswordReset` |
| Password change signs out other sessions | `updatePassword` |

---

## 9. Environment and Supabase settings

`.env.example` documents every variable. Two shapes that have each cost an hour:

- **`NEXT_PUBLIC_SUPABASE_URL` must have no path.** A trailing `/rest/v1/`
  gives "Invalid path specified in request URL" from every call.
- **Keys are JWTs and start with `eyJ`.** One stray leading character gives
  "Invalid API key" and nothing says where. `npm run check:env` prints shape
  only, never values.

Dashboard settings the code depends on:

| Setting | Value |
|---|---|
| Auth → Providers → Email | Enabled, password sign-in on |
| Auth → Email Templates → **Magic Link** | `{{ .SiteURL }}/api/auth/callback?token_hash={{ .TokenHash }}&type=email` |
| Auth → Email Templates → **Reset Password** | `{{ .SiteURL }}/api/auth/callback?token_hash={{ .TokenHash }}&type=recovery&next=/reset` |

**Email links must not use PKCE.** People request a link on a laptop and open
it on a phone; the verifier is on the other device. "PKCE code verifier not
found in storage" is exactly that.

---

## 10. Gotchas — every one of these has already bitten

| Symptom | Cause | Rule it taught |
|---|---|---|
| Build fails: `next/font` → `Cannot read properties of null (reading '1')` | A Google Fonts fetch failed; the font it blamed changed between runs | Fonts are self-hosted in `app/fonts`. The build must not need the network |
| A chunk that exists 404s as `text/plain` | `next dev` and `next start` both read and write `.next` | Production builds into `.next-prod` via `scripts/prod.mjs` |
| Dev broken after a production run | A registered service worker kept serving its precache | `DevSwGuard` unregisters it in development |
| Blank middle on Today | `loading` gated on a network round trip | Screens read Dexie, never the network |
| The + button did nothing | CSP nonce minted but never applied, and set on the response instead of the request — React never hydrated | Next reads CSP off the **request** headers |
| `permission denied for table sync_log` | `authenticated` had SELECT but not INSERT | Use the `log_sync_mutation` SECURITY DEFINER function |
| Service-role reads returned empty | A blanket `revoke … from anon, authenticated` **also stripped service_role** | FORCE RLS was the wrong suspect; always check grants first |
| `where('dirty').equals(true)` returned nothing, forever | **IndexedDB has no boolean key type** | Never index a boolean in Dexie. v1 frozen, v2 removed them |
| Queue tests failed on `entity_id` | Queried an unindexed field | Dexie only queries indexed fields |
| Blank task sheet | A ternary querier made `useLiveQuery` resolve to a Promise | Queriers must be `async` |
| Timer frozen at 30:00, no way to start it | `useLiveQuery` returns `undefined` for *loading* **and** for *no rows* | Return `?? null` so the two states differ |
| Unscheduled day tasks invisible | Strip and Up next both filter `start_min !== null` | `toDay` sets no time; `NeedsTime` surfaces them |
| Three tasks all offered the same 4pm slot | `suggest` called per task against the same gaps | Push each accepted suggestion onto the busy list |
| Every production account in UTC | `Intl…timeZone` read inside a **Server Action** resolves on the server | The browser must post `tz` |
| Open redirect on `/api/auth/callback` | `new URL(next, origin)` ignores the origin when `next` is absolute | `safeNext` — one leading slash, reject `//` and `/\` |

---

## 11. Current state

### Built
Schema, RLS, triggers, 11 migrations · Dexie v2 · quick-add parser · sync queue
and merge · Today (strip, NOW card, up next, needs-time, overrun banner) ·
Inbox · Week · Done · Plan · Shutdown · Focus mode · Settings · profile with
name and avatar · onboarding carousel · theme switching · illustrations
pipeline · auth: password, Google, magic link, reset.

### Not built
- Weekly review + share card (1080×1350)
- Gestures: long-press, pull-to-add
- **Serwist service worker — no offline cold start yet**
- Google Calendar OAuth, web push *(blocked on Google Cloud setup)*
- Avatar crop UI (centre-crop for now)

### Decisions on record
| Decision | Reason |
|---|---|
| `chrono-node` measured (13 KB gz) then **rejected** | Behaviour, not size: the brief says never guess a time |
| Focus counts **this sitting**, not the planned slot | Open a 30m task 10m late and you still get 30m. The NOW card keeps the plan. They are allowed to disagree; `detectOverrun` reconciles them with a tap |
| Lunch is a **recurring break in `profiles`** | `break_start_min` / `break_length_min`, migration 0010. Length 0 = no break, so nobody loses an hour to a default. Rejected the calendar-event option because it cannot draw until the Google integration ships, which is blocked |
| Native `<input type="time">` ignores the `hour12` preference | Browsers render it in OS locale. Only a custom picker fixes it; not worth it |

### Open
- Remove `chrono-node` from `package.json`.
- `.env.example` was empty until Stage 9; confirm it matches the real `.env`.

---

## 12. Stage history

| Stage | What landed | Notes |
|---|---|---|
| 1 | Supabase project, 12 tables, 7 enums, RLS, triggers, authed round trip | `STAGE-1.md` · verify 30/30 |
| 2 | Dexie, quick-add parser, Zod schemas | `STAGE-2.md` · chrono-node rejected |
| 3 | Sync queue, merge, `/api/sync` | `STAGE-3.md` · migrations 0005, 0006 |
| 4 | Shell, theme, clock, Today | `STAGE-4.md` · CSP/hydration fix |
| 5 | Illustrations, auth, device claim | `STAGE-5.md` · token_hash fix |
| 6 | Daily loop, Today layout corrected to Option 1 | `STAGE-6.md` · day strip + NOW card |
| 7 | Planning layer on screen | `STAGE-7.md` · overrun banner, needs-time |
| 8 | Password auth + reset | `STAGE-8.md` · tz bug, open redirect |
| 9 | Git, `CLAUDE.md`, `.env.example`, Lunch break | this file · migration 0010 |
| 10 | Weekly review, share card, Meadow and Forest themes | `STAGE-7.md` · migration 0011 |
