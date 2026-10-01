import { describe, expect, it } from 'vitest';
import { radIsZero } from '../math/rad';
import { type V3, vCross, vIsZero, vSub, vTriple } from '../math/vec3';
import { TEMPLATES, defaultParams } from './templates';
import { bodyRefs } from './bodies';
import { computeFigure, describeFacesMismatch, faceBoundaryEdges, type FigureFace } from './figure';
import { resolveScene, sceneFromTemplate } from './scene';
import { emptySketch } from './sketch';
import type { Scene, ScenePoint } from './types';

function cube(): Scene {
  const built = sceneFromTemplate('cube', { a: '2' });
  if (!built.ok) throw new Error(built.error);
  return built.scene;
}

function figureOf(scene: Scene) {
  return computeFigure(scene, resolveScene(scene));
}

function moveTo(scene: Scene, name: string, x: string, y: string, z: string): Scene {
  return {
    ...scene,
    points: scene.points.map((point) =>
      point.name === name ? { ...point, def: { kind: 'coords' as const, x, y, z } } : point,
    ),
  };
}

function vertex(name: string, x: string, y: string, z: string): ScenePoint {
  return { id: name, name, role: 'vertex', def: { kind: 'coords', x, y, z } };
}

function sceneOf(points: ScenePoint[]): Scene {
  return { title: '', template: null, points, segments: [], circles: [],
    polyhedra: [], sections: [], bodies: [], edgeStyles: [], faceStyles: [], sketch: emptySketch() };
}

/** Плоская ли грань: смешанное произведение равно нулю точно, без epsilon. */
function isPlanar(positions: readonly V3[]): boolean {
  if (positions.length <= 3) return true;
  const legA = vSub(positions[1], positions[0]);
  for (let base = 2; base < positions.length; base += 1) {
    const legB = vSub(positions[base], positions[0]);
    if (vIsZero(vCross(legA, legB))) continue;
    return positions.every((position) => radIsZero(vTriple(legA, legB, vSub(position, positions[0]))));
  }
  return true;
}

/** Замкнута ли поверхность: у каждого ребра ровно две грани. */
function isClosed(faces: readonly FigureFace[]): boolean {
  const owners = new Map<string, number>();
  for (const face of faces) {
    for (let index = 0; index < face.ids.length; index += 1) {
      const a = face.ids[index];
      const b = face.ids[(index + 1) % face.ids.length];
      const key = a < b ? `${a}|${b}` : `${b}|${a}`;
      owners.set(key, (owners.get(key) ?? 0) + 1);
    }
  }
  return [...owners.values()].every((count) => count === 2);
}

describe('фигура строится по вершинам', () => {
  it('у каждой заготовки грани совпадают с выпуклой оболочкой её вершин', () => {
    for (const template of TEMPLATES) {
      const built = sceneFromTemplate(template.id, defaultParams(template));
      if (!built.ok) throw new Error(built.error);
      // Заготовка круглого тела вершин не даёт вовсе: у цилиндра их нет, и сверять
      // с оболочкой тут нечего. Пустая сцена — тоже.
      if (built.scene.points.every((point) => point.role !== 'vertex')) continue;
      const geometry = figureOf(built.scene);
      expect(geometry.analysis.status, template.id).toBe('valid');
      expect(geometry.faces.every((face) => isPlanar(face.positions)), template.id).toBe(true);
      expect(isClosed(geometry.faces), template.id).toBe(true);
    }
  });

  it('a round solid template gives the body and no vertices to hull', () => {
    for (const id of ['cylinder', 'cone', 'sphere']) {
      const template = TEMPLATES.find((item) => item.id === id);
      if (!template) throw new Error(`нет заготовки ${id}`);
      const built = sceneFromTemplate(id, defaultParams(template));
      if (!built.ok) throw new Error(built.error);

      expect(built.scene.bodies, id).toHaveLength(1);
      expect(built.scene.points.some((point) => point.role === 'vertex'), id).toBe(false);
      // Тело ссылается на точки заготовки по их настоящим идентификаторам.
      const ids = new Set(built.scene.points.map((point) => point.id));
      expect(bodyRefs(built.scene.bodies[0]).every((ref) => ids.has(ref)), id).toBe(true);
    }
  });

  it('у целого куба шесть граней и двенадцать рёбер', () => {
    const geometry = figureOf(cube());
    expect(geometry.faces).toHaveLength(6);
    expect(faceBoundaryEdges(geometry.faces)).toHaveLength(12);
    expect(geometry.analysis.issues).toEqual([]);
  });
});

/**
 * Главное обещание: вершину можно двигать. Прежде площадка выводила рёбра только из
 * граней, объявленных заготовкой, и первое же смещение вершины делало грань неплоской —
 * фигура теряла разом все грани и весь каркас, оставляя в воздухе подписанные точки.
 */
