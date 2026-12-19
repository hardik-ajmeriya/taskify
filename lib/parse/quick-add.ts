/**
 * Natural-language quick add. Runs on device, on every keystroke, so it must be
 * cheap and it must never throw.
 *
 * The ordering is the whole trick: LENGTH IS STRIPPED BEFORE THE TIME MATCHER
 * RUNS. Left in, chrono reads "30m" as a time of day and "Call client 4pm 30m"
 * loses its 4pm.
 *
 * It never guesses. No time found means no day, which means the Inbox.
 */

import type { ParsedQuickAdd } from '@/lib/schema';
import { minutesFromMidnight, toDayKey } from '@/lib/time';

export type ParsePrefs = {
  defaultLengthMin: number;
  /** Known projects, so "#varakh" and "#Varakh Site" both resolve. */
  projects?: ReadonlyArray<{ id: string; name: string }>;
};

/**
 * Matches a duration: 45m · 1h · 1h30 · 1h 30m · 90 min · 2 hours.
 *
 * The leading \b is load-bearing. Without it "Ship v2 hotfix" matches "2 h"
 * and silently becomes a two-hour task.
 *
 * It cannot match a clock time: "4pm" is a digit followed by "p", and in
 * "3:30pm" the 30 is followed by "p" too. Both fall through to the time step.
 */
const LENGTH_RE =
  /\b(?:(\d{1,2})\s*(?:hours|hour|hrs|hr|h)\s*(\d{1,2})?\s*(?:minutes|minute|mins|min|m)?|(\d{1,3})\s*(?:minutes|minute|mins|min|m))\b/i;

/** #tag, or #multi-word if the user typed it with a dash. */
const TAG_RE = /(?:^|\s)#([\p{L}\p{N}_-]+)/u;

/**
 * Clock time: 4pm · 4 pm · 4:30pm · 16:30 · 9am.
 * Deliberately narrow — anything looser starts eating task titles.
 */
const TIME_RE =
  /\b(?:(\d{1,2})(?::(\d{2}))?\s*(am|pm)|([01]?\d|2[0-3]):([0-5]\d))\b/i;

/** Day words the parser handles without chrono. */
const DAY_WORDS: Record<string, number> = {
  today: 0,
  tonight: 0,
  tomorrow: 1,
  tmrw: 1,
  tmr: 1,
};
const DAY_WORD_RE = /\b(today|tonight|tomorrow|tmrw|tmr)\b/i;

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const WEEKDAY_RE =
  /\b(?:(next)\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday|sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)\b/i;

function cut(text: string, match: RegExpMatchArray): string {
  const start = match.index ?? 0;
  return text.slice(0, start) + ' ' + text.slice(start + match[0].length);
}

function collapse(s: string): string {
  return s.replace(/\s+/g, ' ').replace(/\s+([,.;:!?])/g, '$1').trim();
}

function addDaysTo(d: Date, days: number): Date {
  const out = new Date(d);
  out.setDate(out.getDate() + days);
  return out;
}

export function parseQuickAdd(
  input: string,
  now: Date,
  prefs: ParsePrefs,
): ParsedQuickAdd {
  let text = input.trim();

  // ---------------------------------------------------------- 1. length --
  let lengthMin: number | null = null;
  const lm = text.match(LENGTH_RE);
  if (lm) {
    const [, h, hMins, mOnly] = lm;
    lengthMin = h ? Number(h) * 60 + Number(hMins ?? 0) : Number(mOnly);
    if (lengthMin >= 5 && lengthMin <= 1440) text = cut(text, lm);
    else lengthMin = null; // out of range: treat it as part of the title
  }

  // ------------------------------------------------------------- 2. tag --
  let projectId: string | null = null;
  let projectTag: string | null = null;
  const tm = text.match(TAG_RE);
  if (tm) {
    projectTag = tm[1]!;
    const wanted = projectTag.replace(/-/g, ' ').toLowerCase();
    projectId = prefs.projects?.find((p) => p.name.toLowerCase() === wanted)?.id ?? null;
    text = cut(text, tm);
  }

  // ------------------------------------------------------------ 3. date --
  // Resolved before the time, so "tomorrow 7am" puts 7am on the right day.
  let dayOffset: number | null = null;

  const dw = text.match(DAY_WORD_RE);
  if (dw) {
    dayOffset = DAY_WORDS[dw[1]!.toLowerCase()]!;
    text = cut(text, dw);
  } else {
    const wd = text.match(WEEKDAY_RE);
    if (wd) {
      const token = wd[2]!.toLowerCase();
      const target = WEEKDAYS.findIndex((d) => d.startsWith(token.slice(0, 3)));
      if (target >= 0) {
        let delta = (target - now.getDay() + 7) % 7;
        // "friday" on a Friday means next Friday, not today.
        if (delta === 0) delta = 7;
        // "next friday" is treated as the same coming Friday. People disagree
        // about whether it means +1 or +2 weeks, so the parser takes the near
        // reading and the chip shows the date it picked.
        dayOffset = delta;
        text = cut(text, wd);
      }
    }
  }

  // ------------------------------------------------------------ 4. time --
  let startMin: number | null = null;
  const tim = text.match(TIME_RE);
  if (tim) {
    const [, h12, min12, ampm, h24, min24] = tim;
    if (ampm) {
      let h = Number(h12) % 12;
      if (ampm.toLowerCase() === 'pm') h += 12;
      startMin = h * 60 + Number(min12 ?? 0);
    } else {
      startMin = Number(h24) * 60 + Number(min24);
    }
    text = cut(text, tim);
  }

  // ------------------------------------------------------- 5. resolve day -
  // A bare time that has already passed rolls to tomorrow. The quick-add chip
  // shows the resolved day, so the user sees it and can change it in one tap.
  // Nothing is silent.
  let day: string | null = null;
  if (dayOffset !== null) {
    day = toDayKey(addDaysTo(now, dayOffset));
  } else if (startMin !== null) {
    const rollsOver = startMin <= minutesFromMidnight(now);
    day = toDayKey(addDaysTo(now, rollsOver ? 1 : 0));
  }

  // A day with no time is still scheduled; it lands at the work-day start
  // later, during planning. It is not Inbox.
  const title = collapse(text) || 'Untitled task';

  return {
    title,
    projectId,
    projectTag,
    day,
    startMin: day === null ? null : startMin,
    lengthMin: lengthMin ?? prefs.defaultLengthMin,
    status: day === null ? 'inbox' : 'planned',
    lengthWasExplicit: lengthMin !== null,
  };
}
