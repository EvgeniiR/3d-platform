import { describe, expect, it } from 'vitest';
import { vApprox } from '../math/vec3';
import { cubeScene } from '../test/scenes';
import { planPolygon, polygonId, polygonName, resolvePolygonBoundary, resolvePolygons } from './polygons';
import { resolveScene } from './resolveScene';
import type { ScenePoint } from './types';

function fixture(coordinates: number[][]) {
  const points = coordinates.map(([x, y, z], index): ScenePoint => {
    const id = String.fromCharCode(65 + index);
    return { id, name: id, role: 'aux', def: { kind: 'coords', x: String(x), y: String(y), z: String(z) } };
  });
  const scene = { ...cubeScene('2'), points };
  return { scene, resolved: resolveScene(scene), refs: points.map(({ id }) => id) };
}

describe('auxiliary polygons', () => {
  it('preserves traversal and the authored name, with one identity under rotation and reversal', () => {
    const { scene, resolved } = fixture([
      [0, 0, 0],
      [4, 0, 0],
      [3, 2, 2],
      [1, 2, 2],
    ]);
    const refs = ['C', 'D', 'A', 'B'];
    const plan = planPolygon(scene, resolved, refs, 'Inner trapezoid');
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    const polygon = resolvePolygons(plan.scene, resolved)[0];
    expect(polygon.refs).toEqual(refs);
    expect(polygon.positions?.map(vApprox)).toEqual([
      [3, 2, 2],
      [1, 2, 2],
      [0, 0, 0],
      [4, 0, 0],
    ]);
    expect(polygonName(scene, polygon)).toBe('Inner trapezoid');
    expect(planPolygon(plan.scene, resolved, ['B', 'A', 'D', 'C'])).toEqual({ ok: true, scene: plan.scene, id: plan.id });
    expect(polygonId(['A', 'C', 'B', 'D'])).not.toBe(plan.id);
  });

  it.each([
    {
      points: [
        [0, 0, 0],
        [2, 0, 0],
        [4, 0, 0],
      ],
      error: 'collinear',
    },
    {
      points: [
        [0, 0, 0],
        [2, 0, 0],
        [2, 2, 0],
        [0, 2, 1],
      ],
      error: 'nonplanar',
    },
    {
      points: [
        [0, 0, 0],
        [2, 2, 0],
        [0, 2, 0],
        [2, 0, 0],
      ],
      error: 'crossed',
    },
    {
      points: [
        [0, 0, 0],
        [4, 0, 0],
        [1, 1, 0],
        [0, 4, 0],
      ],
      error: 'concave',
    },
    {
      points: [
        [0, 0, 0],
        [1, 0, 0],
        [2, 0, 0],
        [0, 2, 0],
      ],
      error: 'straight-angle',
    },
    {
      points: [
        [0, 0, 0],
        [2, 0, 0],
        [2, 0, 0],
        [0, 2, 0],
      ],
      error: 'duplicate',
    },
  ])('refuses $error boundary', ({ points, error }) => {
    const { scene, resolved, refs } = fixture(points);
    expect(planPolygon(scene, resolved, refs)).toEqual({ ok: false, error });
  });

  it('reports repeated references and missing positions before testing convexity', () => {
    const { resolved } = fixture([
      [0, 0, 0],
      [2, 0, 0],
      [0, 2, 0],
    ]);
    expect(resolvePolygonBoundary(resolved, ['A', 'B', 'A']).error).toBe('duplicate');
    expect(resolvePolygonBoundary(resolved, ['A', 'B', 'Z']).error).toBe('unresolved');
  });
});
