/** Opposite vertices of an even regular polygon lie on a diameter through its proved centre. */
import { compare } from '../claim/identity';
import type { Cycle, LineRef } from '../claim/types';
import { direction, line, makeRule, result } from './pilotIncidence';

function antipodal(cycle: Cycle, diameter: LineRef): boolean {
  const n = cycle.length,
    first = cycle.indexOf(diameter[0]),
    second = cycle.indexOf(diameter[1]);
  return [4, 6, 8, 12].includes(n) && new Set(cycle).size === n && first >= 0 && second >= 0 && Math.abs(first - second) === n / 2;
}

export const regularDiameterIncidence = makeRule({
  id: 'regular.diameter-incidence',
  family: 'definition',
  chapter: 'planimetry',
  cost: 0,
  print: 'inline',
  *bindings(view) {
    for (const { claim } of [...view.facts].sort((a, b) => compare(a.key, b.key))) {
      if (!view.spend()) return;
      if (claim.kind !== 'polygon-centre' || ![4, 6, 8, 12].includes(claim.cycle.length)) continue;
      for (let at = 0; at < claim.cycle.length / 2; at++) {
        if (!view.spend()) return;
        yield {
          kind: 'regular.diameter-incidence',
          cycle: claim.cycle,
          centre: claim.point,
          diameter: line(claim.cycle[at], claim.cycle[at + claim.cycle.length / 2]),
        };
      }
    }
  },
  hypotheses(snapshot, { cycle, centre, diameter }) {
    if (!antipodal(cycle, diameter) || cycle.includes(centre) || !direction(snapshot, diameter)) return null;
    return [
      { kind: 'regular-polygon', cycle },
      { kind: 'polygon-centre', point: centre, cycle },
    ];
  },
  conclude: (_snapshot, { centre, diameter }) => result({ kind: 'on-line', point: centre, line: line(...diameter) }),
});
