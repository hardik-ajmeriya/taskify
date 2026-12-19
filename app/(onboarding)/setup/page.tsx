import { redirect } from 'next/navigation';
import { SetupSteps } from '@/components/auth/setup-steps';
import { getProfile } from '@/lib/actions/profile';

export default async function SetupPage() {
  const result = await getProfile();
  if (!result.ok) redirect('/login');
  // Already onboarded: nothing to do here, and re-running it would reset the
  // times someone deliberately changed in Settings.
  if (result.profile.onboarded_at) redirect('/today');

  return (
    <SetupSteps
      initialPlanAtMin={result.profile.plan_at_min}
      initialShutdownAtMin={result.profile.shutdown_at_min}
      hour12={result.profile.hour12}
    />
  );
}
