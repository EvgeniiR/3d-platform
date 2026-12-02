import { appLocale } from '../i18n/locale';
import { tr } from '../i18n/messages';
/**
 * How two objects of the drawing stand to each other, and how far apart: the exact answers a scene
 * gives without a task. Every number is hidden until the teacher reveals it (D-059), and a quantity the
 * exact field cannot carry is marked as the approximation it is (D-003).
 */

import type { MeasureScale } from '../math/dimension';
import { angleAnswer, preferredAngle, radToPlain, toSmallestIntegers, valueInContextPlain, type AngleFunction } from '../math/format';
import { radAbs, radDiv, radFromInt, radIsZero, radMul, radNeg, radSqrt, radToNumber, type Rad } from '../math/rad';
import { ratToNumber } from '../math/rational';
import { vCross, vDot, vIsZero, vLenSq, vSub, type V3 } from '../math/vec3';
import type { Plane } from '../geometry/section';
import { lengthText, type Measurement } from './measures';

/** What a relation is asked about, in exact positions. */
export type RelationObject = { kind: 'point'; at: V3 } | { kind: 'line'; a: V3; b: V3 } | { kind: 'plane'; plane: Plane };

const plainDegrees = (degrees: number): string => {
  const whole = Math.floor(degrees);
  const minutes = Math.round((degrees - whole) * 60);
  return minutes === 60 ? `${whole + 1}°` : minutes === 0 ? `${whole}°` : `${whole}°${String(minutes).padStart(2, '0')}′`;
};

/** An angle given by the value of a function: the table value, or the exact form with its marked decimal. */
function angleText(fn: AngleFunction, value: Rad | null, approximateDegrees: number): string {
  if (value === null) return `≈ ${plainDegrees(approximateDegrees)}`;
  const answer = angleAnswer(fn, value);
  if (answer.exactDegrees !== null) return `${ratToNumber(answer.exactDegrees)}°`;
  const form = preferredAngle(fn, value);
  // An English reader writes arctan where a Russian one writes arctg.
  const name = form.fn === 'arctg' && appLocale() === 'en' ? 'arctan' : form.fn;
  return `${name}(${radToPlain(form.value)}) ≈ ${plainDegrees(answer.degrees)}`;
}

/** The acute angle whose cosine is |p| / √(q): a square root taken once, so the form stays exact where it can. */
function cosineAngle(dotProduct: Rad, lengthsSq: Rad): string {
  const cosine = cosineOf(dotProduct, lengthsSq);
  const approx = Math.abs(radToNumber(dotProduct)) / Math.sqrt(radToNumber(lengthsSq));
  return angleText('arccos', cosine, (Math.acos(Math.min(1, approx)) * 180) / Math.PI);
}

/** The angle of two chosen rays keeps the sign of their dot product. */
export function rayAngleMeasures(u: V3, v: V3): Measurement[] {
  const dot = vDot(u, v);
  const lengthsSq = radMul(vLenSq(u), vLenSq(v));
  const lengthProduct = radSqrt(lengthsSq);
  const cosine = radIsZero(dot) ? dot : lengthProduct && radDiv(dot, lengthProduct);
  const value = cosine === null ? `(${radToPlain(dot)}) / √(${radToPlain(lengthsSq)})` : radToPlain(cosine);
  return [
    { label: tr('Угол'), value: cosine === null ? `arccos(${value})` : angleText('arccos', cosine, 0) },
    { label: tr('Косинус'), value },
  ];
}

function sineAngle(dotProduct: Rad, lengthsSq: Rad): string {
  const sine = cosineOf(dotProduct, lengthsSq);
  const approx = Math.abs(radToNumber(dotProduct)) / Math.sqrt(radToNumber(lengthsSq));
  return angleText('arcsin', sine, (Math.asin(Math.min(1, approx)) * 180) / Math.PI);
}

function cosineOf(dotProduct: Rad, lengthsSq: Rad): Rad | null {
  const root = radSqrt(lengthsSq);
  return root === null ? null : radDiv(radAbs(dotProduct), root);
}

function distanceRow(lengthSq: Rad | null, scale: MeasureScale): Measurement[] {
  if (lengthSq === null) return [{ label: tr('Расстояние'), value: tr('не выражается точно') }];
  const value = lengthText(lengthSq, scale, 'full');
  return value === null ? [] : [{ label: tr('Расстояние'), value }];
}

const pointLineSq = (at: V3, a: V3, direction: V3): Rad | null => radDiv(vLenSq(vCross(vSub(at, a), direction)), vLenSq(direction));

export function pointPlaneSq(at: V3, plane: Plane): Rad | null {
  const lever = vDot(plane.normal, vSub(at, plane.point));
  return radDiv(radMul(lever, lever), vLenSq(plane.normal));
}

const position = (value: string): Measurement => ({ label: tr('Положение'), value });

function pointAndLine(at: V3, a: V3, b: V3, scale: MeasureScale): Measurement[] {
  const direction = vSub(b, a);
  if (vIsZero(vCross(vSub(at, a), direction))) return [position(tr('точка лежит на прямой'))];
  return [position(tr('точка не лежит на прямой')), ...distanceRow(pointLineSq(at, a, direction), scale)];
}

function pointAndPlane(at: V3, plane: Plane, scale: MeasureScale): Measurement[] {
  if (radIsZero(vDot(plane.normal, vSub(at, plane.point)))) return [position(tr('точка лежит в плоскости'))];
  return [position(tr('точка не лежит в плоскости')), ...distanceRow(pointPlaneSq(at, plane), scale)];
}

