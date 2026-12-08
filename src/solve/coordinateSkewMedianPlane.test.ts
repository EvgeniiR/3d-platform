import katex from 'katex';
import { describe, expect, it } from 'vitest';
import { vDot, vEq, vMid, vSub } from '../math/vec3';
import { radIsZero } from '../math/rad';
import type { Scene } from '../model/types';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { templateScene } from '../test/scenes';
import { solveDistanceSkewLines } from './coordinateDistances';

function lines(scene: Scene, l1: string[], l2: string[]) {
  const input = assembleSolveInput({ scene, taskKind: 'distance-skew-lines', slots: { l1, l2 } });
  const result = solveDistanceSkewLines(input);
  if (!result.ok) throw Error(result.error);
  return { solution: result.solution, points: new Map(input.allPoints!.map((point) => [point.id, point])) };
}

describe('opposite edges in the median plane of a regular triangular pyramid', () => {
  it('reduces the distance to a common perpendicular in the section and measures it by area', () => {
    const scene = templateScene('pyramid', { n: '3', a: '6', h: '6' });
    const { solution, points } = lines(scene, ['A', 'B'], ['C', 'S']);
    expect(solution.steps.map(({ id }) => id)).toEqual([
      'skew-median-plane',
      'skew-median-plane-foot',
      'skew-median-plane-lengths',
      'skew-median-plane-distance',
    ]);
    expect(solution.answerTex).toMatch(/^d = \\dfrac\{9\}\{2\}/);
    const [a, b, c, s] = ['A', 'B', 'C', 'S'].map((id) => points.get(id)!.position);
    const witness = solution.cues.find((cue) => cue.kind === 'segment' && cue.label === 'MH');
    if (witness?.kind !== 'segment') throw Error('Expected the drawn common perpendicular');
    expect(vEq(witness.from, vMid(a, b))).toBe(true);
    expect(radIsZero(vDot(vSub(witness.to, witness.from), vSub(b, a)))).toBe(true);
    expect(radIsZero(vDot(vSub(witness.to, witness.from), vSub(s, c)))).toBe(true);
    const formulas = solution.steps.flatMap(({ lines: rows }) => rows);
    expect(formulas.join(' ')).toContain('CM\\cdot SO=CS\\cdot MH');
    for (const formula of formulas) expect(() => katex.renderToString(formula)).not.toThrow();
  });

  it.each([
    [{ a: '9', heightMode: 'lateral-edge', lateralEdge: '6' }, '\\dfrac{9\\sqrt{3}}{4}', '\\sqrt{ZT^2-ZO^2}'],
    [{ a: '6', heightMode: 'apothem', apothem: '4' }, '\\dfrac{3\\sqrt{39}}{5}', '\\sqrt{TM^2-OM^2}'],
  ] as const)('uses the stated inverse dimension %o for renamed and reversed edges', (params, answer, height) => {
    const original = templateScene('pyramid', { n: '3', ...params });
    const names: Record<string, string> = { A: 'Z', B: 'U', C: 'W', S: 'T' };
    const scene: Scene = {
      ...original,
      points: original.points.map((point) => ({ ...point, name: names[point.id] ?? point.name })),
    };
    const { solution } = lines(scene, ['S', 'A'], ['C', 'B']);
    expect(solution.answerTex).toContain(answer);
    expect(solution.steps[0].lines).toContain('WU\\perp (ZMT)');
    const statement = solution.steps[2].lines.join(' ');
    expect(statement).toContain(height);
  });

  it('retains the general vector argument when the edited apex is no longer regular', () => {
    const scene = templateScene('pyramid', { n: '3', a: '6', h: '6' });
    scene.points = scene.points.map((point) =>
      point.id === 'S' && point.def.kind === 'coords' ? { ...point, def: { ...point.def, x: '1' } } : point,
    );
    const { solution } = lines(scene, ['A', 'B'], ['C', 'S']);
    expect(solution.steps.some(({ id }) => id === 'common-perpendicular')).toBe(true);
    expect(solution.steps.some(({ id }) => id === 'skew-median-plane')).toBe(false);
  });
});
