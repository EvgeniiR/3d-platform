/** The base of a pyramid over a parallelogram is a named premise of its section, stated before the trace uses it. */
import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { LIBRARY } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { solve } from '../solvers';

afterEach(() => setAppLocale('ru'));
describe('the parallelogram base of a pyramid section', () => {
  it.each([
    ['ru', /Основание — параллелограмм/],
    ['en', /The base is a parallelogram/],
  ] as const)('is named in the first step and its note in %s', (locale, premise) => {
    setAppLocale(locale);
    const task = LIBRARY.find((entry) => entry.id === 'supplement1-parallelogram-pyramid-abk')!;
    const outcome = solve(task.kind, { ...libraryInput(task).input, method: 'traces' });
    expect(outcome.ok, outcome.ok ? '' : outcome.error).toBe(true);
    if (!outcome.ok) return;
    const [first] = outcome.solution.steps;
    expect(first.note).toMatch(premise);
    expect(first.lines[0]).toBe('ABCD:\\quad AB\\parallel DC,\\quad AD\\parallel BC');
    // The premise comes before the line that is drawn parallel to the base side.
    expect(first.lines.findIndex((line) => line.includes('KP_{1}\\parallel CD'))).toBeGreaterThan(0);
  });
});
