import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { NOTE_BUDGET } from '../types';
import { LIBRARY } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { preparePointLine } from '../pointLine/prepare';
import { POINT_LINE_RULES } from '../pointLine/registry';
import { solvePreparedPointLine } from '../pointLine/solve';
import { premiseOnly } from './premiseFolds';

function lineTasks() {
  return LIBRARY.filter((task) => task.kind === 'distance-point-line').flatMap((task) => {
    const prepared = preparePointLine({ ...libraryInput(task).input, method: 'synthetic', scale: null });
    if (prepared.status !== 'ready') return [];
    const outcome = solvePreparedPointLine(prepared, { rules: POINT_LINE_RULES });
    return outcome.status === 'proved' ? [{ id: task.id, outcome }] : [];
  });
}

describe('premise-only blocks join the block that uses them', () => {
  const solved = lineTasks();
  afterEach(() => setAppLocale('ru'));

  it('fits the joined note of every step in both languages', () => {
    setAppLocale('en');
    const english = lineTasks();
    expect(english.map((entry) => entry.id)).toEqual(solved.map((entry) => entry.id));
    for (const { id, outcome } of english)
      for (const step of outcome.solution.steps) expect(step.note!.length, `${id}: ${step.title}`).toBeLessThanOrEqual(NOTE_BUDGET);
  });

  it('names a foot, a membership or a midpoint as premise-only and a calculation as not', () => {
    const { proof } = solved.find((entry) => entry.id === 'school-pyramid4-apothem-distance')!.outcome;
    const of = (rule: string) => proof.applications.filter((app) => app.rule === rule);
    expect(of('projection.foot-line').length).toBeGreaterThan(0);
    expect(premiseOnly(of('projection.foot-line'))).toBe(true);
    expect(premiseOnly(of('metric.pythagoras'))).toBe(false);
    expect(premiseOnly(of('perpendicular.three'))).toBe(false);
  });
});
