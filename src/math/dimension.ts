/**
 * Dimension layer: one common quantity in which all lengths of the scene are written.
 *
 * The geometry stores exact dimensionless coefficients: the point (2; 0; 1) means
 * (2·q; 0; q), where q is the chosen quantity. Because of this the core needs no symbolic
 * algebra, and the dimension is restored only at the boundary where a result is presented.
 *
 * A quantity comes in three kinds, and they differ in exactly two things: the label and
 * whether a normalisation step is needed:
 *
 *   `plain`  — numbers as they are, no label;
 *   `symbol` — coefficients of an unknown a > 0, and the solution starts with the
 *              normalisation X = x/a: the student must see where the dimensionless
 *              numbers came from;
 *   `unit`   — ordinary units of length (cm, m). The coordinates are already real numbers,
 *              there is nothing to divide by, so there is no normalisation — only a label
 *              on the answer.
 *
 * The document stores the unit code (`cm`), not the label: see `src/i18n/locale.ts`.
 */

import { valueInContextPlain, valueInContextTex } from './format';
import { unitLabel, type LengthUnit } from '../i18n/locale';

export type DimensionPower = 0 | 1 | 2 | 3;

export type MeasureScale = { kind: 'plain' } | { kind: 'symbol'; symbol: 'a' } | { kind: 'unit'; unit: LengthUnit };

export const PLAIN_SCALE: MeasureScale = { kind: 'plain' };
export const SYMBOL_SCALE: MeasureScale = { kind: 'symbol', symbol: 'a' };

export function unitScale(unit: LengthUnit): MeasureScale {
  return { kind: 'unit', unit };
}

export function sameScale(left: MeasureScale, right: MeasureScale): boolean {
  if (left.kind !== right.kind) return false;
  if (left.kind === 'unit' && right.kind === 'unit') return left.unit === right.unit;
  return true;
}

/** Whether the step «all numbers below are coefficients of a» is needed. */
export function needsNormalization(scale: MeasureScale): boolean {
  return scale.kind === 'symbol';
}

/** Whether the quantity has a visible label: `plain` has none, and the whole layer becomes empty. */
export function hasLabel(scale: MeasureScale): boolean {
  return scale.kind !== 'plain';
}

function baseLabel(scale: MeasureScale): string {
  return scale.kind === 'symbol' ? scale.symbol : scale.kind === 'unit' ? unitLabel(scale.unit) : '';
}

/** The label of the quantity to the required power as plain text: `a²`, `cm³`. */
export function scaleLabelPlain(scale: MeasureScale, power: DimensionPower): string {
  if (power === 0 || !hasLabel(scale)) return '';
  const base = baseLabel(scale);
  return power === 1 ? base : `${base}${power === 2 ? '²' : '³'}`;
}

/**
 * The same in LaTeX. A unit of measurement is not a variable, so it is set upright
 * via `\text`, while the scale `a` stays a mathematical variable in italics.
 */
export function scaleLabelTex(scale: MeasureScale, power: DimensionPower): string {
  if (power === 0 || !hasLabel(scale)) return '';
  const base = scale.kind === 'unit' ? `\\text{${unitLabel(scale.unit)}}` : baseLabel(scale);
  return power === 1 ? base : `${base}^{${power}}`;
}

/**
 * The label of an input field: `x`, `x/a`, `x, см`.
 *
 * The difference is not cosmetic. With a scale the field holds the coefficient — what
 * results after dividing by a, hence «/a». With a unit the field holds the value itself,
 * and the unit stands beside it as with any named quantity.
 */
export function measuredLabel(base: string, scale: MeasureScale, power: DimensionPower = 1): string {
  const label = scaleLabelPlain(scale, power);
  if (!label) return base;
  return scale.kind === 'symbol' ? `${base}/${label}` : `${base}, ${label}`;
}

/** A space goes between a number and a unit («4 см»), none between a number and the scale («4a»). */
function plainGap(scale: MeasureScale): string {
  return scale.kind === 'unit' ? ' ' : '';
}

/** A numeric coefficient → a quantity with a label; zero is not cluttered with a factor. */
export function dimensionalPlain(value: string, power: DimensionPower, scale: MeasureScale): string {
  if (power === 0 || !hasLabel(scale) || value === '0') return value;
  const label = scaleLabelPlain(scale, power);
  const gap = plainGap(scale);
  if (value.startsWith('≈ ')) return `≈ ${value.slice(2)}${gap}${label}`;
  const coefficient = scale.kind === 'unit' && /^-?\d+\/\d+$/.test(value) ? value : valueInContextPlain(value, 'factor');
  return value === '1' && scale.kind === 'symbol' ? label : `${coefficient}${gap}${label}`;
}

function dimensionalTermTex(value: string, power: DimensionPower, scale: MeasureScale): string {
  const trimmed = value.trim();
  if (power === 0 || !hasLabel(scale) || trimmed === '0') return trimmed;
  const label = scaleLabelTex(scale, power);
  return trimmed === '1' && scale.kind === 'symbol' ? label : `${valueInContextTex(trimmed, 'factor')}\\,${label}`;
}

/**
 * The dimension is appended to every term of an exact/approximate answer:
 * `d = √2 \approx 1,4142` → `d = √2 a \approx 1,4142 a`.
 */
export function dimensionalEquationTex(equation: string, power: DimensionPower, scale: MeasureScale): string {
  if (power === 0 || !hasLabel(scale)) return equation;
  const equals = equation.indexOf('=');
  if (equals < 0) return dimensionalTermTex(equation, power, scale);
  const left = equation.slice(0, equals + 1);
  const right = equation.slice(equals + 1);
  const terms = right.split(/\s*\\approx\s*/).map((term) => dimensionalTermTex(term, power, scale));
  return `${left} ${terms.join(' \\approx ')}`;
}

export type { LengthUnit };
