/** Range checks for affine demands; metric shape, orientation and source shares vary independently. */
import { describe, expect, it } from 'vitest';
import { RAD_ONE, radDiv, radFromRat, radIsZero, radSub, radToNumber } from '../math/rad';
import { rat } from '../math/rational';
import { vCross, vDot, vEq, vScale, vSub } from '../math/vec3';
import { resolveScene } from '../model/resolveScene';
import { addPoint } from '../model/sceneObjects';
import type { PointDef, Scene } from '../model/types';
import { templateScene } from '../test/scenes';
import { solveCoordinate } from './coordinate';
import { solveAffineVectorDemand } from './affineVectorSolvers';
import { givenPlane } from './givenPlane';
import type { Pt, SolveInput } from './types';

function append(scene: Scene, name: string, def: PointDef): Scene {
  return addPoint(scene, { name, role: 'aux', def }).scene;
}
function data(scene: Scene, names: Record<string, string[]>): SolveInput {
  const resolved = resolveScene(scene);
  const allPoints: Pt[] = scene.points.flatMap((point) => {
    const position = resolved.byId.get(point.id)?.position;
    return position ? [{ id: point.id, name: point.name, position }] : [];
  });
  const at = (name: string) => allPoints.find((point) => point.name === name)!;
  return { scene, allPoints, slots: Object.fromEntries(Object.entries(names).map(([slot, refs]) => [slot, refs.map(at)])) };
}
function deformedTetrahedron(shear: number, height: number, reverse: boolean): Scene {
  const source = templateScene('tetrahedron', { a: '6' });
  const positions = [
    [1, -2, 3],
    [6, -2, 3],
    [shear, 2, 3],
    [shear + 1, -1, 3 + height],
  ];
  const points = source.points.map((point, index) => ({
    ...point,
    def: { kind: 'coords' as const, x: String(positions[index][0]), y: String(positions[index][1]), z: String(positions[index][2]) },
  }));
  return { ...source, template: null, points: reverse ? points.reverse() : points };
}
function plainLength(from: Pt, to: Pt): number {
  const a = from.position,
    b = to.position;
  return Math.hypot(radToNumber(b.x) - radToNumber(a.x), radToNumber(b.y) - radToNumber(a.y), radToNumber(b.z) - radToNumber(a.z));
}

