/** The three square faces share sides, so their diagonals form an equilateral triangle. */
import { radDiv, radFromInt, radMul, radSign, radSquare } from '../../math/rad';
import { factKey } from '../claim/identity';
import type { Claim, ClaimPattern, LineRef, TrihedralCorner } from '../claim/types';
import { findClaim, makeRule, result, sameLine } from './pilotIncidence';
import { trihedralCorner, trihedralFaces } from '../claim/trihedralCorner';

function sideOf({ apex, reference }: TrihedralCorner): LineRef {
  return [apex, reference[0]];
}
export const squareFaceDiagonalArea = makeRule({
  id: 'area.square-face-diagonals',
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 2,
  print: 'step',
  theorem: {
    outputKinds: ['triangle-area-sq'],
    backwardEarly: true,
    *inverse(view) {
      if (view.goal.kind !== 'triangle-area-sq') return;
      const frame = trihedralCorner(view.snapshot().figure, view.goal.triangle);
      if (!frame) return;
      while (!view.spend()) yield { kind: 'checkpoint' };
      const squares = trihedralFaces(frame).map((cycle): Claim => ({ kind: 'square', cycle }));
      // Only open the metric goal when the source already supplies all three squares.
      const known = new Set((view.factsOfKinds?.('square') ?? []).map(factKey));
      if (!squares.every((s) => known.has(factKey(s)))) return;
      const premises: ClaimPattern[] = [...squares, { kind: 'length-sq', segment: sideOf(frame) }];
      yield { kind: 'row', obligation: { binding: { kind: 'area.square-face-diagonals', ...frame }, premises, conditions: [] } };
    },
    backwardFacts: ['square'],
    outputs: (b) => [{ kind: 'triangle-area-sq', triangle: b.reference }],
  },
  *bindings(view) {
    for (const b of view.requestedBindings ?? []) {
      if (!view.spend()) return;
      if (b.kind === 'area.square-face-diagonals') yield b;
    }
  },
  hypotheses(_snapshot, b, facts) {
    if (new Set([b.apex, ...b.reference, ...b.opposite]).size !== 7) return null;
    const edge = findClaim(facts, 'length-sq', (c) => sameLine(c.segment, sideOf(b)) && radSign(c.value) > 0);
    return edge ? [...trihedralFaces(b).map((cycle): Claim => ({ kind: 'square', cycle })), edge] : null;
  },
  conclude(_snapshot, b, premises) {
    const edge = premises[3];
    if (edge.kind !== 'length-sq') return null;
    return result({
      kind: 'triangle-area-sq',
      triangle: b.reference,
      value: radDiv(radMul(radFromInt(3), radSquare(edge.value)), radFromInt(4))!,
    });
  },
});