function twoLines(first: { a: V3; b: V3 }, second: { a: V3; b: V3 }, scale: MeasureScale): Measurement[] {
  const d1 = vSub(first.b, first.a);
  const d2 = vSub(second.b, second.a);
  const across = vCross(d1, d2);
  const gap = vSub(second.a, first.a);
  if (vIsZero(across)) {
    if (vIsZero(vCross(gap, d1))) return [position(tr('прямые совпадают'))];
    return [position(tr('прямые параллельны')), ...distanceRow(pointLineSq(second.a, first.a, d1), scale)];
  }
  const angle = { label: tr('Угол'), value: cosineAngle(vDot(d1, d2), radMul(vLenSq(d1), vLenSq(d2))) };
  const volume = vDot(gap, across);
  if (radIsZero(volume)) {
    return [position(radIsZero(vDot(d1, d2)) ? tr('прямые пересекаются и перпендикулярны') : tr('прямые пересекаются')), angle];
  }
  return [
    position(radIsZero(vDot(d1, d2)) ? tr('прямые скрещиваются и перпендикулярны') : tr('прямые скрещиваются')),
    angle,
    ...distanceRow(radDiv(radMul(volume, volume), vLenSq(across)), scale),
  ];
}

function lineAndPlane(a: V3, b: V3, plane: Plane, scale: MeasureScale): Measurement[] {
  const direction = vSub(b, a);
  const along = vDot(direction, plane.normal);
  if (radIsZero(along)) {
    if (radIsZero(vDot(plane.normal, vSub(a, plane.point)))) return [position(tr('прямая лежит в плоскости'))];
    return [position(tr('прямая параллельна плоскости')), ...distanceRow(pointPlaneSq(a, plane), scale)];
  }
  if (vIsZero(vCross(direction, plane.normal)))
    return [position(tr('прямая перпендикулярна плоскости')), { label: tr('Угол'), value: '90°' }];
  return [
    position(tr('прямая пересекает плоскость')),
    { label: tr('Угол'), value: sineAngle(along, radMul(vLenSq(direction), vLenSq(plane.normal))) },
  ];
}

function twoPlanes(first: Plane, second: Plane, scale: MeasureScale): Measurement[] {
  if (vIsZero(vCross(first.normal, second.normal))) {
    if (radIsZero(vDot(first.normal, vSub(second.point, first.point)))) return [position(tr('плоскости совпадают'))];
    return [position(tr('плоскости параллельны')), ...distanceRow(pointPlaneSq(second.point, first), scale)];
  }
  const product = vDot(first.normal, second.normal);
  if (radIsZero(product)) return [position(tr('плоскости перпендикулярны')), { label: tr('Угол'), value: '90°' }];
  return [
    position(tr('плоскости пересекаются')),
    { label: tr('Угол'), value: cosineAngle(product, radMul(vLenSq(first.normal), vLenSq(second.normal))) },
  ];
}

/** The answers about a pair, or an empty list when there is nothing to say (two points of one place, say). */
export function objectRelation(first: RelationObject, second: RelationObject, scale: MeasureScale): Measurement[] {
  if (first.kind === 'point' && second.kind === 'point') {
    return distanceRow(vLenSq(vSub(first.at, second.at)), scale);
  }
  if (first.kind === 'point' && second.kind === 'line') return pointAndLine(first.at, second.a, second.b, scale);
  if (first.kind === 'line' && second.kind === 'point') return pointAndLine(second.at, first.a, first.b, scale);
  if (first.kind === 'point' && second.kind === 'plane') return pointAndPlane(first.at, second.plane, scale);
  if (first.kind === 'plane' && second.kind === 'point') return pointAndPlane(second.at, first.plane, scale);
  if (first.kind === 'line' && second.kind === 'line') return twoLines(first, second, scale);
  if (first.kind === 'line' && second.kind === 'plane') return lineAndPlane(first.a, first.b, second.plane, scale);
  if (first.kind === 'plane' && second.kind === 'line') return lineAndPlane(second.a, second.b, first.plane, scale);
  if (first.kind === 'plane' && second.kind === 'plane') return twoPlanes(first.plane, second.plane, scale);
  return [];
}

function term(coefficient: Rad, letter: string, first: boolean): string {
  if (radIsZero(coefficient)) return '';
  const negative = coefficient.terms.every((term) => term.c.n < 0n);
  const bare = radToPlain(negative ? radNeg(coefficient) : coefficient);
  const value = letter === '' ? bare : valueInContextPlain(bare, 'factor');
  const shown = letter !== '' && bare === '1' ? letter : `${value}${letter}`;
  if (first) return negative ? `−${shown}` : shown;
  return negative ? ` − ${shown}` : ` + ${shown}`;
}

/**
 * The equation of a plane, in the smallest whole coefficients when it has them. In the common scale the
 * letters are the normalized coordinates X = x/a (D-004).
 */
export function planeEquation(plane: Plane, scale: MeasureScale, form: 'zero' | 'constant' = 'zero'): Measurement {
  const { x, y, z } = plane.normal;
  const right = vDot(plane.normal, plane.point);
  const coefficients = [x, y, z, form === 'constant' ? right : radNeg(right)];
  const whole = toSmallestIntegers(coefficients);
  const values = whole ? whole.map(radFromInt) : coefficients;
  const letters = scale.kind === 'symbol' ? ['X', 'Y', 'Z'] : ['x', 'y', 'z'];
  let left = '';
  for (const [index, letter] of letters.entries()) left += term(values[index], letter, left === '');
  if (form === 'zero') left += term(values[3], '', left === '');
  return { label: tr('Уравнение плоскости'), value: `${left} = ${form === 'constant' ? radToPlain(values[3]) : '0'}` };
}
