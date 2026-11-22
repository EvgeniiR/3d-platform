/**
 * Output of exact numbers in the form in which they are written in a solution:
 * a fraction with a common denominator, the root in the numerator, an answer such as arccos(√2/3) ≈ 61°53′.
 */

import {
  type Rad,
  RAD_ONE,
  RAD_ZERO,
  radAdd,
  radDiv,
  radEq,
  radFromInt,
  radIsOne,
  radIsZero,
  radMul,
  radMulRat,
  radNeg,
  radSign,
  radSqrt,
  radSub,
  radToNumber,
} from './rad';
import { bigAbs, bigGcd, bigLcm, type Rat, rat, ratIsZero, ratToNumber } from './rational';
import { cosDeg, sinDeg } from './parse';
import type { V3 } from './vec3';
import { coordinateList, decimalLabel } from '../i18n/numbers';

/** A localized decimal approximation without trailing zeros. */
export function formatNumber(x: number, digits = 4): string {
  if (!Number.isFinite(x)) return '—';
  let s = x.toFixed(digits);
  if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
  if (s === '-0') s = '0';
  return decimalLabel(s).replace('-', '−');
}

/** Bringing a sum of radicals to a single denominator. */
function toCommonForm(x: Rad): { denominator: bigint; numerators: { n: bigint; r: bigint }[] } {
  let denominator = 1n;
  for (const t of x.terms) denominator = bigLcm(denominator, t.c.d);
  const numerators = x.terms.map((t) => ({ n: t.c.n * (denominator / t.c.d), r: t.r }));
  return { denominator, numerators };
}

function termToTex(n: bigint, r: bigint, isFirst: boolean): string {
  const sign = n < 0n ? '-' : isFirst ? '' : '+';
  const abs = bigAbs(n);
  const body = r === 1n ? abs.toString() : abs === 1n ? `\\sqrt{${r}}` : `${abs}\\sqrt{${r}}`;
  return `${sign}${body}`;
}

function termToPlain(n: bigint, r: bigint, isFirst: boolean): string {
  const sign = n < 0n ? '−' : isFirst ? '' : '+';
  const abs = bigAbs(n);
  const body = r === 1n ? abs.toString() : abs === 1n ? `√${r}` : `${abs}√${r}`;
  return `${sign}${body}`;
}

/**
 * Where the minus of a negative fraction is written.
 *
 * A school answer puts it in front of the bar — «−⅓» is one number, minus a third, while
 * `\dfrac{-1}{3}` reads as the division of −1 by 3 and is not how the value is written
 * on the board. The sign may leave the numerator only when every summand carries it:
 * −1 + √3 is not −(1 + √3), so a numerator of mixed signs keeps them where they are.
 *
 * Returns the numerator terms as they are to be printed, plus the sign that precedes the
 * whole fraction. With no bar there is nothing to move the minus in front of: `-3-\sqrt{3}`
 * already reads as the number it is.
 */
function signBeforeFraction(
  denominator: bigint,
  numerators: readonly { n: bigint; r: bigint }[],
): { sign: string; numerators: { n: bigint; r: bigint }[] } {
  if (denominator === 1n || !numerators.every((t) => t.n < 0n)) return { sign: '', numerators: [...numerators] };
  return { sign: '-', numerators: numerators.map((t) => ({ n: -t.n, r: t.r })) };
}

/**
 * Which summand of a sum is written first.
 *
 * Terms are held in canonical order, by radicand, so the rational part of `6√170 − 72`
 * leads and the number prints as `−72 + 6√170`: a positive quantity that opens with a
 * minus, which a class reads as a mistake before it reads the value — and under a square
 * root, as a wrong one. A person writes the positive summands first, so a value whose
 * leading term is negative while some other term is positive is printed that way: the
 * positives in canonical order, then the negatives. A value that really is negative, and
 * one that already opens positive, are left exactly as they are.
 */
