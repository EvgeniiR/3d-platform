/** Six equilateral central triangles determine the directed chords of a regular hexagon. */
import { radEq, radFromInt, radFromRat } from '../../math/rad';
import { rat } from '../../math/rational';
import { factKey } from '../claim/identity';
import type { Claim, Cycle } from '../claim/types';
import { boundPremises, makeRule, result, sameLine } from './pilotIncidence';

const HALF = radFromRat(rat(1, 2));
const regular = (cycle: Cycle): Claim => ({ kind: 'regular-polygon', cycle });
const valid = (cycle: Cycle) => cycle.length === 6 && new Set(cycle).size === 6;

export const regularHexagonDirections = makeRule({
  id: 'regular.hexagon-directions',
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  *bindings(view) {
    const seen = new Set<string>();
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind !== 'regular-polygon' || !valid(claim.cycle)) continue;
      const key = factKey(claim);
      if (seen.has(key)) continue;
      seen.add(key);
      yield { kind: 'regular.hexagon-directions', cycle: claim.cycle };
    }
  },
  bound: {
    domain: (_view, { cycle }) => valid(cycle),
    *select(view, { cycle }) {
      const premise = boundPremises(view, [regular(cycle)]);
      if (premise) yield premise;
    },
  },
  hypotheses: (_snapshot, { cycle }) => (valid(cycle) ? [regular(cycle)] : null),
  conclude(_snapshot, { cycle }) {
    const claims: Claim[] = [];
    for (let i = 0; i < 6; i++) {
      const at = (offset: number) => cycle[(i + offset) % 6];
      claims.push(
        { kind: 'equal-directed-segments', first: [at(0), at(1)], second: [at(4), at(3)] },
        { kind: 'parallel-directions', first: [at(0), at(1)], second: [at(4), at(3)] },
        { kind: 'directed-scale', first: [at(0), at(3)], second: [at(1), at(2)], scale: radFromInt(2) },
        { kind: 'parallel-directions', first: [at(0), at(3)], second: [at(1), at(2)] },
      );
    }
    return result(...new Map(claims.map((claim) => [factKey(claim), claim])).values());
  },
});

/** Radii of the six equilateral central triangles carry the corresponding side directions. */
export const regularHexagonCentreDirections = makeRule({
  id: 'regular.hexagon-centre-directions',
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  *bindings(view) {
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind === 'polygon-centre' && valid(claim.cycle))
        yield { kind: 'regular.hexagon-centre-directions', cycle: claim.cycle, centre: claim.point };
    }
  },
  bound: {
    domain: (_view, { cycle, centre }) => valid(cycle) && !cycle.includes(centre),
    *select(view, { cycle, centre }) {
      const premises = boundPremises(view, [regular(cycle), { kind: 'polygon-centre', point: centre, cycle }]);
      if (premises) yield premises;
    },
  },
  hypotheses: (_snapshot, { cycle, centre }) =>
    valid(cycle) && !cycle.includes(centre) ? [regular(cycle), { kind: 'polygon-centre', point: centre, cycle }] : null,
  conclude(snapshot, { cycle, centre }) {
    const claims: Claim[] = [];
    const d = snapshot.points[centre]?.definition;
    const definingDiameter = d?.kind === 'midpoint' || (d?.kind === 'division' && radEq(d.t, HALF)) ? ([d.a, d.b] as const) : null;
    for (let i = 0; i < 6; i++) {
      const at = (offset: number) => cycle[(i + offset) % 6];
      // The centre's defining midpoint is an ancestor of regular.centre, never its new conclusion.
      if (!definingDiameter || !sameLine(definingDiameter, [at(0), at(3)]))
        claims.push(
          { kind: 'division', point: centre, a: at(0), b: at(3), t: HALF },
          { kind: 'on-line', point: centre, line: [at(0), at(3)] },
        );
      claims.push(
        { kind: 'equal-directed-segments', first: [centre, at(2)], second: [at(0), at(1)] },
        { kind: 'parallel-directions', first: [centre, at(2)], second: [at(0), at(1)] },
      );
    }
    return result(...new Map(claims.map((claim) => [factKey(claim), claim])).values());
  },
});
