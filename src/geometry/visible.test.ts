import { describe, expect, it } from 'vitest';
import { vApprox } from '../math/vec3';
import { computeFigure } from '../model/figure';
import { resolveScene, sceneFromTemplate } from '../model/scene';
import { defaultParams, getTemplate } from '../model/templates';
import { edgeKey, frontFaces, occluded, splitByVisibility, visibleEdgeKeys, type VisibleFace } from './visible';
import { centroid, type Vec } from './vec';

/** Грани и вершины заготовки в обычных числах — так их видят и сцена, и чертёж. */
function figureOf(id: string, params: Record<string, string> = {}) {
  const template = getTemplate(id);
  if (!template) throw new Error(`Нет заготовки ${id}`);
  const built = sceneFromTemplate(id, { ...defaultParams(template), ...params });
  if (!built.ok) throw new Error(built.error);

  const geometry = computeFigure(built.scene, resolveScene(built.scene));
  const at = new Map(geometry.points.map((p) => [p.name, vApprox(p.position) as Vec]));
  const idByName = new Map(geometry.points.map((p) => [p.name, p.id]));
  const faces: VisibleFace[] = geometry.faces.map((face) => ({
    ids: [...face.ids],
    corners: face.positions.map((position) => vApprox(position) as Vec),
  }));
  const centre = centroid(
    geometry.points.filter((p) => p.role === 'vertex').map((p) => vApprox(p.position) as Vec),
  );
  return {
    faces,
    centre,
    at: (name: string) => at.get(name) as Vec,
    key: (a: string, b: string) => edgeKey(idByName.get(a) as string, idByName.get(b) as string),
  };
}

describe('что закрыто телом', () => {
  const cube = figureOf('cube');
  const eyeAt = (x: number, y: number, z: number) => ({ kind: 'point' as const, at: [x, y, z] as Vec });

  it('при взгляде на грань закрыты четыре ребра дальней грани', () => {
    // Камера снизу под основанием: видно только его, все четыре ребра верха закрыты.
    const front = frontFaces(cube.faces, cube.centre, eyeAt(2, 2, -40));
    const visible = visibleEdgeKeys(cube.faces, front);

    for (const [a, b] of [['A', 'B'], ['B', 'C'], ['C', 'D'], ['D', 'A']]) {
      expect(visible.has(cube.key(a, b))).toBe(true);
    }
    for (const [a, b] of [['A1', 'B1'], ['B1', 'C1'], ['C1', 'D1'], ['D1', 'A1']]) {
      expect(visible.has(cube.key(a, b))).toBe(false);
    }
  });

  it('при взгляде из вершины закрыты три ребра дальней вершины', () => {
    // Камера на продолжении диагонали AC₁ со стороны A — видно три грани при A.
    const front = frontFaces(cube.faces, cube.centre, eyeAt(-20, -20, -20));
    const visible = visibleEdgeKeys(cube.faces, front);

    for (const [a, b] of [['A', 'B'], ['A', 'D'], ['A', 'A1']]) {
      expect(visible.has(cube.key(a, b))).toBe(true);
    }
    for (const [a, b] of [['C1', 'B1'], ['C1', 'D1'], ['C1', 'C']]) {
      expect(visible.has(cube.key(a, b))).toBe(false);
    }
    // Рёбра силуэта видны: у каждого есть обращённая к нам грань.
    expect(visible.has(cube.key('B', 'C'))).toBe(true);
  });

  it('поворот камеры переносит штриховку на другие рёбра', () => {
    const below = visibleEdgeKeys(cube.faces, frontFaces(cube.faces, cube.centre, eyeAt(2, 2, -40)));
    const above = visibleEdgeKeys(cube.faces, frontFaces(cube.faces, cube.centre, eyeAt(2, 2, 40)));

    expect(below.has(cube.key('A', 'B'))).toBe(true);
    expect(above.has(cube.key('A', 'B'))).toBe(false);
    expect(above.has(cube.key('A1', 'B1'))).toBe(true);
  });

  it('точка на передней грани видна, а на задней — закрыта', () => {
    const eye = eyeAt(-20, -20, -20);
    const middle = (a: Vec, b: Vec): Vec => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];

    // Середина ребра AB лежит на двух гранях при A, и обе к нам обращены.
    expect(occluded(cube.faces, cube.centre, eye, middle(cube.at('A'), cube.at('B')))).toBe(false);
    // Середина дальнего ребра лежит только на отвёрнутых гранях.
    expect(occluded(cube.faces, cube.centre, eye, middle(cube.at('C1'), cube.at('B1')))).toBe(true);
  });

  it('точка на продолжении за фигурой закрыта, а перед фигурой — видна', () => {
    const eye = eyeAt(-20, -20, -20);
    const a = cube.at('A');
    const c1 = cube.at('C1');
    const along = (factor: number): Vec => [
      a[0] + (c1[0] - a[0]) * factor,
      a[1] + (c1[1] - a[1]) * factor,
      a[2] + (c1[2] - a[2]) * factor,
    ];

    expect(occluded(cube.faces, cube.centre, eye, along(1.5))).toBe(true);
    expect(occluded(cube.faces, cube.centre, eye, along(-0.5))).toBe(false);
  });

  it('отрезок, входящий в тело и уходящий за него, делится на видимую и скрытую части', () => {
    const spans = splitByVisibility(
      cube.faces,
      cube.centre,
      eyeAt(-20, -20, -20),
      [-2, -2, -2],
      [6, 6, 6],
    );

    expect(spans.map((span) => span.hidden)).toEqual([false, true]);
    expect(spans[0].to).toEqual([0, 0, 0]);
    expect(spans[1].from).toEqual([0, 0, 0]);
    expect(spans[1].to).toEqual([6, 6, 6]);
  });

  it('отрезок поперёк тела делится на две видимые части и скрытую середину', () => {
    const spans = splitByVisibility(
      cube.faces,
      cube.centre,
      eyeAt(2, -20, 2),
      [-2, 2, 2],
      [6, 2, 2],
    );

    expect(spans.map((span) => span.hidden)).toEqual([false, true, false]);
    // Граница проходит по силуэту тела для этой камеры, чуть шире его сечения x=0..4.
    expect(spans[0].to[0]).toBeCloseTo(-0.2);
    expect(spans[1].from[0]).toBeCloseTo(-0.2);
    expect(spans[1].to[0]).toBeCloseTo(4.2);
    expect(spans[2].from[0]).toBeCloseTo(4.2);
  });

  it('диагональ внутри куба закрыта при любом положении камеры', () => {
    const inside: Vec = [2, 2, 2];
    for (const eye of [eyeAt(40, 0, 0), eyeAt(-20, -20, -20), eyeAt(2, 2, 40), eyeAt(10, -30, 5)]) {
      expect(occluded(cube.faces, cube.centre, eye, inside)).toBe(true);
    }
  });

  it('то же правило работает для параллельного взгляда', () => {
    const eye = { kind: 'parallel' as const, direction: [1, 1, 1] as Vec };
    expect(occluded(cube.faces, cube.centre, eye, cube.at('A'))).toBe(false);
    expect(occluded(cube.faces, cube.centre, eye, cube.at('C1'))).toBe(true);
  });

  it('без граней заслонять нечем', () => {
    expect(occluded([], [0, 0, 0], eyeAt(10, 10, 10), [1, 2, 3])).toBe(false);
    expect(visibleEdgeKeys([], []).size).toBe(0);
  });
});
