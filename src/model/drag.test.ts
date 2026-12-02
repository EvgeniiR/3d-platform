import { describe, expect, it } from 'vitest';
import { dragConstraintFor, dragToDef, isDraggable } from './drag';
import type { Vec } from './onFace';
import type { PointDef } from './types';

/** A 4×4 square in the plane z = 0, vertices in cyclic order. */
const SQUARE: Vec[] = [
  [0, 0, 0],
  [4, 0, 0],
  [4, 4, 0],
  [0, 4, 0],
];

const onFace: PointDef = { kind: 'on-face', refs: ['a', 'b', 'c', 'd'], u: '1/4', v: '1/4' };

describe('which points can be moved at all', () => {
  it('coordinates, a point on a face and a point on a segment can be moved', () => {
    expect(isDraggable({ kind: 'coords', x: '0', y: '0', z: '0' })).toBe(true);
    expect(isDraggable(onFace)).toBe(true);
    expect(isDraggable({ kind: 'ratio', a: 'a', b: 'b', m: '1', n: '1' })).toBe(true);
  });

  it('a midpoint and a center cannot be moved: other points define their position', () => {
    expect(isDraggable({ kind: 'midpoint', a: 'a', b: 'b' })).toBe(false);
    expect(isDraggable({ kind: 'face-center', refs: ['a', 'b', 'c'], definition: 'triangle-medians' })).toBe(false);
    expect(dragToDef({ kind: 'midpoint', a: 'a', b: 'b' }, [1, 1, 1], { refs: [], snap: true })).toBeNull();
    expect(
      dragToDef({ kind: 'face-center', refs: ['a', 'b', 'c'], definition: 'triangle-medians' }, [1, 1, 1], { refs: [], snap: true }),
    ).toBeNull();
  });

  it('treats every round-surface definition as draggable', () => {
    const definitions: PointDef[] = [
      { kind: 'on-body', bodyId: 'body-1', surface: 'base', u: '0', v: '0' },
      { kind: 'rim-angle', bodyId: 'body-1', cap: 'base', angle: '30' },
      { kind: 'sphere-angle', bodyId: 'body-2', latitude: '45', longitude: '30' },
      { kind: 'side-angle', bodyId: 'body-1', angle: '30', t: '1/3' },
    ];
    for (const def of definitions) {
      expect(isDraggable(def)).toBe(true);
      expect(dragConstraintFor(def, [1, 2, 3], [])).toEqual({ kind: 'space', origin: [1, 2, 3] });
    }
  });
});

describe('the surface a dragged point moves along', () => {
  it('drags a face-circle point in its supporting plane without replacing its definition', () => {
    const def: PointDef = { kind: 'on-circle', circleId: 'circle', chart: 'negative', u: '1/4' };
    expect(isDraggable(def)).toBe(true);
    expect(dragConstraintFor(def, [1, 1, 0], SQUARE)).toEqual({ kind: 'plane', origin: [0, 0, 0], normal: [0, 0, 16] });
    expect(dragConstraintFor(def, [1, 1, 0], [])).toBeNull();
    // The caller must use circleClickToPointDef with the exact circle frame.
    expect(dragToDef(def, [2, 3, 0], { refs: SQUARE, snap: false })).toBeNull();
  });

  it('a free point moves from its current position', () => {
    const def: PointDef = { kind: 'coords', x: '1', y: '2', z: '3' };
    expect(dragConstraintFor(def, [1, 2, 3], [])).toEqual({ kind: 'space', origin: [1, 2, 3] });
  });

  it('a point on a face moves in the plane of that face', () => {
    const constraint = dragConstraintFor(onFace, [1, 1, 0], SQUARE);
    expect(constraint).toEqual({ kind: 'plane', origin: [0, 0, 0], normal: [0, 0, 16] });
  });

  it('a point on a segment moves along a line', () => {
    const def: PointDef = { kind: 'ratio', a: 'a', b: 'b', m: '1', n: '1' };
    expect(dragConstraintFor(def, [2, 0, 0], [SQUARE[0], SQUARE[1]])).toEqual({
      kind: 'line',
      from: [0, 0, 0],
      to: [4, 0, 0],
    });
  });

  it('a degenerate face gives nothing to drag along', () => {
    const collinear: Vec[] = [
      [0, 0, 0],
      [1, 0, 0],
      [2, 0, 0],
    ];
    expect(dragConstraintFor(onFace, [1, 0, 0], collinear)).toBeNull();
  });
});

