import { tr } from '../i18n/messages';
/**
 * A library of polyhedra with parameters.
 *
 * All coordinates are computed exactly: for regular prisms and pyramids, tabulated cosine
 * values are taken, so an honest √3 appears in the vertex table rather than 1.7320508.
 * Regular n-gons with n = 3, 4, 6, 8, 12 are supported — exactly those for which the angle
 * 360°/n is a multiple of 15° and the coordinates can be written exactly.
 */

import {
  RAD_ZERO,
  type Rad,
  radAdd,
  radDiv,
  radEq,
  radFromRat,
  radIsZero,
  radMul,
  radMulRat,
  radSign,
  radSqrt,
  radSqrtRat,
} from '../math/rad';
import { cosDeg, sinDeg, tryParseExact } from '../math/parse';
import { rat, ratDiv } from '../math/rational';
import { type V3, v3, vAdd, vCentroid, vSub } from '../math/vec3';
import type { NewBody } from './types';

import type { ParamDef, BuiltFigure } from './templateParams';
import { vertices } from './templateParams';

/** √n for a small integer n. */
export function radSqrtInt(n: number): Rad {
  return radSqrtRat(rat(BigInt(n)));
}

export const ONE_THIRD = radFromRat(rat(1n, 3n));
export const HALF = radFromRat(rat(1n, 2n));

/** I and J are not used: they are easily confused with the digit one. */
export const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'K', 'L', 'M', 'N'];

export const SUPPORTED_NGONS = [3, 4, 6, 8, 12];

export const ORIGIN_PARAM: ParamDef = {
  key: 'origin',
  role: 'coordinates',
  label: tr('Начало координат'),
  kind: 'choice',
  default: 'vertex',
  options: [
    { value: 'vertex', label: tr('в вершине A'), labelFor: (name) => tr('в вершине {{0}}', [name('A')]) },
    { value: 'center', label: tr('в центре основания') },
  ],
};

export function ngonParam(): ParamDef {
  return {
    key: 'n',
    label: tr('Сторон в основании'),
    kind: 'choice',
    default: '4',
    summary: 'labelled',
    options: SUPPORTED_NGONS.map((n) => ({ value: String(n), label: `${n}` })),
  };
}

export function requirePositive(x: Rad, label: string): Rad {
  if (radSign(x) <= 0) throw new Error(tr('{{0}}: нужно положительное число', [label]));
  return x;
}

/** Why typed text is not a positive exact length, or `null`: the form-side check of `requirePositive`. */
export function positiveLengthError(text: string, label: string): string | null {
  const parsed = tryParseExact(text);
  if (!parsed.ok) return parsed.error;
  try {
    requirePositive(parsed.value, label);
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : tr('ошибка');
  }
}

/** Invalid dimensions and an unsupported exact root require different recovery actions. */
export function sqrtPositive(value: Rad, label: string): Rad {
  if (radSign(value) <= 0) throw new Error(tr('{{0}}: заданные размеры не образуют невырожденную фигуру', [label]));
  const root = radSqrt(value);
  if (root === null)
    throw new Error(tr('{{0}}: этот корень не выражается в поддерживаемых точных числах. Измените заданные размеры.', [label]));
  return root;
}

export function divideOrRefuse(numerator: Rad, denominator: Rad, label: string): Rad {
  // A common scale cancels before the field-width limit when the quotient is one
  // rational radical term. Verify each candidate by multiplication, never numerically.
  if (!radIsZero(numerator) && !radIsZero(denominator)) {
    const first = denominator.terms[0];
    for (const term of numerator.terms) {
      const candidate = radMulRat(radSqrtRat(rat(term.r, first.r)), ratDiv(term.c, first.c));
      if (radEq(numerator, radMul(denominator, candidate))) return candidate;
    }
  }
  const quotient = radDiv(numerator, denominator);
  if (quotient === null) throw new Error(tr('{{0}}: точное частное слишком сложно. Упростите заданные размеры.', [label]));
  return quotient;
}

export function zero(): Rad {
  return RAD_ZERO;
}

/**
 * A regular n-gon in the plane Oxy: vertex A at the origin, side AB along the Ox axis,
 * traversed counter-clockwise.
 */
export function regularPolygon(n: number, side: Rad): V3[] {
  if (!SUPPORTED_NGONS.includes(n)) {
    throw new Error(tr('Правильный {{0}}-угольник нельзя задать точными координатами', [n]));
  }
  const exterior = 360 / n;
  const points: V3[] = [v3(zero(), zero(), zero())];
  let x = zero();
  let y = zero();
  for (let k = 1; k < n; k += 1) {
    const angle = rat(BigInt(exterior * (k - 1)));
    x = radAdd(x, radMul(side, cosDeg(angle)));
    y = radAdd(y, radMul(side, sinDeg(angle)));
    points.push(v3(x, y, zero()));
  }
  return points;
}

export function shiftToOrigin(points: V3[], mode: string, base: V3[]): V3[] {
  if (mode !== 'center') return points;
  const center = vCentroid(base);
  return points.map((p) => vSub(p, center));
}

export function boxFigure(a: Rad, b: Rad, c: Rad): BuiltFigure {
  const o = zero();
  const base: V3[] = [v3(o, o, o), v3(a, o, o), v3(a, b, o), v3(o, b, o)];
  const top = base.map((p) => vAdd(p, v3(o, o, c)));
  const names = ['A', 'B', 'C', 'D', 'A1', 'B1', 'C1', 'D1'];
  return { points: vertices(names, [...base, ...top]) };
}

/**
 * A round body as a template: the points of the axis and the body standing on them.
 *
 * There is no polyhedron in such a scene at all, and that is not an oversight: a cylinder
 * has no vertices, and inventing them for the sake of a non-empty hull would draw a figure
 * that does not exist.
 */
export function roundFigure(names: readonly string[], positions: readonly V3[], body: NewBody): BuiltFigure {
  return {
    points: positions.map((position, index) => ({ name: names[index], position, role: 'aux' as const })),
    bodies: [body],
  };
}