function positiveTermFirst(numerators: readonly { n: bigint; r: bigint }[]): { n: bigint; r: bigint }[] {
  if (numerators.length === 0 || numerators[0].n >= 0n || !numerators.some((term) => term.n > 0n)) {
    return [...numerators];
  }
  return [...numerators.filter((term) => term.n > 0n), ...numerators.filter((term) => term.n < 0n)];
}

/** An exact number in LaTeX: 3/2·√5 is output as a fraction with the root in the numerator. */
export function radToTex(x: Rad): string {
  if (radIsZero(x)) return '0';
  const common = toCommonForm(x);
  const { sign, numerators } = signBeforeFraction(common.denominator, common.numerators);
  const body = positiveTermFirst(numerators)
    .map((t, i) => termToTex(t.n, t.r, i === 0))
    .join('');
  return common.denominator === 1n ? body : `${sign}\\dfrac{${body}}{${common.denominator}}`;
}

/** An exact number as plain text — for tables and labels in the scene. */
export function radToPlain(x: Rad): string {
  if (radIsZero(x)) return '0';
  const { denominator, numerators } = toCommonForm(x);
  const body = positiveTermFirst(numerators)
    .map((t, i) => termToPlain(t.n, t.r, i === 0))
    .join('');
  if (denominator === 1n) return body;
  return numerators.length > 1 ? `(${body})/${denominator}` : `${body}/${denominator}`;
}

/**
 * Four digits in a numerator, a denominator or under a root: the size at which an exact value is still read at a glance.
 * Two rules are built on it, because the two readers ask different questions.
 */
const READABLE_DIGITS = 9999n;

/**
 * Whether the exact form of a number is readable in the text of a solution: every part within four digits.
 *
 * A click on the surface of a round solid records the fractions as a decimal number, and the exact
 * value of the coordinate then comes out as a fraction such as −180200000/63057343. The fraction
 * is honest — it is exactly the place the ray hit — but a label has a different job: it is read
 * from the back desk, not used to check computations. The threshold counts digits, not «beauty».
 * The solver reads this rule (a length is named in a step only while it is readable), so it does not move with the
 * size of the figure; a label on the drawing reads `radIsLabelReadable`.
 */
export function radIsReadable(x: Rad): boolean {
  return x.terms.every((term) => bigAbs(term.c.n) <= READABLE_DIGITS && term.c.d <= READABLE_DIGITS && term.r <= READABLE_DIGITS);
}

/**
 * Whether the exact form of a number is readable on a label of the drawing, which shows the figure's own size.
 *
 * The denominator and the root stay within four digits, and so does a numerator measured against its denominator:
 * a typed 123.456 stays exact. A whole coefficient is readable at any size (an edge of 25000 mm is exact, not an
 * approximation), because a figure drawn in millimetres has such coordinates.
 */
export function radIsLabelReadable(x: Rad): boolean {
  return x.terms.every(
    (term) =>
      term.c.d <= READABLE_DIGITS && term.r <= READABLE_DIGITS && (term.c.d === 1n || bigAbs(term.c.n) <= READABLE_DIGITS * term.c.d),
  );
}

/** A number for a label: the exact form while it is readable, otherwise a decimal. */
export function radToLabel(x: Rad, digits = 4): string {
  return radIsLabelReadable(x) ? radToPlain(x) : `≈ ${formatNumber(radToNumber(x), digits)}`;
}

/** A triple of coordinates for a label — by the same rule. */
export function vecToLabel(v: V3): string {
  return coordinateList([radToLabel(v.x), radToLabel(v.y), radToLabel(v.z)]);
}

export function radIsSimpleRational(x: Rad): boolean {
  return x.terms.length === 0 || (x.terms.length === 1 && x.terms[0].r === 1n);
}

/** Whether «≈ …» must be appended to the exact form. */
export function needsApprox(x: Rad): boolean {
  if (radIsZero(x)) return false;
  if (radIsSimpleRational(x)) return x.terms[0].c.d !== 1n;
  return true;
}

