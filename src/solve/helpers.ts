/** Оформление выкладок: подстановки чисел в формулы так, как их пишут в решении. */

import {
  type Rad,
  RAD_ZERO,
  radAbs,
  radEq,
  radDiv,
  radIsZero,
  radMul,
  radMulRat,
  radNeg,
  radSign,
  radToNumber,
} from '../math/rad';
import type { Rat } from '../math/rational';
import {
  type AngleFunction,
  type DisplayValue,
  type RootValue,
  angleAnswer,
  degMinTex,
  escapeName,
  formatNumber,
  needsApprox,
  radToTex,
  rootValue,
  vecToTex,
  valueInContextTex,
} from '../math/format';
import { type V3, vLenSq } from '../math/vec3';
import type { Pt } from './types';

/** Величина, известная точно, либо только символьно (когда корень не извлекается). */
export interface ExactOrApprox {
  exact: Rad | null;
  /** Как показать в выкладках. */
  tex: string;
  approx: number;
}

/** Compatibility name for multiplicative substitutions; powers use their own context. */
export function factorTex(x: Rad): string {
  return valueInContextTex(x, 'factor');
}

export function coordsTex(p: Pt): string {
  return `${escapeName(p.name)}${vecToTex(p.position)}`;
}

export function vectorTex(from: Pt, to: Pt): string {
  return `\\overrightarrow{${escapeName(from.name)}${escapeName(to.name)}}`;
}

/** Подстановка в скалярное произведение: 4·(−4)+4·4+6·0 */
export function dotSubstitutionTex(u: V3, v: V3): string {
  const parts = [
    `${factorTex(u.x)}\\cdot${factorTex(v.x)}`,
    `${factorTex(u.y)}\\cdot${factorTex(v.y)}`,
    `${factorTex(u.z)}\\cdot${factorTex(v.z)}`,
  ];
  return parts.join('+');
}

/** A scalar-product substitution split only between complete additive terms. */
export function dotCalculationTex(u: V3, v: V3, result: Rad): string {
  const parts = [[u.x,v.x],[u.y,v.y],[u.z,v.z]].map(([a,b])=>`${factorTex(a)}\\cdot${factorTex(b)}`);
  return `\\begin{aligned}&${parts[0]}+${parts[1]}\\\\&{}+${parts[2]}=${radToTex(result)}\\end{aligned}`;
}

/** Подстановка в квадрат длины: 4²+4²+6² */
export function squaresSubstitutionTex(v: V3): string {
  return [v.x, v.y, v.z].map((c) => `${valueInContextTex(c, 'power-base')}^2`).join('+');
}

/** Векторное произведение в виде определителя. */
export function crossDeterminantTex(u: V3, v: V3): string {
  return [
    '\\begin{vmatrix}',
    '\\vec{i} & \\vec{j} & \\vec{k}\\\\',
    `${radToTex(u.x)} & ${radToTex(u.y)} & ${radToTex(u.z)}\\\\`,
    `${radToTex(v.x)} & ${radToTex(v.y)} & ${radToTex(v.z)}`,
    '\\end{vmatrix}',
  ].join('');
}

/** Смешанное произведение в виде определителя третьего порядка. */
export function tripleDeterminantTex(a: V3, b: V3, c: V3): string {
  return [
    '\\begin{vmatrix}',
    `${radToTex(a.x)} & ${radToTex(a.y)} & ${radToTex(a.z)}\\\\`,
    `${radToTex(b.x)} & ${radToTex(b.y)} & ${radToTex(b.z)}\\\\`,
    `${radToTex(c.x)} & ${radToTex(c.y)} & ${radToTex(c.z)}`,
    '\\end{vmatrix}',
  ].join('');
}

/** Длина вектора: √(4²+4²+6²) = √68 = 2√17 — со всеми промежуточными равенствами. */
export interface LengthDerivation {
  /** Squared components and the resulting positive norm, on separate complete lines. */
  lines: string[];
  value: RootValue;
  lengthSquared: Rad;
}

