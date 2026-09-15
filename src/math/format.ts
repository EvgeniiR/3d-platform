/**
 * Вывод точных чисел в том виде, в каком их пишут в решении:
 * дробь с общим знаменателем, корень в числителе, ответ вида arccos(√2/3) ≈ 61°53′.
 */

import { type Rad, RAD_ZERO, radAdd, radDiv, radEq, radFromInt, radIsOne, radIsZero, radMul, radMulRat, radNeg, radSign, radSqrt, radToNumber } from './rad';
import { bigAbs, bigGcd, bigLcm, type Rat, rat, ratIsZero, ratToNumber } from './rational';
import { cosDeg, sinDeg } from './parse';
import type { V3 } from './vec3';

/** Десятичное приближение по-русски: запятая, без хвостовых нулей. */
export function formatNumber(x: number, digits = 4): string {
  if (!Number.isFinite(x)) return '—';
  let s = x.toFixed(digits);
  if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
  if (s === '-0') s = '0';
  return s.replace('.', ',').replace('-', '−');
}

/** Приведение суммы радикалов к единому знаменателю. */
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

/** Точное число в LaTeX: 3/2·√5 выводится как дробь с корнем в числителе. */
export function radToTex(x: Rad): string {
  if (radIsZero(x)) return '0';
  const common = toCommonForm(x);
  const { sign, numerators } = signBeforeFraction(common.denominator, common.numerators);
  const body = positiveTermFirst(numerators).map((t, i) => termToTex(t.n, t.r, i === 0)).join('');
  return common.denominator === 1n ? body : `${sign}\\dfrac{${body}}{${common.denominator}}`;
}

/** Точное число обычным текстом — для таблиц и подписей в сцене. */
export function radToPlain(x: Rad): string {
  if (radIsZero(x)) return '0';
  const { denominator, numerators } = toCommonForm(x);
  const body = positiveTermFirst(numerators).map((t, i) => termToPlain(t.n, t.r, i === 0)).join('');
  if (denominator === 1n) return body;
  return numerators.length > 1 ? `(${body})/${denominator}` : `${body}/${denominator}`;
}

/**
 * Читается ли точная запись числа на подписи чертежа.
 *
 * Щелчок по поверхности круглого тела записывает доли десятичным числом, и точное
 * значение координаты от них выходит дробью вроде −180200000/63057343. Дробь честная —
 * это ровно то место, куда попал луч, — но у подписи другая работа: её читают с задней
 * парты, а не проверяют по ней вычисления. Порог считается по числу цифр, а не по
 * «красоте»: до четырёх знаков в числителе, знаменателе и под корнем запись ещё читается.
 */
const LABEL_DIGITS = 9999n;

export function radIsReadable(x: Rad): boolean {
  return x.terms.every((term) => (
    bigAbs(term.c.n) <= LABEL_DIGITS && term.c.d <= LABEL_DIGITS && term.r <= LABEL_DIGITS
  ));
}

/** Число для подписи: точная запись, пока она читается, иначе десятичная. */
export function radToLabel(x: Rad, digits = 4): string {
  return radIsReadable(x) ? radToPlain(x) : `≈ ${formatNumber(radToNumber(x), digits)}`;
}

/** Тройка координат для подписи — по тому же правилу. */
export function vecToLabel(v: V3): string {
  return `(${radToLabel(v.x)}; ${radToLabel(v.y)}; ${radToLabel(v.z)})`;
}

export function radIsSimpleRational(x: Rad): boolean {
  return x.terms.length === 0 || (x.terms.length === 1 && x.terms[0].r === 1n);
}

/** Нужно ли дописывать «≈ …» к точной записи. */
export function needsApprox(x: Rad): boolean {
  if (radIsZero(x)) return false;
  if (radIsSimpleRational(x)) return x.terms[0].c.d !== 1n;
  return true;
}

