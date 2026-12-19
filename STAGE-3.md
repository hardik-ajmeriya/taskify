# Taskify — Stage 3: sync

88 unit and integration tests pass. `npm run typecheck:lib` is clean.
The tests were written before the implementation, as the board asks.

## Files

| Path | Lines | What it is |
|---|---|---|
| `tests/integration/queue.test.ts` | 414 | 18 tests — the queue state machine end to end |
| `tests/unit/merge.test.ts` | 174 | 17 tests — every conflict rule |
| `lib/sync/merge.ts` | 131 | The conflict rules |
| `lib/sync/flush.ts` | 300 | The flusher, single-flight, backoff, recovery |
| `lib/sync/apply.ts` | 215 | The server half — no Next import, so it is scriptable |
| `app/api/sync/route.ts` | 47 | Auth, validate, hand off |
| `scripts/verify-stage3.ts` | 230 | 8 groups against the real project |

## What the tests caught

Writing them first paid for itself once already: `clearDirty` queries
`queue.where('entity_id')`, and the store had no such index. Thirteen tests
failed with `KeyPath entity_id on object store queue is not indexed`. In a
browser that surfaces as sync appearing to work while rows stay dirty forever —
the kind of bug you find in week six, not week four.

## The five scenarios, and what each one pins down

| Scenario | What it asserts |
|---|---|
| Write with no network | Row and queue entry land in **one** Dexie transaction. A crash between the two is impossible — that gap is how an offline app loses a write. |
| Reconnect and flush | One request, not two. `since` goes out, `serverRev` comes back, rows go clean, clock skew is recorded. |
| Duplicate POST | The mutation id is stable across retries. Two concurrent flushes send the queue once (`maxInFlight === 1`). |
| Rejected mutation | Entry is dropped, never retried forever; the server's truth is merged in; the user is told once. Accepted siblings are unaffected. |
| Force-quit mid-flush | Entries are left in `sending`. `recoverStuckSending` finds them on boot. A dirty row is never left with no entry to clean it. |

## Where I departed from the board, and why

| Thing | Board | Mine | Reason |
|---|---|---|---|
| "Per field, not per row" | stated as the model | Asymmetric rules are per field; symmetric ones are per row | The data model carries **one `updated_at` per row**, so title, notes, day, start_min and length_min cannot be merged independently — there is no timestamp to compare them on. The rules that genuinely are per field are delete-wins, done-wins and the fractional index, and those are exactly the cases where losing a value is harmful rather than annoying. Per-field timestamps are the fix if the symmetric fields ever collide in practice. Documented at the top of `merge.ts` rather than left as a quiet mismatch. |
| Backoff "then idle" | 2s, 8s, 30s, 2m, then idle | Same, and `readyQueue` now *excludes* idle entries unless `includeIdle` | As first written, a null `next_attempt_at` read as "ready", so an exhausted entry would retry on every tick — the opposite of idle. `includeIdle: true` is what the `online` event passes. |
| Tie on `updated_at` | not covered | Remote wins | Two devices comparing the same pair of timestamps must reach the same answer, or each keeps its own and they never converge. |
| `done_at` on a double completion | not covered | The **earlier** of the two | A completion is a fact with a first moment. Taking the later one would let a sync move it. |
| Mutations the server neither applies nor rejects | not covered | Back to `retry` | Otherwise a partial server response silently drops writes. |
| Batch cap | `mutations` max 500 in the schema | Flusher slices at 500 and leaves the rest queued | The schema cap would otherwise turn a 520-entry queue into a permanent 400. |

## Two things to know before Stage 4

**1. `pullChanges` is N+1 by entity, not by row.** One query per entity type
present in the window, plus one for the log. That is 1–6 queries per sync,
which is fine. If the window ever gets large, the 1000-row log cap is the thing
that will bite first — a device offline for a month comes back to a truncated
window and needs a full refetch path. Not built. Worth a stage-4 decision.

**2. `applySync` runs the user's own client, so RLS does the authorisation.**
`verify-stage3.ts` proves B pulls nothing of A's. The service role is never
used on this path, which is why RLS is load-bearing rather than decorative.

## Run

```
npm install --save-dev @types/node@^22
npm install next@^15 react@^19 react-dom@^19
npm test
npm run verify:stage3
```
