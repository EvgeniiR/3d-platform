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
  it('reads the common centroid from any three opposite face centres of a deformed tetrahedron', () => {
    const faces = [
      ['B', 'C', 'D'],
      ['A', 'C', 'D'],
      ['A', 'B', 'D'],
      ['A', 'B', 'C'],
    ];
    const vertices = ['A', 'B', 'C', 'D'];
    for (const shear of [-5, 0, 7])
      for (const height of [-3, 2, 9])
        for (const reverse of [false, true]) {
          let scene = deformedTetrahedron(shear, height, reverse);
          faces.forEach((refs, i) => {
            scene = append(scene, `M${i + 1}`, {
              kind: 'face-center',
              refs: reverse ? [...refs].reverse() : refs,
              definition: 'triangle-medians',
            });
          });
          for (const omitted of vertices) {
            const segments = vertices.flatMap((vertex, i) => (vertex === omitted ? [] : [[vertex, `M${i + 1}`]]));
            const input = data(scene, { s1: segments[0], s2: segments[1], s3: segments[2] });
            const result = solveAffineVectorDemand('prove-segments-concurrent', input);
            expect(result?.ok).toBe(true);
            if (!result?.ok) continue;
            expect(result.solution.steps.map(({ id }) => id)).toEqual(['affine-concurrent-meeting', 'affine-concurrent-ratios']);
            expect(result.solution.answerTex.match(/3:1/g)).toHaveLength(3);
          }
        }
  });

  it('reads a centroid on opposite-edge midpoint carriers with a moved segment endpoint', () => {
    for (const [shear, height] of [
      [-3, 4],
      [7, -2],
    ]) {
      let scene = deformedTetrahedron(shear, height, false);
      scene = append(scene, 'G', { kind: 'face-center', refs: ['B', 'C', 'D'], definition: 'triangle-medians' });
      for (const [name, a, b] of [
        ['K', 'A', 'B'],
        ['L', 'C', 'D'],
        ['M', 'A', 'C'],
        ['N', 'B', 'D'],
      ]) {
        scene = append(scene, name, { kind: 'midpoint', a, b });
      }
      for (const [share, ratio, reversed] of [
        ['2/3', '3:1', '1:3'],
        ['3/4', '2:1', '1:2'],
        ['1', '1:1', '1:1'],
      ]) {
        const moved = share === '1' ? scene : append(scene, 'P', { kind: 'on-line', a: 'K', b: 'L', t: share });
        const end = share === '1' ? 'L' : 'P';
        for (const [s2, expected] of [
          [['K', end], ratio],
          [[end, 'K'], reversed],
        ] as const) {
          const result = solveAffineVectorDemand('prove-segments-concurrent', data(moved, { s1: ['A', 'G'], s2: [...s2], s3: ['M', 'N'] }));
          expect(result?.ok).toBe(true);
          if (!result?.ok) continue;
          expect(result.solution.steps.map(({ id }) => id)).toEqual(['affine-concurrent-meeting', 'affine-concurrent-ratios']);
          const point = result.solution.steps[0].defines;
          expect(point).toBeDefined();
          expect(result.solution.answerTex).toContain(`${s2[0]}${point}:${point}${s2[1]} = ${expected}`);
        }
      }
    }
  });

  it('uses a single affine plane equation across box dimensions and both segment orders', () => {
    for (const a of ['2', '3', '7/2'])
      for (const b of ['3/2', '5'])
        for (const c of ['1', '9'])
          for (const reverse of [false, true]) {
            const scene = templateScene('box', { a, b, c });
            const slots = reverse
              ? { plane: ['C1', 'D', 'A1'], from: ['D1'], to: ['B'] }
              : { plane: ['A1', 'D', 'C1'], from: ['B'], to: ['D1'] };
            const result = solveAffineVectorDemand('segment-plane-ratio', data(scene, slots));
            expect(result?.ok).toBe(true);
            if (!result?.ok) continue;
            const [, meeting, ratio] = result.solution.steps;
            expect(meeting.lines[0]).toContain('x-y-z');
            expect(meeting.lines.at(-1)).toContain(reverse ? '\\dfrac{1}{3}' : '\\dfrac{2}{3}');
            expect(ratio.lines.at(-1)).toMatch(reverse ? /=1:2$/ : /=2:1$/);
          }
  });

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
  it('reads three axis intercepts in a tetrahedron from either end of a cut segment', () => {
    for (const [share, ratio] of [
      ['1/2', '18:13'],
      ['1', '18:7'],
      ['-10', '45:1'],
      ['-1', ''],
    ] as const)
      for (const reversed of [false, true]) {
        let scene = deformedTetrahedron(3, -5, reversed);
        scene = append(scene, 'G', { kind: 'face-center', refs: ['A', 'B', 'C'], definition: 'triangle-medians' });
        scene = append(scene, 'U', { kind: 'on-line', a: 'D', b: 'A', t: share });
        scene = append(scene, 'V', { kind: 'ratio', a: 'B', b: 'D', m: '1', n: '2' });
        scene = append(scene, 'W', { kind: 'ratio', a: 'D', b: 'C', m: '3', n: '2' });
        const input = data(scene, {
          from: [reversed ? 'G' : 'D'],
          to: [reversed ? 'D' : 'G'],
          plane: reversed ? ['W', 'V', 'U'] : ['U', 'V', 'W'],
        });
        const result = solveAffineVectorDemand('segment-plane-ratio', input);
        if (share === '-1') {
          // The ray meets this plane beyond G, outside the requested segment.
          expect(result).toBeNull();
          continue;
        }
        expect(result?.ok).toBe(true);
        if (!result?.ok) continue;
        const step = result.solution.steps.find((s) => s.id === 'affine-plane-meeting')!;
        expect(step.lines[0]).toMatch(/x.*y.*z=/);
        expect(step.lines.join(' ')).toContain(reversed ? '(1-t)' : 't');
        expect(step.lines.join(' ')).not.toContain('s=');
        expect(result.solution.answerTex).toContain(reversed ? ratio.split(':').reverse().join(':') : ratio);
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
            if (!result?.ok) continue;
            expect(result.solution.answerTex).toContain('1:1');
            const meeting = result.solution.steps.find(({ id }) => id === 'affine-plane-meeting')!;
            expect(meeting.lines[0]).toBe('f(x,y,z)=x+2y+2z');
            const [first, second] = reversed ? ['MB', 'KN'] : ['BM', 'NK'];
            expect(meeting.lines[1]).toContain(`f(\\overrightarrow{${first}})=f(\\overrightarrow{${second}})=0`);
            expect(meeting.lines).toContain('f(A)=0,\\quad f(C)=2');
            expect(meeting.lines.join(' ')).not.toMatch(/t=.*[sr]=|s\\,/);
          }
  });
  it('uses the one changing coordinate for planes parallel to two affine axes', () => {
    const vertices = ['B', 'D', 'A1'];
    const axes = ['x', 'y', 'z'];
    for (const [index, end] of vertices.entries()) {
      const directions = vertices.filter((other) => other !== end);
      for (const [m, n] of [
        ['1', '2'],
        ['3', '2'],
        ['2', '7'],
      ]) {
        const scene = append(templateScene('box', { a: '6', b: '5', c: '7' }), 'P', { kind: 'ratio', a: 'A', b: end, m, n });
        for (const reverse of [false, true]) {
          const ends = [...directions.slice(0, 1), 'C1'];
          if (reverse) ends.reverse();
          const input = data(scene, { from: [ends[0]], to: [ends[1]] });
          const plane = givenPlane(
            { refs: ['P', 'A', directions[0], 'A', directions[1]], form: 'parallel-lines' },
            new Map(input.allPoints!.map((point) => [point.id, point])),
          );
          if (typeof plane === 'string') throw new Error(plane);
          const result = solveAffineVectorDemand('segment-plane-ratio', { ...input, planes: { plane } });
          expect(result?.ok).toBe(true);
          if (!result?.ok) continue;
          expect(result.solution.steps.map(({ id }) => id)).toEqual(['affine-basis', 'affine-plane-meeting', 'affine-division-ratio']);
          expect(result.solution.steps[0].lines[1]).toContain(`${axes[index]}(P)`);
          const step = result.solution.steps.find(({ id }) => id === 'affine-plane-meeting')!;
          expect(step.lines[0]).toMatch(new RegExp(`^${axes[index]}=`));
          expect(step.lines.join(' ')).not.toMatch(/s=|r=/);
          expect(result.solution.answerTex).toContain(reverse ? `${n}:${m}` : `${m}:${n}`);
        }
      }
    }
  });

  it('reads an oblique plane by its reference directions and anchor in an affine frame', () => {
    for (const dimensions of [
      { a: '7', b: '5', c: '8' },
      { a: '5/3', b: '4', c: '7/2' },
    ]) {
      let scene = templateScene('box', dimensions);
      scene = append(scene, 'P', { kind: 'on-line', a: 'A', b: 'B', t: '1/3' });
      scene = append(scene, 'Q', { kind: 'midpoint', a: 'A', b: 'D' });
      scene = append(scene, 'R', { kind: 'on-line', a: 'A1', b: 'A', t: '3/4' });
      for (const reversed of [false, true]) {
        const [from, to] = reversed ? ['C1', 'A'] : ['A', 'C1'];
        const input = data(scene, { from: [from], to: [to] });
        const plane = givenPlane(
          { refs: reversed ? ['B1', 'R', 'Q', 'P'] : ['B1', 'P', 'Q', 'R'], form: 'parallel-plane' },
          new Map(input.allPoints!.map((point) => [point.id, point])),
        );
        if (typeof plane === 'string') throw Error(plane);
        const outcome = solveCoordinate('segment-plane-ratio', { ...input, planes: { plane } });
        if (!outcome.ok) throw Error(outcome.error);
        const step = outcome.solution.steps.find(({ id }) => id === 'affine-plane-meeting');
        expect(step?.lines).toEqual(
          expect.arrayContaining([
            'f(x,y,z)=3x+2y+4z',
            '\\alpha:\\ f(x,y,z)=7',
            reversed ? 'f(C_{1})=9,\\quad f(A)=0' : 'f(A)=0,\\quad f(C_{1})=9',
          ]),
        );
        expect(outcome.solution.answerTex).toContain(reversed ? '2:7' : '7:2');
      }
    }
  });
});
