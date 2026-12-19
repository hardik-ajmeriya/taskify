# Taskify — Stage 5 (part 1): illustrations, Inbox, sync wiring, auth

## Before this runs

In the Supabase dashboard:

| Where | Do this | Why |
|---|---|---|
| Authentication → URL Configuration → Redirect URLs | Add `http://localhost:3000/api/auth/callback` | Both doors land there. Without it the magic link bounces. |
| Authentication → Sign In / Providers → Email | **Confirm email OFF** | Already set in stage 1. `signInWithOtp` sends the link either way. |
| Authentication → Sign In / Providers → Google | Needs a Google Cloud OAuth client | **Not configured yet.** The button redirects to an error until it is. Magic link works today with no setup. |

**Supabase's built-in mailer is rate limited** to a handful of messages an hour,
which is fine for development and not for launch. A real SMTP provider is a
stage-7 item, not a stage-5 one.

## The illustration pipeline

`scripts/build-illustrations.py` — run it again whenever a theme token changes.

| Source pixel | Daylight | Graphite |
|---|---|---|
| Ink `#1A1A1A` | `#0F172A` | `#ECEDEE` |
| Green `#2F6B4F` | `#2357D9` | `#F2A93B` |
| White fill | `#FFFFFF` | `#111315` |
| Transparent | untouched | untouched |

6 MB → 452 KB. Alpha is never touched, so the hand-drawn antialiasing survives.

Three decisions worth keeping:

- **Recoloured offline, not with a CSS filter.** The architecture planned a
  static per-theme filter, but `invert()` fixes the ink and turns the green
  magenta. Doing it at build time means there is no filter in the app at all —
  nothing for anyone to animate by accident later.
- **White fills map to `--bg`, not to transparent.** The open-planner asset had
  an opaque `#F0F0F0` background that would have floated as a white card on
  Graphite. Mapping to `--bg` also keeps overlaps occluding: the note still
  sits in front of the tray.
- **`background-image`, not `<img>`.** A browser fetches only the rule that
  applies, so a Daylight user never downloads the Graphite copy. `<picture>`
  cannot do this, because the theme is a class and not a media query.

## Auth

| Piece | Note |
|---|---|
| `lib/actions/auth.ts` | Magic link, Google, sign out, `getSession` |
| `app/api/auth/callback/route.ts` | Both doors land here; exchanges the code |
| `middleware.ts` | **The gate lives here, not in pages** — so a new route is protected by existing, not by someone remembering |
| `app/(onboarding)/login` | Canvas copy, word for word. No password field anywhere. |
| `app/(app)/settings` | Sign out, theme switch, reachable from the avatar |

Google carries **sign-in scopes only** (`openid email profile`). The calendar
is a separate consent in stage 7, so someone who declines it still ends up with
a working account, and a new user does not meet one alarming consent screen as
the first thing they see.

## The device claim — the bug this prevents

`claimDeviceFor(userId)` runs in the app layout, above the sync provider.

| Case | What happens |
|---|---|
| Same user returns | Nothing |
| **First sign-in** | Local rows are **adopted**. Work done before signing in has no owner yet, so it becomes theirs. |
| **A different user signs in** | Dexie is **cleared**, cursor included |

Without the third case, the previous user's tasks would be pushed to the new
account on the next flush. That is a data leak, not a sync bug, and it is
invisible until two people share a phone.

## Sync, now actually running

`useSync`, mounted once in the app layout. Four triggers and no others: boot
(after `recoverStuckSending`), the `online` event (which also wakes entries
that exhausted their backoff), every 60s **while the tab is visible**, and
visibility change. No background sync — iOS has none, so nothing is promised
to happen while the app is closed.

## Still open

| # | |
|---|---|
| 1 | Task sheet — tapping a row does nothing |
| 2 | `/week` and `/done` still 404 |
| 3 | `/plan` — the one-card-at-a-time flow, and the "Plan my day" button that links to it |
| 4 | Onboarding carousel, now that six of its illustrations exist |
| 5 | Google provider not configured |
| 6 | No service worker, so no offline cold start |
