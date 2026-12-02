import { describe, expect, it } from 'vitest';
import { boxViolations, expectedCorners, idOf, lesson, radiusViolations, type Triple } from './coordinateBox.testSupport';
import { objectContext, run } from '../test/storeHarness';
import { boxAction } from './coordinateActions';

/**
 * The rectangular box over a grid of coordinates, not one lucky example: zero, negative, equal and
 * irrational coordinates are exactly where vertices coincide and edges collapse, and a box that is
 * right in the first octant says nothing about them. Every press must leave each corner occupied
 * by one point, no two points at one position, no segment with coincident ends, every box edge
 * drawn and dashed, one undo step, and nothing left for a second press.
 */

const AXIS_VALUES = ['-2', '-1', '0', '3/2', 'sqrt(2)'];
const FIRST_VALUES = ['-1', '0', '2'];
const SECOND_VALUES = ['0', '1', 'sqrt(3)'];
const grid = (values: readonly string[]): Triple[] => values.flatMap((x) => values.flatMap((y) => values.map((z): Triple => [x, y, z])));
const label = (triple: Triple) => `(${triple.join('; ')})`;
/** How many coordinates differ between two corners (the values of the grids are distinct as written). */
const differing = (a: Triple, b: Triple): number => a.filter((value, index) => value !== b[index]).length;

/**
 * What a press must leave by the number of differing coordinates: three — the box; two — the
 * rectangle with its four vertices and four dashed sides; one — nothing is built, the entry is
 * not offered and the press is refused in words.
 */
function expectShape(
  before: ReturnType<typeof lesson>,
  after: ReturnType<typeof lesson>,
  request: Parameters<typeof boxAction>[1],
  count: number,
  corners: ReturnType<typeof expectedCorners>,
) {
  if (count === 1) {
    expect(boxAction(objectContext(before), request)).toBeNull();
    expect(after.scene).toBe(before.scene);
    expect(after.message?.text).toContain('параллелепипеда нет');
    return;
  }
  expect(boxViolations(before, after, corners, request)).toEqual([]);
  const entry = boxAction(objectContext(before), request);
  expect(entry?.label).toContain(count === 2 ? 'прямоугольник с диагональю' : count === 3 ? 'прямоугольный параллелепипед' : '?');
  expect(after.message?.text).toContain(
    count === 2 ? 'Построен прямоугольник с диагональю' : 'Построен прямоугольный параллелепипед с диагональю',
  );
  const made = after.scene.segments.filter((segment) => !before.scene.segments.some((known) => known.id === segment.id));
  expect(made.every((segment) => segment.dashed === true)).toBe(true);
  if (count === 2) {
    expect(after.scene.points).toHaveLength(4);
    expect(made).toHaveLength(4);
  } else {
    expect(made).toHaveLength(12);
  }
}

describe('the box of a point and the origin', () => {
  for (const coordinates of grid(AXIS_VALUES)) {
    if (coordinates.every((value) => value === '0')) continue;
    it(`M${label(coordinates)} leaves its figure (box, rectangle, or nothing on an axis), in one undo step, built once`, () => {
      const before = lesson([['M', coordinates]]);
      const box = { kind: 'point', point: idOf(before, 'M') } as const;
      const after = run(before, { type: 'complete-coordinate-box', box });
      expectShape(before, after, box, differing(['0', '0', '0'], coordinates), expectedCorners({ kind: 'point', at: coordinates }));
    });
  }
});

describe('the decomposition of the radius vector OM', () => {
  for (const coordinates of grid(AXIS_VALUES)) {
    if (coordinates.every((value) => value === '0')) continue;
    it(`M${label(coordinates)} leaves the path and OM as vectors, alone and over the box`, () => {
      const before = lesson([['M', coordinates]]);
      const m = idOf(before, 'M');
      const alone = run(before, { type: 'decompose-radius-vector', point: m });
      expect(radiusViolations(before, alone, coordinates)).toEqual([]);
      // On an axis there is no box to decompose over: the press for it is refused, the segment OM is the whole figure.
      if (differing(['0', '0', '0'], coordinates) === 1) return;
      // Over a finished box the dashed edges that are legs become vectors and the rest stay dashed.
      const boxed = run(before, { type: 'complete-coordinate-box', box: { kind: 'point', point: m } });
      const over = run(boxed, { type: 'decompose-radius-vector', point: m });
      expect(radiusViolations(boxed, over, coordinates)).toEqual([]);
      expect(over.scene.points).toHaveLength(boxed.scene.points.length);
      expect(over.scene.segments.filter((segment) => !segment.arrow).every((segment) => segment.dashed === true)).toBe(true);
    });
  }
});

describe('the box on a diagonal AB', () => {
  const pairs = grid(FIRST_VALUES).flatMap((a) => grid(SECOND_VALUES).map((b) => [a, b] as const));
  for (const [a, b] of pairs) {
    if (a.every((value, index) => value === b[index])) continue;
    it(`A${label(a)}, B${label(b)} leaves its figure (box, rectangle, or nothing on a parallel to an axis), in one undo step, built once`, () => {
      const before = lesson([
        ['A', a],
        ['B', b],
      ]);
      const box = { kind: 'pair', a: idOf(before, 'A'), b: idOf(before, 'B') } as const;
      const after = run(before, { type: 'complete-coordinate-box', box });
      expectShape(before, after, box, differing(a, b), expectedCorners({ kind: 'pair', a, b }));
    });
  }
});

/**
 * A point in a coordinate plane has a corner of its box that is a foot on the plane and also a
 * foot on an axis. It is one construction and one name — the axis foot, the textbook's M₁, M₂ or
 * M₃ — whichever of the box and the radius vector is built first.
 */
describe('a point in a coordinate plane: the box and the radius vector share their corners', () => {
  const NONZERO = ['-2', '1', '3/2', 'sqrt(2)'];
  const inPlanes = (): Triple[] =>
    NONZERO.flatMap((a) =>
      NONZERO.flatMap((b) => [
        ['0', a, b] as Triple, // Oyz
        [a, '0', b] as Triple, // Ozx
        [a, b, '0'] as Triple, // Oxy
      ]),
    );
  const signature = (state: ReturnType<typeof lesson>): string[] =>
    state.scene.points.map((point) => `${point.name}:${JSON.stringify(point.def)}`).sort();

  for (const coordinates of inPlanes()) {
    it(`M${label(coordinates)}: either order leaves the same points, the corners being axis feet`, () => {
      const before = lesson([['M', coordinates]]);
      const m = idOf(before, 'M');
      const box = { kind: 'point', point: m } as const;
      const boxed = run(before, { type: 'complete-coordinate-box', box });
      const boxFirst = run(boxed, { type: 'decompose-radius-vector', point: m });
      const vectored = run(before, { type: 'decompose-radius-vector', point: m });
      const radiusFirst = run(vectored, { type: 'complete-coordinate-box', box });
      expect(signature(radiusFirst)).toEqual(signature(boxFirst));
      // No corner of a plane figure is made by a plane projection: every foot there lies on an axis of the plane.
      expect(boxFirst.scene.points.filter((point) => point.def.kind === 'foot-plane')).toEqual([]);
      expect(radiusViolations(before, vectored, coordinates)).toEqual([]);
      expect(radiusViolations(boxed, boxFirst, coordinates)).toEqual([]);
      // The box over the vectors keeps them as vectors, so only their dashing is not asked of it.
      expect(
        boxViolations(vectored, radiusFirst, expectedCorners({ kind: 'point', at: coordinates }), box).filter(
          (found) => !found.endsWith('is not dashed'),
        ),
      ).toEqual([]);
    });
  }
});