export function vecToTex(v: V3): string {
  return `\\left(${radToTex(v.x)};\\ ${radToTex(v.y)};\\ ${radToTex(v.z)}\\right)`;
}

/**
 * How a name is written, in the three notations the product needs.
 *
 * The stored name is ASCII: `A1`, `P10`. It is an identifier — it goes into the document,
 * into a share link, into the vertex field of the figure editor, and into every parse,
 * comparison and search. What a person reads is a different string: a teacher writes A₁ on
 * the board, and every surface that shows a name to a person has to show it that way.
 *
 * The three forms live here together so they cannot drift apart:
 *
 * - `displayName` — plain text and DOM, the form a person reads: `A1` → `A₁`;
 * - `escapeName` — inside a KaTeX formula, where a Unicode subscript is not an index but a
 *   letter of its own and would typeset at full height: `A1` → `A_{1}`;
 * - `plainName` — back to ASCII, so that search and comparison work over text already
 *   written in either form.
 *
 * Only a run of digits closing a name made of letters is an index. A bare `1` is not the
 * index of anything, and `2a` is not a name — such strings are returned untouched instead
 * of being silently rewritten.
 */
const SUBSCRIPT_DIGITS = '₀₁₂₃₄₅₆₇₈₉';
const NAME_INDEX = /^(\p{L}+)([0-9]+)$/u;

export function displayName(name: string): string {
  const m = NAME_INDEX.exec(name);
  if (!m) return name;
  return `${m[1]}${[...m[2]].map((digit) => SUBSCRIPT_DIGITS[Number(digit)]).join('')}`;
}

/**
 * A phrase built out of model words, put at the head of a sentence: «вписанная окружность…»
 * → «Вписанная окружность…».
 *
 * The locale matters: the Russian alphabet is what these phrases are written in, and the
 * store, the object menu and the vocabulary of lines all had a two-line copy of this before
 * they had one place to ask.
 */
export function capitalize(text: string): string {
  return text.replace(/^./, (letter) => letter.toLocaleUpperCase('ru'));
}

/**
 * Subscripts back to ASCII digits — over a whole string, not only over a bare name:
 * the catalogue searches through ready sentences («Грань AA₁B₁B»), and a teacher types
 * the query as «A1».
 */
export function plainName(text: string): string {
  return text.replace(/[₀-₉]/g, (digit) => String(SUBSCRIPT_DIGITS.indexOf(digit)));
}

/** A1 → A_{1}, so that indices look as in a textbook. */
export function escapeName(name: string): string {
  const ascii = plainName(name);
  const m = NAME_INDEX.exec(ascii);
  return m ? `${m[1]}_{${m[2]}}` : ascii;
}

/** The value of a square root: exact if it can be extracted, otherwise the symbolic √(…). */
export interface DisplayValue {
  exact: Rad | null;
  tex: string;
  plain: string;
  approx: number;
  /** Multiplication needs parentheses because the value is a top-level sum. */
  sum?: boolean;
  /** Outermost operation of a symbolic value that has no finite Rad expansion. */
  form?: 'atom' | 'product' | 'sum' | 'signed';
}

type ValueContext = 'factor' | 'power-base' | 'subtrahend';

/** Group an already generated scalar expression without interpreting its algebra. */
function expressionNeedsGrouping(text: string, context: ValueContext): boolean {
  let depth = 0,
    sum = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if ('{(['.includes(char)) depth++;
    else if ('})]'.includes(char)) depth--;
    else if (depth === 0 && i > 0 && '+-−'.includes(char)) sum = true;
  }
  return sum || text.startsWith('-') || text.startsWith('−') || (context === 'power-base' && !/^\d+$/.test(text));
}

/** Plain measurement labels obey the same outer-expression grouping as TeX. */
export function valueInContextPlain(value: string, context: ValueContext): string {
  const text = value.trim();
  return expressionNeedsGrouping(text, context) || text.includes('/') ? `(${text})` : text;
}

