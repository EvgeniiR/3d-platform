import { tr } from '../i18n/messages';
/**
 * Exact numbers of the form Σ cᵢ·√rᵢ (cᵢ rational, rᵢ integers free of square factors).
 *
 * All quantities of the coordinate-vector method live in exactly this set:
 * the vertex coordinates of a regular hexagonal prism contain √3, lengths are
 * roots of rational numbers, cosines of angles are fractions with roots.
 * The set is closed under addition and multiplication, so dot, cross and scalar
 * triple products are computed with absolute precision.
 *
 * The key fact behind the comparison with zero: roots of distinct square-free
 * numbers are linearly independent over ℚ. Hence a reduced (normalised) sum is
 * zero if and only if no term is left in it.
 */

import {
  RAT_ONE,
  RAT_ZERO,
  type Rat,
  bigAbs,
  bigGcd,
  bigISqrt,
  rat,
  ratAdd,
  ratCmp,
  ratDiv,
  ratIsZero,
  ratMul,
  ratNeg,
  ratSign,
  ratSub,
  ratToNumber,
  simplifySqrtInt,
} from './rational';

interface RadTerm {
  /** The radicand: an integer, positive, free of square factors. r = 1 is the rational term. */
  readonly r: bigint;
  /** The coefficient, never zero in normalised form. */
  readonly c: Rat;
}

export interface Rad {
  readonly terms: readonly RadTerm[];
}

export const RAD_ZERO: Rad = { terms: [] };

/**
 * The canonical form of an arbitrary list of terms: sorted by radicand, equal radicands
 * merged, zero coefficients dropped. The result does not depend on the order of the input,
 * because rational addition is exact.
 *
 * This is the hottest function of the solver (every vector operation ends here), so it
 * sorts and merges neighbours instead of keying a `Map` by `bigint.toString()`. It sorts
 * the array it is given in place, so callers pass a fresh one.
 */
function normalize(terms: RadTerm[]): Rad {
  if (terms.length === 0) return RAD_ZERO;
  if (terms.length === 1) return ratIsZero(terms[0].c) ? RAD_ZERO : { terms };
  // The lists are a handful of terms long, where insertion sort beats `Array.sort`.
  for (let i = 1; i < terms.length; i += 1) {
    const t = terms[i];
    let j = i - 1;
    while (j >= 0 && terms[j].r > t.r) {
      terms[j + 1] = terms[j];
      j -= 1;
    }
    terms[j + 1] = t;
  }
  const out: RadTerm[] = [];
  let i = 0;
  while (i < terms.length) {
    const r = terms[i].r;
    let c = terms[i].c;
    i += 1;
    while (i < terms.length && terms[i].r === r) {
      c = ratAdd(c, terms[i].c);
      i += 1;
    }
    if (!ratIsZero(c)) out.push({ r, c });
  }
  return out.length === 0 ? RAD_ZERO : { terms: out };
}

/** `a + b`, or `a - b` with `negateB`, for two canonical sums: a merge of two sorted lists. */
function mergeTerms(a: Rad, b: Rad, negateB: boolean): Rad {
  const x = a.terms;
  const y = b.terms;
  if (y.length === 0) return a;
  if (x.length === 0) return negateB ? radNeg(b) : b;
  if (x.length === 1 && y.length === 1 && x[0].r === y[0].r) {
    // Two multiples of the same radical (two rationals, mostly): one coefficient to add.
    const c = negateB ? ratSub(x[0].c, y[0].c) : ratAdd(x[0].c, y[0].c);
    return ratIsZero(c) ? RAD_ZERO : { terms: [{ r: x[0].r, c }] };
  }
  const out: RadTerm[] = [];
  let i = 0;
  let j = 0;
  while (i < x.length && j < y.length) {
    const tx = x[i];
    const ty = y[j];
    if (tx.r < ty.r) {
      out.push(tx);
      i += 1;
    } else if (tx.r > ty.r) {
      out.push(negateB ? { r: ty.r, c: ratNeg(ty.c) } : ty);
      j += 1;
    } else {
      const c = negateB ? ratSub(tx.c, ty.c) : ratAdd(tx.c, ty.c);
      if (!ratIsZero(c)) out.push({ r: tx.r, c });
      i += 1;
      j += 1;
    }
  }
  for (; i < x.length; i += 1) out.push(x[i]);
  for (; j < y.length; j += 1) out.push(negateB ? { r: y[j].r, c: ratNeg(y[j].c) } : y[j]);
  return out.length === 0 ? RAD_ZERO : { terms: out };
}

