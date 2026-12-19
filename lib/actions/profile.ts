'use server';

import { createClient } from '@/lib/supabase/server';
import type { ThemeName } from '@/lib/theme';
import { Profile } from '@/lib/schema';

/**
 * The profile is the ONE write that is a Server Action rather than a queued
 * mutation, which the architecture's API table calls `saveSettings`.
 *
 * Why it is allowed to be the exception: a profile is not a syncable entity.
 * It has no `rev`, no `deleted`, and it is not in the SyncEntity enum, so it
 * cannot travel through /api/sync at all. There is exactly one row per user
 * and no merge to perform.
 *
 * The cost is that settings cannot be changed offline. The client covers that
 * by writing Dexie first and marking the change dirty; see hooks/use-profile.
 */

export type ProfilePatch = Partial<{
  display_name: string | null;
  avatar_url: string | null;
  tz: string;
  locale: string;
  theme: ThemeName;
  hour12: boolean;
  break_start_min: number;
  break_length_min: number;
  work_start_min: number;
  work_end_min: number;
  plan_at_min: number;
  shutdown_at_min: number;
  default_length_min: number;
  onboarded_at: string | null;
}>;

export type ProfileResult =
  | { ok: true; profile: Profile }
  | { ok: false; reason: 'unauthenticated' | 'unavailable'; message?: string };

export async function getProfile(): Promise<ProfileResult> {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { ok: false, reason: 'unauthenticated' };

  const { data, error } = await supabase.from('profiles').select('*').eq('id', auth.user.id).single();
  if (error || !data) return { ok: false, reason: 'unavailable', message: error?.message };

  const parsed = Profile.safeParse(data);
  if (!parsed.success) return { ok: false, reason: 'unavailable', message: 'profile failed validation' };
  return { ok: true, profile: parsed.data };
}

export async function saveProfile(patch: ProfilePatch): Promise<ProfileResult> {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { ok: false, reason: 'unauthenticated' };

  // The work window must stay coherent or the CHECK constraint rejects it, and
  // a rejected save with no message is worse than refusing it here.
  if (
    patch.work_start_min !== undefined &&
    patch.work_end_min !== undefined &&
    patch.work_end_min <= patch.work_start_min
  ) {
    return { ok: false, reason: 'unavailable', message: 'The day has to end after it starts.' };
  }

  const { data, error } = await supabase
    .from('profiles')
    .update(patch)
    // id comes from the session. A profile id in a payload is never read.
    .eq('id', auth.user.id)
    .select('*')
    .single();

  if (error || !data) return { ok: false, reason: 'unavailable', message: error?.message };

  const parsed = Profile.safeParse(data);
  if (!parsed.success) return { ok: false, reason: 'unavailable', message: 'profile failed validation' };
  return { ok: true, profile: parsed.data };
}
