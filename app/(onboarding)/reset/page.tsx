import { redirect } from 'next/navigation';
import { getSession } from '@/lib/actions/auth';
import { ResetScreen } from '@/components/auth/reset-screen';

/**
 * Reached only through the recovery link, which verifyOtp has already turned
 * into a session. No session means the link expired, was used, or someone
 * typed the URL — all of which belong back at /forgot rather than at a form
 * that cannot work.
 */
export default async function ResetPage() {
  const session = await getSession();
  if (session === null) {
    redirect('/forgot?error=' + encodeURIComponent('That reset link has expired. Ask for a new one.'));
  }
  return <ResetScreen email={session.email} />;
}
