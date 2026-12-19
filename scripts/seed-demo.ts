/**
 * A realistic week of demo data, for seeing the app with something in it.
 *
 *   npm run seed:demo -- you@example.com
 *   npm run seed:demo -- you@example.com --clear
 *
 * Every row it writes is tagged, so --clear removes exactly what it made and
 * nothing the user typed themselves. Tasks carry the tag in `notes`; projects
 * are matched by name.
 *
 * The week is built so no two days look alike, because a demo where every day
 * is 100% tells you nothing about whether the screens actually work:
 *
 *   Mon  heavy and nearly cleared      a good day
 *   Tue  full, one task pushed out     "moved to next week" has something
 *   Wed  the best day                  everything done, the review's peak
 *   Thu  meetings eat it               calendar events, little finished
 *   Fri  half done, one overran        a focus session longer than its task
 *   Sat  light, one thing              a quiet day, not an empty one
 *   Sun  nothing planned               the empty-day state still has to work
 *
 * Plus: two Inbox tasks with no day, one task on today with no time (so
 * "Needs a time" has something), and a break set on the profile.
 */

import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!URL || !SERVICE) {
  console.error('Missing env. See .env.example.');
  process.exit(1);
}

const arg = process.argv[2];
const clear = process.argv.includes('--clear');

if (arg === undefined || arg.startsWith('--')) {
  console.error('Usage: npm run seed:demo -- you@example.com [--clear]');
  process.exit(1);
}
const email: string = arg;

const TAG = '[demo]';
/** The stand-in calendar account the demo events hang off. */
const DEMO_CALENDAR = 'demo@taskify.local';
const admin = createClient(URL, SERVICE, {
  auth: { autoRefreshToken: false, persistSession: false },
});

// ------------------------------------------------------------------ dates --

/** Monday of the current week, as YYYY-MM-DD in local time. */
function mondayOfThisWeek(): string {
  const now = new Date();
  const dow = (now.getDay() + 6) % 7; // 0 = Monday
  now.setDate(now.getDate() - dow);
  return toKey(now);
}

function toKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function addDays(key: string, days: number): string {
  const d = new Date(`${key}T00:00:00`);
  d.setDate(d.getDate() + days);
  return toKey(d);
}

/** A local wall-clock time on a day, as an ISO timestamp. */
function at(day: string, min: number): string {
  const d = new Date(`${day}T00:00:00`);
  d.setMinutes(min);
  return d.toISOString();
}

// ------------------------------------------------------------------- main --

