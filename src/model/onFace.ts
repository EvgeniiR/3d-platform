/**
 * Перевод щелчка по грани в точное определение точки.
 *
 * Луч мыши даёт приближённые координаты, а сцена хранит только точные значения,
 * поэтому попадание не записывается как есть: оно превращается либо в уже знакомую
 * точку (вершина, середина ребра, центр грани), либо в точку на грани с параметрами
 * u и v, кратными четверти.
 *
 * Модуль намеренно не зависит ни от three.js, ни от React — только числа.
 */

import type { PointDef } from './types';

export type Vec = readonly [number, number, number];

/** Что пришло из сцены: грань (вершины по кругу) и точка попадания луча. */
export interface FaceHit {
  ids: string[];
  /** Координаты вершин грани — в том же порядке и количестве, что и ids. */
  corners: Vec[];
  /** Куда попал луч. */
  at: Vec;
}

/** Результат: либо уже существующая вершина грани, либо описание новой точки. */
export type FaceSpot = { kind: 'existing'; id: string } | { kind: 'new'; def: PointDef };

/**
 * То же плюс место, куда точка встанет. Координаты приближённые — они нужны только
 * подсветке под курсором; в сцену идёт определение, и оно остаётся точным.
 */
export interface FacePlacement {
  spot: FaceSpot;
  at: Vec;
}

export interface FaceSnapOptions {
  /** Привязывать ли к узлам грани и к сетке четвертей. */
  snap: boolean;
}

/** Насколько близко к узлу нужно щёлкнуть, в долях среднего ребра грани. */
const NODE_TOLERANCE = 0.12;

/** Знаков после запятой, когда привязка выключена. */
const FREE_DIGITS = 4;

function sub(a: Vec, b: Vec): Vec {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function dot(a: Vec, b: Vec): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function dist(a: Vec, b: Vec): number {
  return Math.sqrt(dot(sub(a, b), sub(a, b)));
}

function mid(a: Vec, b: Vec): Vec {
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
}

function centroid(points: readonly Vec[]): Vec {
  let x = 0;
  let y = 0;
  let z = 0;
  for (const p of points) {
    x += p[0];
    y += p[1];
    z += p[2];
  }
  const n = points.length;
  return [x / n, y / n, z / n];
}

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y > 0) [x, y] = [y, x % y];
  return x || 1;
}

/** Число, кратное четверти, в виде дроби: 0, 1/2, -3/4, 5/4. */
export function quarterString(value: number): string {
  const quarters = Math.round(value * 4);
  if (quarters === 0) return '0';
  const divisor = gcd(quarters, 4);
  const numerator = quarters / divisor;
  const denominator = 4 / divisor;
  return denominator === 1 ? String(numerator) : `${numerator}/${denominator}`;
}

/** Приближённое значение с ограниченным числом знаков — для режима без привязки. */
export function decimalString(value: number): string {
  const factor = 10 ** FREE_DIGITS;
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

/**
 * Разложение точки грани по базису из двух рёбер, выходящих из первой вершины.
 * Тот же базис берёт и точное вычисление в resolveScene, иначе щелчок и результат разошлись бы.
 * Для четырёхугольной грани сетка четвертей получается обычной клеткой, а не косой.
 */
export function faceParameters(corners: readonly Vec[], at: Vec): { u: number; v: number } | null {
  if (corners.length < 3) return null;
  const legA = sub(corners[1], corners[0]);
  const legB = sub(corners[corners.length - 1], corners[0]);
  const target = sub(at, corners[0]);

  const aa = dot(legA, legA);
  const ab = dot(legA, legB);
  const bb = dot(legB, legB);
  const det = aa * bb - ab * ab;
  if (!(Math.abs(det) > 1e-12 * Math.max(1, aa * bb))) return null;

  const ta = dot(target, legA);
  const tb = dot(target, legB);
  return { u: (ta * bb - tb * ab) / det, v: (aa * tb - ta * ab) / det };
}

/** Лежит ли точка внутри выпуклой грани (границу считаем своей). */
export function insideFace(polygon: readonly { u: number; v: number }[], u: number, v: number): boolean {
  if (polygon.length < 3) return false;
  let scale = 0;
  for (const p of polygon) scale = Math.max(scale, Math.abs(p.u), Math.abs(p.v));
  const eps = 1e-9 * Math.max(1, scale) ** 2;

  let positive = 0;
  let negative = 0;
  for (let i = 0; i < polygon.length; i += 1) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    const cross = (b.u - a.u) * (v - a.v) - (b.v - a.v) * (u - a.u);
    if (cross > eps) positive += 1;
    else if (cross < -eps) negative += 1;
  }
  // Выпуклый многоугольник: точка внутри, если все повороты в одну сторону.
  return positive === 0 || negative === 0;
}

