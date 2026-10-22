import { describe, expect, it } from 'vitest';
import { repeatedProofLines } from './repeatedProofLines.testSupport';

const equation = String.raw`\dfrac{x}{x-1}=\dfrac{p}{q}`;
const step = (id: string, lines: string[]) => ({ id, lines });

describe('repeated derivations in their mathematical context', () => {
  it('detects the same derivation after an unchanged definition, including a repeated definition', () => {
    for (const define of [[], [String.raw`x=\dfrac{\overline{AX}}{\overline{AB}}`]])
      expect(
        repeatedProofLines([
          step('first', [String.raw`x=\dfrac{\overline{AX}}{\overline{AB}}`, equation]),
          step('second', [...define, equation]),
        ]).map((found) => found.line),
      ).toContain(equation);
  });

  it('keeps the same similarity equation for newly defined segment ratios', () => {
    expect(
      repeatedProofLines([
        step('first', [String.raw`x=\dfrac{\overline{AX}}{\overline{AB}}`, equation]),
        step('second', [String.raw`x=\dfrac{\overline{CP}}{\overline{CD}}`, equation]),
      ]),
    ).toEqual([]);
  });

  it('does not hide a repeated geometric conclusion when an unrelated scalar is rebound', () => {
    const line = String.raw`KP_{2}\parallel LP_{1}`;
    expect(repeatedProofLines([step('first', ['x=1', line]), step('second', ['x=2', line])])).toEqual([{ line, first: 0, second: 1 }]);
  });

  it('allows an explicitly identified classification summary and still checks ordinary steps', () => {
    const line = String.raw`LP_{1}\not\perp P_{2}P_{1}`;
    const steps = [step('criterion', [line]), step('kind', [line]), step('unrelated', [line])];
    expect(repeatedProofLines(steps, new Set(['kind']))).toEqual([{ line, first: 0, second: 2 }]);
  });
});