async function main() {
  const { data: list, error: listError } = await admin.auth.admin.listUsers();
  if (listError) throw listError;

  const user = list.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
  if (!user) {
    console.error(`No account for ${email}. Sign up in the app first.`);
    process.exit(1);
  }
  const uid = user.id;
  console.log(`User ${email} → ${uid}`);

  // ------------------------------------------------------------ clear ----
  const { data: demoProjects } = await admin
    .from('projects')
    .select('id')
    .eq('user_id', uid)
    .in('name', PROJECTS.map((p) => p.name));

  await admin.from('tasks').delete().eq('user_id', uid).like('notes', `${TAG}%`);

  const { data: demoAccount } = await admin
    .from('calendar_accounts')
    .select('id')
    .eq('user_id', uid)
    .eq('email', DEMO_CALENDAR)
    .maybeSingle();
  if (demoAccount) {
    await admin.from('calendar_events').delete().eq('calendar_account_id', demoAccount.id);
  }
  if (demoProjects?.length) {
    await admin
      .from('projects')
      .delete()
      .eq('user_id', uid)
      .in('id', demoProjects.map((p) => p.id));
  }
  console.log('Cleared previous demo rows.');

  if (clear) {
    console.log('Done — --clear, so nothing was written.');
    return;
  }

  // --------------------------------------------------------- projects ----
  const projectIds = new Map<string, string>();
  for (const p of PROJECTS) {
    const id = randomUUID();
    projectIds.set(p.name, id);
    const { error } = await admin
      .from('projects')
      .insert({ id, user_id: uid, name: p.name, color: p.color });
    if (error) throw error;
  }
  console.log(`${PROJECTS.length} projects.`);

  // ------------------------------------------------------------ week -----
  const monday = mondayOfThisWeek();
  const today = toKey(new Date());

  const taskRows: Record<string, unknown>[] = [];
  let order = 0;

  for (const day of PLAN) {
    const dayKey = addDays(monday, day.offset);
    for (const t of day.tasks) {
      order += 1;
      taskRows.push({
        id: randomUUID(),
        user_id: uid,
        project_id: t.project ? projectIds.get(t.project) : null,
        title: t.title,
        notes: `${TAG} seeded`,
        day: dayKey,
        start_min: t.start ?? null,
        length_min: t.length,
        // Never 'inbox' here: everything in PLAN has a day, and the
        // tasks_status_day constraint rejects an inbox task that has one.
        status: t.done ? 'done' : 'planned',
        order_key: order,
        done_at: t.done ? at(dayKey, (t.start ?? 540) + t.length) : null,
      });
    }
  }

  // Pushed out of this week: what "Moved to next week" counts.
  for (const t of PUSHED) {
    order += 1;
    taskRows.push({
      id: randomUUID(),
      user_id: uid,
      project_id: t.project ? projectIds.get(t.project) : null,
      title: t.title,
      notes: `${TAG} seeded`,
      day: addDays(monday, 7 + t.dayOffset),
      start_min: null,
      length_min: t.length,
      status: 'planned',
      order_key: order,
    });
  }

  // Inbox: no day at all.
  for (const t of INBOX) {
    order += 1;
    taskRows.push({
      id: randomUUID(),
      user_id: uid,
      project_id: t.project ? projectIds.get(t.project) : null,
      title: t.title,
      notes: `${TAG} seeded`,
      day: null,
      start_min: null,
      length_min: t.length,
      status: 'inbox',
      order_key: order,
    });
  }

  // On today, with no time — so "Needs a time" has something to suggest for.
  order += 1;
  taskRows.push({
    id: randomUUID(),
    user_id: uid,
    project_id: projectIds.get('Taskify'),
    title: 'Write the README',
    notes: `${TAG} seeded`,
    day: today,
    start_min: null,
    length_min: 45,
    status: 'planned',
    order_key: order,
  });

  const { error: taskError } = await admin.from('tasks').insert(taskRows);
  if (taskError) throw taskError;
  console.log(`${taskRows.length} tasks.`);

  // -------------------------------------------------------- calendar -----
  // Events hang off a calendar_account, not off the user directly — that is
  // how RLS reaches them. The demo therefore needs a stand-in account row,
  // which is also what the real Google integration will create.
  const { data: account, error: accountError } = await admin
    .from('calendar_accounts')
    .upsert(
      { user_id: uid, provider: 'google', email: DEMO_CALENDAR },
      { onConflict: 'user_id,provider,email' },
    )
    .select('id')
    .single();

  if (accountError || !account) {
    console.warn('Calendar events skipped:', accountError?.message);
  } else {
    const eventRows = EVENTS.map((e) => ({
      id: randomUUID(),
      calendar_account_id: account.id,
      google_event_id: `demo-${randomUUID()}`,
      title: `${TAG} ${e.title}`,
      starts_at: at(addDays(monday, e.offset), e.start),
      ends_at: at(addDays(monday, e.offset), e.start + e.length),
      is_all_day: false,
      cancelled: false,
    }));
    const { error: eventError } = await admin.from('calendar_events').insert(eventRows);
    if (eventError) console.warn('Calendar events skipped:', eventError.message);
    else console.log(`${eventRows.length} calendar events.`);
  }

  // --------------------------------------------------------- profile -----
  const { error: profileError } = await admin
    .from('profiles')
    .update({ break_start_min: 780, break_length_min: 45 })
    .eq('id', uid);
  if (profileError) console.warn('Profile not updated:', profileError.message);
  else console.log('Break set to 13:00 for 45m.');

  console.log(`\nWeek of ${monday}. Open the app and go to Week → Review.`);
}