export function radFromRat(q: Rat): Rad {
  return ratIsZero(q) ? RAD_ZERO : { terms: [{ r: 1n, c: q }] };
}

export function radFromInt(n: bigint | number): Rad {
  return radFromRat(rat(n));
}

export const RAD_ONE: Rad = radFromInt(1);

/** The exact √q for a rational q ≥ 0: √(n/d) = √(n·d)/d. */
export function radSqrtRat(q: Rat): Rad {
  if (ratSign(q) < 0) throw new Error(tr('Квадратный корень из отрицательного числа'));
  if (ratIsZero(q)) return RAD_ZERO;
  const { out, in: inner } = simplifySqrtInt(q.n * q.d);
  return normalize([{ r: inner, c: rat(out, q.d) }]);
}

export function radIsZero(a: Rad): boolean {
  return a.terms.length === 0;
}

/** The rational value if the sum has no irrational terms. */
export function radAsRat(a: Rad): Rat | null {
  if (a.terms.length === 0) return RAT_ZERO;
  if (a.terms.length === 1 && a.terms[0].r === 1n) return a.terms[0].c;
  return null;
}

export function radAdd(a: Rad, b: Rad): Rad {
  return mergeTerms(a, b, false);
}

export function radSum(...xs: Rad[]): Rad {
  let total = RAD_ZERO;
  for (const x of xs) total = mergeTerms(total, x, false);
  return total;
}

export function radNeg(a: Rad): Rad {
  return { terms: a.terms.map((t) => ({ r: t.r, c: ratNeg(t.c) })) };
}

export function radSub(a: Rad, b: Rad): Rad {
  return mergeTerms(a, b, true);
}

export function radMul(a: Rad, b: Rad): Rad {
  if (a.terms.length === 0 || b.terms.length === 0) return RAD_ZERO;
  if (a.terms.length === 1 && b.terms.length === 1 && a.terms[0].r === 1n) {
    return { terms: [{ r: b.terms[0].r, c: ratMul(a.terms[0].c, b.terms[0].c) }] };
  }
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
  // Radicands keep their order and a nonzero factor keeps every coefficient nonzero.
  return { terms: a.terms.map((t) => ({ r: t.r, c: ratMul(t.c, q) })) };
}

export function radPow(a: Rad, k: number): Rad {
  if (!Number.isInteger(k) || k < 0) throw new Error(tr('Поддерживается только целая неотрицательная степень'));
  let result = RAD_ONE;
  for (let i = 0; i < k; i += 1) result = radMul(result, a);
  return result;
}

export function radSquare(a: Rad): Rad {
  return radMul(a, a);
}

/**
 * Exact division.
 *
 * The set is a field — every sum of radicals with squarefree radicands lives in some
 * ℚ(√q₁,…,√q_k), and a field is closed under division — so a quotient is expressible
 * whenever the divisor is not zero. What varies is the price of writing it down.
 *
 * One radical:  a / (c√r) = a·√r / (c·r).
 * Two radicals: multiply by the conjugate; the denominator turns rational.
 * More:         multiply by every conjugate at once. The product over all 2^k sign
 *               patterns of the generators is the field norm, and a norm is rational
 *               by construction, so the same trick scales — it only costs 2^k terms.
 *
 * `null` therefore means "wider than the platform is willing to compute", not "outside
 * the numbers": beyond `MAX_GENERATORS` independent radicals the answer would be a sum
 * of dozens of terms nobody reads, and no school figure produces one.
 */
