import { TodayScreen } from '@/components/today/today-screen';
import { toDayKey } from '@/lib/time';

/**
 * A server shell around the client screen. The day is resolved here so a cold
 * load renders the right header immediately, and the client takes over from
 * Dexie.
 */
export default function TodayPage() {
  return <TodayScreen day={toDayKey(new Date())} />;
}
