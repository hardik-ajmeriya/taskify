import { redirect } from 'next/navigation';
import { SettingsScreen } from '@/components/settings/settings-screen';
import { getSession } from '@/lib/actions/auth';

export default async function SettingsPage() {
  const session = await getSession();
  // Middleware guarantees this, but the screen needs the id and a non-null
  // assertion here would be a lie waiting to become a crash.
  if (!session) redirect('/login');

  return <SettingsScreen email={session.email} userId={session.id} />;
}
