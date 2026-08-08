import { beforeEach, describe, expect, it } from 'vitest';
import { dimensionalEquationTex, dimensionalPlain, measuredLabel, PLAIN_SCALE, SYMBOL_SCALE, unitScale } from './dimension';
import { setAppLocale } from '../i18n/locale';

// Локаль по умолчанию берётся из браузера; тестам нужна определённость.
beforeEach(() => setAppLocale('ru'));

describe('размерностный слой масштаба a', () => {
  it('добавляет масштаб к точному и приближённому членам ответа', () => {
    expect(dimensionalEquationTex('d = \\sqrt{2} \\approx 1,4142', 1, SYMBOL_SCALE)).toBe(
      'd = \\sqrt{2}\\,a \\approx 1,4142\\,a',
    );
    expect(dimensionalEquationTex('S = 8', 2, SYMBOL_SCALE)).toBe('S = 8\\,a^{2}');
    expect(dimensionalEquationTex('V = 0', 3, SYMBOL_SCALE)).toBe('V = 0');
  });

  it('форматирует подписи чертежа с той же размерностью', () => {
    expect(dimensionalPlain('2√2', 1, SYMBOL_SCALE)).toBe('2√2a');
    expect(dimensionalPlain('≈ 1,4142', 1, SYMBOL_SCALE)).toBe('≈ 1,4142a');
    expect(dimensionalPlain('1', 2, SYMBOL_SCALE)).toBe('a²');
  });
});

describe('единицы измерения', () => {
  it('подписывают ответ в нужной степени и прямым шрифтом', () => {
    const cm = unitScale('cm');
    expect(dimensionalEquationTex('d = \\sqrt{2} \\approx 1,4142', 1, cm)).toBe(
      'd = \\sqrt{2}\\,\\text{см} \\approx 1,4142\\,\\text{см}',
    );
    expect(dimensionalEquationTex('S = 8', 2, cm)).toBe('S = 8\\,\\text{см}^{2}');
  });

  it('в обычном тексте отделяются пробелом, а масштаб — нет', () => {
    // Пробел неразрывный: «4» и «см» не должны разъехаться по разным строкам.
    expect(dimensionalPlain('4', 1, unitScale('cm'))).toBe('4\u00a0см');
    expect(dimensionalPlain('4', 1, SYMBOL_SCALE)).toBe('4a');
  });

  it('подпись поля зависит от вида величины', () => {
    expect(measuredLabel('x', PLAIN_SCALE)).toBe('x');
    expect(measuredLabel('x', SYMBOL_SCALE)).toBe('x/a');
    expect(measuredLabel('x', unitScale('m'))).toBe('x, м');
  });

  it('подписывается по локали, а в документе остаётся кодом', () => {
    const cm = unitScale('cm');
    expect(cm).toEqual({ kind: 'unit', unit: 'cm' });
    setAppLocale('en');
    expect(dimensionalPlain('4', 1, cm)).toBe('4\u00a0cm');
    setAppLocale('ru');
    expect(dimensionalPlain('4', 1, cm)).toBe('4\u00a0см');
  });
});
