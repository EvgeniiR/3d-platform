import { tr } from '../i18n/messages';
/** Exact three-dimensional vectors and points: the coordinates are numbers of the form Σ cᵢ√rᵢ. */

import {
  RAD_ZERO,
  type Rad,
  radAdd,
  radEq,
  radFromInt,
  radIsZero,
  radMul,
  radMulRat,
  radNeg,
  radSqrt,
  radSign,
  radSub,
  radSum,
  radToNumber,
} from './rad';
import { type Rat, rat } from './rational';

export interface V3 {
  readonly x: Rad;
  readonly y: Rad;
  readonly z: Rad;
}

export const V3_ZERO: V3 = { x: RAD_ZERO, y: RAD_ZERO, z: RAD_ZERO };

export function v3(x: Rad, y: Rad, z: Rad): V3 {
  return { x, y, z };
}

export function v3int(x: number, y: number, z: number): V3 {
  return { x: radFromInt(x), y: radFromInt(y), z: radFromInt(z) };
}

export function vAdd(a: V3, b: V3): V3 {
  return { x: radAdd(a.x, b.x), y: radAdd(a.y, b.y), z: radAdd(a.z, b.z) };
}

export function vSub(a: V3, b: V3): V3 {
  return { x: radSub(a.x, b.x), y: radSub(a.y, b.y), z: radSub(a.z, b.z) };
}

export function vNeg(a: V3): V3 {
  return { x: radNeg(a.x), y: radNeg(a.y), z: radNeg(a.z) };
}

export function vScale(a: V3, k: Rad): V3 {
  return { x: radMul(a.x, k), y: radMul(a.y, k), z: radMul(a.z, k) };
}

export function vScaleRat(a: V3, k: Rat): V3 {
  return { x: radMulRat(a.x, k), y: radMulRat(a.y, k), z: radMulRat(a.z, k) };
}

/** Dot product. */
export function vDot(a: V3, b: V3): Rad {
  return radSum(radMul(a.x, b.x), radMul(a.y, b.y), radMul(a.z, b.z));
}

/** Which endpoint a collinear point lies beyond, or null on the closed segment. */
export function beyondEdge(edge: { from: V3; to: V3 }, p: V3): 'from' | 'to' | null {
  const leg = vSub(edge.to, edge.from);
  if (radSign(vDot(vSub(p, edge.from), leg)) < 0) return 'from';
  return radSign(vDot(vSub(p, edge.to), leg)) > 0 ? 'to' : null;
}

/** Cross product. */
export function vCross(a: V3, b: V3): V3 {
  return {
    x: radSub(radMul(a.y, b.z), radMul(a.z, b.y)),
    y: radSub(radMul(a.z, b.x), radMul(a.x, b.z)),
    z: radSub(radMul(a.x, b.y), radMul(a.y, b.x)),
  };
}

/** Scalar triple product (a, b, c) = a·(b×c). */
export function vTriple(a: V3, b: V3, c: V3): Rad {
  return vDot(a, vCross(b, c));
}

export function vLenSq(a: V3): Rad {
  return vDot(a, a);
}

/** The exact length, or null if it cannot be expressed through our radicals. */
export function vLen(a: V3): Rad | null {
  return radSqrt(vLenSq(a));
}

export function vIsZero(a: V3): boolean {
  return radIsZero(a.x) && radIsZero(a.y) && radIsZero(a.z);
}

export function vEq(a: V3, b: V3): boolean {
  return radEq(a.x, b.x) && radEq(a.y, b.y) && radEq(a.z, b.z);
}

/** Collinearity (including when one of the vectors is zero). */
export function vParallel(a: V3, b: V3): boolean {
  return vIsZero(vCross(a, b));
}

export function vMid(a: V3, b: V3): V3 {
  return vScaleRat(vAdd(a, b), rat(1n, 2n));
}

/** The point dividing AB in the ratio m : n from A. */
export function vDivide(a: V3, b: V3, m: Rat, n: Rat): V3 {
  const total = { n: m.n * n.d + n.n * m.d, d: m.d * n.d };
  if (total.n === 0n) throw new Error(tr('Сумма частей отношения не может быть нулём'));
  const t = rat(m.n * n.d, total.n * m.d);
  return vAdd(a, vScaleRat(vSub(b, a), t));
}

export function vCentroid(points: readonly V3[]): V3 {
  if (points.length === 0) throw new Error(tr('Нужна хотя бы одна точка'));
  let sum = V3_ZERO;
  for (const p of points) sum = vAdd(sum, p);
  return vScaleRat(sum, rat(1n, BigInt(points.length)));
}

/**
 * Whether `at`, a point of the plane of the convex polygon `corners` (with that plane's `normal`),
 * lies inside it: on one side of every edge line. The border counts as inside unless `strict`.
 * Exact; the point is not checked to be in the plane.
 */
export function insideConvex(corners: readonly V3[], normal: V3, at: V3, options: { strict?: boolean } = {}): boolean {
  const sides = corners.map((corner, index) =>
    radSign(vDot(vCross(vSub(corners[(index + 1) % corners.length], corner), vSub(at, corner)), normal)),
  );
  return options.strict
    ? sides.every((side) => side > 0) || sides.every((side) => side < 0)
    : sides.every((side) => side >= 0) || sides.every((side) => side <= 0);
}

export function vApprox(a: V3): [number, number, number] {
  return [radToNumber(a.x), radToNumber(a.y), radToNumber(a.z)];
}
