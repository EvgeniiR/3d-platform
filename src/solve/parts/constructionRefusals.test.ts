import { afterEach, describe, expect, it } from 'vitest';
import { planBox } from '../../app/polyhedronConstructions';
import { appLocale, setAppLocale } from '../../i18n/locale';
import { radFromInt } from '../../math/rad';
import { withPolyhedron } from '../../model/polyhedra';
import { resolveScene } from '../../model/resolveScene';
import { sceneFromTemplate } from '../../model/sceneTemplate';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { getMethodOptions } from '../methods';
import { solve } from '../solvers';
import type { SolveInput } from '../types';
import { preparePartSource } from './prepare';

const previous = appLocale();
afterEach(() => setAppLocale(previous));

/** The same small cube authored either by its square base or by seven divisions from A. */
function smallCube(path: 'normal-offset' | 'ratios', edge = '6'): SolveInput {
  const built = sceneFromTemplate('cube', { a: edge });
  if (!built.ok) throw Error(built.error);
  let scene = built.scene;
  const ends = path === 'normal-offset' ? ['B', 'C', 'D'] : ['B', 'C', 'D', 'A1', 'B1', 'C1', 'D1'];
  const names = ['M', 'N', 'K', 'P', 'Q', 'R', 'T'];
  ends.forEach((b, index) =>
    scene.points.push({
      id: names[index],
      name: names[index],
      role: 'aux',
      def: { kind: 'ratio', a: 'A', b, m: '1', n: '2' },
    }),
  );
  if (path === 'normal-offset') {
    const plan = planBox(scene, resolveScene(scene), {
      shape: 'cube',
      base: ['A', 'M', 'N', 'K'],
      side: { point: 'A1', opposite: false },
    });
    if (!plan.ok) throw Error(plan.reason);
    scene = plan.scene;
  } else scene = withPolyhedron(scene, ['A', ...names]);
  return {
    ...assembleSolveInput({ scene, taskKind: 'solid-volume', slots: { body: [scene.polyhedra.at(-1)!.id] } }),
    method: 'synthetic',
  };
}

describe('valid selected-body constructions and school-proof source boundaries', () => {
  it.each(['4', '6', '9'])('distinguishes normal offsets from invalid definitions at edge %s', (edge) => {
    const input = smallCube('normal-offset', edge);
    expect(input.polyhedra?.[0].error).toBeNull();
    expect(input.scene!.points.filter((point) => point.def.kind === 'normal-offset')).toHaveLength(4);
    expect(preparePartSource('solid-volume', input)).toEqual({ status: 'outside-framework', reason: 'closure' });
    const coordinate = solve('solid-volume', { ...input, method: 'coordinate' });
    expect(coordinate.ok).toBe(true);
    if (!coordinate.ok) throw Error(coordinate.error);
    expect(coordinate.solution.answerTex).toContain(edge === '4' ? '64' : edge === '6' ? '8' : '27');
  });

  it('retains the actual source refusal through public method discovery in both languages', () => {
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const input = smallCube('normal-offset');
      const methods = getMethodOptions('solid-volume', input);
      const school = methods.find((option) => option.method === 'synthetic')!;
      expect(school.available).toBe(false);
      expect(school.search).toMatchObject({ status: 'not-searched', outcome: 'outside-framework', reason: 'closure' });
      expect(school.reason).toContain(
        locale === 'en' ? 'cannot yet justify with school theorems' : 'ещё не обосновывает школьными теоремами',
      );
      expect(methods.find((option) => option.method === 'coordinate')?.available).toBe(true);
      const result = solve('solid-volume', input);
      expect(result.ok).toBe(false);
      if (result.ok) throw Error('Normal offsets have no school-proof source yet');
      expect(result.search).toMatchObject({ outcome: 'outside-framework', reason: 'closure' });
      expect(result.error).not.toContain(locale === 'en' ? 'Restore those constructions' : 'Восстановите эти построения');
    }
  });

  it('admits the same cube built by divisions and keeps an unsuccessful proof search distinct', () => {
    const input = smallCube('ratios');
    expect(preparePartSource('solid-volume', input).status).toBe('ready');
    const result = solve('solid-volume', input);
    expect(result.search?.outcome).not.toBe('invalid-input');
    if (!result.ok) expect(result.error).not.toContain('Восстановите эти построения');
    const coordinate = solve('solid-volume', { ...input, method: 'coordinate' });
    if (!coordinate.ok) throw Error(coordinate.error);
    expect(coordinate.solution.answerTex).toContain('8');
  });

  it('rejects missing, cyclic, unresolved and stale dependencies before unsupported source admission', () => {
    for (const defect of ['missing', 'cycle', 'unresolved'] as const) {
      const input = smallCube('normal-offset');
      const point = input.scene!.points.find((point) => point.id === 'M')!;
      point.def =
        defect === 'missing'
          ? { kind: 'midpoint', a: 'absent', b: 'B' }
          : defect === 'cycle'
            ? { kind: 'midpoint', a: 'M', b: 'B' }
            : { kind: 'ratio', a: 'A', b: 'B', m: '0', n: '0' };
      expect(preparePartSource('solid-volume', input), defect).toEqual({ status: 'invalid-input', reason: 'definitions' });
    }
    const stale = smallCube('normal-offset');
    stale.polyhedra![0].refs = ['A', 'B', 'D', 'A1'];
    expect(preparePartSource('solid-volume', stale)).toEqual({ status: 'invalid-input', reason: 'definitions' });
  });

  it('rejects coordinate disagreement even when the scene uses a valid unsupported construction', () => {
    const input = smallCube('normal-offset');
    const point = input.allPoints!.find((point) => point.id === 'P')!;
    point.position = { ...point.position, x: radFromInt(1) };
    expect(preparePartSource('solid-volume', input)).toEqual({ status: 'invalid-input', reason: 'point-mismatch' });
    expect(preparePartSource('solid-volume', { ...smallCube('normal-offset'), allPoints: [] })).toEqual({
      status: 'invalid-input',
      reason: 'point-mismatch',
    });
  });
});
