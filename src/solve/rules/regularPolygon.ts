import { theoremLength } from './theoremDeclaration';
import { RAD_ONE, RAD_ZERO, radFromRat, radFromInt, radMul, radSqrt, radSub, radNeg, radSign, radSqrtRat, type Rad } from '../../math/rad';
import { rat } from '../../math/rational';
import { compare, factKey } from '../claim/identity';
import type { Claim, Cycle } from '../claim/types';
import { findClaim, line, makeRule, result, sameLine } from './pilotIncidence';

const HALF = radFromRat(rat(1n, 2n));
// cos(360°k/n), for the non-reflex central angle; no coordinates or derived lengths.
const COSINES: Readonly<Record<number, readonly Rad[]>> = {
  3: [RAD_ONE, radNeg(HALF)],
  4: [RAD_ONE, RAD_ZERO, radNeg(RAD_ONE)],
  6: [RAD_ONE, HALF, radNeg(HALF), radNeg(RAD_ONE)],
  8: [RAD_ONE, radMul(radSqrtRat(rat(2n)), HALF), RAD_ZERO, radNeg(radMul(radSqrtRat(rat(2n)), HALF)), radNeg(RAD_ONE)],
  12: [
    RAD_ONE,
    radMul(radSqrtRat(rat(3n)), HALF),
    HALF,
    RAD_ZERO,
    radNeg(HALF),
    radNeg(radMul(radSqrtRat(rat(3n)), HALF)),
    radNeg(RAD_ONE),
  ],
};

/** This schema becomes evidence only through regular.central-angle and its typed premises. */
export function regularCentralAngleClaim(
  cycle: Cycle,
  centre: string,
  first: string,
  second: string,
): Extract<Claim, { kind: 'angle' }> | null {
  const n = cycle.length,
    a = cycle.indexOf(first),
    b = cycle.indexOf(second);
  if (!COSINES[n] || new Set(cycle).size !== n || a < 0 || b < 0 || first === second || cycle.includes(centre)) return null;
  const distance = Math.abs(a - b),
    cosine = COSINES[n][Math.min(distance, n - distance)];
  return {
    kind: 'angle',
    target: { kind: 'rays', at: centre, first, second },
    value: { cosSquared: radMul(cosine, cosine), cosSign: radSign(cosine) },
  };
}

export const regularCentralAngle = makeRule({
  id: 'regular.central-angle',
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  *bindings(view) {
    const centres: Extract<Claim, { kind: 'polygon-centre' }>[] = [];
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind === 'polygon-centre' && COSINES[claim.cycle.length]) centres.push(claim);
    }
    centres.sort((a, b) => compare(factKey(a), factKey(b)));
    for (const { cycle, point: centre } of centres) {
      const vertices = [...cycle].sort(compare);
      for (let i = 0; i < vertices.length; i++)
        for (let j = i + 1; j < vertices.length; j++) {
          if (!view.spend()) return;
          yield { kind: 'regular.central-angle', cycle, centre, first: vertices[i], second: vertices[j] };
        }
    }
  },
  hypotheses(_snapshot, binding) {
    if (!regularCentralAngleClaim(binding.cycle, binding.centre, binding.first, binding.second)) return null;
    return [
      { kind: 'regular-polygon', cycle: binding.cycle },
      { kind: 'polygon-centre', point: binding.centre, cycle: binding.cycle },
    ];
  },
  conclude(_snapshot, binding) {
    const claim = regularCentralAngleClaim(binding.cycle, binding.centre, binding.first, binding.second);
    return claim ? result(claim) : null;
  },
});

/** Cosine rule in a central isosceles triangle, using an already measured radius. */
export const regularChord = makeRule({
  id: 'regular.chord',
  theorem: {
    outputs: (binding) => {
      return [theoremLength(binding.first, binding.second)];
    },
    dependencies: (binding) => ({ points: [...binding.cycle, binding.centre, binding.first, binding.second], planes: [] }),
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  *bindings(view) {
    const centres: Extract<Claim, { kind: 'polygon-centre' }>[] = [];
    const angles = new Map<string, Extract<Claim, { kind: 'angle' }>[]>();
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind === 'polygon-centre') centres.push(claim);
      if (claim.kind === 'angle' && claim.target.kind === 'rays') {
        const group = angles.get(claim.target.at) ?? [];
        group.push(claim);
        angles.set(claim.target.at, group);
      }
    }
    centres.sort((a, b) => compare(factKey(a), factKey(b)));
    for (const { cycle, point: centre } of centres)
      for (const angle of (angles.get(centre) ?? []).sort((a, b) => compare(factKey(a), factKey(b)))) {
        if (!view.spend()) return;
        if (angle.target.kind !== 'rays') continue;
        const [first, second] = line(angle.target.first, angle.target.second);
        if (regularCentralAngleClaim(cycle, centre, first, second)) yield { kind: 'regular.chord', cycle, centre, first, second };
      }
  },
  hypotheses(_snapshot, binding, facts) {
    const angle = regularCentralAngleClaim(binding.cycle, binding.centre, binding.first, binding.second);
    if (!angle) return null;
    // One prior radius suffices: the regular polygon proves equality of its radii.
    const radiusAt = (vertex: string) =>
      findClaim(facts, 'length-sq', (claim) => radSign(claim.value) > 0 && sameLine(claim.segment, line(binding.centre, vertex)));
    const radius = radiusAt(binding.first) ?? radiusAt(binding.second);
    if (!radius) return null;
    return [
      { kind: 'regular-polygon', cycle: binding.cycle },
      { kind: 'polygon-centre', cycle: binding.cycle, point: binding.centre },
      angle,
      radius,
    ];
  },
  conclude(_snapshot, binding, premises) {
    const angle = premises[2],
      radius = premises[3];
    if (angle.kind !== 'angle' || radius.kind !== 'length-sq') return null;
    const magnitude = radSqrt(angle.value.cosSquared);
    if (!magnitude) return null;
    const cosine = radMul(radFromInt(angle.value.cosSign), magnitude);
    const value = radMul(radMul(radFromInt(2), radius.value), radSub(RAD_ONE, cosine));
    return radSign(value) > 0 ? result({ kind: 'length-sq', segment: line(binding.first, binding.second), value }) : null;
  },
});
