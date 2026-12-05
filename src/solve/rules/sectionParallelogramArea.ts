/** Ordinary rhombus diagonals and the cosine-area formula from proved side lengths. */
import { radAdd, radDiv, radFromInt, radMul, radSign, radSquare, radSub } from '../../math/rad';
import type { Claim, Square, RuleBinding } from '../claim/types';
import { vAdd, vEq } from '../../math/vec3';
import { holds, resolvePoint } from '../claim/truth';
import { factKey } from '../claim/identity';
import { polygonMetricProposals, openPolygonMetric } from './polygonMetricProposals';
import { boundPremises, findClaim, makeRule, result, sameLine } from './pilotIncidence';
const shape = (cycle: Square, property: 'parallelogram' | 'rhombus' | 'rectangle'): Claim => ({ kind: 'shape', cycle, property });
const convex = (cycle: Square): Claim => ({ kind: 'convex-polygon', cycle });
export const sectionRhombusDiagonals = makeRule({
  id: 'section.rhombus-diagonals',
  backwardKinds: ['orthogonal-directions'],
  theorem: { backwardFacts: ['convex-polygon'] },
  *backward(view) {
    const goal = view.goal;
    if (goal.kind !== 'orthogonal-directions') return;
    const { first, second } = goal;
    const cycle: Square = [first[0], second[0], first[1], second[1]];
    if (new Set(cycle).size !== 4 || !view.spend()) return;
    // Rhombus diagonals share a midpoint. Screen before subscribing to the checked convex polygons.
    const [a, b, c, d] = cycle.map((point) => resolvePoint(view.snapshot, point));
    if (a && b && c && d && !vEq(vAdd(a, c), vAdd(b, d))) return;
    for (const claim of view.factsOfKind?.('convex-polygon') ?? view.facts ?? []) {
      if (!view.spend()) return;
      if (claim.kind !== 'convex-polygon' || factKey(claim) !== factKey(convex(cycle))) continue;
      const rhombus = shape(cycle, 'rhombus');
      if (holds(view.snapshot, rhombus))
        yield { binding: { kind: 'section.rhombus-diagonals', cycle }, premises: [claim, rhombus], conditions: [] };
      return;
    }
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  *bindings(v) {
    for (const b of v.requestedBindings ?? []) {
      if (!v.spend()) return;
      if (b.kind === 'section.rhombus-diagonals') yield b;
    }
  },
  bound: {
    domain: (_v, b) => new Set(b.cycle).size === 4,
    *select(v, b) {
      const p = boundPremises(v, [convex(b.cycle), shape(b.cycle, 'rhombus')]);
      if (p) yield p;
    },
  },
  hypotheses: (_s, b) => (new Set(b.cycle).size === 4 ? [convex(b.cycle), shape(b.cycle, 'rhombus')] : null),
  conclude: (_s, b) => result({ kind: 'orthogonal-directions', first: [b.cycle[0], b.cycle[2]], second: [b.cycle[1], b.cycle[3]] }),
});
function parallelogramHypotheses(
  b: Extract<RuleBinding, { kind: 'section.area-parallelogram' }>,
  f: readonly Claim[],
): readonly Claim[] | null {
  if (new Set(b.cycle).size !== 4) return null;
  const [a, c, d] = b.cycle;
  const side = (x: string, y: string) => findClaim(f, 'length-sq', (c) => sameLine(c.segment, [x, y]) && radSign(c.value) > 0);
  const u = side(a, c),
    v = side(c, d),
    w = side(a, d);
  return u && v && w ? [convex(b.cycle), shape(b.cycle, 'parallelogram'), u, v, w] : null;
}
export const sectionAreaParallelogram = makeRule({
  id: 'section.area-parallelogram',
  backwardKinds: ['polygon-area-sq'],
  *backward(view) {
    const goal = view.goal;
    if (goal.kind !== 'polygon-area-sq' || goal.cycle.length !== 4 || new Set(goal.cycle).size !== 4) return;
    const cycle = goal.cycle as Square;
    if (!view.spend() || !holds(view.snapshot, shape(cycle, 'parallelogram'))) return;
    // A rectangle has its own shorter area row, so the sides and a diagonal come early only for an oblique parallelogram.
    if (view.early && holds(view.snapshot, shape(cycle, 'rectangle'))) return;
    const binding = { kind: 'section.area-parallelogram', cycle } as const;
    const premises = parallelogramHypotheses(binding, polygonMetricProposals(view.snapshot, cycle, [], view.spend));
    if (premises) yield { binding, premises: premises.map(openPolygonMetric), conditions: [] };
  },
  theorem: {
    backwardEarly: true,
    outputs: (binding) => {
      return [{ kind: 'polygon-area-sq', cycle: binding.cycle }];
    },
    dependencies: (binding) => ({ points: [...binding.cycle], planes: [] }),
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 2,
  print: 'step',
  *bindings(v) {
    for (const b of v.requestedBindings ?? []) {
      if (!v.spend()) return;
      if (b.kind === 'section.area-parallelogram') yield b;
    }
  },
  bound: {
    domain: (_v, b) => new Set(b.cycle).size === 4,
    *select(v, b) {
      const [a, c, d] = b.cycle;
      const p = boundPremises(v, [convex(b.cycle), shape(b.cycle, 'parallelogram')]);
      if (!p) return;
      const side = (x: string, y: string) => v.matching('length-sq', (c) => sameLine(c.segment, [x, y]) && radSign(c.value) > 0);
      for (const u of side(a, c))
        for (const w of side(c, d))
          for (const z of side(a, d)) {
            if (!v.spend()) return;
            yield [...p, u, w, z];
          }
    },
  },
  hypotheses: (_s, b, f) => parallelogramHypotheses(b, f),
  conclude(_s, b, p) {
    const [u, v, w] = p.slice(2);
    if (u.kind !== 'length-sq' || v.kind !== 'length-sq' || w.kind !== 'length-sq') return null;
    const value = radSub(radMul(u.value, v.value), radDiv(radSquare(radSub(radAdd(u.value, v.value), w.value)), radFromInt(4))!);
    return radSign(value) > 0 ? result({ kind: 'polygon-area-sq', cycle: b.cycle, value }) : null;
  },
});
export const SECTION_PARALLELOGRAM_AREA_RULES = [sectionRhombusDiagonals, sectionAreaParallelogram] as const;
