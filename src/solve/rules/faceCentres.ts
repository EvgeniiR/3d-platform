/** Centre theorems use retained semantic premises, independently of native source topology. */
import { RAD_ONE, radDiv, radEq, radFromInt, radSub } from '../../math/rad';
import { auxiliaryId, factKey } from '../claim/identity';
import { holds } from '../claim/truth';
import type { Claim, RuleRegistry, Triple } from '../claim/types';
import { findClaim, makeRule, result, sameLine } from './pilotIncidence';
import { diagonalMidpointTheoremConclusions } from './sectionShapes';

const HALF = radDiv(radFromInt(1), radFromInt(2))!;
const TWO_THIRDS = radDiv(radFromInt(2), radFromInt(3))!;

export const triangleCentroidMedian = makeRule({
  id: 'centre.triangle-median',
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  backwardKinds: ['division'],
  /** A centre that divides the median from a vertex in 2:1 needs the midpoint of the opposite side, which is acquired if absent. */
  *backward(view) {
    const goal = view.goal;
    if (goal.kind !== 'division' || !view.spend()) return;
    const definition = view.snapshot.points[goal.point]?.definition;
    if (definition?.kind !== 'face-center' || definition.definition !== 'triangle-medians') return;
    for (const [vertex, end, share] of [
      [goal.a, goal.b, goal.t],
      [goal.b, goal.a, radSub(RAD_ONE, goal.t)],
    ] as const) {
      const opposite = definition.refs.filter((point) => point !== vertex);
      if (opposite.length !== 2 || !radEq(share, TWO_THIRDS) || opposite.includes(end)) continue;
      const [first, second] = opposite;
      const sides = auxiliaryId({ kind: 'midpoint', a: first, b: second });
      const midpoint = view.snapshot.points[end]
        ? holds(view.snapshot, { kind: 'division', point: end, a: first, b: second, t: HALF })
        : end === sides;
      if (!midpoint || !view.spend()) continue;
      const binding = { kind: 'centre.triangle-median', centre: goal.point, triangle: [vertex, first, second], midpoint: end } as const;
      yield {
        binding,
        premises: [
          { kind: 'triangle-centroid', point: goal.point, triangle: binding.triangle },
          { kind: 'division', point: end, a: first, b: second, t: HALF },
        ],
        conditions: [],
      };
    }
  },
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
  conclude: (_snapshot, { cycle, centre }) => result(...diagonalMidpointTheoremConclusions({ cycle, point: centre })),
});

function provedMedians(triangle: Triple, first: string, second: string, facts: readonly Claim[]) {
  const [a, b, c] = triangle;
  if (new Set([a, b, c, first, second]).size !== 5) return null;
  const midpoint = (point: string, x: string, y: string) =>
    findClaim(facts, 'division', (claim) => claim.point === point && radEq(claim.t, HALF) && sameLine([claim.a, claim.b], [x, y]));
  const shape: Claim = { kind: 'noncollinear', triangle };
  const triangleFact = facts.find((claim) => factKey(claim) === factKey(shape));
  const outer = midpoint(first, b, c);
  const inner = midpoint(second, a, c);
  return triangleFact && outer && inner ? [triangleFact, outer, inner] : null;
}

/** The existence part of the centroid theorem authorizes the meeting of the two medians. */
export const centreMediansNonparallel = makeRule({
  id: 'centre.medians-nonparallel',
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 0,
  print: 'inline',
  *bindings(view) {
    for (const binding of view.requestedBindings ?? []) {
      if (!view.spend()) return;
      if (binding.kind === 'centre.medians-nonparallel') yield binding;
    }
  },
  hypotheses(_snapshot, { triangle, first, second }, facts) {
    return provedMedians(triangle, first, second, facts);
  },
  conclude: (_snapshot, { triangle, first, second }) =>
    result({ kind: 'not-parallel-directions', first: [triangle[0], first], second: [triangle[1], second] }),
});

/**
 * Two medians of a triangle, drawn from two vertices to the midpoints of the opposite sides, meet at one point that divides
 * each of them 2:1 from its vertex; a point on both medians is that point.
 */
export const centreMediansCross = makeRule({
  id: 'centre.medians-cross',
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  *bindings(view) {
    for (const binding of view.requestedBindings ?? []) {
      if (!view.spend()) return;
      if (binding.kind === 'centre.medians-cross') yield binding;
    }
  },
  hypotheses(_snapshot, { point, triangle, first, second }, facts) {
    const [a, b] = triangle;
    if ([...triangle, first, second].includes(point)) return null;
    const medians = provedMedians(triangle, first, second, facts);
    const member = (carrier: [string, string]) =>
      findClaim(facts, 'on-line', (claim) => claim.point === point && sameLine(claim.line, carrier));
    const onFirst = member([a, first]),
      onSecond = member([b, second]);
    return medians && onFirst && onSecond ? [...medians, onFirst, onSecond] : null;
  },
  conclude: (_snapshot, { point, triangle, first, second }) =>
    result(
      { kind: 'division', point, a: triangle[0], b: first, t: TWO_THIRDS },
      { kind: 'division', point, a: triangle[1], b: second, t: TWO_THIRDS },
    ),
});

export const faceCentreRules: RuleRegistry = Object.freeze([triangleCentroidMedian, parallelogramCentreDiagonals]);
