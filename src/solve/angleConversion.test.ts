import { describe, expect, it } from 'vitest';
import { radDiv, radFromInt, radSqrt, radToNumber, type Rad } from '../math/rad';
import { conversionLines, conversionNote } from './helpers';
import { radToTex } from '../math/format';

const of = (exact: Rad) => ({ exact, tex: radToTex(exact), approx: radToNumber(exact) });
const value = (numerator: number, denominator: number) => of(radDiv(radFromInt(numerator), radFromInt(denominator))!);
const root = (radicand: number, denominator: number) => of(radDiv(radSqrt(radFromInt(radicand))!, radFromInt(denominator))!);

describe('the lines that bring a computed function to the one the answer is written with', () => {
  it('derives the tangent in one line from a sine or a cosine written with arctg', () => {
    // sin = √3/3, cos = √6/3, tg = √2/2
    expect(conversionLines('arcsin', root(3, 3))).toEqual([
      '\\operatorname{tg}\\varphi=\\dfrac{\\sin\\varphi}{\\sqrt{1-\\sin^2\\varphi}}=\\dfrac{\\sqrt{2}}{2}',
    ]);
    expect(conversionLines('arccos', root(6, 3))).toEqual([
      '\\operatorname{tg}\\varphi=\\dfrac{\\sqrt{1-\\cos^2\\varphi}}{\\cos\\varphi}=\\dfrac{\\sqrt{2}}{2}',
    ]);
  });

  it('derives one function in one line when the sine or the cosine is rational and the answer uses it', () => {
    // cos = 1/3, sin = 2√2/3, tg = 2√2: the answer is arccos(1/3)
    expect(conversionLines('arccos', value(1, 3))).toEqual([]);
    expect(conversionLines('arcsin', root(8, 3))).toEqual(['\\cos\\varphi=\\sqrt{1-\\sin^2\\varphi}=\\dfrac{1}{3}']);
    expect(conversionLines('arctg', root(8, 1))).toEqual([
      '\\cos\\varphi=\\dfrac{1}{\\sqrt{1+\\operatorname{tg}^2\\varphi}}=\\dfrac{1}{3}',
    ]);
  });

  it('derives the sine from a tangent whose sine is the shortest form', () => {
    // sin = 1/3, tg = √2/4
    expect(conversionLines('arctg', root(2, 4))).toEqual([
      '\\sin\\varphi=\\dfrac{\\operatorname{tg}\\varphi}{\\sqrt{1+\\operatorname{tg}^2\\varphi}}=\\dfrac{1}{3}',
    ]);
  });

  it('adds nothing where the answer keeps its function or is a table angle', () => {
    expect(conversionLines('arctg', root(2, 2))).toEqual([]);
    expect(conversionLines('arcsin', value(1, 2))).toEqual([]);
    expect(conversionNote('arcsin', value(1, 2))).toBe('');
    expect(conversionNote('arcsin', root(3, 3))).toContain('cos φ > 0');
  });
});
