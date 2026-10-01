import { describe, expect, it } from 'vitest';
import { rat } from '../math/rational';
import { radFromRat } from '../math/rad';
import { freshPointName, ratioAnswerTex, type ExactOrApprox } from './helpers';
import { v3int } from '../math/vec3';
import type { Pt } from './types';

const exact = (n: number, d = 1): ExactOrApprox => ({ exact: radFromRat(rat(n, d)), tex: `${n}/${d}`, approx: n / d });
const point = (name: string): Pt => ({ id: `id-${name}`, name, position: v3int(0, 0, 0) });

describe('the printed answer of a ratio', () => {
  it('writes a rational ratio as p:q in lowest terms, over a sweep of numerators and denominators', () => {
    for (let n = 1; n <= 12; n += 1) {
      for (let d = 1; d <= 12; d += 1) {
        const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
        const g = gcd(n, d);
        expect(ratioAnswerTex('PQ', 'CM', exact(n, d))).toBe(`PQ:CM = ${n / g}:${d / g}`);
      }
    }
  });

  it('writes an irrational ratio as a fraction with its value', () => {
    const sqrt2: ExactOrApprox = { exact: null, tex: '\\sqrt{2}', approx: Math.SQRT2 };
    expect(ratioAnswerTex('PQ', 'CM', sqrt2)).toBe('\\dfrac{PQ}{CM} = \\sqrt{2} \\approx 1,4142');
  });

  it('keeps subscripted names as the caller wrote them', () => {
    expect(ratioAnswerTex('BK', 'KD_{1}', exact(2))).toBe('BK:KD_{1} = 2:1');
  });
});

describe('the name of a point the solution builds', () => {
  it('takes the first free letter, then numbered X', () => {
    expect(freshPointName([], ['K', 'L'])).toBe('K');
    expect(freshPointName([point('K'), point('M')], ['K', 'L', 'M'])).toBe('L');
    expect(freshPointName([point('K₁'), point('K')], ['K'])).toBe('X1');
    const all = ['K', 'L', 'M', 'N', 'P', 'Q', 'T', 'X'].map(point);
    expect(freshPointName(all, ['K', 'L', 'M', 'N', 'P', 'Q', 'T', 'X'])).toBe('X1');
    expect(freshPointName([...all, point('X1'), point('X2')], ['X'])).toBe('X3');
  });

  it('never returns a name a known point carries, whatever the scene holds', () => {
    const preferred = ['K', 'L', 'M'];
    for (let mask = 0; mask < 32; mask += 1) {
      const known = ['K', 'L', 'M', 'X1', 'X2'].filter((_, index) => (mask >> index) & 1).map(point);
      const name = freshPointName(known, preferred);
      expect(known.map((p) => p.name)).not.toContain(name);
    }
  });
});
