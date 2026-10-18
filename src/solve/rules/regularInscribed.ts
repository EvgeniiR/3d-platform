/** An angle subtending a diameter of the regular polygon's circumcircle is right. */
import { compare } from '../claim/identity';
import { RAD_ZERO } from '../../math/rad';
import type { Cycle, LineRef } from '../claim/types';
import { direction, line, makeRule, result } from './pilotIncidence';

function diametric(cycle: Cycle, diameter: LineRef): boolean {
  const n = cycle.length,
    [a, b] = diameter.map((point) => cycle.indexOf(point));
  return [4, 6, 8, 12].includes(n) && new Set(cycle).size === n && a >= 0 && b >= 0 && Math.abs(a - b) === n / 2;
}

export const regularInscribedRightAngle = makeRule({
  id: 'regular.inscribed-right-angle',
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  *bindings(view) {
    for (const { claim } of [...view.facts].sort((a, b) => compare(a.key, b.key))) {
      if (!view.spend()) return;
      if (claim.kind !== 'regular-polygon' || ![4, 6, 8, 12].includes(claim.cycle.length)) continue;
      const { cycle } = claim;
      for (let i = 0; i < cycle.length / 2; i++) {
        const diameter = line(cycle[i], cycle[i + cycle.length / 2]);
        for (const vertex of [...cycle].sort(compare)) {
          if (!view.spend()) return;
          if (!diameter.includes(vertex)) yield { kind: 'regular.inscribed-right-angle', cycle, diameter, vertex };
        }
      }
    }
  },
  hypotheses(snapshot, { cycle, diameter, vertex }) {
    if (
      !diametric(cycle, diameter) ||
      !cycle.includes(vertex) ||
      diameter.includes(vertex) ||
      !direction(snapshot, [vertex, diameter[0]]) ||
      !direction(snapshot, [vertex, diameter[1]])
    )
      return null;
    return [{ kind: 'regular-polygon', cycle }];
  },
  conclude: (_snapshot, { diameter: [a, b], vertex }) =>
    result(
      { kind: 'orthogonal-directions', first: line(vertex, a), second: line(vertex, b) },
      { kind: 'angle', target: { kind: 'rays', at: vertex, first: a, second: b }, value: { cosSquared: RAD_ZERO, cosSign: 0 } },
    ),
});
