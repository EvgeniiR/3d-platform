import { describe, expect, it } from 'vitest';
import {
  decimalString,
  faceClickToPlacement,
  faceClickToSpot,
  faceParameters,
  faceSpotParameters,
  insideFace,
  quarterString,
  type FaceHit,
  type Vec,
} from './onFace';

/** The unit square in the plane z = 0, vertices in cyclic order. */
function square(): FaceHit {
  return {
    ids: ['a', 'b', 'c', 'd'],
    corners: [
      [0, 0, 0],
      [4, 0, 0],
      [4, 4, 0],
      [0, 4, 0],
    ],
    at: [0, 0, 0],
  };
}

function triangle(): FaceHit {
  return {
    ids: ['a', 'b', 'c'],
    corners: [
      [0, 0, 0],
      [4, 0, 0],
      [0, 4, 0],
    ],
    at: [0, 0, 0],
  };
}

function clickAt(face: FaceHit, at: Vec, snap = true) {
  return faceClickToSpot({ ...face, at }, { snap });
}

describe('fractions and approximations', () => {
  it('writes multiples of a quarter as a common fraction', () => {
    expect(quarterString(0)).toBe('0');
    expect(quarterString(0.25)).toBe('1/4');
    expect(quarterString(0.5)).toBe('1/2');
    expect(quarterString(0.75)).toBe('3/4');
    expect(quarterString(1)).toBe('1');
    expect(quarterString(-0.75)).toBe('-3/4');
    expect(quarterString(1.25)).toBe('5/4');
  });

  it('without snapping rounds to four decimal places and leaves no negative zero', () => {
    expect(decimalString(0.371289)).toBe('0.3713');
    expect(decimalString(-0.00001)).toBe('0');
    expect(decimalString(2)).toBe('2');
  });
});

describe('decomposition in the face basis', () => {
  it('the basis is the two edges at the first corner, so the square gives the unit square in (u, v)', () => {
    const { corners } = square();
    expect(faceParameters(corners, corners[0])).toEqual({ u: 0, v: 0 });
    expect(faceParameters(corners, corners[1])).toEqual({ u: 1, v: 0 });
    expect(faceParameters(corners, corners[2])).toEqual({ u: 1, v: 1 });
    expect(faceParameters(corners, corners[3])).toEqual({ u: 0, v: 1 });
  });

  it('refuses to work with a degenerate face', () => {
    const collinear: Vec[] = [
      [0, 0, 0],
      [1, 0, 0],
      [2, 0, 0],
    ];
    expect(faceParameters(collinear, [1, 0, 0])).toBeNull();
    expect(faceClickToSpot({ ids: ['a', 'b', 'c'], corners: collinear, at: [1, 0, 0] }, { snap: true })).toBeNull();
  });
});

describe('hitting the interior of a face', () => {
  const triangleUV = [
    { u: 0, v: 0 },
    { u: 1, v: 0 },
    { u: 0, v: 1 },
  ];

  it('tells interior points from exterior ones', () => {
    expect(insideFace(triangleUV, 0.25, 0.25)).toBe(true);
    expect(insideFace(triangleUV, 0.75, 0.75)).toBe(false);
    expect(insideFace(triangleUV, -0.25, 0.5)).toBe(false);
  });

  it('counts the boundary as belonging to the face', () => {
    expect(insideFace(triangleUV, 0.5, 0.5)).toBe(true);
    expect(insideFace(triangleUV, 0, 0.5)).toBe(true);
    expect(insideFace(triangleUV, 0, 0)).toBe(true);
  });

  it('does not depend on the traversal direction', () => {
    const reversed = [...triangleUV].reverse();
    expect(insideFace(reversed, 0.25, 0.25)).toBe(true);
    expect(insideFace(reversed, 0.75, 0.75)).toBe(false);
  });
});

describe('click on a face', () => {
  it('near a vertex returns the vertex itself, not a new point', () => {
    expect(clickAt(square(), [0.2, 0.2, 0])).toEqual({ kind: 'existing', id: 'a' });
    expect(clickAt(square(), [3.8, 0.1, 0])).toEqual({ kind: 'existing', id: 'b' });
  });

  it('near an edge midpoint returns the midpoint', () => {
    expect(clickAt(square(), [2.1, 0.2, 0])).toEqual({
      kind: 'new',
      def: { kind: 'midpoint', a: 'a', b: 'b' },
    });
  });

  it('the closing edge also gives a midpoint', () => {
    expect(clickAt(square(), [0.1, 2, 0])).toEqual({
      kind: 'new',
      def: { kind: 'midpoint', a: 'd', b: 'a' },
    });
  });

  it('in the middle of a face returns its center', () => {
    expect(clickAt(square(), [2, 2, 0])).toEqual({
      kind: 'new',
      def: { kind: 'face-center', refs: ['a', 'b', 'c', 'd'], definition: 'parallelogram-diagonals' },
    });
  });

  it('at an arbitrary place rounds to quarters', () => {
    expect(clickAt(square(), [1.1, 2.9, 0])).toEqual({
      kind: 'new',
      def: { kind: 'on-face', refs: ['a', 'b', 'c', 'd'], u: '1/4', v: '3/4' },
    });
  });

  it('without snapping keeps the exact click position', () => {
    const spot = clickAt(square(), [1.1, 2.9, 0], false);
    expect(spot).toEqual({
      kind: 'new',
      def: { kind: 'on-face', refs: ['a', 'b', 'c', 'd'], u: '0.275', v: '0.725' },
    });
  });

  it('snapping works inside a triangle', () => {
    expect(clickAt(triangle(), [1.1, 0.7, 0])).toEqual({
      kind: 'new',
      def: { kind: 'on-face', refs: ['a', 'b', 'c'], u: '1/4', v: '1/4' },
    });
  });

  it('a face with fewer than three vertices is not acceptable', () => {
    const spot = faceClickToSpot(
      {
        ids: ['a', 'b'],
        corners: [
          [0, 0, 0],
          [1, 0, 0],
        ],
        at: [0.5, 0, 0],
      },
      { snap: true },
    );
    expect(spot).toBeNull();
  });
});

