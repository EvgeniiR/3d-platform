/** An angle subtending a diameter of the regular polygon's circumcircle is right. */
import { compare, factKey } from '../claim/identity';
import { RAD_ZERO } from '../../math/rad';
import type { Cycle, LineRef, Triple } from '../claim/types';
import { figureStructure } from '../planning/structure/figureStructure';
import type { IncrementalGeometryView, IncrementalGeometryCursor } from './incrementalGeometry';
import { direction, line, makeRule, result } from './pilotIncidence';

function diametric(cycle: Cycle, diameter: LineRef): boolean {
  const n = cycle.length,
    [a, b] = diameter.map((point) => cycle.indexOf(point));
  return [4, 6, 8, 12].includes(n) && new Set(cycle).size === n && a >= 0 && b >= 0 && Math.abs(a - b) === n / 2;
}

/** Only the requested two rays choose the diameter; a regular cycle remains an original theorem obligation. */
function* inscribedInverse(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const goal = view.goal;
  let rays: Triple | undefined;
  if (goal.kind === 'orthogonal-directions') {
    const common = goal.first.filter((point) => goal.second.includes(point));
    if (common.length !== 1) return;
    const vertex = common[0];
    rays = [vertex, goal.first.find((point) => point !== vertex)!, goal.second.find((point) => point !== vertex)!];
  } else if (goal.kind === 'angle' && goal.target.kind === 'rays') {
    rays = [goal.target.at, goal.target.first, goal.target.second];
  }
  if (!rays || new Set(rays).size !== 3) return;
  const [vertex, first, second] = rays,
    diameter = line(first, second);
  const snapshot = view.snapshot();
  const cycles = new Map<string, Cycle>();
  for (const claim of view.factsOfKinds?.('regular-polygon') ?? view.facts?.() ?? []) {
    while (!view.spend()) yield { kind: 'checkpoint' };
    if (claim.kind === 'regular-polygon') cycles.set(factKey(claim), claim.cycle);
  }
  if (snapshot.figure)
    for (const ring of figureStructure(snapshot.figure).rings) {
      while (!view.spend()) yield { kind: 'checkpoint' };
      const key = factKey({ kind: 'regular-polygon', cycle: ring.cycle });
      if (ring.regular && !cycles.has(key)) cycles.set(key, ring.cycle);
    }
  for (const cycle of cycles.values()) {
    while (!view.spend()) yield { kind: 'checkpoint' };
    if (!diametric(cycle, diameter) || !cycle.includes(vertex)) continue;
    yield {
      kind: 'row',
      obligation: {
        binding: { kind: 'regular.inscribed-right-angle', cycle, diameter, vertex },
        premises: [{ kind: 'regular-polygon', cycle }],
        conditions: [],
      },
    };
  }
}

export const regularInscribedRightAngle = makeRule({
  id: 'regular.inscribed-right-angle',
  theorem: {
    inverse: inscribedInverse,
    outputKinds: ['orthogonal-directions', 'angle'],
    reads: ['regular-polygon'],
    backwardEarly: true,
    outputs: (binding) => [
      {
        kind: 'orthogonal-directions',
        first: line(binding.vertex, binding.diameter[0]),
        second: line(binding.vertex, binding.diameter[1]),
      },
      { kind: 'angle', target: { kind: 'rays', at: binding.vertex, first: binding.diameter[0], second: binding.diameter[1] } },
    ],
    dependencies: (binding) => ({ points: [...binding.cycle], planes: [] }),
  },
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
