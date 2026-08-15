import { describe, expect, it } from 'vitest';
import { computeFigure, topologyEdgeKeys } from './figure';
import { collectCrossings } from './crossings';
import { addPoint, resolveScene, sceneFromTemplate, withSegment } from './scene';
import type { Scene } from './types';

function cube(): Scene {
  const built = sceneFromTemplate('cube', { a: '4' });
  if (!built.ok) throw new Error(built.error);
  return built.scene;
}

function named(scene: Scene, name: string): string {
  const point = scene.points.find((p) => p.name === name);
  if (!point) throw new Error(`нет точки ${name}`);
  return point.id;
}

/** Рёбра фигуры: провести отрезок по ребру нельзя, и построения об этом спрашивают. */
function edgesOf(scene: Scene): Set<string> {
  const resolved = resolveScene(scene);
  return topologyEdgeKeys(computeFigure(scene, resolved).faces);
}

/** Кандидаты по всем отрезкам сцены. */
function crossingsOf(scene: Scene) {
  const resolved = resolveScene(scene);
  return collectCrossings(scene, resolved, computeFigure(scene, resolved).faces);
}

describe('сбор точек пересечения', () => {
  it('находит пересечение двух диагоналей грани', () => {
    const base = cube();
    const edges = edgesOf(base);
    const withDiagonals = withSegment(
      withSegment(base, edges, named(base, 'A'), named(base, 'B1')),
      edges,
      named(base, 'B'),
      named(base, 'A1'),
    );

    const map = crossingsOf(withDiagonals);
    const diagonal = withDiagonals.segments.find(
      (s) => s.a === named(base, 'A') && s.b === named(base, 'B1'),
    );
    expect(diagonal).toBeDefined();

    const list = map.get(diagonal!.id) ?? [];
    const lines = list.filter((c) => c.def.kind === 'cross-lines');
    expect(lines.length).toBeGreaterThan(0);
    // Центр грани ABB1A1: (2; 0; 2).
    expect(lines.some((c) => c.at[0] === 2 && c.at[1] === 0 && c.at[2] === 2)).toBe(true);
  });

  it('не считает находкой общий конец двух отрезков', () => {
    const base = cube();
    const edges = edgesOf(base);
    const withTwo = withSegment(
      withSegment(base, edges, named(base, 'A'), named(base, 'B1')),
      edges,
      named(base, 'A'),
      named(base, 'C'),
    );
    const map = crossingsOf(withTwo);
    for (const list of map.values()) {
      expect(list.some((c) => c.def.kind === 'cross-lines')).toBe(false);
    }
  });

  it('находит пересечение отрезка с плоскостью грани', () => {
    const base = cube();
    // Отрезок из точки над основанием вниз наискось — встречает плоскость основания.
    const above = addPoint(base, { name: 'P', role: 'aux', def: { kind: 'coords', x: '1', y: '1', z: '4' } });
    const below = addPoint(above.scene, { name: 'Q', role: 'aux', def: { kind: 'coords', x: '3', y: '1', z: '-2' } });
    const scene = withSegment(below.scene, edgesOf(below.scene), above.id, below.id);

    const map = crossingsOf(scene);
    const segment = scene.segments.find((s) => s.a === above.id && s.b === below.id);
    const list = map.get(segment!.id) ?? [];
    expect(list.some((c) => c.def.kind === 'cross-plane')).toBe(true);
  });
});