describe('free point', () => {
  const def: PointDef = { kind: 'coords', x: '0', y: '0', z: '0' };

  it('with snapping lands on halves and is written as a fraction', () => {
    expect(dragToDef(def, [1.26, 2.6, -0.9], { refs: [], snap: true })).toEqual({
      kind: 'coords',
      x: '3/2',
      y: '5/2',
      z: '-1',
    });
  });

  it('snapping leaves no negative zero', () => {
    expect(dragToDef(def, [-0.1, 0, 0], { refs: [], snap: true })).toEqual({
      kind: 'coords',
      x: '0',
      y: '0',
      z: '0',
    });
  });

  it('without snapping writes decimals', () => {
    expect(dragToDef(def, [1.26, 2.6, -0.9], { refs: [], snap: false })).toEqual({
      kind: 'coords',
      x: '1.26',
      y: '2.6',
      z: '-0.9',
    });
  });
});

describe('point on a face', () => {
  it('stays a point on a face even when dragged exactly onto a vertex', () => {
    expect(dragToDef(onFace, [4, 0, 0], { refs: SQUARE, snap: true })).toEqual({
      kind: 'on-face',
      refs: ['a', 'b', 'c', 'd'],
      u: '1',
      v: '0',
    });
  });

  it('dragged to the middle of a face it is still a point on a face, not the center', () => {
    expect(dragToDef(onFace, [2, 2, 0], { refs: SQUARE, snap: true })).toEqual({
      kind: 'on-face',
      refs: ['a', 'b', 'c', 'd'],
      u: '1/2',
      v: '1/2',
    });
  });

  it('with snapping rounds to quarters', () => {
    expect(dragToDef(onFace, [1.1, 2.9, 0], { refs: SQUARE, snap: true })).toMatchObject({
      u: '1/4',
      v: '3/4',
    });
  });

  it('without snapping keeps the exact position', () => {
    expect(dragToDef(onFace, [1.1, 2.9, 0], { refs: SQUARE, snap: false })).toMatchObject({
      u: '0.275',
      v: '0.725',
    });
  });

  it('does not let the point leave the face', () => {
    expect(dragToDef(onFace, [5, 2, 0], { refs: SQUARE, snap: true })).toBeNull();
    expect(dragToDef(onFace, [-0.5, 2, 0], { refs: SQUARE, snap: false })).toBeNull();
  });

  it('the number of face vertices must match the definition', () => {
    expect(dragToDef(onFace, [1, 1, 0], { refs: SQUARE.slice(0, 3), snap: true })).toBeNull();
  });
});

describe('point on a segment', () => {
  const def: PointDef = { kind: 'ratio', a: 'a', b: 'b', m: '1', n: '1' };
  const leg = [SQUARE[0], SQUARE[1]];

  it('a quarter of a segment is the ratio 1 : 3', () => {
    expect(dragToDef(def, [1.04, 0.3, 0], { refs: leg, snap: true })).toMatchObject({ m: '1', n: '3' });
  });

  it('a third and two fifths also land on nice fractions', () => {
    expect(dragToDef(def, [1.3, 0, 0], { refs: leg, snap: true })).toMatchObject({ m: '1', n: '2' });
    expect(dragToDef(def, [1.62, 0, 0], { refs: leg, snap: true })).toMatchObject({ m: '2', n: '3' });
  });

  it('the segment endpoints give degenerate but admissible ratios', () => {
    expect(dragToDef(def, [-3, 0, 0], { refs: leg, snap: true })).toMatchObject({ m: '0', n: '1' });
    expect(dragToDef(def, [9, 0, 0], { refs: leg, snap: true })).toMatchObject({ m: '1', n: '0' });
  });

  it('without snapping writes the fractions as decimals', () => {
    expect(dragToDef(def, [1, 0, 0], { refs: leg, snap: false })).toMatchObject({ m: '0.25', n: '0.75' });
  });

  it('a zero-length segment has nowhere to move along', () => {
    expect(dragToDef(def, [1, 0, 0], { refs: [SQUARE[0], SQUARE[0]], snap: true })).toBeNull();
  });
});

