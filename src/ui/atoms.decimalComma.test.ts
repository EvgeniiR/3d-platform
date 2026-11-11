import { describe, expect, it } from 'vitest';
import { decimalCommaTex, functionNamesTex, listSeparatorTex } from './atoms';

describe('a decimal comma in a formula', () => {
  it('is braced between digits in Russian, so TeX sets no space after it', () => {
    expect(decimalCommaTex('d = \\dfrac{5\\sqrt{3}}{3} \\approx 2,8868', 'ru')).toBe('d = \\dfrac{5\\sqrt{3}}{3} \\approx 2{,}8868');
  });

  it('leaves a comma that is not between digits, and an English formula, as written', () => {
    expect(decimalCommaTex('x, y', 'ru')).toBe('x, y');
    expect(decimalCommaTex('(1,2)', 'en')).toBe('(1,2)');
  });
});

describe('the tangent family in a formula', () => {
  it('is written tan, cot and arctan in English, with a space so a following letter stays a separate symbol', () => {
    expect(functionNamesTex('\\operatorname{tg}\\alpha=\\operatorname{ctg}^2x', 'en')).toBe('\\tan \\alpha=\\cot ^2x');
    expect(functionNamesTex('\\varphi=\\operatorname{arctg}\\left(2\\right)', 'en')).toBe('\\varphi=\\arctan \\left(2\\right)');
  });

  it('stays tg, ctg and arctg in Russian', () => {
    const tex = '\\operatorname{tg}\\alpha=\\operatorname{arctg} 2';
    expect(functionNamesTex(tex, 'ru')).toBe(tex);
  });
});

describe('the separator of coordinates in a formula', () => {
  it('is a comma in English and a semicolon in Russian, and the TeX space command stays', () => {
    const tex = '\\left(1;\\ \\dfrac{1}{2};\\ 0\\right),\\;M(x;y;z)';
    expect(listSeparatorTex(tex, 'en')).toBe('\\left(1,\\ \\dfrac{1}{2},\\ 0\\right),\\;M(x,y,z)');
    expect(listSeparatorTex(tex, 'ru')).toBe(tex);
  });
});
