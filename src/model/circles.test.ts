import { describe, expect, it } from 'vitest';
import { radToNumber } from '../math/rad';
import { resolveCircles } from './circles';
import { computeFigure } from './figure';
import { resolveScene, sceneFromTemplate, withCircle, withoutPoint } from './scene';
import type { Scene } from './types';

function scene(id: string, params: Record<string, string>): Scene {
  const built = sceneFromTemplate(id, params);
  if (!built.ok) throw new Error(built.error);
  return built.scene;
}

function facesOf(figure: Scene) {
  return computeFigure(figure, resolveScene(figure)).faces;
}

describe('circles of the scene', () => {
  it('resolves a circle to its centre, plane and squared radius', () => {
    const cube = scene('cube', { a: '4' });
    const face = facesOf(cube)[0];
    const withDrawn = withCircle(cube, 'face-incircle', face.ids);

    const [circle] = resolveCircles(withDrawn, resolveScene(withDrawn));
    expect(circle.error).toBeNull();
    expect(circle.geometry).not.toBeNull();
    if (!circle.geometry) return;
    expect(radToNumber(circle.geometry.radiusSq)).toBeCloseTo(4, 12);
    // Нормаль грани перпендикулярна ей: у нижней грани куба это ось z.
    const normal = circle.geometry.normal;
    expect(radToNumber(normal.x)).toBeCloseTo(0, 12);
    expect(radToNumber(normal.y)).toBeCloseTo(0, 12);
    expect(Math.abs(radToNumber(normal.z))).toBeGreaterThan(0);
  });

  it('says why a face has no such circle instead of drawing something similar', () => {
    // Такой документ можно написать руками: у прямоугольной грани вписанной окружности нет.
    const box = scene('box', { a: '4', b: '3', c: '5' });
    const side = facesOf(box).find((face) => {
      const resolved = resolveScene(box);
      const heights = face.ids.map((id) => radToNumber(resolved.byId.get(id)?.position?.z ?? { terms: [] }));
      return Math.max(...heights) !== Math.min(...heights);
    });
    if (!side) throw new Error('у коробки должна быть боковая грань');

    const withDrawn = withCircle(box, 'face-incircle', side.ids);
    const [circle] = resolveCircles(withDrawn, resolveScene(withDrawn));
    expect(circle.geometry).toBeNull();
    expect(circle.error).toContain('вписать окружность');
  });

  it('reports a vertex the face has lost rather than throwing', () => {
    const cube = scene('cube', { a: '4' });
    const face = facesOf(cube)[0];
    // Точку удаляют помимо окружности только в документе: сама сцена уносит её вместе.
    const orphaned = { ...withoutPoint(cube, face.ids[0]), circles: withCircle(cube, 'face-incircle', face.ids).circles };

    const [circle] = resolveCircles(orphaned, resolveScene(orphaned));
    expect(circle.geometry).toBeNull();
    expect(circle.error).toContain('не вычислена');
  });
});