export function lengthDerivation(nameTex: string, v: V3): LengthDerivation {
  const lengthSquared = vLenSq(v);
  const value = rootValue(lengthSquared);
  const norm = `\\left|${nameTex}\\right|`;
  const underRootTex = `\\sqrt{${radToTex(lengthSquared)}}`;
  const result = value.exact ? radToTex(value.exact) : underRootTex;
  return {lines: [
    `\\begin{aligned}${norm}^{2}&=${valueInContextTex(v.x, 'power-base')}^2+${valueInContextTex(v.y, 'power-base')}^2\\\\&{}+${valueInContextTex(v.z, 'power-base')}^2\\end{aligned}`,
    `${norm}=${underRootTex}${result===underRootTex?'':`=${result}`}`,
  ], value, lengthSquared};
}

/** Произведение двух длин: |a|·|b| = √(|a|²·|b|²). */
export function productOfLengths(lengthSquaredA: Rad, lengthSquaredB: Rad): RootValue {
  return rootValue(radMul(lengthSquaredA, lengthSquaredB));
}

/**
 * Деление точного числа на длину: даёт точное значение, если корень извлекается.
 *
 * Если сама длина иррациональна (например, √(4+2√3)), пробуем второй путь:
 * x/√U = ±√(x²/U) — так, например, косинус выходит ровно √2⁄3, а не десятичной дробью.
 */
export function divideByRoot(numerator: Rad, denominator: RootValue): ExactOrApprox {
  if (radIsZero(numerator)) return { exact: RAD_ZERO, tex: '0', approx: 0 };
  if (denominator.exact) {
    const exact = radDiv(numerator, denominator.exact);
    if (exact) return { exact, tex: radToTex(exact), approx: radToNumber(exact) };
  }
  const squaredRatio = radDiv(radMul(numerator, numerator), denominator.underRoot);
  if (squaredRatio) {
    const root = rootValue(squaredRatio);
    if (root.exact) {
      const signed = radSign(numerator) < 0 ? radNeg(root.exact) : root.exact;
      return { exact: signed, tex: radToTex(signed), approx: radToNumber(signed) };
    }
    // A square-root ratio is exact even when it has no finite radical expansion.
    // Use the same canonical form as divideRoots, independently of the proof method.
    const negative = radSign(numerator) < 0;
    return { exact: null, tex: `${negative ? '-' : ''}${root.tex}`, approx: (negative ? -1 : 1) * root.approx };
  }
  return {
    exact: null,
    tex: `\\dfrac{${radToTex(numerator)}}{${denominator.tex}}`,
    approx: radToNumber(numerator) / denominator.approx,
  };
}

/** Деление длины на длину: √U/√V = √(U/V) — сразу в простейшем виде. */
export function divideRoots(numerator: RootValue, denominator: RootValue): ExactOrApprox {
  const ratio = radDiv(numerator.underRoot, denominator.underRoot);
  if (ratio) {
    const root = rootValue(ratio);
    return { exact: root.exact, tex: root.tex, approx: root.approx };
  }
  return {
    exact: null,
    tex: `\\dfrac{${numerator.tex}}{${denominator.tex}}`,
    approx: numerator.approx / denominator.approx,
  };
}

/** Умножение точной величины на рациональный множитель (например, ½ или ⅙). */
export function scaleExact(value: Rad, factor: Rat): ExactOrApprox {
  const exact = radMulRat(value, factor);
  return { exact, tex: radToTex(exact), approx: radToNumber(exact) };
}

/** Итоговая запись величины: точно и, если нужно, с приближением. */
export function valueAnswerTex(value: ExactOrApprox, digits = 4): string {
  if (value.exact && !needsApprox(value.exact)) return value.tex;
  return `${value.tex} \\approx ${formatNumber(value.approx, digits)}`;
}

/** Ответ-угол по значению функции: точные градусы либо arccos(…) ≈ …°…′. */
export function angleFromValue(fn: AngleFunction, value: ExactOrApprox): { tex: string; degrees: number } {
  if (value.exact) {
    const answer = angleAnswer(fn, value.exact);
    return { tex: answer.tex, degrees: answer.degrees };
  }
  const clamp = (t: number) => Math.min(1, Math.max(-1, t));
  const radians =
    fn === 'arccos'
      ? Math.acos(clamp(value.approx))
      : fn === 'arcsin'
        ? Math.asin(clamp(value.approx))
        : Math.atan(value.approx);
  const degrees = (radians * 180) / Math.PI;
  return { tex: `\\operatorname{${fn}}\\left(${value.tex}\\right) \\approx ${degMinTex(degrees)}`, degrees };
}

/** Модуль числа с оформлением: |x| = значение. */
export function absTex(x: Rad): string {
  return radToTex(radAbs(x));
}

