import { TabBar } from '@/components/shared/tab-bar';
import { OfflineBanner } from '@/components/shared/offline-banner';
import { SyncProvider } from '@/components/shared/sync-provider';
import { ToastProvider } from '@/components/shared/toast';
import { DeviceClaim } from '@/components/shared/device-claim';
import { getSession } from '@/lib/actions/auth';

/**
 * The app shell. Route groups give onboarding and the app two different
 * layouts — onboarding has no tab bar, the app always has one — without
 * either appearing in the URL.
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // Middleware already guarantees a session here; this is for the user id.
  const session = await getSession();
  return (
    <ToastProvider>
      <SyncProvider>
        {session ? <DeviceClaim userId={session.id} /> : null}
        <div className="flex min-h-dvh flex-col">
          <OfflineBanner />
          <main className="flex min-h-0 flex-1 flex-col">{children}</main>
          <TabBar />
        </div>
      </SyncProvider>
    </ToastProvider>
  );
}
