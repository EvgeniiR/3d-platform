import { exactValue, piValue, piValuePlain, rootValue, valueInContextPlain, type PiValue, type RootValue } from '../math/format';
import { radAsRat, radDiv, radIsZero } from '../math/rad';

/** The exact dimensionless quotient, with any common π factor cancelled. Null means zero denominator. */
export function measurementRatio(first: PiValue, second: PiValue): string | null {
  const numerator = first.factor;
  const denominator = second.factor;
  if (denominator.exact && radIsZero(denominator.exact)) return null;
  if (numerator.exact && radIsZero(numerator.exact)) return '0';

  const samePi = first.pi === second.pi;
  const simplified = numerator.exact && denominator.exact ? radDiv(numerator.exact, denominator.exact) : null;
  const squared = !simplified && isRoot(numerator) && isRoot(denominator) ? radDiv(numerator.underRoot, denominator.underRoot) : null;
  const factor = simplified ? exactValue(simplified) : squared ? rootValue(squared) : null;
  if (factor) {
    if (samePi) return factor.plain;
    if (first.pi) return piValuePlain(piValue(factor));
    const rational = factor.exact && radAsRat(factor.exact);
    if (rational && rational.d !== 1n) return `${rational.n}/(${rational.d}π)`;
    return `${valueInContextPlain(factor.plain, 'factor')}/π`;
  }

  // Root sums may fall outside Rad. Their exact expressions still define the quotient.
  return samePi ? `(${numerator.plain})/(${denominator.plain})` : `(${piValuePlain(first)})/(${piValuePlain(second)})`;
}

function isRoot(value: PiValue['factor']): value is RootValue {
  return 'underRoot' in value;
}
