/**
 * Грани многогранника по набору вершин — точная выпуклая оболочка.
 *
 * Нужна, когда фигура набрана вручную в таблице координат: чтобы затенить грани
 * и строить сечения, надо знать, какие вершины лежат в одной плоскости.
 * Все проверки «с какой стороны от плоскости» ведутся в точной арифметике,
 * поэтому вершины, лежащие в одной плоскости, распознаются без всяких epsilon.
 */

import { radSign } from '../math/rad';
import { type V3, vApprox, vCross, vDot, vEq, vIsZero, vSub } from '../math/vec3';

export interface HullInput {
  id: string;
  position: V3;
}

export interface HullResult {
  /** Грани: списки id вершин в порядке обхода, нормаль наружу. */
  faces: string[][];
  /** Почему грани не удалось построить (все точки в одной плоскости и т. п.). */
  warning: string | null;
}

const MAX_VERTICES = 40;

export function convexHullFaces(points: readonly HullInput[]): HullResult {
  const unique: HullInput[] = [];
  for (const p of points) {
    if (!unique.some((q) => vEq(q.position, p.position))) unique.push(p);
  }

  if (unique.length < 4) {
    return { faces: [], warning: 'Для объёмной фигуры нужно не меньше четырёх вершин' };
  }
  if (unique.length > MAX_VERTICES) {
    return { faces: [], warning: `Автоматический подбор граней работает до ${MAX_VERTICES} вершин` };
  }

  const n = unique.length;
  const found: { key: string; indices: number[] }[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < n; i += 1) {
    for (let j = i + 1; j < n; j += 1) {
      for (let k = j + 1; k < n; k += 1) {
        if (found.some((f) => f.indices.includes(i) && f.indices.includes(j) && f.indices.includes(k))) {
          continue;
        }
        const normal = vCross(
          vSub(unique[j].position, unique[i].position),
          vSub(unique[k].position, unique[i].position),
        );
        if (vIsZero(normal)) continue;

        let positive = false;
        let negative = false;
        const onPlane: number[] = [];
        for (let m = 0; m < n; m += 1) {
          const sign = radSign(vDot(normal, vSub(unique[m].position, unique[i].position)));
          if (sign > 0) positive = true;
          else if (sign < 0) negative = true;
          else onPlane.push(m);
          if (positive && negative) break;
        }
        if (positive && negative) continue;

        const key = onPlane.join(',');
        if (seen.has(key)) continue;
        seen.add(key);
        found.push({ key, indices: onPlane });
      }
    }
  }

  if (found.length === 0) {
    return { faces: [], warning: 'Вершины лежат в одной плоскости — объёмной фигуры нет' };
  }

  const centre = averageApprox(unique.map((p) => p.position));
  const faces = found
    .filter((face) => face.indices.length >= 3)
    .map((face) => orderFace(face.indices, unique, centre))
    .filter((face): face is string[] => face !== null);

  return { faces, warning: null };
}

function averageApprox(positions: readonly V3[]): [number, number, number] {
  const sum: [number, number, number] = [0, 0, 0];
  for (const p of positions) {
    const [x, y, z] = vApprox(p);
    sum[0] += x;
    sum[1] += y;
    sum[2] += z;
  }
  const k = positions.length || 1;
  return [sum[0] / k, sum[1] / k, sum[2] / k];
}

/**
 * Упорядочивание вершин грани по обходу и разворот нормали наружу.
 * Порядок ищется по углу вокруг центра грани — здесь достаточно приближённых
 * чисел: у выпуклого многоугольника углы вершин заметно различаются.
 */
function orderFace(indices: number[], points: readonly HullInput[], centre: [number, number, number]): string[] | null {
  const coords = indices.map((i) => vApprox(points[i].position));
  const faceCentre = averageApprox(indices.map((i) => points[i].position));

  const first = sub(coords[0], faceCentre);
  const firstLength = length(first);
  if (firstLength === 0) return null;
  const u = scale(first, 1 / firstLength);

  let normal: [number, number, number] | null = null;
  for (let i = 1; i < coords.length && !normal; i += 1) {
    const candidate = cross(u, sub(coords[i], faceCentre));
    if (length(candidate) > 1e-9) normal = scale(candidate, 1 / length(candidate));
  }
  if (!normal) return null;

  const w = cross(normal, u);
  const withAngles = indices.map((index, position) => {
    const d = sub(coords[position], faceCentre);
    return { index, angle: Math.atan2(dot(d, w), dot(d, u)) };
  });
  withAngles.sort((a, b) => a.angle - b.angle);

  // Нормаль должна смотреть от центра фигуры наружу.
  const outward = sub(faceCentre, centre);
  const ordered = withAngles.map((t) => t.index);
  const a = sub(vApprox(points[ordered[1]].position), vApprox(points[ordered[0]].position));
  const b = sub(vApprox(points[ordered[2]].position), vApprox(points[ordered[0]].position));
  if (dot(cross(a, b), outward) < 0) ordered.reverse();

  return ordered.map((index) => points[index].id);
}

type Vec = [number, number, number];

function sub(a: Vec, b: Vec): Vec {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function cross(a: Vec, b: Vec): Vec {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function dot(a: Vec, b: Vec): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function length(a: Vec): number {
  return Math.hypot(a[0], a[1], a[2]);
}

function scale(a: Vec, k: number): Vec {
  return [a[0] * k, a[1] * k, a[2] * k];
}
