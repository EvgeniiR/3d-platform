import { tr } from '../i18n/messages';
/**
 * Rational numbers on BigInt — the basis of all exact arithmetic of the platform.
 *
 * Vertex coordinates, dot and cross products, determinants —
 * everything is computed without loss of precision, so the answer «90°» comes out as exactly 90°,
 * not as 89.99999999.
 */

export interface Rat {
  /** The numerator; the sign is stored here. */
  readonly n: bigint;
  /** The denominator, always > 0. The fraction is always in lowest terms. */
  readonly d: bigint;
}

export function bigAbs(a: bigint): bigint {
  return a < 0n ? -a : a;
}

const SAFE = BigInt(Number.MAX_SAFE_INTEGER);

export function bigGcd(a: bigint, b: bigint): bigint {
  let x = bigAbs(a);
  let y = bigAbs(b);
  if (x <= SAFE && y <= SAFE) {
    // Machine integers: the same Euclid, without BigInt's allocation per step.
    let u = Number(x);
    let v = Number(y);
    while (v) {
      const t = u % v;
      u = v;
      v = t;
    }
    return BigInt(u);
  }
  while (y) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}

export function bigLcm(a: bigint, b: bigint): bigint {
  if (a === 0n || b === 0n) return 0n;
  return bigAbs((a / bigGcd(a, b)) * b);
}

/**
 * The integer part of a square root (Newton's method on BigInt).
 *
 * The initial approximation is taken to be certainly not less than √n (by the number of binary digits),
 * and the iterations strictly decrease — otherwise Newton's method loops,
 * jumping between two neighbouring values.
 */
export function bigISqrt(n: bigint): bigint {
  if (n < 0n) throw new Error(tr('Квадратный корень из отрицательного числа'));
  if (n < 2n) return n;
  let x = 1n << BigInt(Math.ceil(n.toString(2).length / 2));
  for (;;) {
    const next = (x + n / x) >> 1n;
    if (next >= x) break;
    x = next;
  }
  while (x * x > n) x -= 1n;
  while ((x + 1n) * (x + 1n) <= n) x += 1n;
  return x;
}

export const RAT_ZERO: Rat = { n: 0n, d: 1n };
export const RAT_ONE: Rat = { n: 1n, d: 1n };

export function rat(n: bigint | number, d: bigint | number = 1n): Rat {
  let nn = typeof n === 'bigint' ? n : BigInt(Math.trunc(n));
  let dd = typeof d === 'bigint' ? d : BigInt(Math.trunc(d));
  if (dd === 0n) throw new Error(tr('Деление на нуль'));
  if (dd < 0n) {
    nn = -nn;
    dd = -dd;
  }
  if (nn === 0n) return RAT_ZERO;
  if (dd === 1n) return { n: nn, d: 1n };
  const g = bigGcd(nn, dd);
  return { n: nn / g, d: dd / g };
}

function fromInt(n: bigint): Rat {
  return n === 0n ? RAT_ZERO : { n, d: 1n };
}

export function ratIsZero(a: Rat): boolean {
  return a.n === 0n;
}

export function ratSign(a: Rat): -1 | 0 | 1 {
  return a.n === 0n ? 0 : a.n > 0n ? 1 : -1;
}

// Integers (denominator 1) are by far the commonest operands, and they need no gcd.
export function ratAdd(a: Rat, b: Rat): Rat {
  if (a.d === 1n && b.d === 1n) return fromInt(a.n + b.n);
  return rat(a.n * b.d + b.n * a.d, a.d * b.d);
}

export function ratSub(a: Rat, b: Rat): Rat {
  if (a.d === 1n && b.d === 1n) return fromInt(a.n - b.n);
  return rat(a.n * b.d - b.n * a.d, a.d * b.d);
}

export function ratMul(a: Rat, b: Rat): Rat {
  if (a.d === 1n && b.d === 1n) return fromInt(a.n * b.n);
  return rat(a.n * b.n, a.d * b.d);
}

export function ratDiv(a: Rat, b: Rat): Rat {
  if (ratIsZero(b)) throw new Error(tr('Деление на нуль'));
  return rat(a.n * b.d, a.d * b.n);
}

export function ratNeg(a: Rat): Rat {
  return a.n === 0n ? RAT_ZERO : { n: -a.n, d: a.d };
}

export function ratAbs(a: Rat): Rat {
  return a.n < 0n ? { n: -a.n, d: a.d } : a;
}

export function ratCmp(a: Rat, b: Rat): -1 | 0 | 1 {
  const l = a.n * b.d;
  const r = b.n * a.d;
  return l === r ? 0 : l > r ? 1 : -1;
}

export function ratEq(a: Rat, b: Rat): boolean {
  return a.n === b.n && a.d === b.d;
}

export function ratIsInt(a: Rat): boolean {
  return a.d === 1n;
}

export function ratToNumber(a: Rat): number {
  if (a.d === 1n) return Number(a.n);
  // A direct Number(n)/Number(d) breaks on very large numbers — reduce the bit length.
  const digits = (x: bigint) => bigAbs(x).toString().length;
  if (digits(a.n) < 15 && digits(a.d) < 15) return Number(a.n) / Number(a.d);
  const scale = 10n ** 18n;
  return Number((a.n * scale) / a.d) / 1e18;
}

/** Parsing «−2», «2.5», «2,5», «7/2» into an exact fraction. */
export function ratFromDecimalString(s: string): Rat {
  const t = s.trim().replace(',', '.');
  const m = /^([+-]?)(\d*)(?:\.(\d*))?$/.exec(t);
  if (!m || (m[2] === '' && (m[3] ?? '') === '')) {
    throw new Error(tr('Не удалось прочитать число «{{0}}»', [s]));
  }
  const sign = m[1] === '-' ? -1n : 1n;
  const whole = m[2] === '' ? '0' : m[2];
  const frac = m[3] ?? '';
  const num = BigInt(whole + frac);
  const den = 10n ** BigInt(frac.length);
  return rat(sign * num, den);
}

/**
 * Decomposition √n = out·√in, where in is free of square factors.
 * Trial division is bounded (radicands in school problems are small), and a large
 * perfect square is additionally caught by extracting the integer root.
 */
export function simplifySqrtInt(n: bigint): { out: bigint; in: bigint } {
  if (n < 0n) throw new Error(tr('Квадратный корень из отрицательного числа'));
  if (n === 0n) return { out: 0n, in: 1n };
  let out = 1n;
  let rem = n;
  const limit = 10000n;
  for (let p = 2n; p <= limit && p * p <= rem; p += 1n) {
    const sq = p * p;
    while (rem % sq === 0n) {
      out *= p;
      rem /= sq;
    }
  }
  if (rem > 1n) {
    const r = bigISqrt(rem);
    if (r * r === rem) {
      out *= r;
      rem = 1n;
    }
  }
  return { out, in: rem };
}
