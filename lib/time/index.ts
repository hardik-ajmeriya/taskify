/**
 * The ONLY place in Taskify that converts between clock time and
 * minutes-from-local-midnight. Nothing else in the app does this arithmetic.
 *
 * Why this file exists: timezone bugs come from this conversion being
 * copy-pasted into four components. Tasks carry `start_min` / `length_min`
 * (minutes from LOCAL midnight) so a 3pm task is still 3pm after a flight.
 * Only calendar events, which are real instants, use timestamptz.
 */

export type Minutes = number; // 0..1439 for a start, 5..1440 for a length

export const MINUTES_IN_DAY = 1440;

/** Minutes from local midnight for a Date, in the browser's own zone. */
export function minutesFromMidnight(d: Date): Minutes {
  return d.getHours() * 60 + d.getMinutes();
}

/**
 * Minutes from midnight for a Date as seen in an arbitrary IANA zone.
 * Used server-side, where the process runs in UTC but the user is not.
 */
export function minutesFromMidnightInZone(d: Date, timeZone: string): Minutes {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  return (hour % 24) * 60 + minute;
}

/** 'YYYY-MM-DD' for a Date in the browser's own zone. Never toISOString(). */
export function toDayKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** 'YYYY-MM-DD' for a Date as seen in an IANA zone. */
export function toDayKeyInZone(d: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

/**
 * A local Date for (dayKey, startMin). Built field by field so it lands on the
 * wall clock the user sees, which is the behaviour a DST day depends on.
 */
export function dayKeyAndMinutesToDate(dayKey: string, startMin: Minutes): Date {
  const [y, m, d] = dayKey.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d, Math.floor(startMin / 60), startMin % 60, 0, 0);
}

/** 540 -> '9:00 am' (hour12) or '09:00'. The only formatter the UI calls. */
export function formatMinutes(min: Minutes, hour12 = true): string {
  const h24 = Math.floor(min / 60) % 24;
  const m = min % 60;
  if (!hour12) return `${String(h24).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${h24 < 12 ? 'am' : 'pm'}`;
}

/** 95 -> '1h 35m'. 60 -> '1h'. 30 -> '30m'. Matches the design copy exactly. */
/**
 * A running clock: `24:58`, or `1:04:58` once it passes the hour.
 *
 * This is the only place seconds are formatted. It takes MILLISECONDS, not
 * minutes, because the countdown is derived from a timestamp difference — a
 * paused tab, a locked phone or a reload all resume at the right number
 * instead of drifting, which is exactly what counting down a variable cannot
 * promise.
 */
export function formatStopwatch(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  const ss = String(sec).padStart(2, '0');
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${ss}`;
  return `${m}:${ss}`;
}

export function formatDuration(min: Minutes): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

/** Monday of the week a dayKey falls in, as a dayKey. Weeks start Monday. */
export function weekStartOf(dayKey: string): string {
  const d = dayKeyAndMinutesToDate(dayKey, 0);
  const shift = (d.getDay() + 6) % 7; // Sunday 0 -> 6
  d.setDate(d.getDate() - shift);
  return toDayKey(d);
}

export function addDays(dayKey: string, days: number): string {
  const d = dayKeyAndMinutesToDate(dayKey, 0);
  d.setDate(d.getDate() + days);
  return toDayKey(d);
}

export function clampToDay(min: Minutes): Minutes {
  return Math.max(0, Math.min(MINUTES_IN_DAY, Math.round(min)));
}

export function roundTo5(min: number): Minutes {
  return Math.round(min / 5) * 5;
}
