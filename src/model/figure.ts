/** Геометрия фигуры для отрисовки и решения: точки, грани, готовый вход для решателей. */

import { convexHullFaces } from '../geometry/hull';
import type { V3 } from '../math/vec3';
import type { Pt } from '../solve/types';
import type { ResolvedPoint, ResolvedScene, Scene } from './types';

export interface FigureFace {
  ids: string[];
  positions: V3[];
}

export interface FigureGeometry {
  /** Точки с корректными координатами. */
  points: (ResolvedPoint & { position: V3 })[];
  faces: FigureFace[];
  /** Откуда взяты грани: из шаблона или из выпуклой оболочки. */
  facesSource: 'template' | 'hull' | 'none';
  facesWarning: string | null;
}

export function computeFigure(scene: Scene, resolved: ResolvedScene): FigureGeometry {
  const byId = new Map(resolved.valid.map((p) => [p.id, p]));

  if (scene.faces && scene.faces.length > 0) {
    const faces: FigureFace[] = [];
    for (const face of scene.faces) {
      const positions: V3[] = [];
      let complete = true;
      for (const id of face) {
        const point = byId.get(id);
        if (!point) {
          complete = false;
          break;
        }
        positions.push(point.position);
      }
      if (complete && positions.length >= 3) faces.push({ ids: [...face], positions });
    }
    if (faces.length > 0) {
      return { points: resolved.valid, faces, facesSource: 'template', facesWarning: null };
    }
  }

  const vertices = resolved.valid.filter((p) => p.role === 'vertex');
  if (vertices.length < 4) {
    return {
      points: resolved.valid,
      faces: [],
      facesSource: 'none',
      facesWarning: vertices.length === 0 ? null : 'Для граней и сечений нужно не меньше четырёх вершин',
    };
  }

  const hull = convexHullFaces(vertices.map((p) => ({ id: p.id, position: p.position })));
  const faces: FigureFace[] = hull.faces.map((ids) => ({
    ids,
    positions: ids.map((id) => (byId.get(id) as ResolvedPoint & { position: V3 }).position),
  }));
  return {
    points: resolved.valid,
    faces,
    facesSource: faces.length > 0 ? 'hull' : 'none',
    facesWarning: hull.warning,
  };
}

/**
 * Рёбра по граням — для фигур, набранных вручную: сами грани найдены оболочкой,
 * а рёбра берутся как стороны этих граней, иначе многогранник выглядел бы
 * набором прозрачных пятен без каркаса.
 */
export function faceBoundaryEdges(faces: readonly FigureFace[]): [string, string][] {
  const seen = new Set<string>();
  const edges: [string, string][] = [];
  for (const face of faces) {
    for (let i = 0; i < face.ids.length; i += 1) {
      const a = face.ids[i];
      const b = face.ids[(i + 1) % face.ids.length];
      const key = a < b ? `${a}|${b}` : `${b}|${a}`;
      if (seen.has(key)) continue;
      seen.add(key);
      edges.push([a, b]);
    }
  }
  return edges;
}

/** Точки в виде, удобном решателям. */
export function toSolvePoints(geometry: FigureGeometry): Pt[] {
  return geometry.points.map((p) => ({ id: p.id, name: p.name, position: p.position }));
}

/** Слоты, заполненные идентификаторами, превращаются в точки для решателя. */
export function slotsToPoints(
  slots: Record<string, string[]>,
  points: readonly Pt[],
): { slots: Record<string, Pt[]>; missing: string[] } {
  const byId = new Map(points.map((p) => [p.id, p]));
  const result: Record<string, Pt[]> = {};
  const missing: string[] = [];
  for (const [key, ids] of Object.entries(slots)) {
    const chosen: Pt[] = [];
    for (const id of ids) {
      const point = byId.get(id);
      if (point) chosen.push(point);
      else missing.push(id);
    }
    result[key] = chosen;
  }
  return { slots: result, missing };
}