// ------------------------------------------------------------------ data --

const PROJECTS = [
  { name: 'Varakh site', color: '#2F6B4F' },
  { name: 'Parda Studio', color: '#2357D9' },
  { name: 'Taskify', color: '#F2A93B' },
];

type Seed = { title: string; start?: number; length: number; done?: boolean; project?: string };

/** Monday is offset 0. Times are minutes from midnight. */
const PLAN: { offset: number; tasks: Seed[] }[] = [
  // Mon — heavy, nearly cleared.
  { offset: 0, tasks: [
    { title: 'Reply to client emails', start: 540, length: 30, done: true },
    { title: 'Build checkout page', start: 600, length: 120, done: true, project: 'Varakh site' },
    { title: 'Product photos review', start: 840, length: 60, done: true, project: 'Varakh site' },
    { title: 'Invoice Vantage', start: 930, length: 30, done: true },
    { title: 'Fix mobile nav', start: 990, length: 60, project: 'Varakh site' },
  ]},
  // Tue — full, and one task got pushed out of the week.
  { offset: 1, tasks: [
    { title: 'Measurement form logic', start: 540, length: 120, done: true, project: 'Parda Studio' },
    { title: 'Quotation calculator', start: 690, length: 90, done: true, project: 'Parda Studio' },
    { title: 'Client call notes', start: 840, length: 30, done: true },
    { title: 'AI stylist prompt pass', start: 900, length: 90, project: 'Parda Studio' },
  ]},
  // Wed — the best day. Everything done.
  { offset: 2, tasks: [
    { title: 'Sync engine rewrite', start: 540, length: 180, done: true, project: 'Taskify' },
    { title: 'Merge conflict rules', start: 750, length: 90, done: true, project: 'Taskify' },
    { title: 'Write sync tests', start: 870, length: 120, done: true, project: 'Taskify' },
    { title: 'Deploy to staging', start: 1020, length: 30, done: true, project: 'Taskify' },
  ]},
  // Thu — meetings eat the day.
  { offset: 3, tasks: [
    { title: 'Prep for Hiren call', start: 540, length: 30, done: true },
    { title: 'Scope the Toran rebuild', start: 690, length: 60 },
    { title: 'Send proposal', start: 960, length: 45, done: true },
  ]},
  // Fri — half done, and one ran well over.
  { offset: 4, tasks: [
    { title: 'Supabase RLS audit', start: 540, length: 90, done: true, project: 'Taskify' },
    { title: 'Debug the sync queue', start: 660, length: 60, project: 'Taskify' },
    { title: 'Weekly invoices', start: 840, length: 45, done: true },
    { title: 'Portfolio copy edit', start: 930, length: 60 },
  ]},
  // Sat — light, but not empty.
  { offset: 5, tasks: [
    { title: 'Record a reel', start: 660, length: 60, done: true },
  ]},
  // Sun — deliberately nothing.
  { offset: 6, tasks: [] },
];

const PUSHED: { title: string; length: number; dayOffset: number; project?: string }[] = [
  { title: 'Rewrite the pricing page', length: 90, dayOffset: 0, project: 'Varakh site' },
  { title: 'Set up error monitoring', length: 60, dayOffset: 1, project: 'Taskify' },
  { title: 'Chase the Vantage payment', length: 30, dayOffset: 2 },
];

const INBOX: Seed[] = [
  { title: 'Look into Serwist caching', length: 60, project: 'Taskify' },
  { title: 'Ask Hiren about the logo files', length: 15 },
];

const EVENTS = [
  { title: 'Call: Parda Studio', offset: 1, start: 600, length: 45 },
  { title: 'Standup', offset: 3, start: 570, length: 30 },
  { title: 'Client review: Toran', offset: 3, start: 780, length: 90 },
  { title: 'Design critique', offset: 3, start: 900, length: 60 },
  { title: 'Retro', offset: 4, start: 1020, length: 45 },
];

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
