/** Equivalent authored plane forms retain their direction sources throughout replay. */
import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { solve } from '../solvers';
import { reviewedTraceInput } from '../traceOptimization.testSupport';
import { prepareAngle } from './prepare';
import type { PlaneSlotValue } from '../types';

afterEach(() => setAppLocale('ru'));

it('refuses nonunique or contained parallelism and mismatched retained point positions', () => {
  const { input } = reviewedTraceInput('cube-line-plane');
  for (const plane of [
    { form: 'parallel-line' as const, refs: ['B', 'C1', 'B', 'D'] },
    { form: 'parallel-lines' as const, refs: ['B', 'A', 'B', 'B', 'A'] },
    { form: 'parallel-plane' as const, refs: ['B', 'B', 'D', 'C1'] },
  ]) {
    const changed = assembleSolveInput({ scene: input.scene!, taskKind: 'angle-line-plane', slots: { line: ['A', 'A1'], plane } });
    expect(solve('angle-line-plane', { ...changed, method: 'synthetic' }).ok).toBe(false);
  }
  const changed = assembleSolveInput({
    scene: input.scene!,
    taskKind: 'angle-line-plane',
    slots: {
      line: ['A', 'A1'],
      plane: { form: 'parallel-line', refs: ['B', 'C1', 'B1', 'D1'] },
    },
  });
  const given = changed.planes!.plane;
  if (typeof given === 'string') throw Error(given);
  const corrupted = {
    ...changed,
    planes: {
      plane: { ...given, through: given.through.map((point, i) => (i ? point : { ...point, position: input.slots.line[0].position })) },
    },
  };
  expect(prepareAngle('angle-line-plane', corrupted).status).not.toBe('ready');
  const wrongDirection = {
    ...changed,
    planes: {
      plane: {
        ...given,
        lines: given.lines.map(([a, b]) => [{ ...a, position: input.slots.line[0].position }, b] as [typeof a, typeof b]),
      },
    },
  };
  expect(prepareAngle('angle-line-plane', wrongDirection).status).not.toBe('ready');
  const mixedRoles = { ...changed, planes: { plane: { ...given, parallelTo: given.through } } };
  expect(prepareAngle('angle-line-plane', mixedRoles).status).not.toBe('ready');
});

it('keeps relative-plane coordinate zero and right angles source-bound without a fictitious triangle', () => {
  const { input } = reviewedTraceInput('cube-line-plane');
  const forms: PlaneSlotValue[] = [
    { form: 'parallel-line', refs: ['B', 'C1', 'B1', 'D1'] },
    { form: 'parallel-lines', refs: ['B', 'B1', 'D1', 'A', 'D1'] },
    { form: 'parallel-plane', refs: ['B', 'A', 'B1', 'D1'] },
  ];
  for (const plane of forms)
    for (const [line, degrees] of [
      [['B', 'D'], 0],
      [['B1', 'D1'], 0],
      [['A1', 'C'], 90],
    ] as const) {
      const changed = assembleSolveInput({ scene: input.scene!, taskKind: 'angle-line-plane', slots: { line: [...line], plane } });
      const result = solve('angle-line-plane', { ...changed, method: 'coordinate' });
      if (!result.ok) throw Error(result.error);
      expect(result.solution.answerTex).toContain(`${degrees}^`);
      expect(result.solution.steps.every((step) => step.cues.length && step.note)).toBe(true);
      const planes = result.solution.steps.flatMap((step) => step.cues).filter((cue) => cue.kind === 'plane');
      expect(planes.length).toBeGreaterThan(0);
      expect(planes.every((cue) => cue.outline === undefined)).toBe(true);
    }
});
