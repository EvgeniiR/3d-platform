import { describe, expect, it } from 'vitest';
import { parseExact } from '../../math/parse';
import { radEq } from '../../math/rad';
import { isNumericTerm, readTexQuantity, type QuantityResolver } from './texArithmetic';

const value = (tex: string, resolve?: QuantityResolver) => readTexQuantity(tex, resolve)?.value;
const equal = (tex: string, expected: string, resolve?: QuantityResolver) => {
  const read = value(tex, resolve);
  return !!read && radEq(read, parseExact(expected));
};
const lengths: Record<string, string> = { BA: '9', BC: '16', AC: '25', 'CC_{1}': '144' };
const resolve: QuantityResolver = (name) => (lengths[name] ? { squared: parseExact(lengths[name]) } : null);

describe('exact reading of displayed arithmetic', () => {
  it.each([
    ['9+16', '25'],
    ['\\dfrac{3\\cdot 4}{2}', '6'],
    ['\\dfrac{4}{4\\sqrt{2}}', 'sqrt(2)/2'],
    ['36-\\dfrac{36}{4}', '27'],
    ['\\left(8+8\\sqrt{2}\\right)\\cdot 3', '24+24*sqrt(2)'],
    ['9\\cdot \\dfrac{1024}{9} : 192', '16/3'],
    ['\\dfrac13 \\cdot 8', '8/3'],
    ['2\\sqrt{6}', 'sqrt(24)'],
    ['1{,}5+0.5', '2'],
    ['-\\dfrac{1}{2}', '-1/2'],
  ])('reads %s', (tex, expected) => {
    expect(equal(tex, expected)).toBe(true);
  });

  it('distinguishes a wrong value from a right one', () => {
    expect(equal('9\\cdot 16', '25')).toBe(false);
    expect(equal('9-16', '25')).toBe(false);
  });

  it('resolves named quantities against the proof and squares them exactly', () => {
    expect(equal('BA^{2}+BC^{2}', '25', resolve)).toBe(true);
    expect(equal('AC', '5', resolve)).toBe(true);
    expect(equal('AC\\cdot CC_{1}', '60', resolve)).toBe(true);
    expect(equal('BA^{2}\\cdot BC^{2}', '25', resolve)).toBe(false);
    expect(readTexQuantity('BA^{2}+BC^{2}', resolve)?.names).toEqual(['BA', 'BC']);
  });

  it('gives no verdict for prose, unknown names and unsupported commands', () => {
    expect(value('\\sin\\varphi')).toBeUndefined();
    expect(value('x_{1}+2')).toBeUndefined();
    expect(value('AB\\parallel CD', resolve)).toBeUndefined();
    expect(value('45^\\circ')).toBeUndefined();
    expect(value('\\dfrac{1}{0}')).toBeUndefined();
    expect(value('')).toBeUndefined();
    expect(value('BD^{2}', resolve)).toBeUndefined();
  });

  it('tells arithmetic from a term that names a quantity', () => {
    expect(isNumericTerm('9+16')).toBe(true);
    expect(isNumericTerm('\\dfrac{3}{2}\\sqrt{2}')).toBe(true);
    expect(isNumericTerm('BA^{2}+16')).toBe(false);
  });
});