export function radDiv(a: Rad, b: Rad): Rad | null {
  if (radIsZero(b)) throw new Error(tr('Деление на нуль'));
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

  const signs = radicalSigns(b);
  if (signs === null) return null;

  // Every conjugate but the identity one; their product times b is the norm.
  let cofactor = RAD_ONE;
  for (let pattern = 1; pattern < 1 << signs.generators; pattern += 1) {
    cofactor = radMul(cofactor, conjugate(b, signs, pattern));
  }
  const norm = radAsRat(radMul(b, cofactor));
  if (norm === null || ratIsZero(norm)) return null;
  return radMulRat(radMul(a, cofactor), ratDiv(RAT_ONE, norm));
}

/**
 * Above this many independent radicals a quotient stops being an answer and becomes a
 * page: k generators mean 2^k conjugates and up to 2^k terms in the result.
 */
const MAX_GENERATORS = 4;

/**
 * How each radical of the sum reacts to a sign flip of the generators.
 *
 * `√r ↦ ±√r` cannot be chosen radical by radical: √6 = √2·√3 must flip exactly when one
 * of the two does. So the radicands are first written multiplicatively — modulo squares
 * they form a vector space over F₂ — and a few of them are picked as generators; the
 * rest follow as products. `expansion[r]` is that product, as a bitmask of generators,
 * and the sign of √r under a pattern is the parity of their overlap.
 */
interface RadicalSigns {
  generators: number;
  expansion: Map<bigint, number>;
}

function conjugate(a: Rad, signs: RadicalSigns, pattern: number): Rad {
  return {
    terms: a.terms.map((t) => {
      const overlap = (signs.expansion.get(t.r) ?? 0) & pattern;
      return popcountIsOdd(overlap) ? { r: t.r, c: ratNeg(t.c) } : t;
    }),
  };
}

function popcountIsOdd(mask: number): boolean {
  let bits = 0;
  for (let value = mask; value !== 0; value >>= 1) bits ^= value & 1;
  return bits === 1;
}

function radicalSigns(a: Rad): RadicalSigns | null {
  const radicands = a.terms.map((t) => t.r).filter((r) => r !== 1n);
  const base = coprimeBase(radicands);
  if (base === null) return null;

  // Reduced row echelon form over F₂. Every row is a combination of chosen generators
  // (`comb`) whose radicands multiply to `vec` — that is the invariant kept below.
  const rows: { vec: number; pivot: number; comb: number }[] = [];
  const expansion = new Map<bigint, number>();
  let generators = 0;

  for (const r of radicands) {
    if (expansion.has(r)) continue;
    let vec = 0;
    for (const [index, factor] of base.entries()) {
      if (r % factor === 0n) vec |= 1 << index;
    }
    let comb = 0;
    for (const row of rows) {
      if ((vec & (1 << row.pivot)) !== 0) {
        vec ^= row.vec;
        comb ^= row.comb;
      }
    }
    if (vec === 0) {
      expansion.set(r, comb);
      continue;
    }
    if (generators === MAX_GENERATORS) return null;
    const index = generators;
    generators += 1;
    expansion.set(r, 1 << index);
    const pivot = lowestBit(vec);
    const added = { vec, pivot, comb: comb ^ (1 << index) };
    for (const row of rows) {
      if ((row.vec & (1 << pivot)) !== 0) {
        row.vec ^= added.vec;
        row.comb ^= added.comb;
      }
    }
    rows.push(added);
  }

  return { generators, expansion };
}

function lowestBit(mask: number): number {
  let bit = 0;
  for (let value = mask; (value & 1) === 0; value >>= 1) bit += 1;
  return bit;
}

