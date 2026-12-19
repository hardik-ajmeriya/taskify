# Taskify — design tokens, extracted from the canvas

Source: "Taskify design directions" — https://claude.ai/artifact/Uvst2daw6tWp3wrdSBr5r2
Read 2026-12-18. 96 frames across 7 pages. `designSystems: []` — no design-system
artifact is attached, so every value below was read out of the frames' inline
styles. **Nothing here is invented.** Where the canvas does not state a value,
the row says so rather than guessing.

## What the canvas actually contains

| Page | Frames | What it is |
|---|---|---|
| `directions` | 3 | A, B, C — one Today screen each, with the palette and type legend |
| `screens` | 10 | Early hi-fi, Direction A styling |
| `options` | 6 | Layout options 1, 2, 3 — Focus card / Bento / Agenda journal |
| `full` | 18 | **Option 1, full app**, Paper styling |
| `premium` | 7 | Focus, suggestions, gestures, celebrations, review, share card |
| `graphite` | 22 | Option 1 full app + premium, Graphite styling |
| `daylight` | 22 | Option 1 full app + premium, Daylight styling |

`launch.page` is `graphite` — the canvas opens on the dark theme.

## Colour

Named for a Tailwind v4 `@theme` block. Daylight is `:root`, Graphite is `.dark`.

| Token | Daylight | Graphite | Paper (A) |
|---|---|---|---|
| `--color-bg` | `#FFFFFF` | `#111315` | `#F6F3EC` |
| `--color-surface` | `#F3F5F8` | `#1B1E22` | `#FFFDF8` |
| `--color-sunken` | `#F3F5F8` | `#17191C` | not stated |
| `--color-ink` | `#0F172A` | `#ECEDEE` | `#1F1D1A` |
| `--color-muted` | `#5B6474` | `#9BA1A8` | `#6B655B` |
| `--color-border` | `#E4E8EE` | `#2A2E33` | not stated |
| `--color-accent` | `#2357D9` | `#F2A93B` | `#2F6B4F` |
| `--color-accent-tint` | `#E3EBFC` | `#3A2E1A` | `#DCE9E0` |
| `--color-on-accent` | `#FFFFFF` | `#111315` | not stated |
| `--color-on-tint` | `#173D9E` | `#F7C77A` | not stated |

Notes read off the frames, not inferred:

- `--color-border` and `--color-on-tint` never appear in the palette legend; they
  appear only in use. I named them, the values are the canvas's.
- Daylight has no separate sunken colour — the dashed Lunch block uses
  `--color-surface` with a dashed border. Graphite uses `#17191C`, one step
  below its surface.
- The Inbox tab badge is `--color-ink` as the fill with `--color-bg` as the text,
  in both themes. It is deliberately not the accent.
- `#E6EBF2` (Daylight) and the Graphite equivalent are the canvas backdrop behind
  the phone mock. **Not an app token.** Do not ship it.

## Type

| | Daylight | Graphite | Paper (A) |
|---|---|---|---|
| Headings | Plus Jakarta Sans 700 | Space Grotesk 600 | Newsreader |
| Body | Plus Jakarta Sans 400/500/600 | Inter | Inter |
| Weights in use | 400, 500, 600, 700 | 400, 500, 600 | not stated |

Scale, identical across themes:

| Use | Size | Weight | Other |
|---|---|---|---|
| Screen title ("Today") | 36px | 700 | line-height 1.1, letter-spacing −0.01em |
| Direction heading | 40px | 700/600 | line-height 1.05 |
| Body paragraph | 15px | 400 | line-height 1.5 |
| Block title, input, button | 14px | 600 | |
| Date line, panel figures | 13px | 500/600 | |
| Block meta, hour label | 12px | 400 | meta at opacity .85 |
| Tab label | 11px | 500 / 600 active | |
| Badge count | 10px | 600 | |
| Eyebrow ("DIRECTION C") | 13px | 600 | uppercase, letter-spacing .08em |

## Radius — this is theme-dependent, not just colour

| Token | Daylight | Graphite | Paper (A) |
|---|---|---|---|
| `--radius-card` | `18px` | `10px` | `14px` |
| `--radius-block` | `12px` | `4px` | not stated |
| `--radius-control` | `12px` | `8px` | not stated |
| `--radius-pill` | `999px` | `999px` | `999px` |
| `--radius-swatch` | `8px` | `8px` | `8px` |
| device frame | `44px` | `44px` | `40px` (canvas `radius`) |

## Geometry — identical in every theme

| Thing | Value |
|---|---|
| Viewport | 390 × 844 |
| Screen side padding | 20px |
| Top padding (safe area) | 44px |
| **Day ribbon scale** | **72px per hour = 1.2px per minute** |
| Hour label column | 44px wide, right-aligned, 12px gap, `translateY(-7px)` |
| Block left offset | 56px |
| Timeline block | `left: 56px; right: 0` |
| **Block height** | `length_min × 1.2 − 4` (30m→32, 45m→50, 2h→140) |
| Now-line | `left: 48px`, 9px dot + 1.5px rule, colour `--color-ink` |
| Timeline wrapper | `margin: 28px 20px 0; height: 440px` |
| Progress bar | 6px tall, radius 3px, track `--color-border` |
| Quick-add bar | min-height 52px, `margin: auto 16px 8px`, `padding: 0 8px 0 16px` |
| Quick-add button | 40 × 40, `--radius-control` |
| Tab bar | `padding: 4px 8px 20px`, 1px top border, 48px min-height per tab |
| Button min-height | 44px |
| Icon sizes | 22px tabs (stroke 1.7) · 20px actions (stroke 2) · 16px checkbox (stroke 1.5) |
| Block padding | 10px 12px, or 6px 10px for a block under 36px |
| Block inner gap | 8px; title-to-meta gap 2px |
| Share card export | 1080 × 1350, frame 390 × 488, radius 24 |

The 4px subtracted from block height is the visual gutter between consecutive
blocks. It is in every frame, so it is intentional, not rounding.

## Not in the canvas

| Named in the architecture | Status |
|---|---|
| The 11 ink PNGs | Not present. No image asset appears in any frame — every illustration is inline SVG or absent. |
| Spacing scale as tokens | No scale. Values are 2, 4, 8, 10, 12, 16, 20, 28, 40 — consistent with a 4px base, but the canvas never declares one. |
| Shadow tokens | Only the mock's drop shadow, which is presentation. No in-app elevation anywhere. |
| Motion durations | None. The two "(animated)" frames are static stills. `lib/motion/presets.ts` has no source to copy from. |
