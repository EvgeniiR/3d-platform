import { decimalLabel } from '../../i18n/numbers';
import type { AppLocale } from '../../i18n/locale';
import { dot, length, sub, unit, type Vec } from '../../geometry/vec';

/**
 * The plain numbers every effect shares, with no Three.js, so that tests check the very functions
 * the pictures use. The sheet is z = 0, the body stands at z > 0, the sun is (u, v): the direction
 * to it is (u, v, 1) and a point goes to (x - uz, y - vz, 0).
 */

/** Any direction, or nothing at all for a zero vector: a mark of a degenerate thing draws nothing. */
export const direction = (a: Vec): Vec => unit(a) ?? [0, 0, 0];
export const mix = (a: Vec, b: Vec, t: number): Vec => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
/** The part of [a, b] that x has covered, 0 to 1. Every staged effect is built from this and nothing else. */
export const seg = (x: number, a: number, b: number): number => clamp01((x - a) / (b - a));
export const smooth = (t: number): number => t * t * (3 - 2 * t);

export const shadow = (p: Vec, u: number, v: number): Vec => [p[0] - u * p[2], p[1] - v * p[2], 0];

/**
 * The angle at o between the arms to a and b, in degrees, or null where there is no angle: an arm
 * that has become a point. Such a place is a refusal, not a number (D-069), so the mark says so.
 */
export function angleAt(o: Vec, a: Vec, b: Vec, eps = 1e-6): number | null {
  const p = sub(a, o);
  const q = sub(b, o);
  const lp = length(p);
  const lq = length(q);
  if (lp < eps || lq < eps) return null;
  return (Math.acos(Math.min(1, Math.max(-1, dot(p, q) / (lp * lq)))) * 180) / Math.PI;
}

interface Measured {
  readonly text: string;
  readonly exact: boolean;
  readonly prefix: string;
}

/**
 * A measured number as the frame prints it. A value that rounding changed carries the mark of an
 * approximation (D-069: the only permitted one is explicit, with ≈); a value that is exact at this
 * rounding is printed bare, so 90° and 45° are plain and everything between them says so.
 */
export function measured(x: number, digits: number, locale: AppLocale): Measured {
  const k = 10 ** digits;
  const rounded = Math.round(x * k) / k;
  const exact = Math.abs(x - rounded) < 1e-9;
  // An exact whole number is printed whole: 6, not 6,0.
  const text = exact && Number.isInteger(rounded) ? String(rounded) : decimalLabel(rounded.toFixed(digits), locale);
  return { text, exact, prefix: exact ? '' : '≈ ' };
}
