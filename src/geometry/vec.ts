/**
 * Векторы в обычных числах — общий инструмент плоских чертежей.
 *
 * Точная арифметика площадки живёт в `src/math`, а здесь числа приближённые, и иначе
 * не выйдет: и развёртке, и проекции нужны орты, а орт — это вектор, делённый на свою
 * длину, то есть корень, который из множества Σcᵢ√rᵢ в общем случае не выражается.
 * На точность площадки это не влияет: чертёж остаётся чертежом, а всё, что на нём
 * подписано и что с него попадает в модель, считается точно по координатам вершин.
 */

export type Vec = readonly [number, number, number];
export type Pt2 = readonly [number, number];

/** Начало и два орта — ими точка плоскости переводится в пространство и обратно. */
export interface Frame {
  origin: Vec;
  ex: Vec;
  ey: Vec;
}

export const EPS = 1e-9;

export function add(a: Vec, b: Vec): Vec {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

export function sub(a: Vec, b: Vec): Vec {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

export function scale(a: Vec, k: number): Vec {
  return [a[0] * k, a[1] * k, a[2] * k];
}

export function dot(a: Vec, b: Vec): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function cross(a: Vec, b: Vec): Vec {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

export function length(a: Vec): number {
  return Math.sqrt(dot(a, a));
}

export function unit(a: Vec): Vec | null {
  const size = length(a);
  return size < EPS ? null : [a[0] / size, a[1] / size, a[2] / size];
}

/** Составляющая вектора, перпендикулярная оси (ось обязана быть единичной). */
export function reject(a: Vec, axis: Vec): Vec {
  return sub(a, scale(axis, dot(a, axis)));
}

/** Среднее арифметическое точек — центр, вокруг которого фигура и вертится. */
export function centroid(points: readonly Vec[]): Vec {
  let x = 0;
  let y = 0;
  let z = 0;
  for (const p of points) {
    x += p[0];
    y += p[1];
    z += p[2];
  }
  const count = Math.max(points.length, 1);
  return [x / count, y / count, z / count];
}
