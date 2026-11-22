import { expect, it } from 'vitest';
import { exactValue, piValue, rootValue } from '../math/format';
import { RAD_ONE, RAD_ZERO, radAdd, radFromRat, radSqrtRat } from '../math/rad';
import { rat } from '../math/rational';
import { measurementRatio } from './measurementRatio';

it('checks the denominator before the numerator and keeps a mixed π denominator grouped', () => {
  const zero = piValue(exactValue(RAD_ZERO), false);
  const one = piValue(exactValue(RAD_ONE), false);
  const twoPi = piValue(exactValue(radFromRat(rat(2n))));
  expect(measurementRatio(zero, zero)).toBeNull();
  expect(measurementRatio(zero, twoPi)).toBe('0');
  expect(measurementRatio(one, twoPi)).toBe('1/(2π)');
});

it('cancels a common exact nested square root before writing the quotient', () => {
  const radical = piValue(rootValue(radAdd(RAD_ONE, radSqrtRat(rat(2n)))), false);
  expect(radical.factor.exact).toBeNull();
  expect(measurementRatio(radical, radical)).toBe('1');
});
