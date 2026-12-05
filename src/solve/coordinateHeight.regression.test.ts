import { describe, expect, it } from 'vitest';
import { SYMBOL_SCALE, type MeasureScale } from '../math/dimension';
import { addPoint } from '../model/sceneObjects';
import type { PointDef, Scene } from '../model/types';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { templateScene } from '../test/scenes';
import { solve } from './solvers';

const division = (a: string, b: string, m: string, n: string): PointDef => ({ kind: 'ratio', a, b, m, n });
const withPoint = (scene: Scene, name: string, def: PointDef): Scene => addPoint(scene, { name, role: 'aux', def }).scene;

function baseDistance(scene: Scene, name: string, plane = ['A', 'B', 'C'], scale?: MeasureScale) {
  const kind = 'distance-point-plane';
  const input = assembleSolveInput({ scene, taskKind: kind, slots: { point: [name], plane }, scale });
  const result = solve(kind, { ...input, method: 'coordinate', scale });
  if (!result.ok) throw new Error(result.error);
  return result.solution;
}

describe('one-coordinate derivations of template height', () => {
  it.each([
    ['60', 'centroid', '1', '2', '\\dfrac{10}{3}'],
    ['120', 'orthocenter', '1', '2', '\\dfrac{10}{3}'],
    ['120', 'orthocenter', '3', '2', '2'],
    ['90', 'A', '2', '3', '3'],
  ])('uses the stated height independently of the base angle %s, foot %s and ratio %s:%s', (angle, foot, m, n, expected) => {
    const scene = templateScene('general-triangular-pyramid', { a: '4', b: '6', angle, h: '5', foot });
    const solution = baseDistance(withPoint(scene, 'K', division('S', 'B', m, n)), 'K');
    expect(solution.steps.map(({ id }) => id)).toEqual(['coordinate-base-levels', 'height-coordinate-K', 'distance-coordinate-plane']);
    expect(solution.steps[1].lines.join(' ')).toContain(expected);
    expect(solution.answerTex.split(' \\approx')[0]).toBe(`d = ${expected}`);
  });

  it('derives a shared midpoint once before the dependent ratio, using the current coordinate notation', () => {
    const scene = templateScene('general-triangular-pyramid', { a: '4', b: '6', angle: '120', h: '12', foot: 'orthocenter' });
    const m = withPoint(scene, 'M', { kind: 'midpoint', a: 'A', b: 'S' });
    const n = withPoint(m, 'N', division('M', 'B', '1', '2'));
    const k = withPoint(n, 'K', { kind: 'midpoint', a: 'M', b: 'N' });
    const solution = baseDistance(k, 'K', ['C', 'A', 'B'], SYMBOL_SCALE);
    const coordinateSteps = solution.steps.filter(({ id }) => id.startsWith('height-coordinate-'));
    expect(coordinateSteps.map(({ id }) => id)).toEqual(['height-coordinate-M', 'height-coordinate-N', 'height-coordinate-K']);
    expect(coordinateSteps[1].lines.join(' ')).toContain('Z_{M}+t');
    expect(coordinateSteps[2].dependsOn).toEqual(['height-coordinate-M', 'height-coordinate-N']);
    expect(solution.answerTex).toBe('d = 5\\,a');
  });

  it('uses the two given levels of an oblique prism', () => {
    const scene = templateScene('general-prism', { a: '4', b: '6', angle: '120', h: '9', foot: 'centroid' });
    const solution = baseDistance(withPoint(scene, 'K', division('A1', 'B', '1', '2')), 'K');
    expect(solution.steps.map(({ id }) => id)).toEqual(['coordinate-base-levels', 'height-coordinate-K', 'distance-coordinate-plane']);
    expect(solution.steps[0].lines).toContain('z_{A_{1}}=h=9');
    expect(solution.answerTex).toBe('d = 6');
  });

  it('justifies the upper level of a regular prism from its stated lateral edge', () => {
    const scene = templateScene('prism', { n: '3', a: '4', h: '9' });
    const solution = baseDistance(withPoint(scene, 'K', division('A1', 'B', '1', '2')), 'K');
    expect(solution.steps[0].id).toBe('coordinate-base-levels');
    expect(solution.steps[0].note).toContain('Боковые рёбра правильной призмы перпендикулярны основанию');
    expect(solution.answerTex).toBe('d = 6');
  });

  it('recomputes from current coordinates after the template height premise is withdrawn', () => {
    const scene = templateScene('general-triangular-pyramid', { a: '4', b: '6', angle: '120', h: '5', foot: 'orthocenter' });
    const moved = {
      ...scene,
      points: scene.points.map((point) =>
        point.id === 'S' && point.def.kind === 'coords' ? { ...point, def: { ...point.def, z: '9' } } : point,
      ),
    };
    const solution = baseDistance(withPoint(moved, 'K', division('S', 'B', '1', '2')), 'K');
    expect(solution.answerTex).toBe('d = 6');
    expect(solution.steps.map(({ id }) => id)).not.toContain('coordinate-base-levels');
  });

  it('does not treat an inactive remembered height as a given', () => {
    const scene = templateScene('general-triangular-pyramid', {
      a: '4',
      b: '6',
      angle: '120',
      h: '5',
      l: '9',
      foot: 'A',
      verticalMode: 'lateral-edge',
    });
    const solution = baseDistance(withPoint(scene, 'K', division('S', 'B', '1', '2')), 'K');
    expect(solution.answerTex).toBe('d = 6');
    expect(solution.steps.map(({ id }) => id)).not.toContain('coordinate-base-levels');
  });
});
