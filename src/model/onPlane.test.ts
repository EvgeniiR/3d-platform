import { describe, expect, it } from 'vitest';
import { radEq, radFromInt, radIsZero } from '../math/rad';
import { vDot, vSub } from '../math/vec3';
import { planeClickToDef } from './onPlane';
import { dragConstraintFor, dragToDef, isDraggable } from './drag';
import { COORDINATE_PLANE_FORMS, type PointPlaneForm } from './planeRef';
import { resolveScene } from './resolveScene';
import { resolveSections } from './sections';
import { addPoint, withSection } from './sceneObjects';
import { SPACE_TARGET, type PointDef, type Scene } from './types';
import { templateScene } from '../test/scenes';

/** An empty scene with the typed points A..D, the plane through A, B, D (z = 5y) and nothing else. */
function sceneWithPlane(): { scene: Scene; ids: Record<string, string> } {
  let scene = templateScene('empty', {});
  const ids: Record<string, string> = {};
  for (const [name, x, y, z] of [
    ['A', 0, 0, 0],
    ['B', 4, 0, 0],
    ['D', 1, 1, 5],
  ] as const) {
    const added = addPoint(scene, { name, role: 'aux', def: { kind: 'coords', x: String(x), y: String(y), z: String(z) } });
    scene = added.scene;
    ids[name] = added.id;
  }
  scene = withSection(scene, { refs: [ids.A, ids.B, ids.D] }, SPACE_TARGET);
  return { scene, ids };
}

describe('a point on a plane in space', () => {
  it('solves the coordinate the plane stands most squarely along and keeps the two it was given', () => {
    const { scene, ids } = sceneWithPlane();
    const def: PointDef = { kind: 'on-plane', refs: [ids.A, ids.B, ids.D], solve: 'y', first: '3', second: '10' };
    const placed = addPoint(scene, { name: 'E', role: 'aux', def });
    const position = resolveScene(placed.scene).byId.get(placed.id)!.position!;
    expect(radEq(position.x, radFromInt(3))).toBe(true);
    expect(radEq(position.z, radFromInt(10))).toBe(true);
    // z = 5y: y = 2.
    expect(radEq(position.y, radFromInt(2))).toBe(true);
    const plane = (() => {
      const geometry = resolveSections(placed.scene, resolveScene(placed.scene), [])[0].geometry;
      if (geometry?.kind !== 'window') throw new Error('no window');
      return geometry.plane;
    })();
    expect(radIsZero(vDot(plane.normal, vSub(position, plane.point)))).toBe(true);
  });

  it('reports a plane parallel to the solved axis instead of dividing by zero', () => {
    const { scene, ids } = sceneWithPlane();
    // The plane z = 5y contains the direction of Ox: x cannot be solved from it.
    const placed = addPoint(scene, {
      name: 'E',
      role: 'aux',
      def: { kind: 'on-plane', refs: [ids.A, ids.B, ids.D], solve: 'x', first: '1', second: '1' },
    });
    const resolved = resolveScene(placed.scene).byId.get(placed.id)!;
    expect(resolved.position).toBeNull();
    expect(resolved.error).toContain('параллельна оси');
  });

  it('is written from a press by the steepest coordinate, snapped to whole units in a lesson', () => {
    const refs = ['a', 'b', 'c'];
    expect(planeClickToDef({ refs }, [0, 0, 3], [1.4, 2.6, 7], { snap: true })).toMatchObject({ solve: 'z', first: '1', second: '3' });
    expect(planeClickToDef({ refs }, [5, 1, 1], [9, 2.2, 3.9], { snap: true })).toMatchObject({ solve: 'x', first: '2', second: '4' });
    expect(planeClickToDef({ refs }, [0, -5, 1], [1, 9, 2], { snap: false })).toMatchObject({ solve: 'y', first: '1', second: '2' });
  });

  it('is written over a sweep of normals with the coordinate of the largest component solved', () => {
    for (let a = -3; a <= 3; a += 1) {
      for (let b = -3; b <= 3; b += 1) {
        for (let c = -3; c <= 3; c += 1) {
          if (a === 0 && b === 0 && c === 0) continue;
          const def = planeClickToDef({ refs: [] }, [a, b, c], [0, 0, 0], { snap: true });
          const largest = Math.max(Math.abs(a), Math.abs(b), Math.abs(c));
          expect(Math.abs([a, b, c]['xyz'.indexOf(def.solve)]), JSON.stringify([a, b, c])).toBe(largest);
        }
      }
    }
  });

  it('carries the form of a frame plane into the point it places', () => {
    for (const form of COORDINATE_PLANE_FORMS) {
      const def = planeClickToDef({ refs: form.startsWith('axis') ? ['P'] : [], form }, [0, 0, 1], [1, 2, 3], { snap: true });
      expect(def.form).toBe(form);
    }
  });
});