/** Mathematical grouping is context dependent: (3√3)² but 3√3 · 2. */
export function valueInContextTex(
  value: string | Rad | Pick<DisplayValue, 'exact' | 'tex' | 'sum' | 'form'>,
  context: ValueContext,
): string {
  if (typeof value === 'string') {
    const tex = value.trim();
    // This branch receives a complete generated scalar expression (e.g. an answer
    // coefficient). Braces and parentheses already bind their contents. Only an
    // outer sum or unary minus needs grouping as a factor or subtrahend; unknown
    // power bases are grouped conservatively, without interpreting any algebra.
    const group = expressionNeedsGrouping(tex, context);
    return group ? `\\left(${tex}\\right)` : tex;
  }
  const exact = 'terms' in value ? value : value.exact;
  const tex = 'terms' in value ? radToTex(value) : value.tex;
  let grouped: boolean;
  if (exact) {
    const term = exact.terms[0];
    const fraction = exact.terms.some((entry) => entry.c.d !== 1n);
    const sum = exact.terms.length > 1 && !fraction;
    const coefficientProduct = exact.terms.length === 1 && term.r !== 1n && bigAbs(term.c.n) !== 1n;
    grouped = radSign(exact) < 0 || sum || (context === 'power-base' && (fraction || coefficientProduct));
  } else {
    const symbolic = value as Pick<DisplayValue, 'tex' | 'sum' | 'form'>;
    // Unknown symbolic structure is grouped conservatively. Known producers declare it.
    grouped =
      symbolic.sum === true ||
      symbolic.form === 'sum' ||
      symbolic.form === 'signed' ||
      !symbolic.form ||
      (context === 'power-base' && symbolic.form === 'product');
  }
  return grouped ? `\\left(${tex}\\right)` : tex;
}

export interface RootValue extends DisplayValue {
  /** The radicand — needed when the root cannot be extracted exactly. */
  underRoot: Rad;
}

export function rootValue(underRoot: Rad): RootValue {
  const exact = radSqrt(underRoot);
  if (exact)
    return {
      exact,
      tex: radToTex(exact),
      plain: radToPlain(exact),
      approx: radToNumber(exact),
      underRoot,
      sum: exact.terms.length > 1 && toCommonForm(exact).denominator === 1n,
    };
  return {
    exact: null,
    tex: `\\sqrt{${radToTex(underRoot)}}`,
    plain: `√(${radToPlain(underRoot)})`,
    approx: Math.sqrt(Math.max(0, radToNumber(underRoot))),
    underRoot,
    form: 'atom',
  };
}

/** A positive rational multiple of an exact square root. */
export interface RootSumTerm {
  coefficient: Rat;
  radicand: Rad;
}

/**
 * Preserve a sum of radicals even when it cannot be flattened into `Rad` itself.
 * Total surface areas need exactly this shape: for example, a cone contributes
 * `r^2 + r*l`, and `l` may be an exact nested square root.
 */
