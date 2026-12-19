import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';

/** Server client for Server Components, Server Actions and route handlers. */
export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // Called from a Server Component. Middleware refreshes the session.
          }
        },
      },
    },
  );
}

/**
 * The user id for the current request. Every mutation's user_id comes from
 * here, never from a payload — the single most likely way to build an IDOR
 * into an offline-first app.
 */
export async function requireUserId(): Promise<string> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new Error('Not authenticated');
  return data.user.id;
}
