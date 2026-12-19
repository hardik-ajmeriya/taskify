# Stage 7 — the planning layer

`suggest`, `detectOverrun` and `pushDay` were written and tested in Stage 3 and
rendered nowhere. This stage puts them on screen without breaking constraint 8.

## The rule that shaped every decision here

> Suggestions and "push the day" return objects, never writes. Nothing moves
> without the user's tap.

Each of the three functions stays pure. The writes live in exactly one new
place, `applyMoves` in `lib/db/mutations.ts`, and it runs from a tap.

## What was added

| Piece | File | Does |
|---|---|---|
| `applyMoves` | `lib/db/mutations.ts` | Turns `Move[]` into writes. One `writeTask` per move, so a half-applied push is still a consistent day |
| `OverrunBanner` | `components/today/overrun-banner.tsx` | "Running 15m over. Push the rest of the day? 3 moved later · 1 to Inbox." |
| `NeedsTime` | `components/today/needs-time.tsx` | Day tasks with no `start_min`, each with a suggested slot as a tappable chip |

## Two bugs this closed

**Unscheduled day tasks were invisible.** Both the strip and Up next filter on
`start_min !== null`. Anything sent to the day without a time (which is what
`toDay` does) sat in the database and rendered nowhere. `NeedsTime` is where
they surface.

**Suggestions would have collided.** Calling `suggest` per task against the
same `freeGaps` result offers three 1-hour tasks the same 4pm slot. Each
accepted suggestion is pushed onto the busy list before the next is computed.

## Decisions

| Decision | Why |
|---|---|
| Overrun is detected on **Today**, not in Focus | Someone who has lost track of time is not looking at the timer. The banner has to be waiting when they come back |
| The banner itemises consequences | A button labelled "Push the day" that quietly sends two tasks to the Inbox is trusted exactly once |
| Dismissal is local state, not a write | The overrun is still true. Recording "they said no" would stop the banner returning after a reload |
| `to_tomorrow` moves land with **no time** | A pushed task has lost its slot; inventing one on a day nobody has looked at is a guess |
| Overrun recomputes on `nowMin` | Minute granularity, one clock, no new interval |

## Focus vs the schedule (Option C)

The NOW card counts the task's **planned** slot. Focus counts **this sitting**,
which begins when the screen opens. Open a 30-minute task ten minutes late and
you still get thirty minutes.

They are allowed to disagree. Rewriting `start_min` on entry to Focus (Option
B) would have made them agree at the cost of a write nobody asked for.
`detectOverrun` is what reconciles the two — with a tap.

## Still open

- The **Lunch block** in the design frames. Dashed, unlabelled, and nothing in
  the data model can produce it: there is no break entity and no `tentative`
  flag on an event. Needs a decision before the strip is final.
- `suggest` is the function an LLM replaces later. Whatever replaces it must
  still return a slot that `freeGaps` produced.