export function rootSumValue(terms: readonly RootSumTerm[]): DisplayValue {
  let exact = RAD_ZERO;
  let allExact = true;
  let approx = 0;
  const tex: string[] = [];
  const plain: string[] = [];

  for (const term of terms) {
    const root = rootValue(term.radicand);
    const coefficient = term.coefficient;
    approx += ratToNumber(coefficient) * root.approx;
    if (root.exact) {
      const value = radMulRat(root.exact, coefficient);
      exact = radAdd(exact, value);
      tex.push(radToTex(value));
      plain.push(radToPlain(value));
      continue;
    }

    allExact = false;
    // A negative multiple keeps its minus in front of the bar, the rule `radToTex` follows
    // for a value it can flatten; and the one of «−√5» is not written either.
    const sign = coefficient.n < 0n ? '-' : '';
    const magnitude = bigAbs(coefficient.n);
    const numerator = magnitude === 1n ? '' : magnitude.toString();
    if (coefficient.d === 1n) {
      tex.push(`${sign}${numerator}${root.tex}`);
      plain.push(`${sign}${numerator}${root.plain}`);
    } else {
      tex.push(`${sign}\\dfrac{${numerator}${root.tex}}{${coefficient.d}}`);
      plain.push(`${sign}${numerator}${root.plain}/${coefficient.d}`);
    }
  }

  if (allExact) {
    return {
      exact,
      tex: radToTex(exact),
      plain: radToPlain(exact),
      approx: radToNumber(exact),
      sum: exact.terms.length > 1 && toCommonForm(exact).denominator === 1n,
    };
  }
  return {
    exact: null,
    tex: tex.join('+'),
    plain: plain.join('+'),
    approx,
    sum: terms.length > 1,
    form:
      terms.length > 1
        ? 'sum'
        : (terms[0]?.coefficient.n ?? 0n) < 0n
          ? 'signed'
          : terms[0]?.coefficient.d === 1n && terms[0]?.coefficient.n !== 1n
            ? 'product'
            : 'atom',
  };
}

/**
 * The same in LaTeX. The minutes sign is written with a command, not a symbol: KaTeX used a
 * fallback font for «′», and the answer showed «70°32ı» instead of «70°32′».
 */
export function degMinTex(deg: number): string {
  const { degrees, minutes } = degreesAndMinutes(deg);
  return minutes === 0 ? `${degrees}^\\circ` : `${degrees}^\\circ${minutes.toString().padStart(2, '0')}^{\\prime}`;
}

function degreesAndMinutes(deg: number): { degrees: number; minutes: number } {
  let degrees = Math.floor(deg);
  let minutes = Math.round((deg - degrees) * 60);
  if (minutes === 60) {
    degrees += 1;
    minutes = 0;
  }
  return { degrees, minutes };
}

export type AngleFunction = 'arccos' | 'arcsin' | 'arctg';

export interface AngleAnswer {
  /** The exact value in degrees if the angle is a «table» one. */
  exactDegrees: Rat | null;
  /** The ready answer string in LaTeX. */
  tex: string;
  /** The numeric value of the angle in degrees. */
  degrees: number;
}

function recognizeDegrees(fn: AngleFunction, value: Rad): Rat | null {
  const limit = fn === 'arccos' ? 12 : 6;
  for (let k = 0; k <= limit; k += 1) {
    const deg = rat(BigInt(15 * k));
    let candidate: Rad | null;
    if (fn === 'arccos') candidate = cosDeg(deg);
    else if (fn === 'arcsin') candidate = sinDeg(deg);
    else {
      const c = cosDeg(deg);
      if (radIsZero(c)) continue;
      candidate = radDiv(sinDeg(deg), c);
    }
    if (candidate && radEq(candidate, value)) return deg;
  }
  return null;
}

/** An angle written as one inverse trigonometric function of an exact value. */
export interface AngleForm {
  fn: AngleFunction;
  value: Rad;
}

/** Ties between equally short forms go to arctg, then arccos, then arcsin. */
const FUNCTION_RANK: Record<AngleFunction, number> = { arctg: 0, arccos: 1, arcsin: 2 };

/** How long a value is to write: its irrational summands first, then every decimal digit of every integer in its notation. */
function writtenLength(value: Rad): { radicals: number; digits: number } {
  return {
    radicals: value.terms.filter((term) => term.r !== 1n).length,
    digits: (radToTex(value).match(/[0-9]/g) ?? []).length,
  };
}

/**
 * The order in which the forms of one angle are preferred (negative when `first` is the simpler): fewer radical summands
 * (a rational value beats any irrational one), then fewer decimal digits over all the integers written, then arctg, arccos,
 * arcsin. It reads only the written exact value, so it is the same for every method.
 */
