/**
 * Точные числа вида Σ cᵢ·√rᵢ (cᵢ — рациональные, rᵢ — целые, свободные от квадратов).
 *
 * Именно в этом множестве живут все величины координатно-векторного метода:
 * координаты вершин правильной шестиугольной призмы содержат √3, длины —
 * корни из рациональных чисел, косинусы углов — дроби с корнями.
 * Множество замкнуто относительно сложения и умножения, поэтому скалярные,
 * векторные и смешанные произведения считаются абсолютно точно.
 *
 * Ключевой факт, на котором держится сравнение с нулём: корни из различных
 * свободных от квадратов чисел линейно независимы над ℚ. Значит,
 * приведённая (нормализованная) сумма равна нулю тогда и только тогда,
 * когда в ней не осталось ни одного слагаемого.
 */

import {
  RAT_ONE,
  RAT_ZERO,
  type Rat,
  bigAbs,
  bigISqrt,
  rat,
  ratAdd,
  ratCmp,
  ratDiv,
  ratIsZero,
  ratMul,
  ratNeg,
  ratSign,
  ratToNumber,
  simplifySqrtInt,
} from './rational';

export interface RadTerm {
  /** Подкоренное число: целое, положительное, свободное от квадратов. r = 1 — рациональное слагаемое. */
  readonly r: bigint;
  /** Коэффициент, никогда не нуль в нормализованном виде. */
  readonly c: Rat;
}

export interface Rad {
  readonly terms: readonly RadTerm[];
}

export const RAD_ZERO: Rad = { terms: [] };

function normalize(terms: RadTerm[]): Rad {
  const byRadical = new Map<string, { r: bigint; c: Rat }>();
  for (const t of terms) {
    if (ratIsZero(t.c)) continue;
    const key = t.r.toString();
    const found = byRadical.get(key);
    if (found) found.c = ratAdd(found.c, t.c);
    else byRadical.set(key, { r: t.r, c: t.c });
  }
  const out: RadTerm[] = [];
  for (const t of byRadical.values()) {
    if (!ratIsZero(t.c)) out.push({ r: t.r, c: t.c });
  }
  out.sort((a, b) => (a.r < b.r ? -1 : a.r > b.r ? 1 : 0));
  return { terms: out };
}

export function radFromRat(q: Rat): Rad {
  return ratIsZero(q) ? RAD_ZERO : { terms: [{ r: 1n, c: q }] };
}

export function radFromInt(n: bigint | number): Rad {
  return radFromRat(rat(n));
}

export const RAD_ONE: Rad = radFromInt(1);

/** Точный √q для рационального q ≥ 0: √(n/d) = √(n·d)/d. */
export function radSqrtRat(q: Rat): Rad {
  if (ratSign(q) < 0) throw new Error('Квадратный корень из отрицательного числа');
  if (ratIsZero(q)) return RAD_ZERO;
  const { out, in: inner } = simplifySqrtInt(q.n * q.d);
  return normalize([{ r: inner, c: rat(out, q.d) }]);
}

export function radIsZero(a: Rad): boolean {
  return a.terms.length === 0;
}

/** Рациональное значение, если сумма не содержит иррациональных слагаемых. */
export function radAsRat(a: Rad): Rat | null {
  if (a.terms.length === 0) return RAT_ZERO;
  if (a.terms.length === 1 && a.terms[0].r === 1n) return a.terms[0].c;
  return null;
}

export function radIsRational(a: Rad): boolean {
  return radAsRat(a) !== null;
}

export function radAdd(a: Rad, b: Rad): Rad {
  return normalize([...a.terms, ...b.terms]);
}

export function radSum(...xs: Rad[]): Rad {
  return normalize(xs.flatMap((x) => [...x.terms]));
}

export function radNeg(a: Rad): Rad {
  return { terms: a.terms.map((t) => ({ r: t.r, c: ratNeg(t.c) })) };
}

export function radSub(a: Rad, b: Rad): Rad {
  return radAdd(a, radNeg(b));
}

export function radMul(a: Rad, b: Rad): Rad {
  const terms: RadTerm[] = [];
  for (const x of a.terms) {
    for (const y of b.terms) {
      if (x.r === 1n) {
        terms.push({ r: y.r, c: ratMul(x.c, y.c) });
      } else if (y.r === 1n) {
        terms.push({ r: x.r, c: ratMul(x.c, y.c) });
      } else if (x.r === y.r) {
        terms.push({ r: 1n, c: ratMul(ratMul(x.c, y.c), rat(x.r)) });
      } else {
        const { out, in: inner } = simplifySqrtInt(x.r * y.r);
        terms.push({ r: inner, c: ratMul(ratMul(x.c, y.c), rat(out)) });
      }
    }
  }
  return normalize(terms);
}

export function radMulRat(a: Rad, q: Rat): Rad {
  if (ratIsZero(q)) return RAD_ZERO;
  return normalize(a.terms.map((t) => ({ r: t.r, c: ratMul(t.c, q) })));
}

export function radPow(a: Rad, k: number): Rad {
  if (!Number.isInteger(k) || k < 0) throw new Error('Поддерживается только целая неотрицательная степень');
  let result = RAD_ONE;
  for (let i = 0; i < k; i += 1) result = radMul(result, a);
  return result;
}

export function radSquare(a: Rad): Rad {
  return radMul(a, a);
}

