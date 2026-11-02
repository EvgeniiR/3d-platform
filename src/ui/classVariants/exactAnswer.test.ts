import { describe, expect, it } from 'vitest';
import { exactVariantAnswer } from './exactAnswer';

describe('exact variant answers', () => {
  it.each([
    ['d=2\\sqrt{6} \\approx 4.899', 'd=2\\sqrt{6}'],
    [
      'S=\\left(9+3\\sqrt{34}\\right)\\pi\\,\\text{cm}^{2} \\approx 83.2298\\,\\text{cm}^{2}',
      'S=\\left(9+3\\sqrt{34}\\right)\\pi\\,\\text{cm}^{2}',
    ],
    ['V=12\\pi\\,a^{3} \\approx 37.6991\\,a^{3}', 'V=12\\pi\\,a^{3}'],
    ['x=y=\\dfrac{2}{3} \\approx 0.6667', 'x=y=\\dfrac{2}{3}'],
    [
      '\\varphi=\\operatorname{arccos}\\left(\\dfrac{1}{3}\\right) \\approx 70^\\circ32^{\\prime}',
      '\\varphi=\\operatorname{arccos}\\left(\\dfrac{1}{3}\\right)',
    ],
    ['S=6', 'S=6'],
    ['q_{\\text{\\approx}}=12\\pi \\approx 37.6991', 'q_{\\text{\\approx}}=12\\pi'],
    ['\\approx 3', '\\approx 3'],
  ])('retains the exact expression of %s', (input, exact) => {
    expect(exactVariantAnswer(input)).toBe(exact);
  });
});
