import { beforeEach, describe, expect, it } from 'vitest';
import { dimensionalEquationTex, dimensionalPlain, measuredLabel, PLAIN_SCALE, SYMBOL_SCALE, unitScale } from './dimension';
import { setAppLocale } from '../i18n/locale';

// The default locale is taken from the browser; the tests need it fixed.
beforeEach(() => setAppLocale('ru'));

describe('dimension layer of the scale a', () => {
  it('appends the scale to the exact and approximate terms of an answer', () => {
    expect(dimensionalEquationTex('d = \\sqrt{2} \\approx 1,4142', 1, SYMBOL_SCALE)).toBe('d = \\sqrt{2}\\,a \\approx 1,4142\\,a');
    expect(dimensionalEquationTex('S = 8', 2, SYMBOL_SCALE)).toBe('S = 8\\,a^{2}');
    expect(dimensionalEquationTex('V = 0', 3, SYMBOL_SCALE)).toBe('V = 0');
  });

  it('formats drawing labels with the same dimension', () => {
    expect(dimensionalPlain('2√2', 1, SYMBOL_SCALE)).toBe('2√2a');
    expect(dimensionalPlain('≈ 1,4142', 1, SYMBOL_SCALE)).toBe('≈ 1,4142a');
    expect(dimensionalPlain('1', 2, SYMBOL_SCALE)).toBe('a²');
  });
});

describe('units of measurement', () => {
  it('label an answer to the required power and in upright type', () => {
    const cm = unitScale('cm');
    expect(dimensionalEquationTex('d = \\sqrt{2} \\approx 1,4142', 1, cm)).toBe('d = \\sqrt{2}\\,\\text{см} \\approx 1,4142\\,\\text{см}');
    expect(dimensionalEquationTex('S = 8', 2, cm)).toBe('S = 8\\,\\text{см}^{2}');
    expect(dimensionalEquationTex('S = 1', 2, cm)).toBe('S = 1\\,\\text{см}^{2}');
  });

  it('are separated by a space in plain text, the scale is not', () => {
    // The space is non-breaking: «4» and “cm” must not end up on different lines.
    expect(dimensionalPlain('4', 1, unitScale('cm'))).toBe('4\u00a0см');
    expect(dimensionalPlain('1', 1, unitScale('cm'))).toBe('1\u00a0см');
    expect(dimensionalPlain('4', 1, SYMBOL_SCALE)).toBe('4a');
  });

  it('the field label depends on the kind of quantity', () => {
    expect(measuredLabel('x', PLAIN_SCALE)).toBe('x');
    expect(measuredLabel('x', SYMBOL_SCALE)).toBe('x/a');
    expect(measuredLabel('x', unitScale('m'))).toBe('x, м');
    expect(measuredLabel('V', SYMBOL_SCALE, 3)).toBe('V/a³');
    expect(measuredLabel('V', unitScale('cm'), 3)).toBe('V, см³');
    expect(measuredLabel('S', unitScale('cm'), 2)).toBe('S, см²');
  });

  it('is labelled by locale while the document keeps the code', () => {
    const cm = unitScale('cm');
    expect(cm).toEqual({ kind: 'unit', unit: 'cm' });
    setAppLocale('en');
    expect(dimensionalPlain('4', 1, cm)).toBe('4\u00a0cm');
    setAppLocale('ru');
    expect(dimensionalPlain('4', 1, cm)).toBe('4\u00a0см');
  });
});
