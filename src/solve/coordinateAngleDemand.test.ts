import { describe, expect, it } from 'vitest';
import { v3int, vDot, vIsZero, vSub } from '../math/vec3';
import { radIsZero } from '../math/rad';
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
});