describe('affine vector demand ranges', () => {
  it('keeps centroid and median-intersection ratios over nonregular tetrahedron shapes and basis orders', () => {
    for (let shear = -5; shear <= 5; shear += 1)
      for (const height of [-7, -2, 1, 4, 9])
        for (const reverse of [false, true]) {
          let scene = deformedTetrahedron(shear, height, reverse);
          scene = append(scene, 'G', { kind: 'face-center', refs: ['B', 'C', 'D'], definition: 'triangle-medians' });
          scene = append(scene, 'H', { kind: 'face-center', refs: ['A', 'C', 'D'], definition: 'triangle-medians' });
          let input = data(scene, { s1: ['G', 'H'], s2: ['A', 'B'] });
          const centroids = solveAffineVectorDemand('segment-ratio', input);
          expect(centroids?.ok).toBe(true);
          if (centroids?.ok) expect(centroids.solution.answerTex).toContain('1:3');
          for (const [name, a, b] of [
            ['K', 'B', 'D'],
            ['L', 'C', 'D'],
            ['M', 'A', 'B'],
          ])
            scene = append(scene, name, { kind: 'midpoint', a, b });
          scene = append(scene, 'P', { kind: 'cross-plane', a: 'A', b: 'K', refs: ['B', 'L', 'C', 'M'], form: 'parallel-line' });
          scene = append(scene, 'Q', { kind: 'cross-lines', a: 'P', along: ['C', 'M'], c: 'B', d: 'L' });
          input = data(scene, { s1: ['P', 'Q'], s2: ['C', 'M'] });
          const median = solveAffineVectorDemand('segment-ratio', input);
          expect(median?.ok).toBe(true);
          if (median?.ok) expect(median.solution.answerTex).toContain('2:5');
          expect(plainLength(...(input.slots.s1 as [Pt, Pt])) / plainLength(...(input.slots.s2 as [Pt, Pt]))).toBeCloseTo(0.4, 12);
          expect(
            vEq(
              vSub(input.slots.s1[1].position, input.slots.s1[0].position),
              vScale(vSub(input.slots.s2[1].position, input.slots.s2[0].position), radFromRat(rat(-2n, 5n))),
            ),
          ).toBe(true);
        }
  });
  it('retains authored division points as direct meetings across a range of shares and plane orders', () => {
    for (let denominator = 2; denominator <= 12; denominator += 1)
      for (let numerator = 1; numerator < denominator; numerator += 1)
        for (const reverse of [false, true]) {
          let scene = deformedTetrahedron(denominator, numerator, reverse);
          scene = append(scene, 'K', { kind: 'on-line', a: 'A', b: 'B', t: `${numerator}/${denominator}` });
          scene = append(scene, 'L', { kind: 'on-line', a: 'A', b: 'C', t: `${numerator}/${denominator}` });
          scene = append(scene, 'M', { kind: 'on-line', a: 'A', b: 'D', t: `${numerator}/${denominator}` });
          const input = data(scene, { plane: reverse ? ['M', 'L', 'K'] : ['K', 'L', 'M'], from: ['A'], to: ['B'] });
          const result = solveCoordinate('segment-plane-ratio', input);
          expect(result.ok).toBe(true);
          if (!result.ok) continue;
          expect(result.solution.steps.map((step) => step.id)).toEqual(['meeting-given', 'division-ratio']);
          expect(result.solution.steps.some((step) => step.defines)).toBe(false);
          // The line is shown off the plane by a named point of it, and that point is checked here independently.
          const [given] = result.solution.steps;
          expect(given.note).toContain('Прямая AB не лежит в плоскости');
          expect(given.note).toContain('её точка A плоскости не принадлежит');
          expect(given.lines).toContain('A\\notin\\alpha');
          const [k, l, m, a] = ['K', 'L', 'M', 'A'].map((name) => input.allPoints!.find((point) => point.name === name)!.position);
          expect(radIsZero(vDot(vCross(vSub(l, k), vSub(m, k)), vSub(a, k)))).toBe(false);
          expect(result.solution.coordinateFrame).toBe('affine');
          const share = radFromRat(rat(BigInt(numerator), BigInt(denominator)));
          expect(radToNumber(radDiv(share, radSub(RAD_ONE, share))!)).toBeCloseTo(numerator / (denominator - numerator), 12);
        }
  });
  it('uses prism source translations across lengths, heights, origins and reversed cutting directions', () => {
    for (const side of ['2', '5', '7/3'])
      for (const height of ['1', '4', '11/2'])
        for (const origin of ['vertex', 'center'])
          for (const reversed of [false, true]) {
            let scene = templateScene('prism', { n: '3', a: side, h: height, origin });
            scene = append(scene, 'M', { kind: 'midpoint', a: 'A', b: 'A1' });
            scene = append(scene, 'N', { kind: 'midpoint', a: 'B', b: 'C' });
            scene = append(scene, 'K', { kind: 'ratio', a: 'B', b: 'B1', m: '1', n: '3' });
            const input = data(scene, { from: ['A'], to: ['C'] });
            const plane = givenPlane(
              { refs: reversed ? ['M', 'B', 'K', 'N'] : ['B', 'M', 'N', 'K'], form: 'parallel-line' },
              new Map(input.allPoints!.map((point) => [point.id, point])),
            );
            if (typeof plane === 'string') throw new Error(plane);
            const result = solveAffineVectorDemand('segment-plane-ratio', { ...input, planes: { plane } });
            expect(result?.ok).toBe(true);
            if (result?.ok) expect(result.solution.answerTex).toContain('1:1');
          }
  });
});