export function compareAngleForms(first: AngleForm, second: AngleForm): number {
  const a = writtenLength(first.value),
    b = writtenLength(second.value);
  return a.radicals - b.radicals || a.digits - b.digits || FUNCTION_RANK[first.fn] - FUNCTION_RANK[second.fn];
}

/**
 * The function an acute non-table angle is written with: of arcsin, arccos and arctg the one whose exact value is the
 * shortest to write (`compareAngleForms`). A teacher writes arctg 2, not arcsin(2√5/5), and arccos(1/3), not arctg(2√2).
 * The form is a property of the exact value, never of the method that found it, so every method of one task prints the same
 * answer (the task-book test compares them with `expected`). An obtuse or non-positive value keeps its function.
 */
export function preferredAngle(fn: AngleFunction, value: Rad): AngleForm {
  const unchanged = { fn, value };
  if (radSign(value) <= 0 || (fn !== 'arctg' && radSign(radSub(value, radFromInt(1))) >= 0)) return unchanged;
  if (recognizeDegrees(fn, value) !== null) return unchanged;
  const one = radFromInt(1);
  const square = radMul(value, value);
  let sineSquared: Rad, cosineSquared: Rad;
  if (fn === 'arctg') {
    const denominator = radAdd(one, square);
    cosineSquared = radDiv(one, denominator)!;
    sineSquared = radDiv(square, denominator)!;
  } else {
    sineSquared = fn === 'arcsin' ? square : radSub(one, square);
    cosineSquared = radSub(one, sineSquared);
  }
  const tangentSquared = radDiv(sineSquared, cosineSquared);
  const roots: Record<AngleFunction, Rad | null> = {
    arcsin: fn === 'arcsin' ? value : radSqrt(sineSquared),
    arccos: fn === 'arccos' ? value : radSqrt(cosineSquared),
    arctg: fn === 'arctg' ? value : tangentSquared && radSqrt(tangentSquared),
  };
  let best = unchanged;
  for (const candidate of Object.keys(roots) as AngleFunction[]) {
    const root = roots[candidate];
    if (root && compareAngleForms({ fn: candidate, value: root }, best) < 0) best = { fn: candidate, value: root };
  }
  return best;
}

/** An angle answer: exact degrees if the angle is a table one, otherwise arccos(…) ≈ …°…′ (arctg where `preferredAngle` says so). */
export function angleAnswer(requestedFn: AngleFunction, requestedValue: Rad): AngleAnswer {
  const { fn, value } = preferredAngle(requestedFn, requestedValue);
  const exactDegrees = recognizeDegrees(fn, value);
  const v = radToNumber(value);
  const clamp = (t: number) => Math.min(1, Math.max(-1, t));
  const radians = fn === 'arccos' ? Math.acos(clamp(v)) : fn === 'arcsin' ? Math.asin(clamp(v)) : Math.atan(v);
  const degrees = (radians * 180) / Math.PI;

  if (exactDegrees) {
    const exact = ratToNumber(exactDegrees);
    return { exactDegrees, tex: `${exact}^\\circ`, degrees: exact };
  }
  return {
    exactDegrees: null,
    tex: `\\operatorname{${fn}}\\left(${radToTex(value)}\\right) \\approx ${degMinTex(degrees)}`,
    degrees,
  };
}

/** A length answer: the exact form plus an approximation if the answer is irrational. */
export function lengthAnswer(value: DisplayValue): string {
  if (value.exact && !needsApprox(value.exact)) return value.tex;
  return `${value.tex} \\approx ${formatNumber(value.approx)}`;
}

/**
 * An answer containing π: the area of a circle, the volume and surface of a round solid.
 *
 * π does not belong to the set Σcᵢ√rᵢ and never will: it is not a root. But it must not be
 * approximated either — the answer key of the EGE says «16π см³», and «≈50,2655» in its place would be
 * exactly the approximation instead of mathematics. So π lives not in the number but in its notation:
 * the factor stays exact, and π stands next to it as a separate multiplier.
 *
 * This is not a second independent parameter and does not affect D-004: π is a constant known
 * in advance, not an unknown the answer branches on.
 */
