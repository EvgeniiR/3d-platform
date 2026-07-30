/**
 * Рациональные числа на BigInt — основание всей точной арифметики площадки.
 *
 * Координаты вершин, скалярные и векторные произведения, определители —
 * всё считается без потери точности, поэтому ответ «90°» получается как ровно 90°,
 * а не как 89.99999999.
 */

export interface Rat {
  /** Числитель, знак хранится здесь. */
  readonly n: bigint;
  /** Знаменатель, всегда > 0. Дробь всегда несократима. */
  readonly d: bigint;
}

export function bigAbs(a: bigint): bigint {
  return a < 0n ? -a : a;
}

export function bigGcd(a: bigint, b: bigint): bigint {
  let x = bigAbs(a);
  let y = bigAbs(b);
  while (y) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}

export function bigLcm(a: bigint, b: bigint): bigint {
  if (a === 0n || b === 0n) return 0n;
  return bigAbs(a / bigGcd(a, b) * b);
}

/**
 * Целая часть квадратного корня (метод Ньютона на BigInt).
 *
 * Начальное приближение берётся заведомо не меньше √n (по числу двоичных разрядов),
 * а итерации ведутся строго на убывание — иначе Ньютон зацикливается,
 * перескакивая между двумя соседними значениями.
 */
export function bigISqrt(n: bigint): bigint {
  if (n < 0n) throw new Error('Квадратный корень из отрицательного числа');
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

export function isPerfectSquare(n: bigint): boolean {
  if (n < 0n) return false;
  const r = bigISqrt(n);
  return r * r === n;
}

export const RAT_ZERO: Rat = { n: 0n, d: 1n };
export const RAT_ONE: Rat = { n: 1n, d: 1n };

export function rat(n: bigint | number, d: bigint | number = 1n): Rat {
  let nn = typeof n === 'bigint' ? n : BigInt(Math.trunc(n));
  let dd = typeof d === 'bigint' ? d : BigInt(Math.trunc(d));
  if (dd === 0n) throw new Error('Деление на нуль');
  if (dd < 0n) {
    nn = -nn;
    dd = -dd;
  }
  if (nn === 0n) return RAT_ZERO;
  const g = bigGcd(nn, dd);
  return { n: nn / g, d: dd / g };
}

export function ratIsZero(a: Rat): boolean {
  return a.n === 0n;
}

export function ratSign(a: Rat): -1 | 0 | 1 {
  return a.n === 0n ? 0 : a.n > 0n ? 1 : -1;
}

export function ratAdd(a: Rat, b: Rat): Rat {
  return rat(a.n * b.d + b.n * a.d, a.d * b.d);
}

export function ratSub(a: Rat, b: Rat): Rat {
  return rat(a.n * b.d - b.n * a.d, a.d * b.d);
}

export function ratMul(a: Rat, b: Rat): Rat {
  return rat(a.n * b.n, a.d * b.d);
}

export function ratDiv(a: Rat, b: Rat): Rat {
  if (ratIsZero(b)) throw new Error('Деление на нуль');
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

export function ratPow(a: Rat, k: number): Rat {
  if (!Number.isInteger(k)) throw new Error('Поддерживается только целая степень');
  if (k < 0) return ratDiv(RAT_ONE, ratPow(a, -k));
  let result = RAT_ONE;
  for (let i = 0; i < k; i += 1) result = ratMul(result, a);
  return result;
}

export function ratIsInt(a: Rat): boolean {
  return a.d === 1n;
}

export function ratToNumber(a: Rat): number {
  if (a.d === 1n) return Number(a.n);
  // Прямое Number(n)/Number(d) ломается на очень больших числах — снижаем разрядность.
  const digits = (x: bigint) => bigAbs(x).toString().length;
  if (digits(a.n) < 15 && digits(a.d) < 15) return Number(a.n) / Number(a.d);
  const scale = 10n ** 18n;
  return Number((a.n * scale) / a.d) / 1e18;
}

/** Разбор «−2», «2.5», «2,5», «7/2» в точную дробь. */
export function ratFromDecimalString(s: string): Rat {
  const t = s.trim().replace(',', '.');
  const m = /^([+-]?)(\d*)(?:\.(\d*))?$/.exec(t);
  if (!m || (m[2] === '' && (m[3] ?? '') === '')) {
    throw new Error(`Не удалось прочитать число «${s}»`);
  }
  const sign = m[1] === '-' ? -1n : 1n;
  const whole = m[2] === '' ? '0' : m[2];
  const frac = m[3] ?? '';
  const num = BigInt(whole + frac);
  const den = 10n ** BigInt(frac.length);
  return rat(sign * num, den);
}

/**
 * Разложение √n = out·√in, где in свободно от квадратов.
 * Пробное деление ограничено (радиканды в школьных задачах невелики), а крупный
 * полный квадрат дополнительно отлавливается извлечением целого корня.
 */
export function simplifySqrtInt(n: bigint): { out: bigint; in: bigint } {
  if (n < 0n) throw new Error('Квадратный корень из отрицательного числа');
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
