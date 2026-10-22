import { describe, expect, it } from 'vitest';
import { readAnswer } from './printedAnswers.testSupport';

describe('reading a printed answer', () => {
  // The sweep is only as good as its reading, and every shape below stands in the corpus.
  it.each([
    ['\\varphi = \\operatorname{arccos}\\left(\\dfrac{1}{3}\\right) \\approx 70^\\circ32^{\\prime}', 70 + 32 / 60],
    ['\\varphi = 90^\\circ', 90],
    ['\\varphi = 45^\\circ', 45],
    ['d = 2\\sqrt{6} \\approx 4,899', 4.899],
    ['d = \\dfrac{24}{5} \\approx 4,8', 4.8],
    ['S = \\dfrac{27}{2}', 13.5],
    ['V = 24', 24],
    ['AB = 4\\sqrt{2} \\approx 5,6569', 5.6569],
    ['PQ:CM = 2:3', 2 / 3],
    ['AB:MB = 2:1', 2],
    ['\\dfrac{PQ}{CM} = \\sqrt{3} \\approx 1,7321', 1.7321],
  ])('reads %s', (tex, value) => {
    expect(readAnswer(tex)?.value).toBeCloseTo(value, 4);
  });

  it('refuses an answer it cannot read, instead of reporting half of it', () => {
    // `20π` is not twenty, and a reader that returned twenty would quietly report a wrong
    // number as a right one. Refusing lands the answer in `unread`, which fails the sweep:
    // the day a round body joins the grid, this asks to be taught about π rather than
    // letting those answers slip through unchecked.
    expect(readAnswer('S = 20\\pi')).toBeNull();
    expect(readAnswer('нет ответа')).toBeNull();
  });
});
