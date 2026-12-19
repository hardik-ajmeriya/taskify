import { describe, expect, it } from 'vitest';
import { buildReview, formatWeekRange, headlineFor, weekdayName } from '@/lib/review';
import type { Project, Task } from '@/lib/schema';

const WEEK = '2026-12-14'; // Monday

function task(over: Partial<Task> = {}): Task {
  return {
    id: crypto.randomUUID(),
    project_id: null,
    title: 't',
    notes: null,
    day: WEEK,
    start_min: 540,
    length_min: 60,
    status: 'planned',
    order_key: 1,
    done_at: null,
    updated_at: '2026-12-15T10:00:00.000Z',
    rev: 1,
    deleted: false,
    ...over,
  };
}

const projects: Project[] = [];

function project(id: string, name: string): Project {
  return { id, name, color: '#F2A93B', archived: false, updated_at: '', rev: 1, deleted: false };
}

describe('buildReview', () => {
  it('returns seven days, Monday first', () => {
    const r = buildReview({ weekStart: WEEK, tasks: [], projects });
    expect(r.days).toHaveLength(7);
    expect(r.days[0]!.day).toBe('2026-12-14');
    expect(r.days[6]!.day).toBe('2026-12-20');
    expect(r.days.map((d) => d.letter)).toEqual(['M', 'T', 'W', 'T', 'F', 'S', 'S']);
  });

  it('is 0% and not NaN when nothing was planned', () => {
    const r = buildReview({ weekStart: WEEK, tasks: [], projects });
    expect(r.percent).toBe(0);
    expect(r.headline).toBe('A quiet week');
  });

  it('sums planned and done, and rounds the percentage', () => {
    const r = buildReview({
      weekStart: WEEK,
      tasks: [
        task({ length_min: 60, status: 'done' }),
        task({ length_min: 30, status: 'done' }),
        task({ length_min: 60, status: 'planned' }),
      ],
      projects,
    });
    expect(r.plannedMin).toBe(150);
    expect(r.doneMin).toBe(90);
    expect(r.percent).toBe(60);
  });

  it('ignores deleted tasks and tasks outside the week', () => {
    const r = buildReview({
      weekStart: WEEK,
      tasks: [
        task({ status: 'done', deleted: true }),
        task({ status: 'done', day: '2026-12-21' }),
        task({ status: 'done', day: null }),
      ],
      projects,
    });
    expect(r.plannedMin).toBe(0);
    expect(r.doneMin).toBe(0);
  });

  it('has no best day when nothing was finished', () => {
    const r = buildReview({ weekStart: WEEK, tasks: [task()], projects });
    expect(r.bestDay).toBeNull();
  });

  it('picks the day with the most done minutes', () => {
    const r = buildReview({
      weekStart: WEEK,
      tasks: [
        task({ day: '2026-12-15', length_min: 60, status: 'done' }),
        task({ day: '2026-12-16', length_min: 120, status: 'done' }),
      ],
      projects,
    });
    expect(r.bestDay!.day).toBe('2026-12-16');
    expect(r.bestDay!.doneMin).toBe(120);
  });

  it('names the project with the most finished time', () => {
    const a = crypto.randomUUID();
    const b = crypto.randomUUID();
    const r = buildReview({
      weekStart: WEEK,
      tasks: [
        task({ project_id: a, length_min: 60, status: 'done' }),
        task({ project_id: b, length_min: 180, status: 'done' }),
        task({ project_id: b, length_min: 60, status: 'planned' }),
      ],
      projects: [
        project(a, 'Alpha'),
        project(b, 'Varakh site'),
      ],
    });
    expect(r.topProject).toEqual({ name: 'Varakh site', doneMin: 180 });
  });

  it('counts an unfinished task last touched this week that now sits later', () => {
    const r = buildReview({
      weekStart: WEEK,
      tasks: [
        task({ day: '2026-12-22', status: 'planned', updated_at: '2026-12-17T09:00:00.000Z' }),
        // done, so it did not move on
        task({ day: '2026-12-22', status: 'done', updated_at: '2026-12-17T09:00:00.000Z' }),
        // touched after the week ended: that is next week's planning, not a push
        task({ day: '2026-12-22', status: 'planned', updated_at: '2026-12-28T09:00:00.000Z' }),
      ],
      projects,
    });
    expect(r.movedOn).toBe(1);
  });
});

describe('headlineFor', () => {
  it('never scolds and never congratulates on an empty week', () => {
    expect(headlineFor(0, 0)).toBe('A quiet week');
    // One unfinished hour is not a failed week.
    expect(headlineFor(0, 60)).toBe('A quiet week');
    expect(headlineFor(0, 119)).toBe('A quiet week');
    expect(headlineFor(0, 120)).toBe('The week got away');
    expect(headlineFor(100, 600)).toBe('You cleared the week');
    expect(headlineFor(90, 600)).toBe('A steady week');
    expect(headlineFor(50, 600)).toBe('Half the week landed');
    expect(headlineFor(10, 600)).toBe('The week got away');
  });
});

describe('formatWeekRange', () => {
  it('writes one month once', () => {
    expect(formatWeekRange('2026-12-14', '2026-12-20')).toBe('14 to 20 December');
  });

  it('writes both months when the week straddles them', () => {
    expect(formatWeekRange('2026-11-30', '2026-12-06')).toBe('30 November to 6 December');
  });
});

describe('weekdayName', () => {
  it('names the day', () => {
    expect(weekdayName('2026-12-16')).toBe('Wednesday');
  });
});