/** Средняя длина ребра грани — масштаб, от которого считается допуск привязки. */
function averageEdge(corners: readonly Vec[]): number {
  let total = 0;
  for (let i = 0; i < corners.length; i += 1) total += dist(corners[i], corners[(i + 1) % corners.length]);
  return total / corners.length;
}

/**
 * Ближайший характерный узел грани: вершина, середина ребра или центр.
 * Возвращает готовое определение точки, а не координаты, — так в решении вместо
 * дробей в базисе появляется привычное «середина AB» или «центр ABCD».
 */
function snapToNode(hit: FaceHit, tolerance: number): FacePlacement | null {
  const { ids, corners, at } = hit;
  const candidates: { distance: number; placement: FacePlacement }[] = [];
  const consider = (node: Vec, spot: FaceSpot) =>
    candidates.push({ distance: dist(at, node), placement: { spot, at: node } });

  for (let i = 0; i < corners.length; i += 1) {
    const j = (i + 1) % corners.length;
    consider(corners[i], { kind: 'existing', id: ids[i] });
    consider(mid(corners[i], corners[j]), { kind: 'new', def: { kind: 'midpoint', a: ids[i], b: ids[j] } });
  }
  consider(centroid(corners), { kind: 'new', def: { kind: 'centroid', refs: [...ids] } });

  const best = candidates
    .filter((candidate) => candidate.distance <= tolerance)
    .sort((a, b) => a.distance - b.distance)[0];
  return best ? best.placement : null;
}

/**
 * Главная функция: щелчок по грани → точка.
 * null означает, что грань непригодна (меньше трёх вершин или вырождена).
 */
export function faceClickToSpot(hit: FaceHit, options: FaceSnapOptions): FaceSpot | null {
  return faceClickToPlacement(hit, options)?.spot ?? null;
}

/**
 * То же самое, но с местом, куда точка встанет: одна и та же функция отвечает и за
 * подсветку под курсором, и за то, что произойдёт по щелчку, — иначе они разошлись бы.
 */
export function faceClickToPlacement(hit: FaceHit, options: FaceSnapOptions): FacePlacement | null {
  const { ids, corners, at } = hit;
  if (ids.length < 3 || corners.length !== ids.length) return null;

  const params = faceParameters(corners, at);
  if (!params) return null;

  if (options.snap) {
    const node = snapToNode(hit, NODE_TOLERANCE * averageEdge(corners));
    if (node) return node;
  }

  let { u, v } = params;
  let snapped = false;
  if (options.snap) {
    const snappedU = Math.round(u * 4) / 4;
    const snappedV = Math.round(v * 4) / 4;
    // Сетка четвертей частично выходит за треугольные и шестиугольные грани —
    // тогда честнее оставить точку там, где щёлкнули.
    const polygon = corners
      .map((corner) => faceParameters(corners, corner))
      .filter((p): p is { u: number; v: number } => p !== null);
    if (polygon.length === corners.length && insideFace(polygon, snappedU, snappedV)) {
      u = snappedU;
      v = snappedV;
      snapped = true;
    }
  }

  const origin = corners[0];
  const legA = sub(corners[1], origin);
  const legB = sub(corners[corners.length - 1], origin);
  return {
    spot: {
      kind: 'new',
      def: {
        kind: 'on-face',
        refs: [...ids],
        u: snapped ? quarterString(u) : decimalString(u),
        v: snapped ? quarterString(v) : decimalString(v),
      },
    },
    at: [0, 1, 2].map((axis) => origin[axis] + u * legA[axis] + v * legB[axis]) as unknown as Vec,
  };
}
