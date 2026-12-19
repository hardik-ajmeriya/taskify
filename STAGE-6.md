# Taskify — Stage 6: the daily loop

## Run

```
npm run db:push     # 0009 onboarding
npm test
npm run dev
```

## Screens

| Route | What |
|---|---|
| `/welcome` | Three-card carousel, **public** — before sign-in, as the canvas has it |
| `/setup` | Calendar + reminders, both skippable |
| `/plan` | One card at a time |
| `/shutdown` | Done / Not done, then Day closed |
| `/focus/[taskId]` | Focus mode |

## A layout I had wrong, and fixed

Today was built as the 72px-an-hour ribbon. **Option 1 is not that.** Reading
`DlF1Today.dc.html` and `GrF1Today.dc.html` directly:

| | Option 1 (correct) | What I had |
|---|---|---|
| Day view | A 20px strip, whole day at a glance, hour label every 3h | Full 72px/hour ribbon |
| Hero | A large NOW card, 29px title, progress, Mark done | Nothing — just the ribbon |
| Greeting | 25px, −0.02em | 36px `--text-title` |

The ribbon is correct on **Week**, where comparing days is the point. On Today
it spent the whole screen on a timeline and left the current task as one block
among many. `DayRibbon` is unchanged and still used by Week.

Three tokens came out of reading those frames:

| Token | Daylight | Graphite | Why |
|---|---|---|---|
| `--radius-now` | 24px | 24px | **The NOW card does not follow `--radius-card`.** It is the one element whose shape is constant across the themes. |
| `--busy` | `#C3CAD6` | `#4A4F56` | Calendar blocks on the strip. Not surface, not border — an immovable meeting has to read as solid, not as chrome. |
| `--weight-heading` | 700 | 600 | Space Grotesk is heavier by eye, so Graphite's headings sit a step lighter. |

Strip positions are percentages, not the canvas's pixel offsets, so it survives
a 320px phone. At 390px it matches the frames exactly.

## Focus mode, and the rule it exists to honour

*"Timers never drive React state."*

The session's start timestamp lives in Dexie. The clock ticks once a second and
the handler writes **straight to two DOM refs** — the digits and the ring's
`stroke-dashoffset`. A running timer costs zero renders, which leaves the frame
budget for the shared-layout morph arriving at the same time.

`subscribeToClock()` was added to `use-now.ts` for this: the same single
interval every other subscriber uses, but imperative, so no re-render.

Remaining time is **derived from a timestamp**, never counted down, so a locked
screen, a backgrounded tab and a reload all resume correctly. That is also why
the wake lock failing is harmless — it says so once and carries on.

`layoutId` is on the NOW card and nothing else. Giving `layout` to list items
as well is what usually turns a long list to treacle.

## Commit-at-the-end, twice

Plan and Shutdown both accumulate decisions in component state and write in one
transaction at the button.

- "Change" has to undo the whole session, which it cannot if each swipe is
  already queued.
- Abandoning halfway leaves the day exactly as it was, rather than
  half-planned in a way nobody chose.
- Seven swipes become one batch, not seven queue entries.

## Deliberate deviations

| Thing | Canvas | Mine | Why |
|---|---|---|---|
| Plan entry | Only in the empty state | A `Plan` pill by the avatar, shown only when something is unplanned | A half-planned day otherwise has no way back into planning |
| Avatar on Today | Not present | Present | Settings is otherwise unreachable from the main screen |
| Shutdown entry | A push notification | Also a prompt on Today after the shutdown hour | Push needs an installed PWA on iOS; the screen cannot rely on it |

## Open question: the "Lunch" block

The frames show a dashed "Lunch" block on both the ribbon and the strip, with
no source label — unlike "Call: Parda Studio", which says Google Calendar.
**There is no break entity in the schema and no `tentative` flag on an event**,
so nothing in the data can produce it. Either breaks are a thing Taskify should
model, or that block is a calendar event drawn differently. Needs a decision
before the calendar work in stage 7.

## Still open

| # | |
|---|---|
| 1 | Suggestions, overrun and push-the-day are written and tested but not shown anywhere |
| 2 | Weekly review and the share card |
| 3 | Gestures screen: long-press and pull-to-add |
| 4 | Service worker — no offline cold start yet |
| 5 | Google Calendar and push, both blocked on cloud setup |