export function radWithApprox(x: Rad, digits = 4): string {
  return needsApprox(x) ? `${radToTex(x)} \\approx ${formatNumber(radToNumber(x), digits)}` : radToTex(x);
}

export function vecToTex(v: V3): string {
  return `\\left(${radToTex(v.x)};\\ ${radToTex(v.y)};\\ ${radToTex(v.z)}\\right)`;
}

export function vecToPlain(v: V3): string {
  return `(${radToPlain(v.x)}; ${radToPlain(v.y)}; ${radToPlain(v.z)})`;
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

/** A1 → A_{1}, чтобы индексы выглядели как в учебнике. */
export function escapeName(name: string): string {
  const ascii = plainName(name);
  const m = NAME_INDEX.exec(ascii);
  return m ? `${m[1]}_{${m[2]}}` : ascii;
}

export function vectorNameTex(from: string, to: string): string {
  return `\\overrightarrow{${escapeName(from)}${escapeName(to)}}`;
}

export function segmentNameTex(from: string, to: string): string {
  return `${escapeName(from)}${escapeName(to)}`;
}

/** Значение квадратного корня: точное, если извлекается, иначе символьное √(…). */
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
  let depth = 0, sum = false;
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
    grouped = symbolic.sum === true || symbolic.form === 'sum' || symbolic.form === 'signed' || !symbolic.form
      || (context === 'power-base' && symbolic.form === 'product');
  }
  return grouped ? `\\left(${tex}\\right)` : tex;
}

export interface RootValue extends DisplayValue {
  /** Подкоренное выражение — нужно, когда точный корень не извлекается. */
  underRoot: Rad;
}

export function rootValue(underRoot: Rad): RootValue {
  const exact = radSqrt(underRoot);
  if (exact) return { exact, tex: radToTex(exact), plain: radToPlain(exact), approx: radToNumber(exact), underRoot, sum: exact.terms.length > 1 && toCommonForm(exact).denominator === 1n };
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
  return { exact: null, tex: tex.join('+'), plain: plain.join('+'), approx, sum: terms.length > 1,
    form: terms.length > 1 ? 'sum' : (terms[0]?.coefficient.n ?? 0n) < 0n ? 'signed' : terms[0]?.coefficient.d === 1n && terms[0]?.coefficient.n !== 1n ? 'product' : 'atom' };
}

/** Градусы и минуты: 61,8788° → 61°53′. */
export function degMin(deg: number): string {
  const { degrees, minutes } = degreesAndMinutes(deg);
  return minutes === 0 ? `${degrees}°` : `${degrees}°${minutes.toString().padStart(2, '0')}′`;
}

/**
 * То же в LaTeX. Знак минут пишется командой, а не символом: KaTeX подставлял под «′»
 * запасной шрифт, и в ответе вместо «70°32′» появлялось «70°32ı».
 */
