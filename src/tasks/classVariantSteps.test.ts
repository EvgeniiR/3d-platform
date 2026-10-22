import { describe, expect, it } from 'vitest';
import { compareSolutionSteps, type StepLines } from './classVariantSteps';

const step = (id: string, ...lines: string[]): StepLines => ({ id, lines });

describe('comparing the steps of two solutions', () => {
  it('rejects a whole number that becomes a root', () => {
    const original = [step('diagonal', 'AC_{1}^{2}=\\left(3\\right)^2+\\left(4\\right)^2+\\left(12\\right)^2=169', 'AC_{1}=13')];
    const candidate = [step('diagonal', 'AC_{1}^{2}=\\left(3\\right)^2+\\left(4\\right)^2+\\left(10\\right)^2=125', 'AC_{1}=5\\sqrt{5}')];
    expect(compareSolutionSteps(original, candidate)).toMatchObject({ heavier: true, reason: 'rational-became-irrational' });
  });

  it('rejects a whole number that becomes a multiple of π, wherever on the line', () => {
    const original = [step('area', 'S=4\\cdot 9=36=S')];
    const candidate = [step('area', 'S=4\\cdot 9=\\pi=S')];
    expect(compareSolutionSteps(original, candidate).heavier).toBe(true);
  });

  it('allows a whole number that becomes a fraction, and k√m that becomes p√m/q: the effects of an odd number', () => {
    const original = [step('s', 'AH^2=8', 'AH=2\\sqrt{2}', 'C_{1}H^2=24')];
    const candidate = [step('s', 'AH^2=\\dfrac{25}{2}', 'AH=\\dfrac{5\\sqrt{2}}{2}', 'C_{1}H^2=\\dfrac{75}{2}')];
    expect(compareSolutionSteps(original, candidate)).toMatchObject({ heavier: false, compared: 3, skipped: 0 });
  });

  it('allows a root that becomes another root, and a root that becomes a whole number', () => {
    const original = [step('s', 'x=\\sqrt{61}', 'y=\\sqrt{2}')];
    const candidate = [step('s', 'x=\\sqrt{90}', 'y=3')];
    expect(compareSolutionSteps(original, candidate).heavier).toBe(false);
  });

  it('allows a number one digit longer and rejects two', () => {
    const original = [step('s', 'V=48')];
    expect(compareSolutionSteps(original, [step('s', 'V=481')]).heavier).toBe(false);
    expect(compareSolutionSteps(original, [step('s', 'V=4811')])).toMatchObject({ heavier: true, reason: 'longer-number' });
    // The height is the longest numeral of the value: a numerator, a denominator, a coefficient, a radicand.
    expect(compareSolutionSteps([step('s', 'd=\\dfrac{3\\sqrt{10}}{7}')], [step('s', 'd=\\dfrac{3\\sqrt{1000}}{7}')]).heavier).toBe(true);
  });

  it('reads both facts of a line cut by \\qquad, and every piece between equals signs', () => {
    const original = [step('s', 'B_{1}K^{2}=108,\\qquad B_{1}K=6\\sqrt{3}')];
    expect(compareSolutionSteps(original, [step('s', 'B_{1}K^{2}=147,\\qquad B_{1}K=7\\sqrt{3}')])).toMatchObject({
      heavier: false,
      compared: 2,
    });
    expect(compareSolutionSteps(original, [step('s', 'B_{1}K^{2}=\\sqrt{3},\\qquad B_{1}K=7\\sqrt{3}')]).heavier).toBe(true);
  });

  it('compares a chain that stops earlier on one side by the value it arrives at', () => {
    // `\\sqrt{100}` simplifies to 10 in the original and `\\sqrt{85}` does not simplify in the variant.
    const original = [step('s', '\\left|\\overrightarrow{AB_{1}}\\right|=\\sqrt{100}=10')];
    const harder = compareSolutionSteps(original, [step('s', '\\left|\\overrightarrow{AB_{1}}\\right|=\\sqrt{85}')]);
    expect(harder).toMatchObject({ heavier: true, reason: 'rational-became-irrational', compared: 1 });
    expect(harder.first).toEqual({ fact: '\\left|\\overrightarrow{AB_{1}}\\right| = \\sqrt{85}', original: '10' });
    // The other way round the variant is the lighter one.
    expect(compareSolutionSteps([step('s', 'x=\\sqrt{85}')], [step('s', 'x=\\sqrt{100}=10')]).heavier).toBe(false);
  });

  it('matches steps by their id, not by their place', () => {
    const original = [step('a', 'x=3'), step('b', 'y=4')];
    expect(compareSolutionSteps(original, [step('b', 'y=5'), step('a', 'x=\\sqrt{3}')]).heavier).toBe(true);
    expect(compareSolutionSteps(original, [step('b', 'y=\\sqrt{3}'), step('a', 'x=5')]).heavier).toBe(true);
    expect(compareSolutionSteps(original, [step('b', 'y=5'), step('a', 'x=5')]).heavier).toBe(false);
  });

  it('counts what it cannot align or read instead of judging it', () => {
    // Another number of lines, another number of facts or equals signs, rows of a system, a value that only one side reads.
    expect(compareSolutionSteps([step('a', 'x=3', 'y=4')], [step('a', 'x=\\sqrt{3}')])).toEqual({
      heavier: false,
      compared: 0,
      skipped: 2,
    });
    expect(compareSolutionSteps([step('a', 'x=3')], [step('b', 'x=\\sqrt{3}')])).toEqual({ heavier: false, compared: 0, skipped: 1 });
    expect(compareSolutionSteps([step('a', 'x=3,\\qquad y=4')], [step('a', 'x=\\sqrt{3}')])).toEqual({
      heavier: false,
      compared: 0,
      skipped: 1,
    });
    expect(compareSolutionSteps([step('a', 'x=y=3')], [step('a', 'z=\\sqrt{3}')])).toEqual({ heavier: false, compared: 0, skipped: 1 });
    expect(
      compareSolutionSteps(
        [step('a', '\\begin{aligned}x&=3\\\\y&=4\\end{aligned}')],
        [step('a', '\\begin{aligned}x&=\\sqrt{3}\\\\y&=4\\end{aligned}')],
      ),
    ).toEqual({ heavier: false, compared: 0, skipped: 1 });
    expect(compareSolutionSteps([step('a', 'x=3\\cdot 4')], [step('a', 'x=\\sqrt{3}')])).toEqual({
      heavier: false,
      compared: 0,
      skipped: 1,
    });
    // Letters on both sides are not a value, and are not a gap either.
    expect(compareSolutionSteps([step('a', 'AB=BC')], [step('a', 'AB=BC')])).toEqual({ heavier: false, compared: 0, skipped: 0 });
  });

  it('finds nothing heavier in a solution compared with itself', () => {
    const solution = [
      step('a', 'AB=3', 'AC_{1}^{2}=\\left(3\\right)^2+\\left(4\\right)^2=25', 'AC_{1}=5'),
      step('b', 'd=\\dfrac{12\\sqrt{10}}{13}'),
    ];
    expect(compareSolutionSteps(solution, solution)).toMatchObject({ heavier: false, skipped: 0 });
    expect(compareSolutionSteps(solution, solution).compared).toBeGreaterThan(0);
  });
});