/**
 * Pairwise coprime factors that every radicand is a product of.
 *
 * Full prime factorisation is not needed and would be the expensive part: what the
 * sign patterns require is only that different radicands are told apart, and that any
 * shared part is shared as one piece. Squarefree inputs make the split clean — a common
 * divisor never repeats, so each piece stays squarefree and coprime to its neighbours.
 */
function coprimeBase(values: readonly bigint[]): bigint[] | null {
  let base: bigint[] = [];
  for (const value of values) {
    let rest = value;
    const next: bigint[] = [];
    for (const factor of base) {
      const common = bigGcd(factor, rest);
      if (common === 1n) {
        next.push(factor);
        continue;
      }
      if (common !== factor) next.push(factor / common);
      next.push(common);
      rest /= common;
    }
    if (rest > 1n) next.push(rest);
    base = next;
    if (base.length > 30) return null;
  }
  return base;
}

/** The floating-point approximation (for the 3D scene and for the «≈» in an answer). */
export function radToNumber(a: Rad): number {
  let sum = 0;
  for (const t of a.terms) sum += ratToNumber(t.c) * Math.sqrt(Number(t.r));
  return sum;
}

/**
 * Certify the sign using integer fixed-point sums. Each square root is rounded down
 * by less than one scaled unit, contributing an error below |coefficient|; truncating
 * the rational product contributes less than one more. Accept a sign only outside
 * the total error bound. Increase precision or refuse when cancellation is too close.
 * Exact zero is already recognized by the normalized representation.
 */
export function radSign(a: Rad): -1 | 0 | 1 {
  if (radIsZero(a)) return 0;
  if (a.terms.length === 1) return ratSign(a.terms[0].c);
  const tolerance = a.terms.reduce((total, t) => {
    const coefficientBound = t.r === 1n ? 0n : (bigAbs(t.c.n) + t.c.d - 1n) / t.c.d;
    return total + coefficientBound + 1n;
  }, 0n);
  for (const precision of [40n, 120n, 400n, 1200n]) {
    const scale = 10n ** precision;
    let sum = 0n;
    for (const t of a.terms) {
      const rootScaled = t.r === 1n ? scale : bigISqrt(t.r * scale * scale);
      sum += (t.c.n * rootScaled) / t.c.d;
    }
    if (bigAbs(sum) > tolerance) return sum > 0n ? 1 : -1;
  }
  throw new Error(tr('Не удалось определить знак точного числа'));
}

export function radCmp(a: Rad, b: Rad): -1 | 0 | 1 {
  return radSign(radSub(a, b));
}

export function radEq(a: Rad, b: Rad): boolean {
  // Canonical forms are equal exactly when the sums are: compare term by term.
  if (a.terms.length !== b.terms.length) return false;
  for (let i = 0; i < a.terms.length; i += 1) {
    const x = a.terms[i];
    const y = b.terms[i];
    if (x.r !== y.r || x.c.n !== y.c.n || x.c.d !== y.c.d) return false;
  }
  return true;
}

export function radAbs(a: Rad): Rad {
  return radSign(a) < 0 ? radNeg(a) : a;
}

/**
 * The exact square root.
 *
 * Works for a rational radicand, and also unravels nested roots of the form
 * √(p + q√r) = √x₁ ± √x₂ (this is the case of regular prisms and pyramids, where
 * the edge length comes out exactly like that). Returns null if no exact value
 * is found.
 */
export function radSqrt(a: Rad): Rad | null {
  if (radIsZero(a)) return RAD_ZERO;
  if (radSign(a) < 0) return null;

  const asRat = radAsRat(a);
  if (asRat !== null) return radSqrtRat(asRat);

  if (a.terms.length === 1) {
    // √(c√r) is a fourth root, outside our set.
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

export function radIsOne(a: Rad): boolean {
  const q = radAsRat(a);
  return q !== null && ratCmp(q, RAT_ONE) === 0;
}
