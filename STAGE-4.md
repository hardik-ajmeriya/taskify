# Taskify — Stage 4: app shell, theme system, one clock, Today

The first stage with something to look at.

## Install before running

```
npm install motion tailwindcss @tailwindcss/postcss
npm install --save-dev @types/react @types/react-dom
npm run dev
```

Then open http://localhost:3000 — it redirects to /today.

Everything else typechecks now; `npm run typecheck:lib` is clean and the only
remaining `tsc` errors are the missing `motion` and React type packages above.

## Files

| Path | What it is |
|---|---|
| `app/globals.css` | The token layer. Colour, radius **and font** per theme. |
| `app/layout.tsx` | Fonts, the blocking theme script, the motion provider |
| `app/(app)/layout.tsx` | Tab bar + offline banner. Onboarding gets a different layout, neither in the URL. |
| `app/(app)/today/page.tsx` · `components/today/today-screen.tsx` | Today |
| `components/today/day-ribbon.tsx` | 72px/hour, now-line, blocks |
| `components/today/quick-add.tsx` | The field, the preview chip, the one-transaction write |
| `components/today/empty-day.tsx` | Empty state, original artwork |
| `components/shared/tab-bar.tsx` · `offline-banner.tsx` · `motion-provider.tsx` | Shell |
| `hooks/use-now.ts` | One clock, two granularities |
| `hooks/use-live-query.ts` | Dexie to React |
| `lib/motion/presets.ts` | **A proposal** — see below |
| `lib/theme.ts` | Theme names, cookie, the inline script |
| `lib/actions/today.ts` | `getToday`, the only read path for this screen |
| `middleware.ts` | Session refresh + CSP with a nonce |
| `next.config.ts` · `postcss.config.mjs` | Config |

## How the no-flash theme works

1. `THEME_SCRIPT` runs **blocking, in `<head>`, before paint**. It reads the
   cookie; on a first visit it falls back to `prefers-color-scheme` rather than
   forcing dark on someone whose phone says light.
2. It sets `.dark` and `data-theme` on `<html>`.
3. React never owns the theme, so there is no first render in the wrong one to
   correct. **It is not animated — that is precisely why there is no flash.**
4. The script is inline, so it gets a **per-request CSP nonce** from
   `middleware.ts`. `unsafe-inline` would have been shorter and would have
   allowed every injected script in the app.

Tokens use `@theme inline` so a utility emits `var(--bg)` rather than baking the
literal, which is what lets `.dark` override colour, radius and font at runtime.

## Fonts: what your "accept the fetch" decision actually bought

Graphite is the default, so **Space Grotesk and Inter preload; Plus Jakarta Sans
does not** (`preload: false`). A user who never switches theme never downloads
it. Switching costs one lazy fetch, with `display: swap` so text stays visible.

## Motion presets are a proposal, not a transcription

The canvas has no motion spec — its two "(animated)" frames are static stills
with no durations or easings anywhere. So `lib/motion/presets.ts` is derived
from the intent of your stage-5 motion table:

| Name | Duration | Used for |
|---|---|---|
| `instant` | 120ms | A state flip that should not read as motion |
| `fast` | 180ms | Chips, toggles, a card lifting under a finger |
| `base` | 240ms | The default — sheets, list items, entrances |
| `slow` | 360ms | A screen-level change the eye should follow |
| `reveal` | 520ms | The one celebratory beat: Day closed |

Easing `standard` is `cubic-bezier(0.2, 0, 0, 1)` — decelerating, so things
arrive calmly and leave quickly. Drag release is a spring, because a finger
expects momentum.

**Correct these now rather than in stage 9.** Every component reads them, so a
change here moves the whole app.

## Where the architecture's rules are enforced in code, not comments

| Rule | Where |
|---|---|
| Only transform, opacity, clip-path | Progress bar is `scaleX` not `width`; now-line is `translateY` not `top`; banner is `y` not height |
| Timers never drive React | `use-now.ts` owns one interval per granularity, via `useSyncExternalStore` |
| One clock app-wide | Module-level singleton; starts on first subscriber, stops on last |
| Writes never go through Server Actions | `quick-add.tsx` writes Dexie + queue in one transaction; `getToday` is read-only |
| Reads seed Dexie, screens read Dexie | `today-screen.tsx` seeds once per day change, then `useLiveQuery` |
| 44px targets | `button, a[role=button] { min-height: 44px }` in base layer |

## Decisions I made

| Thing | Choice | Why |
|---|---|---|
| Default theme | Graphite, but `prefers-color-scheme` wins on a first visit | `canvas.json` opens on graphite. Forcing dark on a light-mode phone is a worse first impression than either default. |
| Seeding vs local edits | A `dirty` row is never overwritten by `getToday` | Otherwise a background refresh silently discards an unsynced edit — the exact data loss the whole queue exists to prevent. |
| Ribbon window | Fixed 09:00–18:00 for now | The canvas shows 9–3 with no scroll. Real work needs the window to come from `work_start_min`/`work_end_min` and to scroll. Stage 5. |
| Empty-state artwork | Original inline SVG | No frame in the canvas references an image. Drawn as an empty ribbon with one hour marked — literally what the screen is waiting to be filled with. `currentColor` throughout, so it themes for free. |
| `useLiveRows` | Distinguishes loading from empty | Rendering "Nothing planned yet" during the first Dexie read is a real flash of wrong content. |

## Known gaps, for Stage 5

| # | Gap |
|---|---|
| 1 | `/inbox`, `/week`, `/done` and `/plan` are linked from the tab bar and do not exist yet — they will 404 |
| 2 | No auth gate. `getToday` throws "Not authenticated" with no login screen to send you to. |
| 3 | The ribbon window is hardcoded, and does not scroll to the now-line on open |
| 4 | Tapping a block does nothing — the task sheet is Stage 5 |
| 5 | Nothing calls `flush()` yet, so quick-add writes sit in the queue. Wiring it needs the online listener and the 60s visible-tab timer. |
| 6 | No service worker, so no offline cold start. Serwist is still unbuilt. |
