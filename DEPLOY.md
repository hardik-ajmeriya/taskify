# Deploying Taskify

One Supabase project, one Vercel project. The steps are in order because
several of them break the ones after.

## 1. Push

```bash
git push -u origin main
```

Only the first two commits are on GitHub; everything since Stage 8 is local.

## 2. Environment variables

In Vercel → Settings → Environment Variables, for **Production** and
**Preview**:

| Name | Value | Notes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<ref>.supabase.co` | **No path.** A trailing `/rest/v1/` gives "Invalid path specified in request URL" |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `eyJ…` | A JWT; one stray leading character gives "Invalid API key" |
| `SUPABASE_SERVICE_ROLE_KEY` | `eyJ…` | **Never** prefix with `NEXT_PUBLIC_`. Bypasses every RLS policy |
| `NEXT_PUBLIC_SITE_URL` | `https://<your-domain>` | No trailing slash |

`NEXT_PUBLIC_SITE_URL` is the one that is easy to skip and expensive to miss.
Without it, email links are built from the request's `Origin` header — and a
preview deployment would then mail links pointing at the preview.

## 3. Supabase redirect URLs

Authentication → URL Configuration:

- **Site URL**: `https://<your-domain>`
- **Redirect URLs**: add all of these

```
https://<your-domain>/api/auth/callback
https://<your-domain>/**
http://localhost:3000/api/auth/callback
```

The wildcard covers preview deployments only if you add
`https://<project>-*.vercel.app/**` as well. Add it if you want auth to work
on previews; leave it out if you would rather previews could not sign in.

## 4. Email templates

Authentication → Email Templates. Both must use `token_hash`, or a link
opened on a different device fails with "PKCE code verifier not found in
storage".

**Magic Link**

```
{{ .SiteURL }}/api/auth/callback?token_hash={{ .TokenHash }}&type=email
```

**Reset Password**

```
{{ .SiteURL }}/api/auth/callback?token_hash={{ .TokenHash }}&type=recovery&next=/reset
```

## 5. SMTP — do this before showing anyone

Authentication → Emails → SMTP Settings. The built-in sender is a few
messages an hour and is explicitly not for production; a client clicking
"sign up" during a demo gets nothing. Resend's free tier is 3,000 a month:

| Field | Value |
|---|---|
| Host | `smtp.resend.com` |
| Port | `465` |
| User | `resend` |
| Password | your Resend API key |
| Sender | `noreply@<your-domain>` |

## 6. Google OAuth

Authentication → Providers → Google needs the client ID and secret, and the
Google Cloud OAuth client needs this authorised redirect URI:

```
https://<ref>.supabase.co/auth/v1/callback
```

That is Supabase's callback, not the app's. The app's own
`/api/auth/callback` is where Supabase sends the user afterwards.

## 7. Migrations

```bash
npm run db:push
```

Eleven migrations. If this is a fresh project, run `npm run verify:stage1`
afterwards — 30 assertions covering schema, RLS and an authenticated round
trip.

## 8. After the first deploy

| Check | Expect |
|---|---|
| `/welcome` loads signed out | The carousel, three cards |
| Sign up with a password | Mail arrives from your SMTP sender, not Supabase's |
| Open the link on a phone | Lands on the app, not the PKCE error |
| DevTools → Application → Service Workers | `sw.js` activated |
| Offline, close the tab, reopen | The app loads from Dexie |
| Lighthouse → PWA | Installable |

## Things that are not set up

- **Google Calendar sync** needs its own OAuth scopes and a Cloud Console
  verification; `lib/supabase/admin.ts` exists for the sync route that will
  use it, and nothing imports it yet.
- **Web push** needs VAPID keys and a cron.
- **`pg_cron`** for reminders is planned, not enabled.
