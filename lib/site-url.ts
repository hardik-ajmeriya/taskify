import 'server-only';

/**
 * The absolute origin to build email links against.
 *
 * `headers().get('origin')` was the only source, and it is not guaranteed.
 * A request without an Origin header made `emailRedirectTo` the relative
 * string "/api/auth/callback", and Supabase sends whatever it is given — so
 * the failure is a dead link in somebody's inbox, found days later by a user
 * who cannot sign in, not an error in a log.
 *
 * Order matters:
 *   1. NEXT_PUBLIC_SITE_URL   — set this in production. The canonical domain,
 *                               and the only one that survives a preview
 *                               deployment sending mail for the real site.
 *   2. VERCEL_PROJECT_PRODUCTION_URL — the production domain, on Vercel.
 *   3. VERCEL_URL             — this deployment, for previews.
 *   4. The Origin header      — local development.
 *
 * It throws rather than returning a relative string. A build that cannot
 * work out its own address should fail loudly at the first email, not post
 * broken links quietly.
 */
export function siteUrl(originHeader: string | null): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL;
  if (configured !== undefined && configured !== '') return strip(configured);

  const production = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (production !== undefined && production !== '') return `https://${strip(production)}`;

  const deployment = process.env.VERCEL_URL;
  if (deployment !== undefined && deployment !== '') return `https://${strip(deployment)}`;

  if (originHeader !== null && originHeader !== '') return strip(originHeader);

  throw new Error(
    'Cannot determine the site URL. Set NEXT_PUBLIC_SITE_URL to the canonical origin, e.g. https://taskify.example.com',
  );
}

/** No trailing slash, so callers can concatenate a path without doubling it. */
function strip(value: string): string {
  return value.replace(/\/+$/, '');
}
