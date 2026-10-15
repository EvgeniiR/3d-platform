import { describe, expect, it } from 'vitest';
import { parseExact } from '../math/parse';
import { radEq, radIsZero, radSign } from '../math/rad';
import { type V3, v3, v3int, vAdd, vCross, vDot, vEq, vLenSq, vScale, vSub } from '../math/vec3';
import { intersectLineCircle } from './circleIntersection';
import { circleGeometry, type ResolvedCircle } from './circles';
import { resolveScene } from './resolveScene';
import { addPoint, withCircle, withoutCircle, withoutPoint } from './sceneObjects';
import { rebuildFromTemplate, sceneFromTemplate } from './sceneTemplate';
import type { Scene, SceneCircle } from './types';

type Geometry = NonNullable<ResolvedCircle['geometry']>;
const circle: Geometry = { center: v3int(0, 0, 0), normal: v3int(0, 0, 1), radiusSq: parseExact('25') };
function intersections(geometry: Geometry, a: V3, b: V3) {
  const outcome = intersectLineCircle(geometry, a, b);
  if (!outcome.ok) throw new Error(outcome.reason);
  for (const { position } of outcome.intersections) {
    const radial = vSub(position, geometry.center);
    expect(radEq(vLenSq(radial), geometry.radiusSq)).toBe(true);
    expect(radIsZero(vDot(radial, geometry.normal))).toBe(true);
    expect(vEq(vCross(vSub(position, a), vSub(b, a)), v3int(0, 0, 0))).toBe(true);
  }
  return outcome.intersections;
}
function fixture(): Scene {
  const built = sceneFromTemplate('cube', { a: '4' });
  if (!built.ok) throw new Error(built.error);
  return withCircle(built.scene, 'face-incircle', ['A', 'B', 'C', 'D']);
}

