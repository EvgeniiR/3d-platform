/** Adjacent interior ray angles of an ordered parallelogram are supplementary. */
import { RAD_ONE, radSign, radSub } from '../../math/rad';
import { makeRule, findClaim, result } from './pilotIncidence';
import { factKey } from '../claim/identity';
export const parallelogramSupplement = makeRule({
  id: 'angle.parallelogram-supplement',
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  *bindings(view) {
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind === 'shape' && claim.property === 'parallelogram' && claim.cycle.length === 4)
        for (let i = 0; i < 4; i++)
          yield {
            kind: 'angle.parallelogram-supplement',
            cycle: [claim.cycle[i], claim.cycle[(i + 1) % 4], claim.cycle[(i + 2) % 4], claim.cycle[(i + 3) % 4]],
          };
    }
  },
  hypotheses(_snapshot, { cycle }, facts) {
    if (new Set(cycle).size !== 4) return null;
    const [a, b, , d] = cycle;
    const shape = findClaim(
      facts,
      'shape',
      (c) =>
        c.property === 'parallelogram' &&
        factKey({ kind: 'convex-polygon', cycle: c.cycle }) === factKey({ kind: 'convex-polygon', cycle }),
    );
    const angle = findClaim(
      facts,
      'angle',
      (c) =>
        c.target.kind === 'rays' &&
        c.target.at === a &&
        ((c.target.first === b && c.target.second === d) || (c.target.first === d && c.target.second === b)) &&
        radSign(radSub(RAD_ONE, c.value.cosSquared)) > 0,
    );
    return shape && angle ? [shape, angle] : null;
  },
  conclude(_snapshot, { cycle }, premises) {
    const angle = premises[1];
    return angle.kind === 'angle'
      ? result({
          kind: 'angle',
          target: { kind: 'rays', at: cycle[1], first: cycle[0], second: cycle[2] },
          value: { cosSquared: angle.value.cosSquared, cosSign: angle.value.cosSign === 0 ? 0 : angle.value.cosSign === 1 ? -1 : 1 },
        })
      : null;
  },
});
