import { describe, expect, it } from 'vitest';
import { shiftDay } from '../analytics/calendar';
import { ANALYTICS_PERIODS, type ProjectReport } from '../analytics/contract';
import { change, dailyCsv, dailySummaries, dayValue, participation, supportedProject, visitors } from './report';

const range = { from: '2024-02-27', to: '2024-03-01' };
const project: ProjectReport = {
  project: 'stereometry',
  visitorsFrom: '2024-02-28',
  visitorWindows: [
    { days: 1, visitors: 2 },
    { days: 7, visitors: 3 },
  ],
  returningVisitors: 1,
  dailyVisitors: [
    { day: '2024-02-28', visitors: 2 },
    { day: '2024-03-01', visitors: 2 },
  ],
  places: [],
  actions: [
    { event: 'application-opened', count: 12, browsers: 2, countsFrom: '2024-02-27', browsersFrom: '2024-02-28' },
    { event: 'lesson-saved', count: 4, browsers: 1, countsFrom: '2024-03-01', browsersFrom: '2024-03-01' },
    { event: 'guide-workspace-opened', count: 0, browsers: null, countsFrom: null, browsersFrom: null },
  ],
  rows: [
    { day: '2024-02-27', event: 'application-opened', count: '5', browsers: null },
    { day: '2024-02-28', event: 'application-opened', count: '1', browsers: 1 },
    { day: '2024-03-01', event: 'application-opened', count: '6', browsers: 2 },
    { day: '2024-03-01', event: 'lesson-saved', count: '4', browsers: 1 },
  ],
  comparison: { current: range, previous: { from: '2024-02-23', to: '2024-02-26' }, values: [] },
  historical: null,
};

describe('dashboard measures', () => {
  it('keeps the dashboard and CSV readable when an older client receives additional action codes', () => {
    const event = 'future-event' as const;
    const incoming = {
      ...project,
      actions: [...project.actions, { ...project.actions[0], event }],
      rows: [...project.rows, { ...project.rows[0], event }],
      comparison: { ...project.comparison, values: [{ metric: event, current: 2, previous: 1 }] },
    };
    expect(supportedProject(JSON.parse(JSON.stringify(incoming)))).toEqual(project);
  });

  it('builds one newest-first row per calendar day, filling holes only within coverage', () => {
    for (const days of ANALYTICS_PERIODS) {
      const rows = dailySummaries(project, { from: shiftDay(range.to, 1 - days), to: range.to });
      expect(rows).toHaveLength(days);
      expect(rows.map((row) => row.day)).toEqual(Array.from({ length: days }, (_, index) => shiftDay(range.to, -index)));
    }
    const rows = dailySummaries(project, range);
    expect(rows.map((row) => dayValue(row, 'visitors', 'count'))).toEqual([2, 0, 2, null]);
    expect(rows.map((row) => dayValue(row, 'application-opened', 'count'))).toEqual([6, 0, 1, 5]);
    expect(rows.map((row) => dayValue(row, 'application-opened', 'browsers'))).toEqual([2, 0, 1, null]);
    expect(rows.map((row) => dayValue(row, 'lesson-saved', 'browsers'))).toEqual([1, null, null, null]);
    expect(rows.map((row) => dayValue(row, 'guide-workspace-opened', 'count'))).toEqual([null, null, null, null]);
  });

  it('exports aggregated numbers in the same order with blanks for missing data and zeroes for inactive days', () => {
    const lines = dailyCsv(dailySummaries(project, range), project).split('\r\n');
    expect(lines[0]).toMatch(/^\ufeff".+\(UTC\)"/);
    expect(lines.slice(1)).toEqual(['2024-03-01,2,6,2,4,1,,', '2024-02-29,0,0,0,,,,', '2024-02-28,2,1,1,,,,', '2024-02-27,,5,,,,,', '']);
  });

  it('uses a distinct window as the denominator and omits an action share when its coverage or denominator is missing', () => {
    expect(visitors(project, 7, range.to)).toBe(3);
    expect(visitors(project, 30, range.to)).toBeNull();
    expect(visitors(project, 1, range.from)).toBeNull();
    const save = project.actions[1];
    const day = { from: range.to, to: range.to };
    expect(participation(save, 3, range)).toBeNull();
    expect(participation(save, 2, day)).toBe(0.5);
    expect(participation(save, 0, day)).toBeNull();
    expect(participation(save, null, day)).toBeNull();
    expect(participation({ ...save, browsers: 0 }, 2, day)).toBe(0);
  });

  it('never reports a percentage change from zero or an incomplete baseline', () => {
    const delta = (current: number, previous: number | null) => change({ metric: 'visitors', current, previous });
    expect(delta(4, null)).toBe('—');
    expect(delta(4, 0)).toBe('+4');
    expect(delta(4, 4)).toBe('0');
    expect(delta(3, 4)).toMatch(/^-1 \(-25\s*%\)$/);
  });
});