describe('dragging a point on a plane', () => {
  const onPlane = (refs: string[], form?: PointPlaneForm): PointDef => ({
    kind: 'on-plane',
    refs,
    ...(form === undefined ? {} : { form }),
    solve: 'z',
    first: '1',
    second: '1',
  });

  it('can be moved, and is constrained to the plane of its points', () => {
    expect(isDraggable(onPlane(['a', 'b', 'c']))).toBe(true);
    const constraint = dragConstraintFor(
      onPlane(['a', 'b', 'c']),
      [1, 1, 0],
      [
        [0, 0, 0],
        [4, 0, 0],
        [0, 3, 0],
      ],
    );
    expect(constraint).toEqual({ kind: 'plane', origin: [0, 0, 0], normal: [0, 0, 12] });
  });

  it('slides along a coordinate plane through the point itself, with the normal along the axis', () => {
    const at: [number, number, number] = [2, 3, 0];
    expect(dragConstraintFor(onPlane([], 'coordinate-xy'), at, [])).toEqual({ kind: 'plane', origin: at, normal: [0, 0, 1] });
    expect(dragConstraintFor(onPlane([], 'coordinate-yz'), at, [])).toEqual({ kind: 'plane', origin: at, normal: [1, 0, 0] });
    const through = dragConstraintFor(onPlane(['p'], 'axis-perpendicular-y'), at, [[5, 6, 7]]);
    expect(through).toEqual({ kind: 'plane', origin: [5, 6, 7], normal: [0, 1, 0] });
  });

  it('has nothing to drag along for a plane its points do not fix', () => {
    expect(
      dragConstraintFor(
        onPlane(['a', 'b']),
        [0, 0, 0],
        [
          [0, 0, 0],
          [1, 0, 0],
        ],
      ),
    ).toBeNull();
    expect(
      dragConstraintFor(
        onPlane(['a', 'b', 'c']),
        [0, 0, 0],
        [
          [0, 0, 0],
          [1, 0, 0],
          [2, 0, 0],
        ],
      ),
    ).toBeNull();
  });

  it('writes the two coordinates it follows and leaves the solved one to the plane', () => {
    const def = onPlane(['a', 'b', 'c']);
    expect(dragToDef(def, [2.4, -1.6, 9], { refs: [], snap: true, whole: true })).toMatchObject({ solve: 'z', first: '2', second: '-2' });
    expect(dragToDef({ ...def, solve: 'x' } as PointDef, [9, 0.5, 3.5], { refs: [], snap: true })).toMatchObject({
      solve: 'x',
      first: '1/2',
      second: '7/2',
    });
    // The kind, the refs and the form stay: it is the same point on the same plane.
    expect(dragToDef(onPlane(['p'], 'axis-perpendicular-x'), [0, 1, 2], { refs: [], snap: true })).toMatchObject({
      kind: 'on-plane',
      refs: ['p'],
      form: 'axis-perpendicular-x',
    });
  });
});
