/**
 * Что у выпуклого многогранника видно, а что закрыто телом.
 *
 * Правило одно и то же для плоского чертежа и для 3D-сцены, поэтому и живёт в одном
 * месте: разойдись эти два счёта — и ребро, штриховое на выносном чертеже, оказалось бы
 * сплошным в сцене рядом с ним.
 *
 * Перебора заслонений не нужно. У выпуклого тела грань видна, если обращена к зрителю,
 * а ребро — если к зрителю обращена хотя бы одна из его граней. Точка внутри тела
 * закрыта всегда, точка на поверхности видна вместе со своей гранью.
 *
 * Невыпуклые фигуры площадка и так не берёт: грани фигуры, набранной вручную, считаются
 * выпуклой оболочкой, и сечения для невыпуклого тела тоже неверны.
 */

import { centroid, cross, dot, EPS, scale, sub, unit, type Vec } from './vec';

/** Откуда смотрим: параллельно (выносной чертёж) или из точки (камера сцены). */
export type Eye = { kind: 'parallel'; direction: Vec } | { kind: 'point'; at: Vec };

/** Грань, как её видит правило видимости: вершины по кругу и их координаты. */
export interface VisibleFace {
  ids: readonly string[];
  corners: readonly Vec[];
}

export function edgeKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/** Нормаль грани по первым трём невырожденным вершинам. */
export function faceNormal(corners: readonly Vec[]): Vec | null {
  if (corners.length < 3) return null;
  const base = sub(corners[1], corners[0]);
  for (let i = 2; i < corners.length; i += 1) {
    const normal = unit(cross(base, sub(corners[i], corners[0])));
    if (normal) return normal;
  }
  return null;
}

/**
 * Нормаль наружу. Порядку вершин доверять нельзя: выпуклая оболочка разворачивает
 * грани наружу (`hull.ts`), а грани заготовок записаны как записаны. Сторону
 * определяет сама фигура — наружу та, что уводит от её центра.
 */
export function outwardNormal(corners: readonly Vec[], centre: Vec): Vec | null {
  const normal = faceNormal(corners);
  if (!normal) return null;
  return dot(normal, sub(centroid(corners), centre)) < 0 ? scale(normal, -1) : normal;
}

/** Направление взгляда на точку — «от зрителя к ней». */
function lookAt(eye: Eye, at: Vec): Vec {
  return eye.kind === 'parallel' ? eye.direction : sub(at, eye.at);
}

/**
 * Обращена ли каждая грань к зрителю. Грань, видимая с ребра (взгляд скользит вдоль
 * её плоскости), не считается обращённой: собственной площади на чертеже у неё нет,
 * а её рёбра всё равно достанутся соседним граням.
 */
export function frontFaces(
  faces: readonly VisibleFace[],
  centre: Vec,
  eye: Eye,
): boolean[] {
  return faces.map((face) => {
    const normal = outwardNormal(face.corners, centre);
    if (!normal) return false;
    return dot(normal, lookAt(eye, centroid(face.corners))) < -EPS;
  });
}

/** Рёбра, у которых хотя бы одна грань обращена к зрителю, — они и видны. */
export function visibleEdgeKeys(
  faces: readonly VisibleFace[],
  front: readonly boolean[],
): Set<string> {
  const keys = new Set<string>();
  for (const [index, face] of faces.entries()) {
    if (!front[index]) continue;
    for (let i = 0; i < face.ids.length; i += 1) {
      keys.add(edgeKey(face.ids[i], face.ids[(i + 1) % face.ids.length]));
    }
  }
  return keys;
}

/**
 * Видна ли точка тела. Внутри выпуклой фигуры не видно ничего: любой луч от зрителя
 * входит через поверхность. Точка на поверхности видна вместе с гранью, на которой лежит,
 * — так проведённый отрезок, легший в переднюю грань, остаётся сплошным, а диагональ
 * внутри куба уходит в пунктир целиком.
 */
export function pointVisible(
  faces: readonly VisibleFace[],
  centre: Vec,
  front: readonly boolean[],
  at: Vec,
): boolean {
  let outermost = -Infinity;
  for (const face of faces) {
    const normal = outwardNormal(face.corners, centre);
    if (!normal) continue;
    outermost = Math.max(outermost, dot(normal, sub(at, face.corners[0])));
  }
  // Ни одной грани — судить не о чем, считаем видимой.
  if (outermost === -Infinity) return true;

  const surface = Math.max(Math.abs(outermost), 1) * 1e-7;
  if (outermost < -surface) return false;

  for (const [index, face] of faces.entries()) {
    if (!front[index]) continue;
    const normal = outwardNormal(face.corners, centre);
    if (normal && Math.abs(dot(normal, sub(at, face.corners[0]))) <= surface) return true;
  }
  return false;
}
