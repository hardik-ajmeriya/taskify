import { redirect } from 'next/navigation';
import { getProfile } from '@/lib/actions/profile';

/**
 * The only place that decides where someone lands. Signed out goes to the
 * carousel, a half-set-up account to the remaining steps, everyone else to
 * their day.
 */
export default async function Home() {
  const result = await getProfile();
  if (!result.ok) redirect('/welcome');
  if (!result.profile.onboarded_at) redirect('/setup');
  redirect('/today');
}