/**
 * Точное деление. Возвращает null, если результат не выражается точно в этом
 * множестве (делитель из трёх и более радикалов) — вызывающая сторона тогда
 * переходит на приближённое значение.
 *
 * Один радикал:  a / (c√r) = a·√r / (c·r).
 * Два радикала:  домножаем на сопряжённое, знаменатель становится рациональным.
 */
export function radDiv(a: Rad, b: Rad): Rad | null {
  if (radIsZero(b)) throw new Error('Деление на нуль');
  if (radIsZero(a)) return RAD_ZERO;

  if (b.terms.length === 1) {
    const t = b.terms[0];
    if (t.r === 1n) return radMulRat(a, ratDiv(RAT_ONE, t.c));
    const factor: Rad = { terms: [{ r: t.r, c: ratDiv(RAT_ONE, ratMul(t.c, rat(t.r))) }] };
    return radMul(a, factor);
  }

  if (b.terms.length === 2) {
    const [t1, t2] = b.terms;
    const conjugate: Rad = { terms: [t1, { r: t2.r, c: ratNeg(t2.c) }] };
    const denominator = radMul(b, conjugate);
    const denRat = radAsRat(denominator);
    if (denRat === null || ratIsZero(denRat)) return null;
    return radMulRat(radMul(a, conjugate), ratDiv(RAT_ONE, denRat));
  }

  return null;
}

/** Приближённое значение с плавающей точкой (для 3D-сцены и для «≈» в ответе). */
export function radToNumber(a: Rad): number {
  let sum = 0;
  for (const t of a.terms) sum += ratToNumber(t.c) * Math.sqrt(Number(t.r));
  return sum;
}

/**
 * Точный знак числа. Считаем сумму в целых числах с масштабом 10^p; если модуль
 * заметно больше накопленной погрешности — знак определён. Иначе повышаем точность.
 * Ноль распознаётся структурно (пустая нормализованная сумма), поэтому цикл
 * всегда завершается.
 */
export function radSign(a: Rad): -1 | 0 | 1 {
  if (radIsZero(a)) return 0;
  if (a.terms.length === 1) return ratSign(a.terms[0].c);
  for (const precision of [40n, 120n, 400n, 1200n]) {
    const scale = 10n ** precision;
    let sum = 0n;
    for (const t of a.terms) {
      const rootScaled = t.r === 1n ? scale : bigISqrt(t.r * scale * scale);
      sum += (t.c.n * rootScaled) / t.c.d;
    }
    const tolerance = BigInt(a.terms.length + 2);
    if (bigAbs(sum) > tolerance) return sum > 0n ? 1 : -1;
  }
  throw new Error('Не удалось определить знак точного числа');
}

export function radCmp(a: Rad, b: Rad): -1 | 0 | 1 {
  return radSign(radSub(a, b));
}

export function radEq(a: Rad, b: Rad): boolean {
  return radIsZero(radSub(a, b));
}

export function radAbs(a: Rad): Rad {
  return radSign(a) < 0 ? radNeg(a) : a;
}

export function radIsNegative(a: Rad): boolean {
  return radSign(a) < 0;
}

/**
 * Точный квадратный корень.
 *
 * Работает для рационального подкоренного выражения, а также распутывает
 * вложенные корни вида √(p + q√r) = √x₁ ± √x₂ (это случай правильных призм
 * и пирамид, где длина ребра выходит именно такой). Если точно не получается —
 * возвращает null.
 */
export function radSqrt(a: Rad): Rad | null {
  if (radIsZero(a)) return RAD_ZERO;
  if (radSign(a) < 0) return null;

  const asRat = radAsRat(a);
  if (asRat !== null) return radSqrtRat(asRat);

  if (a.terms.length === 1) {
    // √(c√r) — корень четвёртой степени, вне нашего множества.
    return null;
  }

  if (a.terms.length === 2 && a.terms[0].r === 1n) {
    const p = a.terms[0].c;
    const q = a.terms[1].c;
    const r = a.terms[1].r;
    // (√x₁ + σ√x₂)² = p + q√r  ⇔  x₁ + x₂ = p, 4x₁x₂ = q²r, σ = sign(q)
    const disc = ratAdd(ratMul(p, p), ratNeg(ratMul(ratMul(q, q), rat(r))));
    if (ratSign(disc) < 0) return null;
    const discRoot = radSqrtRat(disc);
    const discRootRat = radAsRat(discRoot);
    if (discRootRat === null) return null;
    const half = rat(1n, 2n);
    const x1 = ratMul(ratAdd(p, discRootRat), half);
    const x2 = ratMul(ratAdd(p, ratNeg(discRootRat)), half);
    if (ratSign(x1) < 0 || ratSign(x2) < 0) return null;
    const root1 = radSqrtRat(x1);
    const root2 = radSqrtRat(x2);
    const candidate = ratSign(q) < 0 ? radSub(root1, root2) : radAdd(root1, root2);
    return radEq(radMul(candidate, candidate), a) ? candidate : null;
  }

  return null;
}

/** Наибольшее подкоренное число в записи — используется при выборе формы ответа. */
export function radMaxRadicand(a: Rad): bigint {
  return a.terms.reduce((max, t) => (t.r > max ? t.r : max), 1n);
}

export function radIsOne(a: Rad): boolean {
  const q = radAsRat(a);
  return q !== null && ratCmp(q, RAT_ONE) === 0;
}
