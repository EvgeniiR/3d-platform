/** Cube isometries preserve the two chord groups of a six-edge midpoint section. */
import { RAD_ONE, radDiv, radEq, radFromInt } from '../../math/rad';
import { factKey } from '../claim/identity';
import type { Claim, Cycle, LineRef, ProofSnapshot, RuleBinding, Square } from '../claim/types';
import { sectionNativeFaces } from './sectionIncidence';
import { boundPremises, makeRule, result, sameLine } from './pilotIncidence';

type Binding = Extract<RuleBinding, { kind: 'section.cube-midpoint-chords' }>;
type Pair = readonly [LineRef, LineRef];
const HALF = radDiv(RAD_ONE, radFromInt(2))!;
const permutations = [
  [0, 1, 2],
  [0, 2, 1],
  [1, 0, 2],
  [1, 2, 0],
  [2, 0, 1],
  [2, 1, 0],
];
const edgeKey = (edge: readonly number[]) => [...edge].sort((a, b) => a - b).join(',');
const pairKey = (pair: readonly (readonly number[])[]) => pair.map(edgeKey).sort().join('|');

function selected(snapshot: ProofSnapshot, binding: Binding, facts: readonly Claim[]) {
  const figure = snapshot.figure,
    cycle = binding.cycle;
  if (figure?.kind !== 'box' || cycle.length !== 6 || new Set(cycle).size !== 6) return null;
  const native = sectionNativeFaces(figure);
  const boundary = facts.find((claim) => factKey(claim) === factKey({ kind: 'section-boundary', plane: binding.plane, cycle }));
  const squares = native.map((face) =>
    facts.find((claim) => claim.kind === 'square' && factKey(claim) === factKey({ kind: 'square', cycle: face as Square })),
  );
  if (!boundary || squares.some((claim) => !claim)) return null;
  const vertices = [...figure.bottom, ...figure.top];
  const bits = [0, 1, 3, 2, 4, 5, 7, 6];
  const labels = new Map(vertices.map((point, index) => [point, bits[index]]));
  const edges = native.flatMap((face) => face.map((point, index): LineRef => [point, face[(index + 1) % face.length]]));
  const divisions = cycle.map((point) =>
    facts.find(
      (claim): claim is Extract<Claim, { kind: 'division' }> =>
        claim.kind === 'division' &&
        claim.point === point &&
        radEq(claim.t, HALF) &&
        edges.some((edge) => sameLine(edge, [claim.a, claim.b])),
    ),
  );
  if (divisions.some((claim) => !claim)) return null;
  const roles = divisions.map((claim): LineRef => [claim!.a, claim!.b]);
  const side: Pair = [roles[0], roles[1]],
    diagonal: Pair = [roles[0], roles[2]];
  if (!side[0].some((point) => side[1].includes(point))) return null;
  const axis = (edge: LineRef) => labels.get(edge[0])! ^ labels.get(edge[1])!;
  if (diagonal[0].some((point) => diagonal[1].includes(point)) || axis(diagonal[0]) === axis(diagonal[1])) return null;
  const orbit = (reference: Pair, target: Pair): boolean => {
    const expected = pairKey(target.map((edge) => edge.map((point) => labels.get(point)!)));
    // Every vertex image and permutation of its three incident axes gives one of the 48 cube isometries.
    for (let origin = 0; origin < 8; origin++)
      for (const permutation of permutations) {
        const image = reference.map((edge) =>
          edge.map((point) => {
            const value = labels.get(point)!;
            return permutation.reduce((mapped, sourceAxis, targetAxis) => mapped | (((value >> sourceAxis) & 1) << targetAxis), 0) ^ origin;
          }),
        );
        if (pairKey(image) === expected) return true;
      }
    return false;
  };
  for (let index = 1; index < cycle.length; index++)
    if (
      !orbit(side, [roles[index], roles[(index + 1) % cycle.length]]) ||
      !orbit(diagonal, [roles[index], roles[(index + 2) % cycle.length]])
    )
      return null;
  return [boundary, ...squares.map((claim) => claim!), ...divisions.map((claim) => claim!)];
}
function conclusions(cycle: Cycle): readonly Claim[] {
  return cycle.slice(1).flatMap((point, index): Claim[] => [
    { kind: 'equal-length', first: [cycle[0], cycle[1]], second: [point, cycle[(index + 2) % cycle.length]] },
    { kind: 'equal-length', first: [cycle[0], cycle[2]], second: [point, cycle[(index + 3) % cycle.length]] },
  ]);
}
export const cubeMidpointChords = makeRule({
  id: 'section.cube-midpoint-chords',
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 2,
  print: 'step',
  theorem: {
    backwardEarly: true,
    *inverse(view) {
      if (view.goal.kind !== 'equal-length') return;
      const goal = factKey(view.goal);
      const facts = view.facts?.() ?? [];
      for (const boundary of view.factsOfKinds?.('section-boundary') ?? facts) {
        if (!view.spend()) return;
        if (boundary.kind !== 'section-boundary' || !conclusions(boundary.cycle).some((claim) => factKey(claim) === goal)) continue;
        const binding = { kind: 'section.cube-midpoint-chords' as const, plane: boundary.plane, cycle: boundary.cycle };
        const premises = selected(view.snapshot(), binding, facts);
        if (premises) yield { kind: 'row' as const, obligation: { binding, premises, conditions: [] } };
      }
    },
    outputKinds: ['equal-length'],
    reads: ['section-boundary', 'square', 'division'],
    forwardFacts: true,
    outputs: (binding) => conclusions(binding.cycle),
    dependencies: (binding) => ({ points: binding.cycle, planes: [binding.plane] }),
  },
  *bindings(view) {
    if (view.snapshot.figure?.kind !== 'box') return;
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind === 'section-boundary' && claim.cycle.length === 6)
        yield { kind: 'section.cube-midpoint-chords', plane: claim.plane, cycle: claim.cycle };
    }
  },
  bound: {
    domain: (_view, binding) => binding.cycle.length === 6,
    *select(view, binding) {
      const claims = selected(
        view.snapshot,
        binding,
        view.facts.map((entry) => entry.claim),
      );
      const premises = claims && boundPremises(view, claims);
      if (premises) yield premises;
    },
  },
  hypotheses: selected,
  conclude: (_snapshot, binding) => result(...conclusions(binding.cycle)),
});
