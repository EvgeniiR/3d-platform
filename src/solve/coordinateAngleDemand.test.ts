import { describe, expect, it } from 'vitest';
import { v3int, vDot, vEq, vIsZero, vSub } from '../math/vec3';
import { radIsZero, radSign } from '../math/rad';
import { solveAngleLinePlane, solveAngleLines, solveAnglePlanes, solveDihedralEdge } from './coordinateAngles';
import { normalOfPlane } from './planeSteps';
import type { Pt } from './types';

const point = (id: string, x: number, y: number, z: number): Pt => ({ id, name: id, position: v3int(x, y, z) });

describe('decisive zero-dot angle demands', () => {
  it('ends every nonzero perpendicular pair at its scalar product, retaining a complete angle witness', () => {
    for (const x of [-3, -1, 0, 2, 5])
      for (const y of [-4, -1, 1, 3])
        for (const reversed of [false, true]) {
          const a = point('A', 1, 2, 3),
            b = point('B', 1 + x, 2 + y, 3);
          const c = point('C', -2, 3, 4),
            d = point('D', -2 - y, 3 + x, 7);
          const pair = reversed ? [d, c] : [c, d];
          const result = solveAngleLines({ slots: { l1: [a, b], l2: pair } });
          expect(result.ok).toBe(true);
          if (!result.ok) continue;
          expect(result.solution.answerTex).toBe('\\varphi = 90^\\circ');
          expect(result.solution.steps.at(-1)?.id).toBe('dot-product');
          expect(result.solution.steps.some((step) => step.id === 'lengths' || step.id === 'cos-angle')).toBe(false);
          const arc = result.solution.steps.at(-1)!.cues.find((cue) => cue.kind === 'angle');
          expect(arc?.kind).toBe('angle');
          if (arc?.kind === 'angle') {
            const u = vSub(arc.toward1, arc.at),
              v = vSub(arc.toward2, arc.at);
            expect(vIsZero(u) || vIsZero(v)).toBe(false);
            expect(radIsZero(vDot(u, v))).toBe(true);
          }
        }
  });
  it('settles a zero line-normal scalar product without lengths and keeps containment distinct', () => {
    const p = point('P', 0, 0, 0),
      q = point('Q', 2, 0, 0),
      r = point('R', 0, 3, 0);
    for (const level of [0, 1, -3]) {
      const a = point('A', 1, 1, level),
        b = point('B', 3, 4, level);
      const result = solveAngleLinePlane({ slots: { line: [a, b], plane: [p, q, r] } });
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.solution.answerTex).toBe('\\varphi = 0^\\circ');
        expect(result.solution.steps.map((step) => step.id)).not.toContain('dot-and-lengths');
        expect(result.solution.steps.at(-1)?.title).toBe(level === 0 ? 'Прямая лежит в плоскости' : 'Прямая параллельна плоскости');
      }
    }
  });
  it('preserves nonzero direction validation', () => {
    const a = point('A', 0, 0, 0),
      b = point('B', 0, 0, 1);
    expect(solveAngleLines({ slots: { l1: [a, a], l2: [a, b] } }).ok).toBe(false);
  });
  it('reuses coordinate-plane unit normals for all axes and vertex orders, but rejects collinear triples', () => {
    for (const axis of [0, 1, 2])
      for (const size of [1, 3, 7])
        for (const reverse of [false, true]) {
          const positions = [
            [0, 0, 0],
            [size, 0, 0],
            [0, size + 1, 0],
          ].map((values) => {
            const cycled = [values[(3 - axis) % 3], values[(4 - axis) % 3], values[(5 - axis) % 3]];
            return point(String(values), ...(cycled as [number, number, number]));
          });
          const [p, q, r] = reverse ? [...positions].reverse() : positions;
          const normal = normalOfPlane(p, q, r, 'n');
          expect(normal?.coordinatePlane).toBe(true);
          expect(normal?.lines.join(' ')).not.toMatch(/times|vmatrix/);
          expect(normalOfPlane(p, q, q, 'n')).toBeNull();
        }
  });
  it('finishes perpendicular planes at their normals while an oriented dihedral keeps its obtuse angle', () => {
    const a = point('A', 0, 0, 0),
      b = point('B', 2, 0, 0),
      c = point('C', 0, 3, 0),
      d = point('D', 0, 0, 4);
    const result = solveAnglePlanes({ slots: { plane1: [a, b, c], plane2: [d, b, a] } });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.solution.steps.at(-1)?.id).toBe('perpendicular-normals');
      expect(result.solution.answerTex).toBe('\\varphi = 90^\\circ');
    }
    const obtuse = solveDihedralEdge({ slots: { edge: [a, b], p1: [c], p2: [point('E', 0, -1, 1)] } });
    expect(obtuse.ok).toBe(true);
    if (obtuse.ok) expect(obtuse.solution.answerTex).toContain('135');
  });
  it('translates tilted-edge face directions from different feet to one named vertex', () => {
    const a = point('A', 1, -2, 1);
    const b = point('B', 7, 6, 1);
    const d = point('D', 11, 3, 13);
    for (const share of [-1, 1, 3]) {
      const c = point('C', 1 + 3 * share - 4, -2 + 4 * share + 3, 1);
      for (const edge of [
        [a, b],
        [b, a],
      ]) {
        const result = solveDihedralEdge({ slots: { edge, p1: [c], p2: [d] } });
        if (!result.ok) throw Error(result.error);
        expect(result.solution.answerTex).toContain('-\\dfrac{5}{13}');
        const feet = result.solution.steps.find(({ id }) => id === 'edge-and-face-points')!;
        expect(feet.definedPoints).toEqual(['H']);
        expect(feet.cues).toContainEqual({
          kind: 'point',
          at: v3int(1 + 3 * share, -2 + 4 * share, 1),
          label: 'H',
          color: 'aux',
          keepMarkerClear: true,
        });
        const rays = result.solution.steps.find(({ id }) => id === 'perpendiculars')!;
        const closing = result.solution.steps.at(-1)!;
        for (const angle of [rays, closing]) {
          expect(angle.cues).toContainEqual({ kind: 'point', at: b.position, label: 'B', color: 'aux', keepMarkerClear: true });
          const vectors = angle.cues.flatMap((cue) => (cue.kind === 'vector' ? [cue] : []));
          expect(vectors).toHaveLength(2);
          expect(vectors.every(({ from }) => vEq(from, b.position))).toBe(true);
          const [u, v] = vectors.map(({ from, to }) => vSub(to, from));
          expect(radSign(vDot(u, v))).toBe(-1);
        }
      }
    }
  });

  it('takes the transverse section at the chosen edge endpoint for each coordinate axis', () => {
    for (const axis of ['x', 'y', 'z'] as const) {
      const order = ['x', 'y', 'z'] as const;
      const rotated = (id: string, values: readonly [number, number, number]) =>
        point(id, ...(order.map((_coordinate, index) => values[(index + 3 - order.indexOf(axis)) % 3]) as [number, number, number]));
      const a = rotated('A', [2, 7, -3]);
      const b = rotated('B', [6, 7, -3]);
      const c = rotated('C', [9, 8, -3]);
      const d = rotated('D', [-1, 6, -2]);
      for (const [start, end] of [
        [a, b],
        [b, a],
      ] as const) {
        const result = solveDihedralEdge({ slots: { edge: [start, end], p1: [c], p2: [d] } });
        expect(result.ok).toBe(true);
        if (!result.ok) throw Error(result.error);
        expect(result.solution.answerTex).toBe('\\varphi = 135^\\circ');
        const section = result.solution.steps.find(({ id }) => id === 'perpendiculars');
        expect(section?.lines).toContain(`${axis} = ${start === a ? 2 : 6}`);
        expect(section?.lines.join('\n')).not.toContain('\\dfrac');
        const ray = result.solution.cues.find(({ kind }) => kind === 'angle');
        if (ray?.kind !== 'angle') throw Error('Expected the oriented dihedral arc');
        expect(vEq(ray.at, start.position)).toBe(true);
        expect(radSign(vDot(vSub(ray.toward1, ray.at), vSub(ray.toward2, ray.at)))).toBe(-1);
      }
    }
  });
});
