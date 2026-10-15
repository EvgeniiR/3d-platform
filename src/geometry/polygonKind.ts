import { tr } from '../i18n/messages';
import { radEq, radIsZero } from '../math/rad';
import { type V3, vCross, vDot, vIsZero, vLenSq, vSub } from '../math/vec3';

/**
 * The school name of a convex planar polygon, decided exactly: equal lengths by `radEq`
 * of squared lengths, parallel sides by a zero cross product, right angles by a zero dot
 * product. No tolerance ever decides a name.
 *
 * The most specific name wins. A kite has no name in the school programme, so it is
 * called only “quadrilateral” (D-013).
 */
export type PolygonKindCode =
  | 'equilateral-triangle'
  | 'isosceles-right-triangle'
  | 'isosceles-triangle'
  | 'right-triangle'
  | 'scalene-triangle'
  | 'square'
  | 'rectangle'
  | 'rhombus'
  | 'parallelogram'
  | 'isosceles-trapezoid'
  | 'right-trapezoid'
  | 'trapezoid'
  | 'quadrilateral'
  | 'regular-polygon'
  | 'polygon';

export interface PolygonKind {
  code: PolygonKindCode;
  corners: number;
  /** Side i joins corner i and corner i+1. Pairs of parallel sides, i < j. */
  parallelSides: [number, number][];
  /** Groups (two or more) of sides of equal length, each ascending. */
  equalSides: number[][];
  /** Corners i that hold a right angle, between side i-1 and side i. */
  rightAngles: number[];
}

const NAMES: Record<number, string> = {
  3: tr('треугольник'),
  4: tr('четырёхугольник'),
  5: tr('пятиугольник'),
  6: tr('шестиугольник'),
  7: tr('семиугольник'),
  8: tr('восьмиугольник'),
};

export function polygonName(count: number): string {
  return NAMES[count] ?? tr('{{0}}-угольник', [count]);
}

const LABELS: Record<Exclude<PolygonKindCode, 'regular-polygon' | 'polygon'>, string> = {
  'equilateral-triangle': tr('равносторонний треугольник'),
  'isosceles-right-triangle': tr('равнобедренный прямоугольный треугольник'),
  'isosceles-triangle': tr('равнобедренный треугольник'),
  'right-triangle': tr('прямоугольный треугольник'),
  'scalene-triangle': tr('разносторонний треугольник'),
  square: tr('квадрат'),
  rectangle: tr('прямоугольник'),
  rhombus: tr('ромб'),
  parallelogram: tr('параллелограмм'),
  'isosceles-trapezoid': tr('равнобедренная трапеция'),
  'right-trapezoid': tr('прямоугольная трапеция'),
  trapezoid: tr('трапеция'),
  quadrilateral: tr('четырёхугольник'),
};

/** Nominative Russian name of the kind, e.g. “isosceles trapezoid”, “regular hexagon”. */
export function polygonKindLabel(kind: PolygonKind): string {
  if (kind.code === 'regular-polygon') return tr('правильный {{0}}', [polygonName(kind.corners)]);
  if (kind.code === 'polygon') return polygonName(kind.corners);
  return LABELS[kind.code];
}

/** A convex, planar polygon of at least three distinct corners, in traversal order. */
export function classifyPolygon(polygon: readonly V3[]): PolygonKind {
  const n = polygon.length;
  const side = polygon.map((at, i) => vSub(polygon[(i + 1) % n], at));
  const lengthSq = side.map((v) => vLenSq(v));
  const same = (i: number, j: number): boolean => radEq(lengthSq[i], lengthSq[j]);

  const parallelSides: [number, number][] = [];
  for (let i = 0; i < n; i += 1) {
    for (let j = i + 1; j < n; j += 1) if (vIsZero(vCross(side[i], side[j]))) parallelSides.push([i, j]);
  }
  const equalSides: number[][] = [];
  const seen = new Set<number>();
  for (let i = 0; i < n; i += 1) {
    if (seen.has(i)) continue;
    const group = [i];
    for (let j = i + 1; j < n; j += 1) if (same(i, j)) group.push(j);
    group.forEach((k) => seen.add(k));
    if (group.length >= 2) equalSides.push(group);
  }
  const rightAngles: number[] = [];
  for (let i = 0; i < n; i += 1) {
    if (radIsZero(vDot(side[(i + n - 1) % n], side[i]))) rightAngles.push(i);
  }

  const result = (code: PolygonKindCode): PolygonKind => ({ code, corners: n, parallelSides, equalSides, rightAngles });

  if (n === 3) {
    const twoEqual = same(0, 1) || same(1, 2) || same(0, 2);
    if (same(0, 1) && same(1, 2)) return result('equilateral-triangle');
    if (twoEqual && rightAngles.length > 0) return result('isosceles-right-triangle');
    if (twoEqual) return result('isosceles-triangle');
    // Pythagoras on squares, independent of which corner is the right one.
    if (rightAngles.length > 0) return result('right-triangle');
    return result('scalene-triangle');
  }

  if (n === 4) {
    const opposite = (a: number, b: number): boolean => parallelSides.some(([i, j]) => i === a && j === b);
    const firstPair = opposite(0, 2);
    const secondPair = opposite(1, 3);
    if (firstPair && secondPair) {
      const right = rightAngles.length > 0;
      const adjacentEqual = same(0, 1);
      if (right && adjacentEqual) return result('square');
      if (right) return result('rectangle');
      if (adjacentEqual) return result('rhombus');
      return result('parallelogram');
    }
    if (firstPair || secondPair) {
      // The legs are the sides that are not parallel; the bases are the parallel pair.
      const [leg0, leg1] = firstPair ? [1, 3] : [0, 2];
      const base = firstPair ? 0 : 1;
      if (same(leg0, leg1)) return result('isosceles-trapezoid');
      if (radIsZero(vDot(side[leg0], side[base])) || radIsZero(vDot(side[leg1], side[base]))) return result('right-trapezoid');
      return result('trapezoid');
    }
    return result('quadrilateral');
  }

  const allSidesEqual = lengthSq.every((_, i) => same(0, i));
  if (allSidesEqual) {
    const diagonal = (i: number): V3 => vSub(polygon[(i + 2) % n], polygon[i]);
    const first = vLenSq(diagonal(0));
    if (polygon.every((_, i) => radEq(first, vLenSq(diagonal(i))))) return result('regular-polygon');
  }
  return result('polygon');
}
