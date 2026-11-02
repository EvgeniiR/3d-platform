/** The area of a trapezoid from its four measured sides: the height of the triangle that a translated leg cuts off. */
import { radAdd, radDiv, radFromInt, radMul, radSign, radSqrt, radSquare, radSub } from '../../math/rad';
import type { Claim, LineRef, RuleBinding, Square } from '../claim/types';
import { holds } from '../claim/truth';
import { canonicalLine } from '../claim/identity';
import { boundPremises, findClaim, makeRule, result, sameLine } from './pilotIncidence';

type Binding = Extract<RuleBinding, { kind: 'section.area-trapezoid' }>;
const convex = (cycle: Square): Claim => ({ kind: 'convex-polygon', cycle });
const sides = (cycle: Square): LineRef[] => cycle.map((point, at) => [point, cycle[(at + 1) % 4]]);

/** The base at `at` and the opposite one, and the two legs between them, when the binding names two opposite sides. */
function roles({ cycle, bases }: Binding): { bases: [LineRef, LineRef]; legs: [LineRef, LineRef] } | null {
  if (new Set(cycle).size !== 4) return null;
  const edge = sides(cycle),
    first = edge.findIndex((side) => sameLine(side, bases[0])),
    second = edge.findIndex((side) => sameLine(side, bases[1]));
  if (first < 0 || second < 0 || (first + 2) % 4 !== second) return null;
  return { bases: [edge[first], edge[second]], legs: [edge[(first + 1) % 4], edge[(first + 3) % 4]] };
}
const positive = (claims: readonly Claim[], segment: LineRef) =>
  findClaim(claims, 'length-sq', (claim) => sameLine(claim.segment, segment) && radSign(claim.value) > 0);

function hypotheses(binding: Binding, facts: readonly Claim[]): readonly Claim[] | null {
  const found = roles(binding);
  if (!found) return null;
  const measured = [...found.bases, ...found.legs].map((segment) => positive(facts, segment));
  if (measured.some((claim) => !claim)) return null;
  return [convex(binding.cycle), { kind: 'parallel-directions', first: found.bases[0], second: found.bases[1] }, ...(measured as Claim[])];
}

/** S² of a trapezoid with squared bases a², b² and squared legs c², d²: ((a+b)/2)² times the squared height of the cut-off triangle. */
function areaSquare(a2: Parameters<typeof radAdd>[0], b2: typeof a2, c2: typeof a2, d2: typeof a2) {
  const product = radSqrt(radMul(a2, b2));
  if (!product) return null;
  const sum = radAdd(radAdd(a2, b2), radMul(radFromInt(2), product)),
    gap = radSub(radAdd(a2, b2), radMul(radFromInt(2), product));
  if (radSign(gap) <= 0) return null;
  // The leg c and the translated leg d cut off a triangle with the side a−b; its height over that side is the height.
  const projection = radSub(radAdd(gap, c2), d2);
  const offset = radDiv(radSquare(projection), radMul(radFromInt(4), gap));
  if (!offset) return null;
  const height = radSub(c2, offset);
  if (radSign(height) <= 0) return null;
  return radDiv(radMul(sum, height), radFromInt(4));
}

export const sectionAreaTrapezoid = makeRule({
  id: 'section.area-trapezoid',
  backwardKinds: ['polygon-area-sq'],
  *backward(view) {
    const goal = view.goal;
    if (goal.kind !== 'polygon-area-sq' || goal.cycle.length !== 4 || new Set(goal.cycle).size !== 4) return;
    const cycle = goal.cycle as Square;
    for (let at = 0; at < 2; at++) {
      if (!view.spend()) return;
      const bases: [LineRef, LineRef] = [
        [cycle[at], cycle[(at + 1) % 4]],
        [cycle[(at + 2) % 4], cycle[(at + 3) % 4]],
      ];
      const parallel = { kind: 'parallel-directions' as const, first: bases[0], second: bases[1] };
      if (!holds(view.snapshot, parallel)) continue;
      yield {
        binding: { kind: 'section.area-trapezoid', cycle, bases },
        conditions: [],
        premises: [
          { kind: 'convex-polygon', cycle },
          parallel,
          ...[...bases, [cycle[(at + 1) % 4], cycle[(at + 2) % 4]] as LineRef, [cycle[(at + 3) % 4], cycle[at]] as LineRef].map(
            (segment) => ({ kind: 'length-sq' as const, segment: canonicalLine(segment) }),
          ),
        ],
      };
    }
  },
  theorem: {
    outputs: (binding) => [{ kind: 'polygon-area-sq', cycle: binding.cycle }],
    dependencies: (binding) => ({ points: [...binding.cycle], planes: [] }),
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 2,
  print: 'step',
  *bindings(view) {
    for (const binding of view.requestedBindings ?? []) {
      if (!view.spend()) return;
      if (binding.kind === 'section.area-trapezoid') yield binding;
    }
  },
  bound: {
    domain: (_view, binding) => !!roles(binding),
    *select(view, binding) {
      const found = roles(binding);
      if (!found) return;
      const fixed = boundPremises(view, [
        convex(binding.cycle),
        { kind: 'parallel-directions', first: found.bases[0], second: found.bases[1] },
      ]);
      if (!fixed) return;
      const lengths = [...found.bases, ...found.legs].map((segment) =>
        view.matching('length-sq', (claim) => sameLine(claim.segment, segment) && radSign(claim.value) > 0),
      );
      for (const a of lengths[0])
        for (const b of lengths[1])
          for (const c of lengths[2])
            for (const d of lengths[3]) {
              if (!view.spend()) return;
              yield [...fixed, a, b, c, d];
            }
    },
  },
  hypotheses: (_snapshot, binding, facts) => hypotheses(binding, facts),
  conclude(_snapshot, binding, premises) {
    const [a, b, c, d] = premises.slice(2);
    if (a.kind !== 'length-sq' || b.kind !== 'length-sq' || c.kind !== 'length-sq' || d.kind !== 'length-sq') return null;
    const value = areaSquare(a.value, b.value, c.value, d.value);
    return value && radSign(value) > 0 ? result({ kind: 'polygon-area-sq', cycle: binding.cycle, value }) : null;
  },
});