/** A coordinate as the snap writes it: an integer or a fraction. */
const asNumber = (text: string): number => {
  const [numerator, denominator] = text.split('/');
  return Number(numerator) / Number(denominator ?? 1);
};

describe('the coordinate frame in a drag (D-102)', () => {
  const origin: PointDef = { kind: 'origin' };
  const foot: PointDef = { kind: 'foot-line', point: 'p', axis: 'y' };
  const onAxis: PointDef = { kind: 'on-line', axis: 'z', t: '2' };

  it('keeps the origin and a projection in place', () => {
    for (const def of [origin, foot, { kind: 'foot-plane', point: 'p', refs: [], form: 'coordinate-xy' } as PointDef]) {
      expect(isDraggable(def)).toBe(false);
      expect(dragConstraintFor(def, [1, 2, 3], [])).toBeNull();
      expect(dragToDef(def, [1, 2, 3], { refs: [], snap: true })).toBeNull();
    }
  });

  it('constrains a point on an axis to that axis, and drags it by its coordinate', () => {
    expect(dragConstraintFor(onAxis, [0, 0, 2], [])).toEqual({ kind: 'line', from: [0, 0, 0], to: [0, 0, 1] });
    expect(dragConstraintFor({ kind: 'on-line', axis: 'x', t: '1' }, [1, 0, 0], [])).toEqual({
      kind: 'line',
      from: [0, 0, 0],
      to: [1, 0, 0],
    });
    expect(isDraggable(onAxis)).toBe(true);
    expect(dragToDef(onAxis, [0, 0, 3], { refs: [], snap: true })).toEqual({ kind: 'on-line', axis: 'z', t: '3' });
  });

  it('writes only the coordinate along the axis, on the grid of halves, for any target (a sweep)', () => {
    for (const axis of ['x', 'y', 'z'] as const) {
      const index = { x: 0, y: 1, z: 2 }[axis];
      const def: PointDef = { kind: 'on-line', axis, t: '0' };
      for (let step = -60; step <= 60; step += 1) {
        const along = step * 0.13;
        // The other two coordinates of the target are wherever the mouse ray left them.
        const target: [number, number, number] = [4.7, -3.1, 2.9];
        target[index] = along;
        const moved = dragToDef(def, target, { refs: [], snap: true });
        expect(moved?.kind, `${axis} ${along}`).toBe('on-line');
        if (moved?.kind !== 'on-line') continue;
        expect(moved.axis).toBe(axis);
        const t = asNumber(moved.t);
        expect(Math.abs(t - along), `${axis} ${along}`).toBeLessThanOrEqual(0.25 + 1e-9);
        expect(Math.abs(t * 2 - Math.round(t * 2)), `${axis} ${along}`).toBeLessThan(1e-9);
        expect(Object.is(t, -0)).toBe(false);
      }
      // Without the snap the coordinate is the plain decimal of the projection.
      expect(
        asNumber(
          (
            dragToDef(def, axis === 'x' ? [1.37, 9, 9] : axis === 'y' ? [9, 1.37, 9] : [9, 9, 1.37], { refs: [], snap: false }) as {
              t: string;
            }
          ).t,
        ),
      ).toBeCloseTo(1.37, 9);
    }
  });
});
