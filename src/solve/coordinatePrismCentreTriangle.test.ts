import { describe, expect, it } from 'vitest';
import katex from 'katex';
import { addPoint } from '../model/sceneObjects';
import type { Scene } from '../model/types';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { templateScene } from '../test/scenes';
import { solve } from './solvers';

function lateralCentres(scene: Scene): Scene {
  for (const [name, refs] of [
    ['K', ['A', 'B', 'B1', 'A1']],
    ['L', ['B', 'C', 'C1', 'B1']],
    ['M', ['C', 'A', 'A1', 'C1']],
  ] as const)
    scene = addPoint(scene, {
      name,
      role: 'aux',
      def: { kind: 'face-center', refs: [...refs], definition: 'parallelogram-diagonals' },
    }).scene;
  return scene;
}

function area(scene: Scene, tri: string[]) {
  const taskKind = 'triangle-area';
  const input = assembleSolveInput({ scene, taskKind, slots: { tri } });
  const result = solve(taskKind, { ...input, method: 'coordinate' });
  if (!result.ok) throw new Error(result.error);
  return result.solution;
}

describe('triangle area by cancellation of the common prism translation', () => {
  it.each([
    ['5', 'mid-AB', 'K', 'L'],
    ['17/4', 'centroid', 'K', 'L'],
    ['3', 'A', 'L', 'K'],
  ])('keeps the area independent of height %s, foot %s and division direction', (h, foot, from, to) => {
    const scene = lateralCentres(templateScene('general-prism', { a: '6', b: '4', angle: '60', h, foot }));
    const initial = area(scene, ['K', 'L', 'M']);
    expect(initial.steps.map(({ id }) => id)).toEqual(['prism-lateral-edge-midpoints', 'prism-medial-triangle-area']);
    expect(initial.steps[0].cues.some((cue) => cue.kind === 'point' && cue.label === "A'")).toBe(true);
    expect(initial.answerTex).toContain('\\dfrac{3\\sqrt{3}}{2}');
    const names = new Map(scene.points.map((point) => [point.name, point.id]));
    const division = addPoint(scene, {
      name: 'N',
      role: 'aux',
      def: { kind: 'ratio', a: names.get(from)!, b: names.get(to)!, m: from === 'K' ? '2' : '3', n: from === 'K' ? '3' : '2' },
    }).scene;
    const solution = area({ ...division, points: [...division.points].reverse() }, ['N', 'M', 'K']);
    expect(solution.answerTex).toContain('\\dfrac{3\\sqrt{3}}{5}');
    expect(solution.steps).toHaveLength(5);
    const vectors = solution.steps.find((step) => step.id === 'prism-centre-side-vectors')!;
    expect(vectors.lines.join(' ')).toContain('\\dfrac{1}{5}\\overrightarrow{AC}');
    expect(vectors.lines).toContain('KN:NL=2:3');
    expect(vectors.cues.filter((cue) => cue.kind === 'vector').map((cue) => cue.label)).toContain('KN');
    for (const line of [...initial.steps, ...solution.steps].flatMap((step) => step.lines))
      expect(() => katex.renderToString(line)).not.toThrow();
  });

  it.each([
    ['5', '3', '120', '\\dfrac{15\\sqrt{3}}{16}'],
    ['5/2', '8', '90', '\\dfrac{5}{2}'],
  ])('uses the stated base lengths %s and %s and angle %s after renaming and reordering the points', (a, b, angle, answer) => {
    const scene = lateralCentres(templateScene('general-prism', { a, b, angle, h: '11/3', foot: 'mid-AB' }));
    const names: Record<string, string> = { A: 'J', B: 'V', C: 'Y', K: 'E', L: 'F', M: 'G' };
    const points = [...scene.points].reverse().map((point) => ({ ...point, name: names[point.name] ?? point.name }));
    const solution = area({ ...scene, points }, ['M', 'K', 'L']);
    expect(solution.answerTex).toContain(answer);
    expect(solution.steps[0].lines.join(' ')).toContain("\\overrightarrow{JJ'}");
    expect(solution.steps[1].lines.join(' ')).toContain('\\sin\\angle VJY');
    expect(solution.steps[1].lines.join(' ')).toContain(`\\sin ${angle}^\\circ`);
  });

  it('keeps the coordinate derivation when only three base sides are given', () => {
    const scene = lateralCentres(templateScene('general-prism', { a: '3', b: '4', c: '5', baseMode: 'sss', h: '6', foot: 'mid-AB' }));
    const solution = area(scene, ['K', 'L', 'M']);
    expect(solution.answerTex).toMatch(/^S = \\dfrac\{3\}\{2\}/);
    expect(solution.steps.some(({ id }) => id === 'prism-centre-side-vectors')).toBe(true);
  });

  it('uses the general coordinate derivation when the live hull is no longer a translation of one base', () => {
    const scene = lateralCentres(templateScene('general-prism', { a: '6', b: '4', angle: '60', h: '5', foot: 'mid-AB' }));
    const changed = {
      ...scene,
      points: scene.points.map((point) =>
        point.id === 'B1' && point.def.kind === 'coords' ? { ...point, def: { ...point.def, x: '11' } } : point,
      ),
    };
    const solution = area(changed, ['K', 'L', 'M']);
    expect(solution.steps.some(({ id }) => id === 'prism-centre-midpoints')).toBe(false);
    expect(solution.answerTex).not.toBe(area(scene, ['K', 'L', 'M']).answerTex);
  });
});
