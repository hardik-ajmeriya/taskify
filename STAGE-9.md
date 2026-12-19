# Stage 9 — offline cold start

Dexie has held the data since Stage 2. What was missing was anything to serve
the app shell, so closing the tab and reopening with no connection showed the
browser's offline page while the database sat there full.

## What was added

| File | Holds |
|---|---|
| `app/sw.ts` | The worker. Precaches the shell, caches the ink, refuses everything that writes |
| `next.config.ts` | `withSerwistInit`, disabled in development |
| `middleware.ts` | `worker-src 'self'` and `manifest-src 'self'` |
| `lib/theme.ts` | `THEME_BG`, so the OS chrome follows the theme |

## The CSP trap

`worker-src` falls back to `child-src`, then `script-src`, then `default-src`.
Our `script-src` carries `'strict-dynamic'`, **which makes CSP ignore every
host-source in that directive — `'self'` included**. So the fallback resolves
to a `script-src` that allows nothing by host, and `/sw.js` is blocked with an
error that points at `script-src` rather than at the worker. It is explicit
now.

## What the worker deliberately does not do

**It does not touch `POST /api/sync`.** Background Sync looks like the obvious
fit and is the wrong tool: the queue already lives in Dexie with its own
backoff, ordering and idempotency keys. A second retry mechanism that does not
share that state would reorder mutations and double-apply them. The worker
serves the shell; the app syncs.

**It does not cache Server Action responses.** They are POSTs, they carry the
session, and a stale one would seed Dexie with another user's day after a
sign-out. A read either reaches the network or it does not, and the screen
falls back to Dexie — the designed behaviour, not a failure.

## Caching

| Route | Strategy | Why |
|---|---|---|
| Any non-GET, anything under `/api/` | `NetworkOnly` | Listed first; Serwist takes the first match and `defaultCache` is broad enough to swallow these |
| `/ink/*` images | `CacheFirst`, 48 entries, 90 days | The filename carries the theme and is never edited in place, so a theme switch offline still draws |
| Everything else | `defaultCache` | Serwist's Next defaults |

The navigation fallback is `/today`, not an offline page. A cold start with no
connection lands on the real screen reading Dexie. That is the difference
between an offline-first app and an app with an offline page.

## Disabled in development

A worker that precaches the dev bundle serves yesterday's JavaScript after
every edit, and the hour lost to that is always spent blaming something else.
`disable: process.env.NODE_ENV === 'development'`.

**This means the service worker cannot be tested with `npm run dev`.** It only
exists after `npm run build && npm start`.

## Theme colour

The manifest can carry one `theme_color`, so an installed PWA showed a
near-black status bar to a Daylight user. The blocking theme script now writes
`<meta name="theme-color">` from `THEME_BG`, and the picker updates it.