describe('exact line-circle intersection', () => {
  it('sweeps secants, tangents and disjoint coplanar lines in both directions', () => {
    for (let n = -12; n <= 12; n += 1) {
      const y = parseExact(`${n}/2`);
      const a = v3(parseExact('-8'), y, parseExact('0'));
      const b = v3(parseExact('8'), y, parseExact('0'));
      const forward = intersections(circle, a, b);
      const reverse = intersections(circle, b, a);
      expect(forward).toHaveLength(Math.abs(n) < 10 ? 2 : Math.abs(n) === 10 ? 1 : 0);
      expect(reverse).toHaveLength(forward.length);
      if (forward.length === 2) {
        expect(forward.map((point) => point.branch)).toEqual(['first', 'second']);
        expect(radSign(vDot(vSub(forward[1].position, forward[0].position), vSub(b, a)))).toBe(1);
      }
      forward.forEach((point, index) => expect(vEq(point.position, reverse[reverse.length - 1 - index].position)).toBe(true));
    }
  });

  it('sweeps lines crossing the plane and checks circle membership exactly', () => {
    const direction = v3int(1, 2, 3);
    for (let x = -6; x <= 6; x += 1)
      for (let y = -6; y <= 6; y += 1) {
        const crossing = v3int(x, y, 0);
        const result = intersections(circle, vSub(crossing, direction), vAdd(crossing, direction));
        expect(result).toHaveLength(x * x + y * y === 25 ? 1 : 0);
        if (result.length) {
          expect(result[0].branch).toBe('first');
          expect(vEq(result[0].position, crossing)).toBe(true);
        }
      }
  });

  it('finds full-line intersections beyond the selected endpoints and on tilted circles', () => {
    const geometry: Geometry = { center: v3int(1, 2, 3), normal: v3int(1, 2, 2), radiusSq: parseExact('5') };
    const a = v3int(1, 2, 3);
    const b = v3int(5, 0, 3);
    const result = intersections(geometry, a, b);
    expect(result).toHaveLength(2);
    expect(vEq(result[0].position, v3int(-1, 3, 3))).toBe(true);
    expect(vEq(result[1].position, v3int(3, 1, 3))).toBe(true);
  });

  it('distinguishes parallel planes, degenerate lines and inexpressible square roots', () => {
    expect(intersections(circle, v3int(-9, 0, 1), v3int(9, 0, 1))).toEqual([]);
    expect(intersectLineCircle(circle, v3int(1, 0, 0), v3int(1, 0, 0))).toMatchObject({ ok: false });
    const width = parseExact('1+sqrt(2)');
    const zero = parseExact('0');
    const one = parseExact('1');
    const definition: SceneCircle = { id: 'circle', kind: 'face-circumcircle', refs: ['a', 'b', 'c', 'd'] };
    const geometry = circleGeometry(definition, [v3int(0, 0, 0), v3(width, zero, zero), v3(width, one, zero), v3int(0, 1, 0)]);
    if (typeof geometry === 'string') throw new Error(geometry);
    expect(intersectLineCircle(geometry, geometry.center, vAdd(geometry.center, v3int(1, 0, 0)))).toEqual({
      ok: false,
      reason: 'Точки пересечения прямой с окружностью не выражаются точно',
    });
  });

  it('rebuilds both branches from their line and circle and removes either dependency', () => {
    let scene = fixture();
    const circleId = scene.circles[0].id;
    for (const branch of ['first', 'second'] as const) {
      scene = addPoint(scene, {
        name: branch === 'first' ? 'M' : 'N',
        role: 'aux',
        def: { kind: 'cross-circle', circleId, a: 'A', b: 'C', branch },
      }).scene;
    }
    const before = resolveScene(scene);
    expect(before.errors).toEqual([]);
    for (const a of ['1/2', '3', '7', 'sqrt(2)']) {
      const rebuilt = rebuildFromTemplate(scene, 'cube', { a }, { keepWork: true });
      if (!rebuilt.ok) throw new Error(rebuilt.error);
      const resolved = resolveScene(rebuilt.rebuilt.scene);
      expect(resolved.errors).toEqual([]);
      for (const id of ['M', 'N'])
        expect(vEq(resolved.byId.get(id)!.position!, vScale(before.byId.get(id)!.position!, parseExact(`(${a})/4`)))).toBe(true);
    }
    for (const after of [withoutCircle(scene, circleId), withoutPoint(scene, 'A')]) {
      expect(after.points.some((point) => point.id === 'M' || point.id === 'N')).toBe(false);
    }
  });

  it('waits for line dependencies during rebuild and drops cyclic line definitions', () => {
    let scene = fixture();
    const circleId = scene.circles[0].id;
    scene = addPoint(scene, { name: 'M', role: 'aux', def: { kind: 'cross-circle', circleId, a: 'Q', b: 'C', branch: 'first' } }).scene;
    scene = addPoint(scene, { name: 'Q', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B' } }).scene;
    const rebuilt = rebuildFromTemplate(scene, 'cube', { a: '5' }, { keepWork: true });
    if (!rebuilt.ok) throw new Error(rebuilt.error);
    expect(resolveScene(rebuilt.rebuilt.scene).errors).toEqual([]);
    expect(rebuilt.rebuilt.dropped.points).toBe(0);
    const cyclic = {
      ...scene,
      points: scene.points.map((point) => (point.id === 'Q' ? { ...point, def: { kind: 'midpoint' as const, a: 'M', b: 'C' } } : point)),
    };
    expect(resolveScene(cyclic).byId.get('M')?.position).toBeNull();
    const dropped = rebuildFromTemplate(cyclic, 'cube', { a: '5' }, { keepWork: true });
    if (!dropped.ok) throw new Error(dropped.error);
    expect(dropped.rebuilt.dropped.points).toBe(2);
  });

  it('does not invent a second branch when a secant becomes tangent', () => {
    let scene = fixture();
    scene = addPoint(scene, {
      name: 'M',
      role: 'aux',
      def: { kind: 'cross-circle', circleId: scene.circles[0].id, a: 'A', b: 'B', branch: 'second' },
    }).scene;
    const result = resolveScene(scene).byId.get('M');
    expect(result?.position).toBeNull();
    expect(result?.error).toContain('Второй точки');
  });
});
