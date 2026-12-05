/** The midlevel of a right prism is its base translated by half a lateral edge. */
import { radFromRat } from '../../math/rad';
import { rat } from '../../math/rational';
import type { Claim, LineRef, RuleBinding } from '../claim/types';
import { boundPremises, makeRule, result } from './pilotIncidence';

type Binding = Extract<RuleBinding, { kind: 'section.hexagonal-prism-midlevel' }>;
const HALF = radFromRat(rat(1, 2));

export function hexagonalPrismMidlevelFrame({ base, upper, midpoints }: Binding) {
  const [a, , c, , e, f] = base;
  const [aTop, cTop, fTop] = upper;
  const [midpoint, first, second] = midpoints;
  const diagonal: LineRef = [aTop, e];
  const mirrored: LineRef = [a, e];
  const axis: LineRef = [c, f];
  const level: LineRef = [first, second];
  const laterals: readonly [LineRef, LineRef, LineRef] = [
    [a, aTop],
    [c, cTop],
    [f, fTop],
  ];
  return { diagonal, mirrored, axis, level, laterals, midpoint };
}

export function hexagonalPrismMidlevelPremises(binding: Binding): Claim[] | null {
  const { base, upper, midpoints, basePlane, plane } = binding;
  if (
    base.length !== 6 ||
    upper.length !== 3 ||
    midpoints.length !== 3 ||
    new Set([...base, ...upper, ...midpoints]).size !== 12 ||
    basePlane === plane
  )
    return null;
  const { diagonal, axis, laterals, midpoint } = hexagonalPrismMidlevelFrame(binding);
  return [
    { kind: 'regular-polygon', cycle: base },
    { kind: 'line-perp-plane', line: laterals[0], plane: basePlane },
    ...[base[0], base[2], base[5]].map((point): Claim => ({ kind: 'in-plane', point, plane: basePlane })),
    { kind: 'equal-directed-segments', first: laterals[0], second: laterals[1] },
    { kind: 'equal-directed-segments', first: laterals[0], second: laterals[2] },
    ...[diagonal, laterals[1], laterals[2]].map(([a, b], i): Claim => ({ kind: 'division', point: midpoints[i], a, b, t: HALF })),
    { kind: 'in-plane', point: midpoint, plane },
    { kind: 'direction-in-plane', line: axis, plane },
  ];
}

export const hexagonalPrismMidlevel = makeRule({
  id: 'section.hexagonal-prism-midlevel',
  family: 'stereometry',
  chapter: 'perpendicularity',
  cost: 4,
  print: 'step',
  bindings: () => [],
  bound: {
    domain: (_view, binding) => hexagonalPrismMidlevelPremises(binding) !== null,
    *select(view, binding) {
      const claims = hexagonalPrismMidlevelPremises(binding);
      const premises = claims && boundPremises(view, claims);
      if (premises) yield premises;
    },
  },
  hypotheses: (_snapshot, binding) => hexagonalPrismMidlevelPremises(binding),
  conclude(_snapshot, binding) {
    // Reflection in the opposite-vertex diameter exchanges the endpoints of the
    // projected diagonal. Its midpoint lies on the diameter. The common lateral
    // translation lifts the diameter and all three midpoints by the same half-edge.
    const { axis, level, midpoint } = hexagonalPrismMidlevelFrame(binding);
    return result(
      ...level.map((point): Claim => ({ kind: 'in-plane', point, plane: binding.plane })),
      { kind: 'on-line', point: midpoint, line: level },
      { kind: 'parallel-directions', first: level, second: axis },
    );
  },
});