export function degMinTex(deg: number): string {
  const { degrees, minutes } = degreesAndMinutes(deg);
  return minutes === 0
    ? `${degrees}^\\circ`
    : `${degrees}^\\circ${minutes.toString().padStart(2, '0')}^{\\prime}`;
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
  /** Точное значение в градусах, если угол «табличный». */
  exactDegrees: Rat | null;
  /** Готовая строка ответа в LaTeX. */
  tex: string;
  /** Числовое значение угла в градусах. */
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

/** Ответ-угол: точные градусы, если угол табличный, иначе arccos(…) ≈ …°…′. */
export function angleAnswer(fn: AngleFunction, value: Rad): AngleAnswer {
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

/** Ответ-длина: точная запись плюс приближение, если ответ иррационален. */
export function lengthAnswer(value: DisplayValue): string {
  if (value.exact && !needsApprox(value.exact)) return value.tex;
  return `${value.tex} \\approx ${formatNumber(value.approx)}`;
}

/**
 * Ответ, в котором есть π: площадь круга, объём и поверхность круглого тела.
 *
 * π не принадлежит множеству Σcᵢ√rᵢ и никогда не будет: это не корень. Но и приближать
 * его нельзя — в ключе ЕГЭ написано «16π см³», а «≈50,2655» на этом месте было бы тем
 * самым приближением вместо математики. Поэтому π живёт не в числе, а в его записи:
 * множитель остаётся точным, а π стоит рядом с ним отдельным сомножителем.
 *
 * Это не второй независимый параметр и D-004 не затрагивает: π — константа, известная
 * заранее, а не неизвестная, по которой ветвится ответ.
 */
export interface PiValue {
  /** Множитель при π. Сам может быть корнем: у боковой поверхности конуса это r·l. */
  factor: DisplayValue;
  /** Есть ли π вообще — тогда та же запись годится и для ответа без него. */
  pi: boolean;
}

/**
 * Точное число в оболочке `RootValue` — когда корня нет вовсе.
 *
 * Нужно там, где величина уже точна и извлекать из неё ничего не надо: площадь круга
 * равна π·R², и множителем при π стоит сам R², а не его корень.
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
  // Единица при π не пишется: «π», а не «1π».
  const factor = value.factor.exact && radIsOne(value.factor.exact)
    ? ''
    : value.factor.sum
      ? `\\left(${value.factor.tex}\\right)`
      : value.factor.tex;
  return `${factor}\\pi`;
}

/** То же обычным текстом: подписям панели KaTeX не положен. */
export function piValuePlain(value: PiValue): string {
  if (!value.pi) return value.factor.plain;
  if (value.factor.exact && radIsOne(value.factor.exact)) return 'π';
  if (value.factor.sum) return `(${value.factor.plain})π`;
  // Дробный множитель: «20/3π» читается как 20/(3π), а это другое число.
  const fraction = /^(.+)\/(\d+)$/.exec(value.factor.plain);
  return fraction ? `${fraction[1]}π/${fraction[2]}` : `${value.factor.plain}π`;
}

export function piValueApprox(value: PiValue): number {
  return value.pi ? value.factor.approx * Math.PI : value.factor.approx;
}

/**
 * Ответ с π всегда получает и приближение: точная запись «16π» отвечает на вопрос,
 * а десятичная — на тот, который задают следом.
 */
export function piAnswer(value: PiValue): string {
  if (!value.pi) return lengthAnswer(value.factor);
  return `${piValueTex(value)} \\approx ${formatNumber(piValueApprox(value))}`;
}

/**
 * Сокращение набора рациональных величин до наименьших целых —
 * так уравнение плоскости записывают в ответе: 2x − y + 2z − 4 = 0.
 * Возвращает null, если среди величин есть иррациональные.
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
 * Нормаль/направляющий вектор в наименьших целых числах.
 * Если сократить нельзя (есть корни), возвращает исходный вектор.
 */
export function simplifyDirection(v: V3): { vector: V3; changed: boolean } {
  const ints = toSmallestIntegers([v.x, v.y, v.z]);
  if (!ints) return { vector: v, changed: false };
  const simplified: V3 = { x: radFromInt(ints[0]), y: radFromInt(ints[1]), z: radFromInt(ints[2]) };
  const changed = !(
    radEq(simplified.x, v.x) && radEq(simplified.y, v.y) && radEq(simplified.z, v.z)
  );
  return { vector: simplified, changed };
}

export function radAbsTex(x: Rad): string {
  return radToTex(radSign(x) < 0 ? radNeg(x) : x);
}

/** Уравнение плоскости Ax + By + Cz + D = 0 в аккуратной записи. */
export type CoordinateSymbols = readonly [string, string, string];

export function planeEquationTex(a: bigint, b: bigint, c: bigint, d: bigint, variables: CoordinateSymbols = ['x', 'y', 'z']): string {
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
  return `${parts.join('') || '0'} = 0`;
}
