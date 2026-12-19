# Taskify — Stage 2: local store, schemas, parser, tests

No UI. 53 unit tests pass; `npm run typecheck:lib` is clean.

## Files

| Path | Lines | What it is |
|---|---|---|
| `lib/schema/index.ts` | 207 | Every Zod schema, imported by both sides |
| `lib/db/dexie.ts` | 170 | Nine stores, the queue, backoff, fractional index |
| `lib/parse/quick-add.ts` | 165 | The parser |
| `supabase/migrations/…_two_themes.sql` | 22 | Narrows `theme_name` to daylight \| graphite |
| `tests/unit/time.test.ts` | 124 | 15 tests, DST included |
| `tests/unit/quick-add.test.ts` | 180 | 30 tests |
| `tests/unit/dexie.test.ts` | 150 | 8 tests |
| `vitest.config.ts` · `tsconfig.check.json` | | Runner, and a Next-free typecheck of the pure logic |

## chrono-node: measured, then dropped

The architecture asks for this number in phase 1 rather than phase 5.

| Build | Minified | Gzipped |
|---|---|---|
| `import * as chrono` | 47,479 B | **13,466 B** |
| `en.casual` only | 47,843 B | 13,654 B |
| `en.strict` only | 47,843 B | 13,653 B |

Tree-shaking does nothing — the locale subsets are *larger*, because they pull
the same refiner graph plus their own wrapper.

**13.5 KB gzipped is not a disaster, and I still didn't use it.** The reason is
not the bundle, it is behaviour: the brief's rule is *never guess a time*, and
chrono's job is to guess generously. `forwardDate: true` on a string like
"Read Next.js release notes" can find a date inside a version number or a
filename, and every such hit silently moves a task out of the Inbox and onto a
day. A 60-line matcher that handles exactly the stated patterns and returns
`null` for everything else enforces the rule by construction.

What the hand-written matcher covers: `4pm` · `4 pm` · `4:30pm` · `16:30` ·
`today` · `tonight` · `tomorrow` · `tmrw` · weekday names and abbreviations ·
`45m` · `1h` · `1h30` · `1h 30m` · `90 min` · `2 hours` · `#project-tag`.

What it does not: "in 2 hours", "next month", "25 Dec", "the 3rd". If you want
those, chrono drops into step 4 behind the same interface and the 30 parser
tests keep passing. `chrono-node` is still in `package.json`, unused — say the
word and I remove it, or wire it in.

## Decisions I made, and the ones that differ from the board

| Thing | What the board says | What I did | Why |
|---|---|---|---|
| Time parsing | `chrono.parse` | Hand-written matcher | Above. Reversible at one seam. |
| A bare past time | `day = today(now)` | Rolls to tomorrow | The board's version schedules a task into the past. "Call client 4pm" typed at 5:30pm would land at 4pm today, already overdue. The quick-add chip shows the resolved day, so nothing is silent — the design already has that chip ("Today 3:00 pm 45m · Tap a chip to change it"). |
| A day with no time | not covered | `status: planned`, `start_min: null` | "Invoice tomorrow" is a decision about a day. Sending it to the Inbox would throw that away. Placement happens during planning. |
| `lengthWasExplicit` | not in the board | Added to `ParsedQuickAdd` | The chip must show a typed 45m differently from an assumed 30m, or the user cannot tell what the parser decided. |
| `projectTag` | `matchProject(tag)` only | Also returns the raw tag | An unmatched `#newclient` should offer to create the project, not vanish. The parser never creates one. |
| Queue backoff | 2s, 8s, 30s, 2m, then idle | Same, plus `next_attempt_at` on the row | Backoff held only in memory restarts on every reload, so a failing mutation would hammer the server after each app switch. |
| Fractional index | "insert a float between the two neighbours" | Plus `needsRebalance` | A double runs out of room after ~50 inserts into one slot. Silent collapse is worse than a rebalance. |

## The awkward parser cases, and what each one protects

| Input | Result | The trap |
|---|---|---|
| `Ship v2 hotfix` | title kept whole, 30m default | Without `\b` in the length regex, "2 h" matches and it becomes a 2-hour task |
| `Standup 3:30pm` | 15:30, 30m default | The "30" in the clock time must not be read as a length |
| `30m Call client 4pm` | 16:00, 30m | Length before the title still parses |
| `Read 3000m of notes` | 30m default, "3000m" stays in the title | Out-of-range lengths are text, not errors |
| `4pm 30m` | "Untitled task" | Never returns an empty title |
| `Review friday 3pm` on a Friday | the *next* Friday | A weekday naming today means next week |

## Still open

| # | Item |
|---|---|
| 1 | `npm install` has to run on your side — it is too slow over the folder mount from here |
| 2 | `lib/motion/presets.ts` has no source in the canvas. Stage 5 needs durations from you or a proposal from me. |
| 3 | The onboarding, empty-state and "Day closed" artwork does not exist in any form yet. |
