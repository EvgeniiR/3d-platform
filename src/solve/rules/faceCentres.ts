/** Centre theorems use retained semantic premises, independently of native source topology. */
import { radDiv, radEq, radFromInt } from '../../math/rad';
import { factKey } from '../claim/identity';
import type { Claim, RuleRegistry, Triple } from '../claim/types';
import { makeRule, result, sameLine } from './pilotIncidence';

const HALF = radDiv(radFromInt(1), radFromInt(2))!;
const TWO_THIRDS = radDiv(radFromInt(2), radFromInt(3))!;

export const triangleCentroidMedian = makeRule({
  id: 'centre.triangle-median',
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  *bindings(view) {
    const centres: Extract<Claim, { kind: 'triangle-centroid' }>[] = [];
    const midpoints: Extract<Claim, { kind: 'division' }>[] = [];
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind === 'triangle-centroid') centres.push(claim);
      if (claim.kind === 'division' && radEq(claim.t, HALF)) midpoints.push(claim);
    }
    for (const centre of centres)
      for (let at = 0; at < 3; at++) {
        const triangle: Triple = [centre.triangle[at], centre.triangle[(at + 1) % 3], centre.triangle[(at + 2) % 3]];
        for (const midpoint of midpoints) {
          if (!view.spend()) return;
          if (sameLine([midpoint.a, midpoint.b], [triangle[1], triangle[2]])) {
            yield { kind: 'centre.triangle-median', centre: centre.point, triangle, midpoint: midpoint.point };
            if (!view.spend()) return;
            yield {
              kind: 'centre.triangle-median',
              centre: centre.point,
              triangle: [triangle[0], triangle[2], triangle[1]],
              midpoint: midpoint.point,
            };
          }
        }
      }
  },
  hypotheses(_snapshot, binding) {
    const [a, b, c] = binding.triangle;
    if (new Set([a, b, c, binding.centre, binding.midpoint]).size !== 5) return null;
    return [
      { kind: 'triangle-centroid', point: binding.centre, triangle: binding.triangle },
      { kind: 'division', point: binding.midpoint, a: b, b: c, t: HALF },
    ];
  },
  conclude: (_snapshot, binding) =>
    result({ kind: 'division', point: binding.centre, a: binding.triangle[0], b: binding.midpoint, t: TWO_THIRDS }),
});

export const parallelogramCentreDiagonals = makeRule({
  id: 'centre.parallelogram-diagonals',
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  *bindings(view) {
    const seen = new Set<string>();
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind !== 'parallelogram-centre' || seen.has(factKey(claim))) continue;
      seen.add(factKey(claim));
      yield { kind: 'centre.parallelogram-diagonals', centre: claim.point, cycle: claim.cycle };
    }
  },
  hypotheses(_snapshot, binding) {
    if (new Set([...binding.cycle, binding.centre]).size !== 5) return null;
    return [{ kind: 'parallelogram-centre', point: binding.centre, cycle: binding.cycle }];
  },
  conclude: (_snapshot, binding) =>
    result(
      { kind: 'division', point: binding.centre, a: binding.cycle[0], b: binding.cycle[2], t: HALF },
      { kind: 'division', point: binding.centre, a: binding.cycle[1], b: binding.cycle[3], t: HALF },
    ),
});

export const faceCentreRules: RuleRegistry = Object.freeze([triangleCentroidMedian, parallelogramCentreDiagonals]);
