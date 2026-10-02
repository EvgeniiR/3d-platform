import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from './locale';
import { decimalLabel } from './numbers';
import { formatNumber, radWithApprox } from '../math/format';
import { radFromInt, radSqrt } from '../math/rad';
import { gridStepLabel } from '../ui/sketchGrid';

afterEach(() => setAppLocale('ru'));

it('uses decimal points in English approximations and decimal commas in Russian without changing exact values', () => {
  const root = radSqrt(radFromInt(13));
  if (root === null) throw new Error('The positive integer must have an exact square root');
  const exact = JSON.stringify(root, (_, value) => typeof value === 'bigint' ? String(value) : value);
  for (const locale of ['ru', 'en'] as const) {
    setAppLocale(locale);
    const separator = locale === 'ru' ? ',' : '.';
    expect(formatNumber(3.605551)).toBe(`3${separator}6056`);
    expect(formatNumber(-.5)).toBe(`−0${separator}5`);
    expect(formatNumber(2)).toBe('2');
    expect(decimalLabel('0.125')).toBe(`0${separator}125`);
    expect(gridStepLabel(.25)).toBe(`0${separator}25`);
    expect(radWithApprox(root)).toBe(`\\sqrt{13} \\approx 3${separator}6056`);
    expect(JSON.stringify(root, (_, value) => typeof value === 'bigint' ? String(value) : value)).toBe(exact);
  }
});
