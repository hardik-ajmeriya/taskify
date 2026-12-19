import { describe, expect, it } from 'vitest';
import { parseQuickAdd } from '@/lib/parse/quick-add';
import { ParsedQuickAdd } from '@/lib/schema';

// Friday 18 December 2026, 10:00 local. Early enough that an afternoon time
// still lands today, which is what most of these cases assume.
const NOW = new Date(2026, 11, 18, 10, 0, 0);
const PREFS = {
  defaultLengthMin: 30,
  projects: [
    { id: '11111111-1111-4111-8111-111111111111', name: 'Varakh site' },
    { id: '22222222-2222-4222-8222-222222222222', name: 'Vantage' },
  ],
};

const p = (s: string, now: Date = NOW) => parseQuickAdd(s, now, PREFS);

describe('the five strings from the brief', () => {
  it('Call client 4pm 30m', () => {
    const r = p('Call client 4pm 30m');
    expect(r.title).toBe('Call client');
    expect(r.startMin).toBe(16 * 60);
    expect(r.lengthMin).toBe(30);
    expect(r.day).toBe('2026-12-18');
    expect(r.status).toBe('planned');
  });

  it('Design review 3pm 45m', () => {
    const r = p('Design review 3pm 45m');
    expect(r.title).toBe('Design review');
    expect(r.startMin).toBe(15 * 60);
    expect(r.lengthMin).toBe(45);
  });

  it('Email Hiren goes to the Inbox', () => {
    const r = p('Email Hiren');
    expect(r.title).toBe('Email Hiren');
    expect(r.day).toBeNull();
    expect(r.startMin).toBeNull();
    expect(r.status).toBe('inbox');
    expect(r.lengthMin).toBe(30);
    expect(r.lengthWasExplicit).toBe(false);
  });

  it('Gym tomorrow 7am 1h', () => {
    const r = p('Gym tomorrow 7am 1h');
    expect(r.title).toBe('Gym');
    expect(r.day).toBe('2026-12-19');
    expect(r.startMin).toBe(7 * 60);
    expect(r.lengthMin).toBe(60);
  });

  it('Invoice 1h30', () => {
    const r = p('Invoice 1h30');
    expect(r.title).toBe('Invoice');
    expect(r.lengthMin).toBe(90);
    expect(r.day).toBeNull();
    expect(r.status).toBe('inbox');
  });
});

describe('length is stripped before the time is read', () => {
  // This is the whole trick. If length ran second, "30m" would be eaten as a
  // time of day and the 4pm would be lost.
  it('keeps 4pm when a length follows it', () => {
    expect(p('Call client 4pm 30m').startMin).toBe(16 * 60);
  });

  it('keeps 4pm when the length comes first', () => {
    const r = p('30m Call client 4pm');
    expect(r.startMin).toBe(16 * 60);
    expect(r.lengthMin).toBe(30);
    expect(r.title).toBe('Call client');
  });

  it('reads every length spelling', () => {
    expect(p('A 45m').lengthMin).toBe(45);
    expect(p('A 1h').lengthMin).toBe(60);
    expect(p('A 1h30').lengthMin).toBe(90);
    expect(p('A 1h 30m').lengthMin).toBe(90);
    expect(p('A 90 min').lengthMin).toBe(90);
    expect(p('A 2 hours').lengthMin).toBe(120);
    expect(p('A 15 mins').lengthMin).toBe(15);
  });
});

describe('the awkward ones', () => {
  it('does not eat a version number', () => {
    // The leading \b in LENGTH_RE. Without it "v2 hotfix" becomes 2 hours.
    const r = p('Ship v2 hotfix');
    expect(r.title).toBe('Ship v2 hotfix');
    expect(r.lengthMin).toBe(30);
    expect(r.lengthWasExplicit).toBe(false);
  });

  it('does not read the 30 in 3:30pm as a length', () => {
    const r = p('Standup 3:30pm');
    expect(r.startMin).toBe(15 * 60 + 30);
    expect(r.lengthMin).toBe(30); // the default, not the 30 from the clock
    expect(r.lengthWasExplicit).toBe(false);
    expect(r.title).toBe('Standup');
  });

  it('handles 24-hour time', () => {
    expect(p('Deploy 16:30').startMin).toBe(16 * 60 + 30);
  });

  it('rejects a length outside 5..1440 and keeps it in the title', () => {
    const r = p('Read 3000m of notes');
    expect(r.lengthMin).toBe(30);
    expect(r.title).toContain('3000m');
  });

  it('never invents a time', () => {
    for (const s of ['Call bank about GST', 'Order clay samples', 'Read release notes']) {
      expect(p(s).day).toBeNull();
      expect(p(s).status).toBe('inbox');
    }
  });

  it('falls back to a title rather than an empty string', () => {
    expect(p('4pm 30m').title).toBe('Untitled task');
  });

  it('is safe on empty and on junk', () => {
    expect(p('').title).toBe('Untitled task');
    expect(p('   ').title).toBe('Untitled task');
    expect(() => p('#'.repeat(200))).not.toThrow();
  });
});

describe('project tags', () => {
  it('resolves a known project', () => {
    const r = p('Build checkout page #varakh-site 2h');
    expect(r.projectId).toBe('11111111-1111-4111-8111-111111111111');
    expect(r.title).toBe('Build checkout page');
    expect(r.lengthMin).toBe(120);
  });

  it('keeps an unknown tag for the UI without inventing a project', () => {
    const r = p('Fix menu #newclient');
    expect(r.projectId).toBeNull();
    expect(r.projectTag).toBe('newclient');
    expect(r.title).toBe('Fix menu');
  });
});

describe('day resolution', () => {
  it('rolls a passed time to tomorrow rather than scheduling the past', () => {
    const evening = new Date(2026, 11, 18, 17, 30, 0);
    const r = p('Call client 4pm 30m', evening);
    expect(r.day).toBe('2026-12-19');
    expect(r.startMin).toBe(16 * 60);
  });

  it('keeps today when the time is still ahead', () => {
    expect(p('Call client 4pm', new Date(2026, 11, 18, 9, 0)).day).toBe('2026-12-18');
  });

  it('reads today and tonight', () => {
    expect(p('Invoice today 2pm').day).toBe('2026-12-18');
    expect(p('Invoice tonight 8pm').day).toBe('2026-12-18');
  });

  it('reads a weekday, and a weekday today means next week', () => {
    expect(p('Call Monday 11am').day).toBe('2026-12-21');
    // NOW is a Friday, so "friday" means the Friday after this one.
    expect(p('Review friday 3pm').day).toBe('2026-12-25');
  });

  it('a day word with no time still schedules the task', () => {
    const r = p('Invoice tomorrow');
    expect(r.day).toBe('2026-12-19');
    expect(r.startMin).toBeNull();
    expect(r.status).toBe('planned');
  });
});

describe('output always satisfies the shared schema', () => {
  const inputs = [
    'Call client 4pm 30m',
    'Email Hiren',
    'Gym tomorrow 7am 1h',
    'Invoice 1h30',
    'Ship v2 hotfix',
    '',
    'Build checkout page #varakh-site 2h',
    'Deploy 16:30',
  ];

  for (const s of inputs) {
    it(`"${s}" parses into a valid ParsedQuickAdd`, () => {
      const result = ParsedQuickAdd.safeParse(p(s));
      expect(result.success, JSON.stringify(result.error?.issues)).toBe(true);
    });
  }
});
