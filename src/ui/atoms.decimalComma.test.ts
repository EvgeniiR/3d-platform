import { describe, expect, it } from 'vitest';
import { decimalCommaTex } from './atoms';

describe('a decimal comma in a formula', () => {
  it('is braced between digits in Russian, so TeX sets no space after it', () => {
    expect(decimalCommaTex('d = \\dfrac{5\\sqrt{3}}{3} \\approx 2,8868', 'ru')).toBe('d = \\dfrac{5\\sqrt{3}}{3} \\approx 2{,}8868');
  });

  it('leaves a comma that is not between digits, and an English formula, as written', () => {
    expect(decimalCommaTex('x, y', 'ru')).toBe('x, y');
    expect(decimalCommaTex('(1,2)', 'en')).toBe('(1,2)');
  });
});
