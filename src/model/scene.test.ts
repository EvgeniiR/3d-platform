import { describe, expect, it } from 'vitest';
import { radToNumber } from '../math/rad';
import { addPoint, describeDefinition, resolveScene, sceneFromTemplate, withoutPoint } from './scene';
import type { Scene } from './types';

/** Куб с ребром 2: вершины A…H, грани заданы шаблоном. */
function cube(): Scene {
  const built = sceneFromTemplate('cube', { a: '2' });
  if (!built.ok) throw new Error(built.error);
  return built.scene;
}

function faceIds(scene: Scene): string[] {
  if (!scene.faces || scene.faces.length === 0) throw new Error('у куба должны быть грани');
  return scene.faces[0];
}

describe('точка на грани', () => {
  it('раскладывается по двум рёбрам первого угла', () => {
    const base = cube();
    const face = faceIds(base);
    const { scene, id } = addPoint(base, {
      name: 'M',
      role: 'aux',
      def: { kind: 'on-face', refs: face, u: '1/4', v: '1/2' },
    });

    const resolved = resolveScene(scene);
    expect(resolved.errors).toEqual([]);

    const corner = resolved.byId.get(face[0])?.position;
    const along = resolved.byId.get(face[1])?.position;
    const across = resolved.byId.get(face[face.length - 1])?.position;
    const point = resolved.byId.get(id)?.position;
    if (!corner || !along || !across || !point) throw new Error('точки не вычислились');

    for (const axis of ['x', 'y', 'z'] as const) {
      const expected =
        radToNumber(corner[axis]) +
        0.25 * (radToNumber(along[axis]) - radToNumber(corner[axis])) +
        0.5 * (radToNumber(across[axis]) - radToNumber(corner[axis]));
      expect(radToNumber(point[axis])).toBeCloseTo(expected, 12);
    }
  });

  it('остаётся точной: центр грани получается ровно из четвертей', () => {
    const base = cube();
    const face = faceIds(base);
    const { scene, id } = addPoint(base, {
      name: 'M',
      role: 'aux',
      def: { kind: 'on-face', refs: face, u: '1/2', v: '1/2' },
    });
    const { scene: withCentre, id: centreId } = addPoint(scene, {
      name: 'N',
      role: 'aux',
      def: { kind: 'centroid', refs: face },
    });

    const resolved = resolveScene(withCentre);
    const a = resolved.byId.get(id)?.position;
    const b = resolved.byId.get(centreId)?.position;
    if (!a || !b) throw new Error('точки не вычислились');
    for (const axis of ['x', 'y', 'z'] as const) {
      expect(radToNumber(a[axis])).toBeCloseTo(radToNumber(b[axis]), 12);
    }
  });

  it('жалуется, когда вершин грани меньше трёх', () => {
    const base = cube();
    const { scene } = addPoint(base, {
      name: 'M',
      role: 'aux',
      def: { kind: 'on-face', refs: faceIds(base).slice(0, 2), u: '0', v: '0' },
    });
    const resolved = resolveScene(scene);
    expect(resolved.errors).toHaveLength(1);
    expect(resolved.errors[0].message).toContain('три вершины');
  });

  it('исчезает вместе с вершиной грани', () => {
    const base = cube();
    const face = faceIds(base);
    const { scene, id } = addPoint(base, {
      name: 'M',
      role: 'aux',
      def: { kind: 'on-face', refs: face, u: '1/4', v: '1/4' },
    });
    const trimmed = withoutPoint(scene, face[2]);
    expect(trimmed.points.find((p) => p.id === id)).toBeUndefined();
  });

  it('описывается по-русски', () => {
    const base = cube();
    const face = faceIds(base);
    const text = describeDefinition(base, { kind: 'on-face', refs: face, u: '1/4', v: '1/2' });
    expect(text).toContain('на грани');
    expect(text).toContain('u = 1/4');
    expect(text).toContain('v = 1/2');
  });
});
