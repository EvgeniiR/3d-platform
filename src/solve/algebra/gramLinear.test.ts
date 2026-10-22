import { describe, expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { RAD_ONE, RAD_ZERO } from '../../math/rad';
import { checkGramCombination, solveGramLinear, type GramRow } from './gramLinear';

const row = (first: string, second = '0'): GramRow => [q(first), q(second), RAD_ZERO, RAD_ZERO, RAD_ZERO, RAD_ZERO];
describe('bounded exact Gram combinations', () => {
  it('checks a certificate against the original rows and rejects changed coefficients and values', () => {
    const equations = [
        { row: row('1', '1'), value: q('3') },
        { row: row('0', '1'), value: q('2') },
      ],
      target = row('1'),
      result = solveGramLinear(equations, target);
    expect(result.status).toBe('certified');
    if (result.status !== 'certified') throw Error(result.status);
    expect(result.combination).toEqual({ multipliers: [q('1'), q('-1')], value: q('1') });
    expect(checkGramCombination(equations, target, result.combination)).toBe(true);
    expect(checkGramCombination(equations, target, { ...result.combination, multipliers: [RAD_ONE, RAD_ONE] })).toBe(false);
    expect(checkGramCombination(equations, target, { ...result.combination, value: q('2') })).toBe(false);
  });
  it('distinguishes missing equations, inconsistent equations and the existing exact arithmetic boundary', () => {
    expect(solveGramLinear([{ row: row('0', '1'), value: q('2') }], row('1')).status).toBe('underdetermined');
    expect(
      solveGramLinear(
        [
          { row: row('1'), value: q('1') },
          { row: row('1'), value: q('2') },
        ],
        row('1'),
      ).status,
    ).toBe('invalid-input');
    expect(solveGramLinear([{ row: row('1+sqrt(2)+sqrt(3)+sqrt(5)+sqrt(7)+sqrt(11)'), value: q('1') }], row('1')).status).toBe(
      'unsupported-arithmetic',
    );
    expect(
      solveGramLinear(
        Array.from({ length: 7 }, () => ({ row: row('1'), value: q('1') })),
        row('1'),
      ).status,
    ).toBe('invalid-input');
  });
});
