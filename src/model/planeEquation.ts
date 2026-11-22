import { tr } from '../i18n/messages';
import { radToPlain } from '../math/format';
import { tryParseExact } from '../math/parse';
import { radDiv, radIsOne, radIsZero, type Rad } from '../math/rad';
import type { V3 } from '../math/vec3';

/** The coefficients of Ax + By + Cz = D, in the scene's coordinate units. */
export type PlaneEquation = readonly [a: string, b: string, c: string, d: string];

export interface ResolvedPlaneEquation {
  coefficients: PlaneEquation;
  normal: V3;
  constant: Rad;
}

export function readPlaneEquation(equation: PlaneEquation): ResolvedPlaneEquation | string {
  const exact: Rad[] = [];
  for (const [index, coefficient] of equation.entries()) {
    const parsed = tryParseExact(coefficient);
    if (!parsed.ok) return tr('Коэффициент {{0}}: {{1}}', ['ABCD'[index], parsed.error]);
    exact.push(parsed.value);
  }
  const pivot = exact.slice(0, 3).find((value) => !radIsZero(value));
  if (pivot === undefined)
    return tr('Хотя бы один из коэффициентов A, B, C должен быть ненулевым: нулевой вектор нормали не задаёт плоскость');
  const normalized = radIsOne(pivot) ? exact : exact.map((value) => radDiv(value, pivot));
  const [x, y, z, constant] = normalized;
  if (x === null || y === null || z === null || constant === null) {
    return tr('Коэффициенты уравнения не удаётся привести к точному виду');
  }
  return {
    coefficients: [radToPlain(x), radToPlain(y), radToPlain(z), radToPlain(constant)],
    normal: { x, y, z },
    constant,
  };
}