describe('where the point will be placed', () => {
  const place = (at: Vec, snap = true) => faceClickToPlacement({ ...square(), at }, { snap });

  it('at a vertex it is the vertex itself', () => {
    expect(place([0.2, 0.2, 0])?.at).toEqual([0, 0, 0]);
    expect(place([3.8, 0.1, 0])?.at).toEqual([4, 0, 0]);
  });

  it('at an edge midpoint it is the edge midpoint', () => {
    expect(place([2.1, 0.2, 0])?.at).toEqual([2, 0, 0]);
  });

  it('at the face center it is the face center', () => {
    expect(place([2, 2, 0])?.at).toEqual([2, 2, 0]);
  });

  it('at an arbitrary place it is a quarter-grid node, not the click position', () => {
    expect(place([1.1, 2.9, 0])?.at).toEqual([1, 3, 0]);
  });

  it('without snapping it is exactly the click position', () => {
    const at = place([1.1, 2.9, 0], false)?.at;
    expect(at?.[0]).toBeCloseTo(1.1, 9);
    expect(at?.[1]).toBeCloseTo(2.9, 9);
  });

  it('the highlight and the click agree with each other', () => {
    const hit: FaceHit = { ...square(), at: [1.1, 2.9, 0] };
    expect(faceClickToPlacement(hit, { snap: true })?.spot).toEqual(faceClickToSpot(hit, { snap: true }));
  });
});

describe('a click near an edge gives a point on the edge', () => {
  const place = (at: Vec, snap = true) => faceClickToPlacement({ ...square(), at }, { snap });

  it('at a quarter of an edge it is the ratio 1 : 3 from the first endpoint', () => {
    // The 4×4 square: a quarter of the bottom edge is x = 1, slightly off the edge itself.
    expect(place([1, 0.15, 0])?.spot).toEqual({
      kind: 'new',
      def: { kind: 'ratio', a: 'a', b: 'b', m: '1', n: '3' },
    });
  });

  it('a third of an edge is also recognized', () => {
    expect(place([4, 1.3, 0])?.spot).toEqual({
      kind: 'new',
      def: { kind: 'ratio', a: 'b', b: 'c', m: '1', n: '2' },
    });
  });

  it('the closing edge works the same way', () => {
    expect(place([0.1, 3, 0])?.spot).toEqual({
      kind: 'new',
      def: { kind: 'ratio', a: 'd', b: 'a', m: '1', n: '3' },
    });
  });

  it('the point position lies exactly on the edge', () => {
    expect(place([1, 0.15, 0])?.at).toEqual([1, 0, 0]);
  });

  it('a vertex and a midpoint stay themselves rather than a ratio', () => {
    expect(place([0.2, 0.2, 0])?.spot).toEqual({ kind: 'existing', id: 'a' });
    expect(place([2.1, 0.2, 0])?.spot).toEqual({
      kind: 'new',
      def: { kind: 'midpoint', a: 'a', b: 'b' },
    });
  });

  it('inside a face it is still a point on the face', () => {
    expect(place([1.1, 2.9, 0])?.spot).toEqual({
      kind: 'new',
      def: { kind: 'on-face', refs: ['a', 'b', 'c', 'd'], u: '1/4', v: '3/4' },
    });
  });

  it('without snapping the edge does not intercept the click', () => {
    const spot = place([1, 0.15, 0], false)?.spot;
    expect(spot).toMatchObject({ kind: 'new', def: { kind: 'on-face' } });
  });

  it('the edges of a triangular face are picked up too', () => {
    const spot = faceClickToPlacement({ ...triangle(), at: [1, 0.1, 0] }, { snap: true })?.spot;
    expect(spot).toEqual({ kind: 'new', def: { kind: 'ratio', a: 'a', b: 'b', m: '1', n: '3' } });
  });
});

describe('point on a face via the button', () => {
  /** A regular hexagon in the plane z = 0. */
  function hexagon(): Vec[] {
    return Array.from({ length: 6 }, (_, index): Vec => {
      const angle = (Math.PI / 3) * index;
      return [4 * Math.cos(angle), 4 * Math.sin(angle), 0];
    });
  }

  it('the fractions land inside the face and do not pass for its center', () => {
    for (const corners of [square().corners, triangle().corners, hexagon()]) {
      const spot = faceSpotParameters(corners);
      expect(spot).toEqual({ u: '1/4', v: '1/4' });

      // Inside the face — by the same rule dragging uses to check it.
      const polygon = corners.map((corner) => faceParameters(corners, corner) as { u: number; v: number });
      expect(insideFace(polygon, 0.25, 0.25)).toBe(true);
    }
  });

  it('for a degenerate face the fractions are not computed', () => {
    expect(
      faceSpotParameters([
        [0, 0, 0],
        [1, 0, 0],
      ]),
    ).toBeNull();
  });
});
