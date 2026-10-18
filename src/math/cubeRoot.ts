/** Bounded exact cube extraction; every returned candidate is checked in the radical field. */
import { radEq, radFromRat, radMul, radSqrtRat, radSquare, type Rad } from './rad';
import { rat } from './rational';

function integerCubeRoot(value: bigint): bigint | null {
  if (value < 0n) return null;
  let lo = 0n,
    hi = 1n;
  while (hi * hi * hi < value) hi *= 2n;
  while (lo < hi) {
    const mid = (lo + hi) >> 1n;
    if (mid * mid * mid < value) lo = mid + 1n;
    else hi = mid;
  }
  return lo * lo * lo === value ? lo : null;
}

/** Rational numbers and one radical term; null means this extraction is unsupported. */
export function exactCubeRoot(value: Rad): Rad | null {
  if (value.terms.length !== 1) return null;
  const { r, c } = value.terms[0],
    coefficient = rat(c.n, c.d * r);
  const numerator = integerCubeRoot(coefficient.n),
    denominator = integerCubeRoot(coefficient.d);
  if (numerator === null || denominator === null) return null;
  const candidate = radMul(radFromRat(rat(numerator, denominator)), radSqrtRat(rat(r)));
  return radEq(radMul(radSquare(candidate), candidate), value) ? candidate : null;
}
