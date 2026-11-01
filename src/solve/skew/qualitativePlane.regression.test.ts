/** The box plane-distance family needs qualitative directions and independent metric evidence. */
import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { SYMBOL_SCALE } from '../../math/dimension';
import { solve } from '../solvers';
import { reviewedTraceInput } from '../traceOptimization.testSupport';
afterEach(() => setAppLocale('ru'));

it.each(['ru', 'en'] as const)('keeps a printable school witness and symbolic scale in %s', (locale) => {
  setAppLocale(locale);
  const { task, input } = reviewedTraceInput('cube-distance-skew');
  const result = solve(task.kind, { ...input, method: 'synthetic', scale: SYMBOL_SCALE });
  if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Expected checked school distance');
  expect(result.solution.steps.every((step) => step.cues.length && step.note)).toBe(true);
  expect(result.solution.steps.at(-1)!.id).toBe('scale-restore');
  expect(result.solution.answerTex).toContain('a');
  expect(result.diagnostics.proof.applications.some((app) => app.rule.startsWith('angle.'))).toBe(false);
  if (locale === 'en') expect(result.solution.steps.every((step) => !/[А-Яа-яЁё]/.test(step.note!))).toBe(true);
});

it('refuses invalid, parallel and coincident substitutions without a skew certificate', () => {
  const { task, input } = reviewedTraceInput('cube-distance-skew');
  const byId = (ids: string[]) => ids.map((id) => input.allPoints!.find((point) => point.id === id)!);
  for (const [first, second] of [
    [
      ['A', 'B'],
      ['D', 'C'],
    ],
    [
      ['A', 'B'],
      ['B', 'A'],
    ],
    [
      ['A', 'A'],
      ['B', 'C1'],
    ],
  ]) {
    const result = solve(task.kind, { ...input, method: 'synthetic', slots: { ...input.slots, l1: byId(first), l2: byId(second) } });
    expect(result.ok && result.diagnostics?.kind === 'semantic-proof').toBe(false);
  }
});
