import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from './locale';
import { coordinateList, decimalLabel } from './numbers';
import { formatNumber, vecToLabel } from '../math/format';
import { radFromInt, radFromRat, radSqrt } from '../math/rad';
import { rat } from '../math/rational';
import { gridStepLabel } from '../ui/sketch/sketchGrid';

afterEach(() => setAppLocale('ru'));

it('uses decimal points in English approximations and decimal commas in Russian without changing exact values', () => {
  const root = radSqrt(radFromInt(13));
  if (root === null) throw new Error('The positive integer must have an exact square root');
  const exact = JSON.stringify(root, (_, value) => (typeof value === 'bigint' ? String(value) : value));
  for (const locale of ['ru', 'en'] as const) {
    setAppLocale(locale);
    const separator = locale === 'ru' ? ',' : '.';
    expect(formatNumber(3.605551)).toBe(`3${separator}6056`);
    expect(formatNumber(-0.5)).toBe(`−0${separator}5`);
    expect(formatNumber(2)).toBe('2');
    expect(decimalLabel('0.125')).toBe(`0${separator}125`);
    expect(gridStepLabel(0.25)).toBe(`0${separator}25`);
    expect(JSON.stringify(root, (_, value) => (typeof value === 'bigint' ? String(value) : value))).toBe(exact);
  }
});

it('separates coordinates with a semicolon in Russian, where the comma is decimal, and with a comma in English', () => {
  const point = { x: radFromRat(rat(1, 2)), y: radFromInt(0), z: radFromInt(-3) };
  setAppLocale('ru');
  expect(coordinateList(['1', '2', '3'])).toBe('(1; 2; 3)');
  expect(vecToLabel(point)).toBe('(1/2; 0; −3)');
  setAppLocale('en');
  expect(coordinateList(['1', '2', '3'])).toBe('(1, 2, 3)');
  expect(vecToLabel(point)).toBe('(1/2, 0, −3)');
});
