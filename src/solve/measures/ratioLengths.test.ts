import { setAppLocale } from '../../i18n/locale';
import { radEq } from '../../math/rad';
import { yieldSweep } from '../../test/sweep';
import { afterEach, describe, expect, it } from 'vitest';
import { parseExact } from '../../math/parse';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { replay } from '../claim/replay';
import { holds } from '../claim/truth';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { prepareMeasure } from './prepare';
import { MEASURE_RULES } from './registry';
import { measureGoalPolicy, solvePreparedMeasure } from './solve';

afterEach(() => setAppLocale('ru'));

describe('school-derived ratios of independently measured segments', () => {
  it('derives asymmetric edge ratios and tetrahedron median ratios from independent school lengths', () => {
    for (const [template, params, extra, slots, squared] of [
      ['box', { a: '2', b: '3', c: '5' }, false, { s1: ['A', 'B'], s2: ['A', 'D'] }, '4/9'],
      ['tetrahedron', { a: 'sqrt(2)' }, true, { s1: ['A', 'M'], s2: ['A', 'B'] }, '3/4'],
    ] as const) {
      const scene = templateScene(template, params);
      if (extra) scene.points.push({ id: 'M', name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'B', b: 'C' } });
      const task = prepareMeasure(
        'segment-ratio',
        assembleSolveInput({ scene, taskKind: 'segment-ratio', slots: { s1: [...slots.s1], s2: [...slots.s2] } }),
      );
      expect(task.status).toBe('ready');
      if (task.status !== 'ready') throw Error(task.reason);
      const result = solvePreparedMeasure(task);
      expect(result.status, 'error' in result ? result.error : result.status).toBe('proved');
      if (result.status !== 'proved') throw Error(result.status);
      expect(result.value.squared).toEqual(parseExact(squared));
      expect(
        replay(result.snapshot, result.candidate, result.store, MEASURE_RULES, undefined, FIGURE_AUTHORITY, {
          context: task.context,
          goalPolicy: measureGoalPolicy(result.snapshot, task.question),
        }).ok,
      ).toBe(true);
    }
  });

  it('retains ordered source lengths, authored half-edges and face diagonals across dimension scales', () => {
    for (const a of ['1/3', 'sqrt(2)', '7']) {
      const scene = templateScene('box', { a, b: a, c: a });
      scene.points.push({ id: 'M', name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'A1' } });
      for (const [s1, s2, squared] of [
        [['A', 'B'], ['A', 'D'], '1'],
        [['A', 'M'], ['A', 'C'], '1/8'],
        [['C', 'A'], ['M', 'A'], '8'],
      ] as [string[], string[], string][]) {
        const input = assembleSolveInput({ scene, taskKind: 'segment-ratio', slots: { s1, s2 } });
        const task = prepareMeasure('segment-ratio', input);
        expect(task.status).toBe('ready');
        if (task.status !== 'ready') throw Error(task.reason);
        const result = solvePreparedMeasure(task);
        expect(result.status, 'error' in result ? result.error : result.status).toBe('proved');
        if (result.status !== 'proved') throw Error(result.status);
        expect(result.value.squared).toEqual(parseExact(squared));
        expect(result.proof.applications.some((app) => app.rule === 'measure.ratio-lengths')).toBe(true);
        const root = result.store[result.candidate.root.app].outputs[result.candidate.root.output];
        expect(holds(result.snapshot, root)).toBe(true);
        expect(
          replay(result.snapshot, result.candidate, result.store, MEASURE_RULES, undefined, FIGURE_AUTHORITY, {
            context: task.context,
            goalPolicy: measureGoalPolicy(result.snapshot, task.question),
          }).ok,
        ).toBe(true);
      }
    }
  });
});

it.each(['1/3', 'sqrt(2)', '7'])('replays cube diagonal ratios at scale %s across authored names and endpoint orders', async (a) => {
  for (const renamed of [false, true])
    for (const reverse of [false, true])
      for (const reciprocal of [false, true]) {
        await yieldSweep();
        const scene = templateScene('cube', { a });
        if (renamed) scene.points.reverse().forEach((point, i) => (point.name = `T${i + 1}`));
        setAppLocale(renamed ? 'en' : 'ru');
        for (const [first, second, squared, inverse] of [
          [['A', 'C1'], ['A', 'C'], '3/2', '2/3'],
          [['B', 'D'], ['A', 'C'], '1', '1'],
        ] as const) {
          const pairs = [first, second].map((pair) => (reverse ? [...pair].reverse() : [...pair]));
          if (reciprocal) pairs.reverse();
          const input = assembleSolveInput({ scene, taskKind: 'segment-ratio', slots: { s1: pairs[0], s2: pairs[1] } });
          const task = prepareMeasure('segment-ratio', input);
          if (task.status !== 'ready') throw Error(task.reason);
          const result = solvePreparedMeasure(task);
          if (result.status !== 'proved')
            throw Error(`${a}/${renamed}/${reverse}/${reciprocal}: ${result.status}: ${'error' in result ? result.error : ''}`);
          expect(radEq(result.value.squared, parseExact(reciprocal ? inverse : squared))).toBe(true);
          expect(result.solution.steps.every((step) => step.note!.length <= 340 && step.cues.length > 0)).toBe(true);
          expect(
            replay(result.snapshot, result.candidate, result.store, MEASURE_RULES, undefined, FIGURE_AUTHORITY, {
              context: task.context,
              goalPolicy: measureGoalPolicy(result.snapshot, task.question),
            }).ok,
          ).toBe(true);
        }
      }
});