export interface PiValue {
  /** The factor of π. It can itself be a root: for the lateral surface of a cone it is r·l. */
  factor: DisplayValue;
  /** Whether there is a π at all — then the same notation also fits an answer without it. */
  pi: boolean;
}

/**
 * An exact number wrapped in `RootValue` — when there is no root at all.
 *
 * Needed where the quantity is already exact and nothing has to be extracted from it: the area of a circle
 * equals π·R², and the factor of π is R² itself, not its root.
 */
export function exactValue(value: Rad): RootValue {
  return {
    exact: value,
    tex: radToTex(value),
    plain: radToPlain(value),
    approx: radToNumber(value),
    underRoot: radMul(value, value),
    sum: value.terms.length > 1 && toCommonForm(value).denominator === 1n,
  };
}

export function piValue(factor: DisplayValue, pi = true): PiValue {
  return { factor, pi };
}

export function piValueTex(value: PiValue): string {
  if (!value.pi) return value.factor.tex;
  // A unit before π is not written: «π», not «1π».
  const factor =
    value.factor.exact && radIsOne(value.factor.exact) ? '' : value.factor.sum ? `\\left(${value.factor.tex}\\right)` : value.factor.tex;
  return `${factor}\\pi`;
}

/** The same as plain text: KaTeX is not allowed in panel labels. */
export function piValuePlain(value: PiValue): string {
  if (!value.pi) return value.factor.plain;
  if (value.factor.exact && radIsOne(value.factor.exact)) return 'π';
  if (value.factor.sum) return `(${value.factor.plain})π`;
  // A fractional factor: «20/3π» reads as 20/(3π), and that is a different number.
  const fraction = /^(.+)\/(\d+)$/.exec(value.factor.plain);
  if (!fraction) return `${value.factor.plain}π`;
  const [, numerator, denominator] = fraction;
  return `${numerator === '1' ? '' : numerator}π/${denominator}`;
}

export function piValueApprox(value: PiValue): number {
  return value.pi ? value.factor.approx * Math.PI : value.factor.approx;
}

/**
 * An answer with π always gets an approximation too: the exact form «16π» answers the question,
 * and the decimal one answers the question that is asked next.
 */
export function piAnswer(value: PiValue): string {
  if (!value.pi) return lengthAnswer(value.factor);
  return `${piValueTex(value)} \\approx ${formatNumber(piValueApprox(value))}`;
}

/**
 * Reduction of a set of rational quantities to the smallest integers —
 * this is how a plane equation is written in an answer: 2x − y + 2z − 4 = 0.
 * Returns null if some of the quantities are irrational.
 */
export function toSmallestIntegers(values: readonly Rad[]): bigint[] | null {
  const rats: Rat[] = [];
  for (const v of values) {
    if (v.terms.length === 0) {
      rats.push(rat(0n));
      continue;
    }
    if (v.terms.length > 1 || v.terms[0].r !== 1n) return null;
    rats.push(v.terms[0].c);
  }
  if (rats.every((q) => ratIsZero(q))) return null;
  let denominatorLcm = 1n;
  for (const q of rats) denominatorLcm = bigLcm(denominatorLcm, q.d);
  const ints = rats.map((q) => q.n * (denominatorLcm / q.d));
  let g = 0n;
  for (const n of ints) g = g === 0n ? bigAbs(n) : bigGcd(g, bigAbs(n));
  if (g === 0n) return null;
  const reduced = ints.map((n) => n / g);
  const firstNonZero = reduced.find((n) => n !== 0n) ?? 1n;
  const sign = firstNonZero < 0n ? -1n : 1n;
  return reduced.map((n) => n * sign);
}

/**
 * The same quantities divided by their common positive rational factor, with the first non-zero
 * one made positive. This is what remains of "the smallest integers" when roots stand in the
 * way: `(24√3; 24; 18√3)` becomes `(4√3; 4; 3√3)`. `null` when there is nothing to divide by.
 */
