import { polygonStructure } from './polygonStructure';
import { sectionProjectionAreaSteps } from './sectionProjectionArea';
import type { CoordinateCrossResult, CoordinateOperations } from './coordinateOperations';
import { tr } from '../i18n/messages';
/** Formatting of the derivations: numbers substituted into formulas the way a solution writes them. */

import {
  type Rad,
  RAD_ONE,
  RAD_ZERO,
  radAbs,
  radAsRat,
  radEq,
  radDiv,
  radIsOne,
  radIsZero,
  radMul,
  radMulRat,
  radNeg,
  radSign,
  radToNumber,
} from '../math/rad';
import { rat, type Rat } from '../math/rational';
import {
  type AngleFunction,
  type DisplayValue,
  type RootValue,
  angleAnswer,
  degMinTex,
  displayName,
  escapeName,
  plainName,
  formatNumber,
  needsApprox,
  preferredAngle,
  radToTex,
  rootValue,
  vecToTex,
  valueInContextTex,
} from '../math/format';
import { type V3, vCross, vEq, vLenSq, vSub } from '../math/vec3';
import { polygonAreaVector } from '../geometry/section';
import { NOTE_BUDGET, type Cue, type Pt, type SolutionStep } from './types';

/** A quantity known exactly, or only symbolically (when a root cannot be extracted). */
export interface ExactOrApprox {
  exact: Rad | null;
  /** How to show it in the derivations. */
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

/**
 * A scalar product substituted, under the name whose value it is.
 *
 * The length lines standing beside it in the same step carry theirs — `|n₁|² = 0²+0²+1²`
 * — and a chain of products with nothing on its left reads as an expression nobody
 * claimed, followed by an assertion the class cannot tie to it. The layout is
 * `substitutionLines`': the continuation row hangs under the first and the value follows
 * on a line of its own, so the substitution never has to be read sideways.
 */
export function dotSubstitutionLines(nameTex: string, u: V3, v: V3, result: Rad, omitZeros = false): string[] {
  const pairs = [
    [u.x, v.x],
    [u.y, v.y],
    [u.z, v.z],
  ];
  const values = omitZeros ? pairs.filter(([a, b]) => !radIsZero(a) && !radIsZero(b)) : pairs;
  if (values.length === 0) return [`${nameTex}=0`];
  const terms = values.map(([a, b]): SignedTerm => ({
    tex: `${factorTex(a)}\\cdot${factorTex(b)}`,
  }));
  const widest = Math.max(...terms.map((term) => approximateWidth(term.tex)));
  return [alignedSumTex(nameTex, terms, widest > 8 ? 1 : SUMMANDS_PER_LINE), `${nameTex}=${radToTex(result)}`];
}

/** The cross product written as a determinant. */
export function crossDeterminantTex(u: V3, v: V3): string {
  return [
    '\\begin{vmatrix}',
    '\\vec{i} & \\vec{j} & \\vec{k}\\\\',
    `${radToTex(u.x)} & ${radToTex(u.y)} & ${radToTex(u.z)}\\\\`,
    `${radToTex(v.x)} & ${radToTex(v.y)} & ${radToTex(v.z)}`,
    '\\end{vmatrix}',
  ].join('');
}

/** The scalar triple product written as a third-order determinant. */
export function tripleDeterminantTex(a: V3, b: V3, c: V3): string {
  return [
    '\\begin{vmatrix}',
    `${radToTex(a.x)} & ${radToTex(a.y)} & ${radToTex(a.z)}\\\\`,
    `${radToTex(b.x)} & ${radToTex(b.y)} & ${radToTex(b.z)}\\\\`,
    `${radToTex(c.x)} & ${radToTex(c.y)} & ${radToTex(c.z)}`,
    '\\end{vmatrix}',
  ].join('');
}

/** The length of a vector: √(4²+4²+6²) = √68 = 2√17 — with every intermediate equality. */
export interface LengthDerivation {
  /** Squared components and the resulting positive norm, on separate complete lines. */
  lines: string[];
  value: RootValue;
  lengthSquared: Rad;
}

export function lengthDerivation(nameTex: string, v: V3, omitZeros = false): LengthDerivation {
  const lengthSquared = vLenSq(v);
  const value = rootValue(lengthSquared);
  const norm = `\\left|${nameTex}\\right|`;
  const underRootTex = `\\sqrt{${radToTex(lengthSquared)}}`;
  const result = value.exact ? radToTex(value.exact) : underRootTex;
  const terms = [v.x, v.y, v.z].filter((value) => !omitZeros || !radIsZero(value));
  return {
    lines: [
      !omitZeros
        ? `\\begin{aligned}${norm}^{2}&=${valueInContextTex(v.x, 'power-base')}^2+${valueInContextTex(v.y, 'power-base')}^2\\\\&{}+${valueInContextTex(v.z, 'power-base')}^2\\end{aligned}`
        : terms.length === 0
          ? `${norm}^{2}=0`
          : alignedSumTex(
              `${norm}^{2}`,
              terms.map((value) => ({ tex: `${valueInContextTex(value, 'power-base')}^2` })),
            ),
      `${norm}=${underRootTex}${result === underRootTex ? '' : `=${result}`}`,
    ],
    value,
    lengthSquared,
  };
}

/** The product of two lengths: |a|·|b| = √(|a|²·|b|²). */
export function productOfLengths(lengthSquaredA: Rad, lengthSquaredB: Rad): RootValue {
  return rootValue(radMul(lengthSquaredA, lengthSquaredB));
}

/**
 * Division of an exact number by a length: gives an exact value when the root can be extracted.
 *
 * If the length itself is irrational (for example, √(4+2√3)), a second route is tried:
 * x/√U = ±√(x²/U) — this is how a cosine comes out as exactly √2⁄3 rather than a decimal fraction.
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

/** Division of a length by a length: √U/√V = √(U/V) — straight to the simplest form. */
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

/** Multiplication of an exact quantity by a rational factor (for example, ½ or ⅙). */
export function scaleExact(value: Rad, factor: Rat): ExactOrApprox {
  const exact = radMulRat(value, factor);
  return { exact, tex: radToTex(exact), approx: radToNumber(exact) };
}

/** The final form of a quantity: exact and, where needed, with an approximation. */
export function valueAnswerTex(value: ExactOrApprox, digits = 4): string {
  if (value.exact && !needsApprox(value.exact)) return value.tex;
  return `${value.tex} \\approx ${formatNumber(value.approx, digits)}`;
}

/** An angle answer from the value of a function: exact degrees or arccos(…) ≈ …°…′. */
export function angleFromValue(fn: AngleFunction, value: ExactOrApprox): { tex: string; degrees: number } {
  if (value.exact) {
    const answer = angleAnswer(fn, value.exact);
    return { tex: answer.tex, degrees: answer.degrees };
  }
  const clamp = (t: number) => Math.min(1, Math.max(-1, t));
  const radians =
    fn === 'arccos' ? Math.acos(clamp(value.approx)) : fn === 'arcsin' ? Math.asin(clamp(value.approx)) : Math.atan(value.approx);
  const degrees = (radians * 180) / Math.PI;
  return { tex: `\\operatorname{${fn}}\\left(${value.tex}\\right) \\approx ${degMinTex(degrees)}`, degrees };
}

/**
 * The lines that bring an acute angle given by one of its functions to the function its answer is written with
 * (`preferredAngle`): the other function from the Pythagorean identity (`1 + tg² = 1/cos²` for a tangent), or the tangent as
 * the quotient of the two. One line; empty when the answer keeps its function or is in degrees.
 */
export function conversionLines(fn: AngleFunction, value: ExactOrApprox): string[] {
  const exact = value.exact;
  if (!exact) return [];
  const chosen = preferredAngle(fn, exact);
  if (chosen.fn === fn) return [];
  const result = radToTex(chosen.value);
  const sine = '\\sin\\varphi',
    cosine = '\\cos\\varphi',
    tangent = '\\operatorname{tg}\\varphi';
  if (fn === 'arctg') {
    // One line: cos φ = 1/√(1 + tg² φ), or sin φ = tg φ/√(1 + tg² φ).
    const root = '\\sqrt{1+\\operatorname{tg}^2\\varphi}';
    return chosen.fn === 'arccos'
      ? [`${cosine}=\\dfrac{1}{${root}}=${result}`]
      : [`${sine}=\\dfrac{\\operatorname{tg}\\varphi}{${root}}=${result}`];
  }
  const identity = fn === 'arcsin' ? `${cosine}=\\sqrt{1-\\sin^2\\varphi}` : `${sine}=\\sqrt{1-\\cos^2\\varphi}`;
  if (chosen.fn !== 'arctg') return [`${identity}=${result}`];
  // One line: tg φ = √(1 − cos² φ)/cos φ, or sin φ/√(1 − sin² φ).
  return [
    fn === 'arcsin'
      ? `${tangent}=\\dfrac{${sine}}{\\sqrt{1-\\sin^2\\varphi}}=${result}`
      : `${tangent}=\\dfrac{\\sqrt{1-\\cos^2\\varphi}}{${cosine}}=${result}`,
  ];
}

/**
 * The sentence that justifies `conversionLines` in the closing note (with a leading space): the angle is acute, so the
 * function found from the identity is positive. Empty when there is nothing to justify or when it would push the note
 * (the text already written, `preceding`, plus this sentence) over `NOTE_BUDGET`.
 */
export function conversionNote(fn: AngleFunction, value: ExactOrApprox, preceding = ''): string {
  if (conversionLines(fn, value).length === 0) return '';
  const sentence = tr('Угол острый, поэтому {{0}} > 0.', [fn === 'arccos' ? 'sin φ' : 'cos φ']);
  return preceding.length + 1 + sentence.length > NOTE_BUDGET ? '' : ' ' + sentence;
}

/** The absolute value of a number, formatted: |x| = value. */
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

/** The title of a step that computes segment lengths: «Длина отрезка AB» for one segment, «Длины отрезков AB, CD» for several. */
export function segmentLengthsTitle(labels: readonly string[]): string {
  const unique = [...new Set(labels)];
  return tr(unique.length === 1 ? 'Длина отрезка {{0}}' : 'Длины отрезков {{0}}', [unique.join(', ')]);
}

/** The same name for a label on the drawing, where an ellipsis is a character, not a command. */
export function abbreviatedLabel(corners: readonly string[]): string {
  if (corners.length <= NAMED_CORNERS) return corners.join('');
  return `${corners[0]}${corners[1]}…${corners[corners.length - 1]}`;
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
  return [`${name} = ${chunks[0].join('+')}`, ...chunks.slice(1).map((chunk) => `\\qquad{}+ ${chunk.join('+')}`), ...tail];
}

/** One summand of a substituted formula, together with the sign it is written under. */
export interface SignedTerm {
  tex: string;
  negative?: boolean;
}

/**
 * One exact value as a summand of a substitution, with the coefficient standing before it.
 *
 * The sign leaves the term and becomes the sign of the summand, so a chain never prints
 * `+-`, and the magnitudes are grouped by `valueInContextTex`: a value that is itself a
 * sum keeps its parentheses where a coefficient or a subtraction would otherwise run into
 * its first term. A coefficient of one is not written at all — `32`, not `1\cdot 32`.
 */
export function substitutedTerm(value: Rad, coefficient: Rad = RAD_ONE): SignedTerm {
  const negative = radSign(coefficient) * radSign(value) < 0;
  const factor = radAbs(coefficient);
  const magnitude = radAbs(value);
  if (radIsOne(factor)) return { tex: valueInContextTex(magnitude, 'subtrahend'), negative };
  return {
    tex: `${valueInContextTex(factor, 'factor')}\\cdot ${valueInContextTex(magnitude, 'factor')}`,
    negative,
  };
}

/** A signed chain of summands; the leading one carries a sign only when it is negative. */
function signedChain(terms: readonly SignedTerm[], leading: boolean): string {
  return terms.map((term, index) => `${term.negative ? '-' : leading && index === 0 ? '' : '+'}${term.tex}`).join('');
}

/** A signed sum as one written expression, for a substitution that stands inside a formula. */
export function signedSumTex(terms: readonly SignedTerm[]): string {
  return signedChain(terms, true);
}

/**
 * A signed sum laid out over the rows of an `aligned` block, two summands to a row.
 *
 * Same bound as `sumLines`, in the shape a formula takes when it is wider than the
 * explanation column: the continuation rows hang under the first one instead of starting
 * a new equality. The symbolic formula and the substitution under it are written by this
 * one generator, so the two cannot break their line in different places.
 */
function alignedSumTex(name: string, terms: readonly SignedTerm[], perRow = SUMMANDS_PER_LINE): string {
  const rows: string[] = [];
  for (let at = 0; at < terms.length; at += perRow) {
    rows.push(signedChain(terms.slice(at, at + perRow), at === 0));
  }
  return `\\begin{aligned}${name}={}&${rows.join('\\\\&')}\\end{aligned}`;
}

/**
 * Roughly how wide a printed term is, in glyphs.
 *
 * Two summands to a line is the bound for the numbers a school step substitutes, and it
 * holds for `0\cdot 3` and for `36`. A coordinate of a regular octahedron substitutes
 * `\left(-\sqrt{2}\right)\cdot\left(-\sqrt{2}\right)`, where two to a line is wider
 * than the explanation column: the bound is on the line, never on the figure. Commands
 * that typeset nothing of their own are dropped and a radical counts as its sign plus its
 * radicand, which is enough to tell the two cases apart.
 */
export function approximateWidth(tex: string): number {
  return tex
    .replace(/\\left|\\right|\\,|\\;|\\!/g, '')
    .replace(/\\sqrt\{([^{}]*)\}/g, '√$1')
    .replace(/\\dfrac\{([^{}]*)\}\{([^{}]*)\}/g, '$1/$2')
    .replace(/\\cdot/g, '·')
    .replace(/[{}^_]/g, '').length;
}

/**
 * A chain of equal expressions, `A=B=C`, broken under its first sign when it is wider than
 * the explanation column.
 *
 * The parts are the already-written expressions between the equality signs. A short chain
 * stays on one line, as a teacher writes it; a longer one becomes an `aligned` block with
 * one equality per row, so each row carries a single expression and the mathematics is the
 * same text. The bound is in glyphs (`approximateWidth`) because the solver has no layout;
 * it is set so that a coordinate triple with a root or a fraction in every place still fits
 * the narrowest panel on a row of its own.
 */
export const CHAIN_GLYPHS = 30;
export function equalityChainTex(written: readonly string[], glyphs = CHAIN_GLYPHS): string {
  // A substitution that already reads as the value is not repeated: `=\\dfrac{12}{13}=\\dfrac{12}{13}`.
  const parts = written.filter((part, at) => at === 0 || part !== written[at - 1]);
  if (parts.length < 3 || approximateWidth(parts.join('=')) <= glyphs) return parts.join('=');
  const [first, second, ...rest] = parts;
  return `\\begin{aligned}${first}&=${second}${rest.map((part) => `\\\\&=${part}`).join('')}\\end{aligned}`;
}

/**
 * The line a teacher writes in chalk between a formula in letters and its value.
 *
 * Without it a step states `AM² = (AC² + AC₁²)/2 − CC₁²/4` and then `AM² = 36`, and the
 * class has no way to check the transition: the lengths the formula names were found
 * several steps earlier and are nowhere on the board beside it. The substitution is one
 * more line of the same step, never a step of its own — the counter is the class's only
 * navigation in the walkthrough and steps are already many.
 *
 * A sum that fits the column keeps the result on the same line, because `=36` after two
 * summands is what the teacher writes; a longer one breaks into an `aligned` block and
 * the result follows on a line of its own.
 */
export function substitutionLines(name: string, terms: readonly SignedTerm[], total: string): string[] {
  if (terms.length <= SUMMANDS_PER_LINE) return [`${name}=${signedChain(terms, true)}=${total}`];
  return [alignedSumTex(name, terms), `${name}=${total}`];
}

/**
 * A product with every factor substituted: `½·2√3·1` under `S = ½·CA·h`.
 *
 * Each factor is grouped the way a factor of a product has to be, and the factors are
 * joined by an explicit `\cdot` rather than set side by side — two numbers written next to
 * each other read as one longer number, which is how `360` and `4` once printed as `3604`.
 */
export function productSubstitutionTex(factors: readonly (Rad | DisplayValue | string)[]): string {
  return factors.map((factor) => valueInContextTex(factor, 'factor')).join('\\cdot ');
}

/**
 * Does this already-formatted expression carry a top-level `+` or `-`, the way a sum does?
 *
 * Bracket depth is tracked through `{`, `(` and `[` so that a sign inside `\left(...\right)`
 * or inside a `\dfrac{...}{...}` group is not mistaken for one that stands outside it — the
 * same tracking `expressionNeedsGrouping` (`../math/format.ts`) uses for the same reason. A
 * leading sign is not special-cased here the way it is there: unary minus already binds to
 * the one atom that follows it, so `-\left(6+4\sqrt2\right) : \left(D\right)` needs no
 * further parentheses to mean what it says.
 */
function isSumTex(tex: string): boolean {
  let depth = 0;
  for (let i = 0; i < tex.length; i += 1) {
    const char = tex[i];
    if ('{(['.includes(char)) depth += 1;
    else if ('})]'.includes(char)) depth -= 1;
    else if (depth === 0 && i > 0 && (char === '+' || char === '-')) return true;
  }
  return false;
}

/**
 * A quotient of two already-formatted expressions, without stacking one bar over another.
 *
 * Shared by every generator that substitutes a division — `ratioSubstitutionTex` divides a
 * product of factors by one value, `quotientSubstitutionTex` divides a signed sum by a
 * product of factors, and the coordinate solvers in `solvers.ts` divide one already-signed
 * quantity by one or two derived lengths. Any of these parts can already print as a
 * fraction — a cube of edge 4 with a point a third of the way along a diagonal produces
 * `4√3/3` as a length — and `\dfrac{6\sqrt2\cdot\dfrac{12\sqrt{17}}{17}}{\dfrac{15\sqrt{34}}{17}}`
 * is three storeys of fraction in a 309 px column, stopping being readable well before it
 * stops being correct.
 *
 * When neither side already prints as a fraction, the ordinary `\dfrac` stands. When one
 * does, the whole expression switches to a colon division instead — the sign a Russian
 * textbook divides with. The denominator is always bracketed, whatever shape it has:
 * `a\cdot b : 4\sqrt2` would otherwise divide by four and multiply by the root, to a reader
 * and to the arithmetic oracle that checks these lines alike, the same defect as `360` and
 * `4` printing as `3604`. The numerator is bracketed only when `isSumTex` finds it is a
 * genuine sum of more than one term: division binds tighter than the subtraction inside
 * it, so a bare `a-b : c` would read as `a-(b/c)`. The check is on the printed text rather
 * than trusted from the caller, because a numerator built from one already-formatted
 * quantity — `absTex` of a coordinate dot product, say — can be a sum like `6+4\sqrt2` that
 * nothing upstream ever wrapped in parentheses.
 */
/** Is the whole expression one fraction, so that it needs no parentheses of its own? */
function isOneFraction(tex: string): boolean {
  if (!tex.startsWith('\\dfrac{')) return false;
  let depth = 0,
    groups = 0;
  for (let at = '\\dfrac'.length; at < tex.length; at += 1) {
    if (tex[at] === '{') depth += 1;
    else if (tex[at] === '}') {
      depth -= 1;
      if (depth === 0) {
        groups += 1;
        if (groups === 2) return at === tex.length - 1;
      }
    } else if (depth === 0) return false;
  }
  return false;
}
/**
 * The divisor of a colon division: a whole number or one fraction stands as it is, anything else is bracketed,
 * because `a\\cdot b : 4\\sqrt2` would read as dividing by four and multiplying by the root.
 */
export function colonDivisorTex(divisor: string): string {
  return /^\d+$/.test(divisor) || isOneFraction(divisor) ? divisor : `\\left(${divisor}\\right)`;
}
export function dividedSubstitutionTex(numeratorTex: string, denominatorTex: string): string {
  if (!numeratorTex.includes('\\dfrac') && !denominatorTex.includes('\\dfrac')) {
    return `\\dfrac{${numeratorTex}}{${denominatorTex}}`;
  }
  const above = isSumTex(numeratorTex) ? `\\left(${numeratorTex}\\right)` : numeratorTex;
  // A fraction is already one object on the line: `a·b : \dfrac{c}{d}` cannot be misread
  // the way `a·b : 4\sqrt2` can, and the two parentheses it saves are what put
  // `AH₁=\dfrac{12}{5}\cdot 12 : \left(\dfrac{12\sqrt{26}}{5}\right)` eight pixels over
  // the 309 px column.
  // A whole number divides as it stands: `… : 2`, not `… : \left(2\right)`.
  return `${above} : ${colonDivisorTex(denominatorTex)}`;
}

/**
 * A quotient with both of its parts substituted: the cosine rule is the case it is for.
 *
 * The numerator is a signed sum of the squares already found and the denominator a
 * product of the lengths themselves, so neither side can be written by `substitutionLines`
 * — a fraction may not be broken across lines. It stays one line by construction instead,
 * through `dividedSubstitutionTex`: three squares over a product of two lengths is the
 * widest shape the rule ever takes, and any of the three squares or either length can
 * already be a fraction on its own — a median or a projection substitutes a ratio point
 * with denominator 3 exactly as often as it substitutes an integer.
 */
export function quotientSubstitutionTex(numerator: readonly SignedTerm[], factors: readonly string[]): string {
  return dividedSubstitutionTex(signedChain(numerator, true), factors.join('\\cdot '));
}

/** A quotient substituted and evaluated: the evaluation is left out when the substitution already reads as the value. */
export function quotientValueTex(numerator: readonly SignedTerm[], factors: readonly string[], value: string): string {
  const substituted = quotientSubstitutionTex(numerator, factors);
  return substituted === value ? substituted : `${substituted}=${value}`;
}

/**
 * A quotient substituted, without stacking one bar over another.
 *
 * The lengths a school argument divides really do come out as fractions, and this is the
 * shape it takes when the numerator is itself a product of factors rather than a signed
 * sum — a segment found through similar triangles, or a length divided by another length.
 * `dividedSubstitutionTex` makes the colon-or-`\dfrac` choice for both this and
 * `quotientSubstitutionTex`, so the two cannot disagree about when a line is too stacked.
 */
export function ratioSubstitutionTex(factors: readonly (Rad | DisplayValue)[], denominator: DisplayValue): string {
  const above = factors.map((factor) => valueInContextTex(factor, 'factor'));
  return dividedSubstitutionTex(above.join('\\cdot '), denominator.tex);
}

/** Equal summands collected into one multiple, in order of first appearance. */
function collectEqual(pieces: readonly DisplayValue[]): { count: number; value: DisplayValue }[] {
  const groups: { count: number; value: DisplayValue }[] = [];
  for (const value of pieces) {
    const same = groups.find((group) =>
      group.value.exact !== null && value.exact !== null ? radEq(group.value.exact, value.exact) : group.value.tex === value.tex,
    );
    if (same) same.count += 1;
    else groups.push({ count: 1, value });
  }
  return groups;
}

/** One multiple of a repeated summand: `6·10`, and `10` when it stands alone. */
function multipleTex(count: number, value: DisplayValue): string {
  // A lone summand needs no parentheses; only a factor of a product does.
  return count === 1 ? value.tex : `${count}\\cdot ${valueInContextTex(value, 'factor')}`;
}

/**
 * The line (or lines) that add a figure's pieces up.
 *
 * Two rules keep the sum readable from the back row of a classroom rather than merely
 * correct. Equal summands are collected into a multiple — a regular prism's six identical
 * lateral faces are written `6·10`, the way a teacher writes S = 2S_base + S_lat, not as
 * six copies of the same number. And the number of terms on one line is bounded by
 * construction, the result moving to a line of its own as soon as there is a sum to carry
 * out: a formula the class can only read by scrolling it sideways is not readable.
 */
export function sumOfPieces(name: string, pieces: readonly DisplayValue[], total: string): string[] {
  if (pieces.length < 2) return [`${name} = ${total}`];
  return sumLines(
    name,
    collectEqual(pieces).map(({ count, value }) => multipleTex(count, value)),
    total,
  );
}

/**
 * A polygon's area from the vector that already carries it.
 *
 * `S = ½|u⃗|` is the shape every polygon area takes in the coordinate argument: the vector,
 * its length through `lengthDerivation`, and the half. The length is where the arithmetic
 * lives, and it is written by the same bounded generator every other norm uses — three
 * squared coordinates do not fit beside a polygon's name on one line of the explanation
 * column, and a line is never widened to hold them.
 *
 * The half is then written on two lines of its own — the substitution, then the result —
 * because a polygon's name can be twelve subscripted letters and its area a nested
 * radical, and neither may be shortened to keep them on one line together. `S = ½|u⃗|`
 * itself is said in the step's explanation rather than spent as a line of formula.
 */
export function areaFromVectorLines(
  symbol: string,
  areaName: string,
  sum: V3,
  omitZeroComponents = false,
): {
  lines: string[];
  area: RootValue;
} {
  const vector = `\\vec{${symbol}}`;
  const length = lengthDerivation(vector, sum, omitZeroComponents);
  const area = rootValue(radMulRat(length.lengthSquared, rat(1n, 4n)));
  return {
    lines: [
      `${vector} = ${vecToTex(sum)}`,
      ...length.lines,
      `${areaName} = \\dfrac{1}{2}\\cdot${valueInContextTex(length.value, 'factor')}`,
      `${areaName} = ${area.tex}`,
    ],
    area,
  };
}

/**
 * The area of a planar polygon, written out summand by summand.
 *
 * The polygon is cut into triangles from its first corner; each triangle contributes the
 * cross product of its two sides, which is twice its own area and points along the
 * polygon's normal. For a convex contour every summand points the same way, so half the
 * length of the sum is the area of the whole polygon.
 *
 * The lines follow that sentence in order — the summands, the sum, its length, the half —
 * because the step is the only place the class sees where the answer came from. A single
 * triangle needs no sum and gets the determinant instead, which is what the triangle-area
 * task already writes.
 *
 * The vector is `u⃗`, not `w⃗`: a section solution has already spent `w⃗` on the cross
 * product that produced the cutting plane's normal, and one solution may not give a
 * symbol two different values.
 *
 * `names` are the corners' TeX names in the polygon's own traversal order.
 */
export function polygonAreaLines(
  names: readonly string[],
  polygon: readonly V3[],
): {
  lines: string[];
  area: RootValue;
} {
  const vector = polygonAreaVectorLines(names, polygon);
  const closing = areaFromVectorLines('u', 'S', vector.sum);
  return { lines: [...vector.lines, ...closing.lines], area: closing.area };
}

/** First use computes the raw vector; later uses explicitly read its established symbol. */
export function coordinateCrossLines(result: CoordinateCrossResult, symbol: string): string[] {
  const { operation, use, raw } = result;
  const [a, b] = operation.operands;
  const reference = `${use.orientation === -1 ? '-' : ''}${operation.symbol}`;
  if (!use.establishes) return [`${symbol}=${reference}=${vecToTex(raw)}`];
  return [
    `${operation.symbol}=${vectorTex(a[0], a[1])}\\times${vectorTex(b[0], b[1])}`,
    `${operation.symbol}=${crossDeterminantTex(vSub(a[1].position, a[0].position), vSub(b[1].position, b[0].position))}=${vecToTex(raw)}`,
    ...(symbol === operation.symbol ? [] : [`${symbol}=${operation.symbol}`]),
  ];
}

/**
 * The first half of `polygonAreaLines`: the cross product of each triangle's two sides and,
 * for a polygon of more than three corners, their sum, which is the vector `u⃗` whose length
 * is twice the area. A caller that gives the length its own step stops here.
 */
export function polygonAreaVectorLines(
  names: readonly string[],
  polygon: readonly V3[],
): {
  lines: string[];
  sum: V3;
} {
  const sum = polygonAreaVector(polygon);
  const side = (corner: number) => vSub(polygon[corner], polygon[0]);
  const arrow = (corner: number) => `\\overrightarrow{${names[0]}${names[corner]}}`;
  const lines: string[] = [];
  if (polygon.length === 3) {
    lines.push(`\\vec{u} = ${arrow(1)} \\times ${arrow(2)}`, `\\vec{u} = ${crossDeterminantTex(side(1), side(2))}`);
  } else {
    const parts: string[] = [];
    for (let corner = 1; corner + 1 < polygon.length; corner += 1) {
      const piece = `\\vec{u_{${corner}}}`;
      parts.push(piece);
      lines.push(`${piece} = ${arrow(corner)} \\times ${arrow(corner + 1)}`);
      lines.push(`${piece} = ${vecToTex(vCross(side(corner), side(corner + 1)))}`);
    }
    lines.push(...sumLines('\\vec{u}', parts, null));
  }
  return { lines, sum };
}

/** One checked structural identity replaces repeated triangle products while retaining the full contour. */
export function structuralPolygonAreaVectorLines(
  labels: readonly PolygonLabel[],
  polygon: readonly V3[],
  vector: string,
  operations?: CoordinateOperations,
  step = 'section-area-structure',
): { lines: string[]; note: string; sum: V3; cues: Cue[]; defines?: string } | null {
  const structure = polygonStructure(polygon);
  if (!structure) return null;
  const corners = operations && polygon.map((position, i) => operations.point(position, labels[i].display));
  const checked = corners && operations?.areaStructure(corners, step);
  const product = checked?.product;
  const names = labels.map((label) => label.tex);
  const arrow = (a: number, b: number) => `\\overrightarrow{${names[a]}${names[b]}}`;
  const cross = product?.use.establishes ? product.operation.symbol : `${vector}_{*}`;
  const lines: string[] = [];
  let note: string;
  let defines: string | undefined;
  const cues: Cue[] = [];
  if (structure.kind === 'parallelogram') {
    lines.push(`${arrow(0, 1)}=${arrow(3, 2)}=${vecToTex(structure.first)}`, `${arrow(0, 3)}=${arrow(1, 2)}=${vecToTex(structure.second)}`);
    if (product && !product.use.establishes) lines.push(`${cross}=${arrow(0, 1)}\\times${arrow(0, 3)}`);
    lines.push(
      ...(product ? coordinateCrossLines(product, cross) : [`${cross}=${arrow(0, 1)}\\times${arrow(0, 3)}=${vecToTex(structure.cross)}`]),
    );
    lines.push(`${vector}=2${cross}=${vecToTex(structure.sum)}`);
    note = tr(
      'Противоположные стороны попарно равны как векторы: многоугольник — параллелограмм. Диагональ — сумма соседних сторон, поэтому линейность позволяет использовать уже найденное произведение любого треугольника контура. Его удвоение даёт векторную площадь.',
    );
  } else {
    const centerName = product?.operation.operands[0][0].name;
    defines = centerName && checked?.introducesCenter ? displayName(centerName) : undefined;
    cues.push(
      { kind: 'point', at: structure.center, ...(centerName ? { label: displayName(centerName) } : {}), color: 'b' },
      ...polygon.map((point): Cue => ({ kind: 'segment', from: structure.center, to: point, color: 'aux' })),
      { kind: 'polygon', points: [structure.center, polygon[0], polygon[1]], filled: true, color: 'a' },
    );
    const c = centerName ? `\\mathbf r_{${escapeName(centerName)}}` : '\\mathbf c';
    // Indexed formulas cover the whole retained cycle without widening a formula to dozens of letters.
    lines.push(
      `${c}=\\dfrac1{${polygon.length}}\\sum_{i=1}^{${polygon.length}}\\mathbf r_i=${vecToTex(structure.center)}`,
      `\\|\\mathbf r_i-${c}\\|^2=${radToTex(structure.radiusSquared)}`,
      `\\|\\mathbf r_{i+1}-\\mathbf r_i\\|^2=${radToTex(structure.sideSquared)},\\quad 1\\le i\\le ${polygon.length}`,
      `${cross}=(\\mathbf r_1-${c})\\times(\\mathbf r_2-${c})`,
      ...(product && !product.use.establishes
        ? coordinateCrossLines(product, cross)
        : [`${cross}=${crossDeterminantTex(structure.first, structure.second)}=${vecToTex(structure.cross)}`]),
      `${vector}=${polygon.length}${cross}=${vecToTex(structure.sum)}`,
    );
    note = tr(
      'Радиус-векторы rᵢ следуют полному обходу многоугольника, rₙ₊₁ = r₁. Центр — их среднее. Равные радиусы и стороны дают равные центральные треугольники; их векторные площади сонаправлены, поэтому достаточно одного произведения и множителя n.',
    );
  }
  return { lines, note, sum: structure.sum, cues, ...(defines ? { defines } : {}) };
}

/** Triangulation, accumulation, and conversion to area are distinct mathematical actions. */
export function polygonAreaSteps(
  labels: readonly PolygonLabel[],
  polygon: readonly V3[],
  namedTriangle?: (triangle: readonly V3[]) => string | null,
  operations?: CoordinateOperations,
  projection?: { normal: V3; occupiedNames: readonly string[] },
): SolutionStep[] {
  const cue = { kind: 'polygon' as const, points: [...polygon], color: 'result' as const, filled: true };
  const sum = polygonAreaVector(polygon);
  const steps: SolutionStep[] = [];
  const structural = structuralPolygonAreaVectorLines(labels, polygon, '\\vec{u}', operations);
  if (structural) {
    steps.push({
      id: 'section-area-structure',
      title: tr('Векторная площадь многоугольника'),
      lines: structural.lines,
      note: structural.note,
      ...(structural.defines ? { defines: structural.defines } : {}),
      cues: [cue, ...structural.cues],
    });
    steps.push({
      id: 'section-area',
      title: tr('Площадь сечения'),
      lines: areaFromVectorLines('u', 'S', sum).lines,
      note: tr('Вектор u имеет длину, равную удвоенной площади. Вычисляем его длину и делим на два.'),
      cues: [cue],
    });
    return steps;
  }
  if (projection && polygon.length >= 5) {
    const measured = sectionProjectionAreaSteps(labels, polygon, projection.normal, 'section-area-projection', projection);
    if (measured) return measured;
  }
  for (let corner = 1; corner + 1 < polygon.length; corner += 1) {
    const u = vSub(polygon[corner], polygon[0]);
    const v = vSub(polygon[corner + 1], polygon[0]);
    const piece = polygon.length === 3 ? '\\vec{u}' : `\\vec{u_{${corner}}}`;
    const triangle = [polygon[0], polygon[corner], polygon[corner + 1]];
    const name = namedTriangle?.(triangle) ?? `${labels[0].display}${labels[corner].display}${labels[corner + 1].display}`;
    const stepId = `section-area-triangle-${corner}`;
    const points = triangle.map((position, index) => operations?.point(position, labels[[0, corner, corner + 1][index]].display));
    const product = operations?.cross([points[0]!, points[1]!], [points[0]!, points[2]!], stepId);
    steps.push({
      id: stepId,
      title: tr('Векторное произведение для треугольника {{0}}', [name]),
      lines: product
        ? coordinateCrossLines(product, piece)
        : [
            `${piece}=\\overrightarrow{${labels[0].tex}${labels[corner].tex}}\\times\\overrightarrow{${labels[0].tex}${labels[corner + 1].tex}}`,
            equalityChainTex([piece, crossDeterminantTex(u, v), vecToTex(vCross(u, v))]),
          ],
      note:
        product && !product.use.establishes
          ? tr(
              'Используем уже найденное векторное произведение с учётом порядка сомножителей; его длина равна удвоенной площади треугольника.',
            )
          : tr(
              'Два вектора сторон задают треугольник. Их векторное произведение перпендикулярно плоскости и по длине равно удвоенной площади этого треугольника.',
            ),
      cues: [{ kind: 'polygon', points: triangle, color: 'a', filled: true }],
    });
  }
  if (polygon.length > 3)
    steps.push({
      id: 'section-area-sum',
      title: tr('Сумма векторных произведений'),
      lines: [
        ...sumLines(
          '\\vec{u}',
          Array.from({ length: polygon.length - 2 }, (_, index) => `\\vec{u_{${index + 1}}}`),
          null,
        ),
        `\\vec{u}=${vecToTex(sum)}`,
      ],
      note: tr(
        'Треугольники заполняют выпуклое сечение без наложений. Порядок обхода границы задаёт им одинаковую ориентацию, поэтому векторные произведения сонаправлены. Длина суммы равна удвоенной площади сечения.',
      ),
      cues: [cue],
    });
  steps.push({
    id: 'section-area',
    title: tr('Площадь сечения'),
    lines: areaFromVectorLines('u', 'S', sum).lines,
    note: tr('Вектор u имеет длину, равную удвоенной площади. Вычисляем его длину и делим на два.'),
    cues: [cue],
  });
  return steps;
}

export function sectionAreaNote(firstCornerDisplay: string, corners: number): string {
  return corners === 3
    ? tr('Векторное произведение двух сторон треугольника по длине равно площади параллелограмма, построенного на них, то есть ') +
        tr('удвоенной площади треугольника. Половина этой длины и есть ответ.')
    : tr(
        'Выпуклое сечение разбиваем на треугольники с общей вершиной {{0}}. Порядок обхода границы задаёт им одинаковую ориентацию, поэтому векторные произведения сонаправлены. Длина каждого равна удвоенной площади треугольника, а длина суммы — удвоенной площади сечения.',
        [firstCornerDisplay],
      );
}

/**
 * A point's name in the two forms it is read in.
 *
 * The same vertex is written twice over because it is read in two places: the line of a
 * step is typeset by KaTeX and needs `P_{1}`, while the label on the drawing is plain DOM
 * text and needs `P₁`. Both come from one name, so the two cannot part ways.
 */
export interface PolygonLabel {
  /** Inside a formula. */
  tex: string;
  /** On the drawing. */
  display: string;
}

/** One stored name, in both of the forms a step reads it in. */
export function nameLabel(name: string): PolygonLabel {
  return { tex: escapeName(name), display: displayName(name) };
}

/**
 * The vertices of a section, named once for every argument that draws it.
 *
 * A teacher switches the method to compare two explanations of one task on one drawing,
 * so the two may not disagree about which corner is `P₁`. The rule is therefore a single
 * function both of them call: a corner that is already a point of the scene keeps the
 * name the teacher gave it, and the rest are numbered `P₁, P₂, …` along the traversal of
 * the polygon — the order a textbook writes the section in, and the order that keeps `P`
 * from standing next to `P₁` as two unrelated points.
 *
 * Numbering runs over the unnamed corners rather than over places in the traversal:
 * otherwise a corner that coincides with `M` would take an index with it, and the section
 * would be labelled «P₁, M, P₃, P₄», where the gap reads as a lost vertex. An index a
 * point of the scene already carries is skipped, so a figure with its own `P₂` does not
 * end up with two of them.
 */
export function labelPolygon(
  polygon: readonly V3[],
  nameAt: (position: V3) => string | null,
  reserved: ReadonlySet<string> = new Set(),
): PolygonLabel[] {
  let index = 0;
  return polygon.map((position) => {
    const named = nameAt(position);
    if (named !== null) return nameLabel(named);
    do {
      index += 1;
    } while (reserved.has(`P${index}`));
    return nameLabel(`P${index}`);
  });
}

/**
 * The vertices of a section, named by the rule both arguments share.
 *
 * The rule itself is `labelPolygon`, because the geometric argument builds the same vertices
 * out of the figure and has to call them the same thing: a teacher who switches the method to
 * compare two explanations of one task is looking at one drawing.
 */
export function sectionLabels(polygon: readonly V3[], known: readonly Pt[] | undefined): PolygonLabel[] {
  return labelPolygon(polygon, nameAmong(known), new Set((known ?? []).map((point) => plainName(point.name))));
}

/** Resolve a position against a list of points, for `labelPolygon`'s first question. */
export function nameAmong(points: readonly Pt[] | undefined): (position: V3) => string | null {
  return (position) => points?.find((point) => vEq(point.position, position))?.name ?? null;
}

/**
 * The printed answer of a ratio of two quantities: `PQ:CM = 2:1` when the value is rational —
 * the way a school answer writes a ratio, in lowest terms — and the fraction with its exact
 * or approximate value otherwise. The names are TeX already.
 */
export function ratioAnswerTex(firstTex: string, secondTex: string, value: ExactOrApprox): string {
  const q = value.exact === null ? null : radAsRat(value.exact);
  if (q !== null && q.n > 0n) return `${firstTex}:${secondTex} = ${q.n}:${q.d}`;
  return `\\dfrac{${firstTex}}{${secondTex}} = ${valueAnswerTex(value)}`;
}

/** The letters a point built by a solution is named with, in order of preference. */
export const MEETING_POINT_NAMES = ['K', 'L', 'M', 'N', 'P', 'Q', 'T', 'X'];

/**
 * The name for a point the solution itself builds: the first of `preferred` that no known
 * point already carries, then `X1, X2, …`. Names are compared by their plain form, so a
 * point shown as `K₁` occupies `K1`.
 */
export function freshPointName(known: readonly Pick<Pt, 'name'>[], preferred: readonly string[]): string {
  const taken = new Set(known.map((point) => plainName(point.name)));
  const free = preferred.find((name) => !taken.has(name));
  if (free !== undefined) return free;
  let index = 1;
  while (taken.has(`X${index}`)) index += 1;
  return `X${index}`;
}

/** An affine expression in a parameter, with zero terms and unit factors omitted. */
export function linearInT(a: Rad, b: Rad, parameter = 't'): string {
  if (radIsZero(b)) return radToTex(a);
  const negative = radSign(b) < 0;
  const size = negative ? radNeg(b) : b;
  const term = `${radIsOne(size) ? '' : valueInContextTex(size, 'factor')}${parameter}`;
  if (radIsZero(a)) return negative ? `-${term}` : term;
  return `${radToTex(a)}${negative ? '-' : '+'}${term}`;
}
