# Stage 8 — email and password auth

Password sign-in and sign-up alongside the existing magic link and Google,
plus a reset flow. Decisions taken with Hardik before building: password
primary, Google secondary, magic link behind a text button, reset built now
rather than deferred.

## Why reset was not deferred

Shipping password auth without it means a user who forgets a password has no
way back into their own data. The magic link is a partial escape hatch, but it
only works if they still have the inbox and remember that the button exists.

## Files

| File | Holds |
|---|---|
| `lib/actions/auth.ts` | `signInWithPassword`, `signUpWithPassword`, `requestPasswordReset`, `updatePassword` |
| `components/auth/auth-bits.tsx` | Shared field, submit, divider, Google mark, `browserTz()` |
| `components/auth/login-screen.tsx` | Rebuilt: sign-in / sign-up toggle in one screen |
| `components/auth/forgot-screen.tsx` | Ask for a reset link |
| `components/auth/reset-screen.tsx` | Set the new password |
| `app/(onboarding)/forgot`, `app/(onboarding)/reset` | Their routes |

## Two bugs found while building

**Every production account had the wrong timezone.** `sendMagicLink` read
`Intl.DateTimeFormat().resolvedOptions().timeZone` inside a Server Action, so
it resolved on the *server* — UTC on Vercel — and `handle_new_user` wrote that
into `profiles.tz`. Since the whole app is minutes-from-local-midnight, every
day boundary for a real user would have been 5h30m out. Invisible in dev,
where the server runs in the user's own zone. The browser now posts `tz` and
the action validates its shape.

**Open redirect on the callback.** `new URL(next, origin)` ignores the origin
when `next` is absolute, so
`/api/auth/callback?token_hash=…&next=https://evil.example` would verify the
token, set the session cookie, and then redirect off-site. On the endpoint
that establishes a session, that is as bad as an open redirect gets. `safeNext`
now rejects anything but a single-leading-slash relative path — `//host` and
`/\host` included.

## Security decisions

| Decision | Why |
|---|---|
| Minimum length enforced in the action, not only in Supabase | The dashboard setting can be changed by anyone with access |
| Sign-in failure says "email and password do not match" | Distinguishing the two is an account-enumeration oracle |
| `/forgot` reports success for any valid address | Same oracle, and this endpoint is unauthenticated |
| Sign-up relies on Supabase returning a user with empty `identities` for an existing address | Supabase does not error there, on purpose; the screen says "check your email" either way |
| `updatePassword` ends with `signOut({ scope: 'others' })` | A reset prompted by someone else knowing the old password is theatre if their session survives |
| Confirm field checked server-side too | A mismatch caught only in the browser is not caught |
| `/reset` is public in middleware | An expired link should explain itself, not show a bare sign-in form |

## Supabase settings this needs

1. **Authentication → Providers → Email** — enabled, with password sign-in on.
2. **Authentication → Email Templates → Reset Password** — the link must be:

```
{{ .SiteURL }}/api/auth/callback?token_hash={{ .TokenHash }}&type=recovery&next=/reset
```

Same reason as the magic link in Stage 5: people ask for a reset on a laptop
and open it on a phone, and PKCE cannot cross devices.

3. **Confirm email** — either setting works. On, sign-up shows "check your
   email"; off, it signs straight in.