export function reduceByRationalFactor(values: readonly Rad[]): Rad[] | null {
  const coefficients = values.flatMap((value) => value.terms.map((term) => term.c));
  if (coefficients.length === 0) return null;
  let denominatorLcm = 1n;
  for (const q of coefficients) denominatorLcm = bigLcm(denominatorLcm, q.d);
  let g = 0n;
  for (const q of coefficients) g = g === 0n ? bigAbs(q.n * (denominatorLcm / q.d)) : bigGcd(g, bigAbs(q.n * (denominatorLcm / q.d)));
  if (g === 0n) return null;
  const first = values.find((value) => !radIsZero(value))!;
  const factor = rat(radSign(first) < 0 ? -denominatorLcm : denominatorLcm, g);
  return values.map((value) => radMulRat(value, factor));
}

/**
 * A normal/direction vector in the smallest integers.
 * If it has roots, it is divided by the common rational factor of its coordinates instead.
 */
export function simplifyDirection(v: V3): { vector: V3; changed: boolean } {
  const ints = toSmallestIntegers([v.x, v.y, v.z]);
  // A vector along one axis, `(0; 0; 18√3)`, is the axis direction: the root is no part of a direction.
  const axis = [v.x, v.y, v.z].filter((c) => !radIsZero(c));
  const alongAxis = ints === null && axis.length === 1 ? [v.x, v.y, v.z].map((c) => (radIsZero(c) ? RAD_ZERO : RAD_ONE)) : null;
  const reduced = ints ? ints.map(radFromInt) : (alongAxis ?? reduceByRationalFactor([v.x, v.y, v.z]));
  if (!reduced) return { vector: v, changed: false };
  const simplified: V3 = { x: reduced[0], y: reduced[1], z: reduced[2] };
  const changed = !(radEq(simplified.x, v.x) && radEq(simplified.y, v.y) && radEq(simplified.z, v.z));
  return { vector: simplified, changed };
}

/**
 * A normal cut by the common positive factor of its coordinates: the smallest integers, or, where roots stand in the
 * way, the common rational factor. Unlike `simplifyDirection` it keeps the orientation, so a boundary traversed
 * against the normal stays traversed against it.
 */
export function reducedNormal(v: V3): V3 {
  const parts = [v.x, v.y, v.z];
  const ints = toSmallestIntegers(parts);
  const reduced = ints ? ints.map(radFromInt) : reduceByRationalFactor(parts);
  if (!reduced) return v;
  const flip = radSign(parts.find((c) => !radIsZero(c))!) < 0;
  const [x, y, z] = flip ? reduced.map(radNeg) : reduced;
  return { x, y, z };
}

/** The three coordinate variables an equation is written in. */
export type CoordinateSymbols = readonly [string, string, string];

/** The left side of a plane equation, `ax + by + cz + d`, in a tidy form: a coefficient of 1 is not written. */
export function linearFormTex(a: bigint, b: bigint, c: bigint, d: bigint, variables: CoordinateSymbols = ['x', 'y', 'z']): string {
  const parts: string[] = [];
  const push = (coefficient: bigint, variable: string) => {
    if (coefficient === 0n) return;
    const sign = coefficient < 0n ? '-' : parts.length === 0 ? '' : '+';
    const abs = bigAbs(coefficient);
    const shown = abs === 1n && variable !== '' ? '' : abs.toString();
    parts.push(`${sign}${shown}${variable}`);
  };
  push(a, variables[0]);
  push(b, variables[1]);
  push(c, variables[2]);
  push(d, '');
  return parts.join('') || '0';
}

/** A plane equation `ax + by + cz + d = 0`. */
export function planeEquationTex(a: bigint, b: bigint, c: bigint, d: bigint, variables: CoordinateSymbols = ['x', 'y', 'z']): string {
  return `${linearFormTex(a, b, c, d, variables)} = 0`;
}
