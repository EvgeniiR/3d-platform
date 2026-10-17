import { describe, expect, it } from 'vitest';
import { auxiliaryId, factKey } from '../claim/identity';
import { holds } from '../claim/truth';
import type { Claim, Square } from '../claim/types';
import { templateScene } from '../../test/scenes';
import { createFigureSnapshot } from './figureSources';
import { line } from './pilotIncidence';
import { squareDiagonals } from './pilotSquarePyramid';

const SQUARE: Square = ['A', 'B', 'C', 'D'];
const middle = { kind: 'midpoint' as const, a: 'A', b: 'C' };
const O = auxiliaryId(middle);
const snapshot = createFigureSnapshot(
  templateScene('pyramid', { n: '4', a: '6', h: '4' }),
  [],
  {},
  { [O]: { origin: 'auxiliary', definition: middle } },
)!;
const square: Claim = { kind: 'square', cycle: SQUARE };
const centre: Claim = { kind: 'centre', point: O, square: SQUARE };
const regularCentre: Claim = { kind: 'polygon-centre', point: O, cycle: SQUARE };
const binding = { kind: 'square.diagonals', square: SQUARE, centre: O } as const;
const orthogonal = (first: [string, string], second: [string, string]): Claim => ({
  kind: 'orthogonal-directions',
  first: line(...first),
  second: line(...second),
});

describe('the diagonals of a square', () => {
  it.each([
    ['the centre of the square', centre],
    ['the regular centre of the base', regularCentre],
  ])('are perpendicular, and so are their halves through %s', (_name, premise) => {
    const result = squareDiagonals.check(snapshot, binding, [square, premise]);
    expect(result).not.toBeNull();
    expect(result!.outputs).toEqual(
      expect.arrayContaining([
        orthogonal(['A', 'C'], ['B', 'D']),
        orthogonal([O, 'A'], [O, 'B']),
        orthogonal([O, 'A'], [O, 'D']),
        orthogonal([O, 'C'], [O, 'B']),
        orthogonal([O, 'C'], [O, 'D']),
      ]),
    );
    expect(result!.outputs).toHaveLength(5);
    for (const claim of result!.outputs) expect(holds(snapshot, claim)).toBe(true);
  });

  it('needs the square and the centre, each of them', () => {
    expect(squareDiagonals.check(snapshot, binding, [centre])).toBeNull();
    expect(squareDiagonals.check(snapshot, binding, [square])).toBeNull();
    expect(squareDiagonals.check(snapshot, binding, [])).toBeNull();
  });

  it('does not take another point for the centre', () => {
    expect(squareDiagonals.check(snapshot, { ...binding, centre: 'S' }, [square, centre])).toBeNull();
    expect(squareDiagonals.check(snapshot, { ...binding, square: ['A', 'B', 'C', 'D'] }, [square, { ...centre, point: 'S' }])).toBeNull();
  });

  it('proposes its binding from either centre claim and replays it from the same hypotheses', () => {
    for (const premise of [centre, regularCentre]) {
      const facts = [square, premise].map((claim) => ({ key: factKey(claim), claim }));
      const proposed = [...squareDiagonals.propose({ snapshot, facts, spend: () => true })];
      expect(proposed.map((proposal) => proposal.binding)).toEqual([binding]);
    }
  });
});
