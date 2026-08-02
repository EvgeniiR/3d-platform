import { describe, expect, it } from 'vitest';
import { dimensionalEquationTex, dimensionalPlain, GLOBAL_SCALE } from './dimension';

describe('размерностный слой масштаба a', () => {
  it('добавляет масштаб к точному и приближённому членам ответа', () => {
    expect(dimensionalEquationTex('d = \\sqrt{2} \\approx 1,4142', 1, GLOBAL_SCALE)).toBe(
      'd = \\sqrt{2}\\,a \\approx 1,4142\\,a',
    );
    expect(dimensionalEquationTex('S = 8', 2, GLOBAL_SCALE)).toBe('S = 8\\,a^{2}');
    expect(dimensionalEquationTex('V = 0', 3, GLOBAL_SCALE)).toBe('V = 0');
  });

  it('форматирует подписи чертежа с той же размерностью', () => {
    expect(dimensionalPlain('2√2', 1, GLOBAL_SCALE)).toBe('2√2a');
    expect(dimensionalPlain('≈ 1,4142', 1, GLOBAL_SCALE)).toBe('≈ 1,4142a');
    expect(dimensionalPlain('1', 2, GLOBAL_SCALE)).toBe('a²');
  });
});
