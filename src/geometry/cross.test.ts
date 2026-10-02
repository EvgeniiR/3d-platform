import { describe, expect, it } from 'vitest';
import { radToNumber } from '../math/rad';
import { parseExact } from '../math/parse';
import { type V3, v3int, vSub } from '../math/vec3';
import { crossLines, crossPlane } from './cross';
import { planeFromPoints } from './section';

/** A point with expression coordinates: «√3» and the like are written as in the input field. */
function p(x: string, y: string, z: string): V3 {
  return { x: parseExact(x), y: parseExact(y), z: parseExact(z) };
}

function approx(v: V3): [number, number, number] {
  return [radToNumber(v.x), radToNumber(v.y), radToNumber(v.z)];
}

/** A cube with edge 4: A(0,0,0), B(4,0,0), C(4,4,0), D(0,4,0) and the top at z = 4. */
const A = v3int(0, 0, 0);
const B = v3int(4, 0, 0);
const C = v3int(4, 4, 0);
const D = v3int(0, 4, 0);
const A1 = v3int(0, 0, 4);
const B1 = v3int(4, 0, 4);
const C1 = v3int(4, 4, 4);

describe('intersection of lines', () => {
  it('the diagonals of a face intersect exactly at its centre', () => {
    const result = crossLines(A, vSub(C, A), B, vSub(D, B));
    expect(result.ok).toBe(true);
    if (result.ok) expect(approx(result.at)).toEqual([2, 2, 0]);
  });

  it('skew edges of a cube do not intersect', () => {
    // AB lies in the base, C1B1 — on the top face and not above AB.
    const result = crossLines(A, vSub(B, A), C1, vSub(B1, C1));
    expect(result).toEqual({ ok: false, why: 'skew' });
  });

  it('parallel edges are recognized separately from skew ones', () => {
    expect(crossLines(A, vSub(B, A), D, vSub(C, D))).toEqual({ ok: false, why: 'parallel' });
  });

  it('coinciding lines also do not give a single point', () => {
    expect(crossLines(A, vSub(B, A), B, vSub(A, B))).toEqual({ ok: false, why: 'parallel' });
  });

  it('a degenerate direction does not crash the computation', () => {
    expect(crossLines(A, v3int(0, 0, 0), B, vSub(C, B))).toEqual({ ok: false, why: 'parallel' });
  });

  it('intersection of continuations: the lines meet outside the segments', () => {
    // AB along the x axis and a line through (6, 2, 0) down along y — they meet at (6, 0, 0),
    // that is, beyond the end B.
    const result = crossLines(A, vSub(B, A), v3int(6, 2, 0), v3int(0, -1, 0));
    expect(result.ok).toBe(true);
    if (result.ok) expect(approx(result.at)).toEqual([6, 0, 0]);
  });

  it('exactness holds on coordinates with roots', () => {
    // The diagonals of a rhombus with vertices (±√3, 0) and (0, ±1) intersect exactly at the origin.
    const result = crossLines(p('-√3', '0', '0'), p('2√3', '0', '0'), p('0', '-1', '0'), p('0', '2', '0'));
    expect(result.ok).toBe(true);
    if (result.ok) {
      // Exactly zero, not "almost": exact arithmetic compares with zero without epsilon.
      expect(approx(result.at)).toEqual([0, 0, 0]);
    }
  });
});

describe('intersection of a line with a plane', () => {
  const base = planeFromPoints(A, B, C);

  it('a lateral edge meets the base plane at its lower vertex', () => {
    const result = crossPlane(A1, vSub(A, A1), base!);
    expect(result.ok).toBe(true);
    if (result.ok) expect(approx(result.at)).toEqual([0, 0, 0]);
  });

  it('an oblique line meets the base plane outside the cube', () => {
    // From a point above the cube down and sideways: the intersection falls outside the face, and
    // that is legitimate — this is exactly how a line is continued when constructing a section.
    const result = crossPlane(v3int(2, 2, 4), v3int(1, 0, -1), base!);
    expect(result.ok).toBe(true);
    if (result.ok) expect(approx(result.at)).toEqual([6, 2, 0]);
  });

  it('a line parallel to the plane gives no intersection', () => {
    expect(crossPlane(A1, vSub(B1, A1), base!)).toEqual({ ok: false, why: 'parallel' });
  });

  it('a line inside the plane also counts as parallel: the point is not unique', () => {
    expect(crossPlane(A, vSub(B, A), base!)).toEqual({ ok: false, why: 'parallel' });
  });
});
