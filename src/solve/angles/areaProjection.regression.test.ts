import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { radEq } from '../../math/rad';
import { parseExact } from '../../math/parse';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { ANGLE_RULES } from './registry';
import { prepareAngle } from './prepare';
import { solvePreparedAngle } from './solve';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */

afterEach(() => setAppLocale('ru'));
describe('triangle area projection angle source acceptance', () => {
  // Independent source-only review fixes nine final steps before recipe or grouping tuning.
  const CEILING = 9;
  it('replays native box and triangular prism triangle projections from their own sources', () => {
    for (const [scene, first, second, expected] of [
      [templateScene('box', { a: '3', b: '4', c: '12' }), ['A', 'B1', 'D1'], ['A', 'B', 'D'], '1/26'],
      [templateScene('prism', { n: '3', a: '6', h: '4' }), ['A', 'B1', 'C1'], ['A', 'B', 'C'], '27/43'],
    ] as const) {
      const input = {
        ...assembleSolveInput({ scene, taskKind: 'angle-planes', slots: { plane1: [...first], plane2: [...second] } }),
        method: 'synthetic' as const,
      };
      const prepared = prepareAngle('angle-planes', input);
      expect(prepared.status).toBe('ready');
      if (prepared.status !== 'ready') throw Error(prepared.reason);
      expect(ANGLE_RULES.find((rule) => rule.id === 'angle.area-projection')?.theorem?.inverse).toBeTypeOf('function');
      const outcome = solvePreparedAngle(prepared, { rules: ANGLE_RULES });
      expect(outcome.status, JSON.stringify(outcome.status)).toBe('proved');
      if (outcome.status !== 'proved') continue;
      expect(outcome.proof.applications.some((application) => application.rule === 'angle.area-projection')).toBe(true);
      expect(radEq(outcome.value.cosSquared, parseExact(expected))).toBe(true);
      expect(outcome.solution.steps.length).toBeLessThanOrEqual(CEILING);
      expect(new Set(outcome.solution.steps.map((step) => step.title)).size).toBe(outcome.solution.steps.length);
    }
  });

  it('reads a triangle on staggered edge points through its own feet and draws both compared triangles', () => {
    const box = templateScene('box', { a: '3', b: '4', c: '12' });
    const scene = {
      ...box,
      points: [
        ...box.points,
        ...(
          [
            ['M', 'A', 'A1', '1/4'],
            ['N', 'B', 'B1', '1/2'],
            ['P', 'D', 'D1', '3/4'],
          ] as const
        ).map(([id, a, b, t]) => ({ id, name: id, role: 'aux' as const, def: { kind: 'on-line' as const, a, b, t } })),
      ],
    };
    const input = {
      ...assembleSolveInput({ scene, taskKind: 'angle-planes', slots: { plane1: ['M', 'N', 'P'], plane2: ['A', 'B', 'D'] } }),
      method: 'synthetic' as const,
    };
    const prepared = prepareAngle('angle-planes', input);
    if (prepared.status !== 'ready') throw Error(prepared.reason);
    const outcome = solvePreparedAngle(prepared, { rules: ANGLE_RULES });
    if (outcome.status !== 'proved') throw Error(outcome.status);
    expect(outcome.proof.applications.some((application) => application.rule === 'angle.area-projection')).toBe(true);
    expect(radEq(outcome.value.cosSquared, parseExact('4/17'))).toBe(true);
    const polygons = outcome.solution.steps
      .at(-1)!
      .cues.flatMap((cue) => (cue.kind === 'polygon' && cue.label ? [[cue.label, cue.color]] : []));
    expect(polygons).toEqual(
      expect.arrayContaining([
        ['MNP', 'a'],
        ['ABD', 'b'],
      ]),
    );
  });
});