/** Beyond this many vertices a polygon is named with an ellipsis rather than in full. */
const NAMED_CORNERS = 6;

/**
 * A polygon's name, shortened the way a textbook shortens it.
 *
 * A regular 12-gonal prism has faces of twelve vertices, and `A₁B₁C₁D₁E₁F₁G₁H₁K₁L₁M₁N₁`
 * alone is wider than the whole explanation column. «A₁B₁…N₁» is the ordinary notation
 * for that polygon, and the face it names is highlighted on the drawing beside the step.
 */
export function abbreviatedName(corners: readonly string[]): string {
  if (corners.length <= NAMED_CORNERS) return corners.join('');
  return `${corners[0]}${corners[1]}\\ldots ${corners[corners.length - 1]}`;
}

/**
 * A chain of one relation between many objects, shortened the same way.
 *
 * «AA₁ ∥ BB₁ ∥ … ∥ NN₁» is how a textbook states that all twelve lateral edges of a
 * prism are parallel; writing the twelve out is the same sentence three columns wide.
 */
export function relationChain(parts: readonly string[], relation: string): string {
  if (parts.length <= 3) return parts.join(relation);
  return [parts[0], parts[1], '\\ldots', parts[parts.length - 1]].join(relation);
}

/**
 * At most this many summands on one line of a generated sum.
 *
 * Two, because a summand here can be a fraction over a sum of radicals, and `(40+20√3)/3`
 * fills a third of the explanation column by itself. The bound is on the line, not on the
 * figure: a solid with more distinct pieces gets more lines, never a wider one.
 */
const SUMMANDS_PER_LINE = 2;

/**
 * Lay a sum out over as many lines as it needs, never over one wide one.
 *
 * The terms are already whatever the caller writes — a number, or a named area with a
 * multiple before it. A `total` of `null` writes the sum alone, which is what the
 * symbolic line of a total surface does: `S = 2S_{ABCD}+4S_{ABB₁A₁}` carries no value yet.
 */
export function sumLines(name: string, terms: readonly string[], total: string | null): string[] {
  const tail = total === null ? [] : [`${name} = ${total}`];
  if (terms.length === 1) return [total === null ? `${name} = ${terms[0]}` : `${name} = ${terms[0]} = ${total}`];
  const chunks: string[][] = [];
  for (let at = 0; at < terms.length; at += SUMMANDS_PER_LINE) {
    chunks.push(terms.slice(at, at + SUMMANDS_PER_LINE));
  }
  return [
    `${name} = ${chunks[0].join('+')}`,
    ...chunks.slice(1).map((chunk) => `\\qquad{}+ ${chunk.join('+')}`),
    ...tail,
  ];
}

/** Equal summands collected into one multiple, in order of first appearance. */
export function collectEqual(pieces: readonly DisplayValue[]): { count: number; value: DisplayValue }[] {
  const groups: { count: number; value: DisplayValue }[] = [];
  for (const value of pieces) {
    const same = groups.find((group) => (group.value.exact !== null && value.exact !== null
      ? radEq(group.value.exact, value.exact) : group.value.tex === value.tex));
    if (same) same.count += 1;
    else groups.push({ count: 1, value });
  }
  return groups;
}

/** One multiple of a repeated summand: `6·10`, and `10` when it stands alone. */
export function multipleTex(count: number, value: DisplayValue): string {
  // A lone summand needs no parentheses; only a factor of a product does.
  return count === 1 ? value.tex : `${count}\\cdot ${valueInContextTex(value, 'factor')}`;
}

/**
 * The line (or lines) that add a figure's pieces up.
 *
 * Two rules keep the sum readable from the back row of a classroom rather than merely
 * correct. Equal summands are collected into a multiple — a regular prism's six identical
 * lateral faces are written `6·10`, the way a teacher writes S = 2S_осн + S_бок, not as
 * six copies of the same number. And the number of terms on one line is bounded by
 * construction, the result moving to a line of its own as soon as there is a sum to carry
 * out: a formula the class can only read by scrolling it sideways is not readable.
 */
export function sumOfPieces(name: string, pieces: readonly DisplayValue[], total: string): string[] {
  if (pieces.length < 2) return [`${name} = ${total}`];
  return sumLines(name, collectEqual(pieces).map(({ count, value }) => multipleTex(count, value)), total);
}