describe('перенос вершины', () => {
  it('уведённая из плоскости вершина не разрушает фигуру', () => {
    const scene = moveTo(cube(), 'B', '5/2', '1/2', '1/2');
    const geometry = figureOf(scene);

    expect(geometry.analysis.status).toBe('valid');
    expect(geometry.analysis.issues).toEqual([]);
    expect(geometry.faces.every((face) => isPlanar(face.positions))).toBe(true);
    expect(isClosed(geometry.faces)).toBe(true);
    // Каркас на месте, и переехавшая вершина осталась его углом.
    expect(faceBoundaryEdges(geometry.faces).length).toBeGreaterThanOrEqual(12);
    expect(geometry.faces.some((face) => face.ids.includes('B'))).toBe(true);
  });

  it('смещение на одну тысячную не тонет в epsilon: грань распадается честно', () => {
    const scene = moveTo(cube(), 'B', '2', '0', '1/1000');
    const geometry = figureOf(scene);

    expect(geometry.analysis.status).toBe('valid');
    // Погнутый четырёхугольник — это два треугольника, а не «почти плоская» грань.
    expect(geometry.faces.length).toBeGreaterThan(6);
    expect(geometry.faces.every((face) => isPlanar(face.positions))).toBe(true);
  });

  it('вершина, уведённая внутрь тела, теряет поверхность, но не фигуру', () => {
    const scene = moveTo(cube(), 'B', '1', '1', '1');
    const geometry = figureOf(scene);

    expect(geometry.analysis.status).toBe('valid');
    expect(geometry.faces.length).toBeGreaterThan(0);
    expect(geometry.analysis.issues.map((issue) => issue.code)).toContain('interior-vertex');
  });

  it('вершина, оказавшаяся внутри грани, не заплетается в её контур', () => {
    const base = cube();
    const scene: Scene = { ...base, points: [...base.points, vertex('M', '1', '1/2', '0')] };
    const geometry = figureOf(scene);

    expect(geometry.analysis.status).toBe('valid');
    const issue = geometry.analysis.issues.find((item) => item.code === 'vertex-on-face');
    expect(issue?.pointIds).toEqual(['M']);
    // Основание осталось четырёхугольником: вставленная в обход вершина сложила бы его
    // саму на себя и провела бы ребро в никуда.
    expect(geometry.faces.some((face) => face.ids.includes('M'))).toBe(false);
    expect(geometry.faces).toHaveLength(6);
    expect(geometry.faces.every((face) => isPlanar(face.positions))).toBe(true);
  });

  it('вершина на ребре остаётся углом обеих граней и делит ребро надвое', () => {
    const base = cube();
    const scene: Scene = { ...base, points: [...base.points, vertex('M', '1', '0', '0')] };
    const geometry = figureOf(scene);

    expect(geometry.analysis.status).toBe('valid');
    expect(geometry.analysis.issues).toEqual([]);
    // M стоит на ребре AB: обе грани, которым это ребро принадлежит, проходят через неё.
    expect(geometry.faces.filter((face) => face.ids.includes('M'))).toHaveLength(2);
    const edges = faceBoundaryEdges(geometry.faces).map(([a, b]) => (a < b ? `${a}|${b}` : `${b}|${a}`));
    expect(edges).toContain('A|M');
    expect(edges).toContain('B|M');
    expect(edges).not.toContain('A|B');
  });

  it('вершина, наложенная на соседнюю, названа по имени', () => {
    const scene = moveTo(cube(), 'B', '2', '2', '0');
    const geometry = figureOf(scene);

    const issue = geometry.analysis.issues.find((item) => item.code === 'coincident-vertex');
    expect(issue?.message).toContain('B');
    expect(issue?.message).toContain('C');
  });

  it('расплющенная фигура блокируется с объяснением', () => {
    const scene = sceneOf([
      vertex('A', '0', '0', '0'),
      vertex('B', '2', '0', '0'),
      vertex('C', '2', '2', '0'),
      vertex('D', '0', '2', '0'),
    ]);
    const geometry = figureOf(scene);

    expect(geometry.analysis.status).toBe('invalid');
    expect(geometry.analysis.issues[0].code).toBe('hull-failed');
    expect(geometry.analysis.issues[0].message).toContain('в одной плоскости');
    expect(geometry.analysis.capabilities.sections).toBe(false);
  });
});

describe('грани из файла', () => {
  it('совпавшие с оболочкой не вызывают замечаний', () => {
    const geometry = figureOf(cube());
    const declared = geometry.faces.map((face) => face.ids);
    expect(describeFacesMismatch(declared, geometry.faces)).toBeNull();
  });

  it('разошедшиеся с вершинами разбираются как замечание, а не как поломка', () => {
    const geometry = figureOf(cube());
    const declared = geometry.faces.slice(1).map((face) => face.ids);
    expect(describeFacesMismatch(declared, geometry.faces)).toContain('не совпадают');
  });
});
