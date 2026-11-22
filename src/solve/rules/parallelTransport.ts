import { congruentMetricInverse } from './congruentMetricInverse';
import { equalSegmentObligation } from './metricTransferSchema';
import { incrementalPositions } from './positionInverse';
import { incrementalPerpendicular } from './perpendicularInverse';
import { compare, factKey, stableKey } from '../claim/identity';
import type { Claim, LineRef } from '../claim/types';
import { radEq, radFromInt, radDiv, radSign } from '../../math/rad';
import { demandedPerpendicularPairs, direction, findClaim, line, makeRule, orthogonal, result, sameLine } from './pilotIncidence';

const HALF = radDiv(radFromInt(1), radFromInt(2))!;
const lineKey = (value: LineRef): string => stableKey(line(...value));
type Translation = Extract<Claim, { kind: 'equal-directed-segments' }>;
type Relation = Extract<Claim, { kind: 'parallel-directions' | 'equal-directed-segments' }>;

function directedPairs(first: LineRef, second: LineRef): readonly (readonly [LineRef, LineRef])[] {
  const reverseFirst: LineRef = [first[1], first[0]],
    reverseSecond: LineRef = [second[1], second[0]];
  return (
    [
      [first, second],
      [second, first],
      [reverseFirst, reverseSecond],
      [reverseSecond, reverseFirst],
    ] as const
  )
    .slice()
    .sort((a, b) => compare(stableKey(a), stableKey(b)));
}

/** Equality retains orientation; parallelism is a statement about undirected carriers. */
export function parallelRelation(facts: readonly Claim[], first: LineRef, second: LineRef): Relation | undefined {
  return facts.find(
    (claim): claim is Relation =>
      (claim.kind === 'parallel-directions' || claim.kind === 'equal-directed-segments') &&
      ((sameLine(claim.first, first) && sameLine(claim.second, second)) ||
        (sameLine(claim.first, second) && sameLine(claim.second, first))),
  );
}

export const parallelMidpointTransfer = makeRule({
  id: 'parallel.midpoint-transfer',
  theorem: {
    inverse: incrementalPositions,
    outputKinds: ['equal-directed-segments', 'parallel-directions'],
    reads: ['division', 'equal-directed-segments'],
    backwardFacts: true,
    forwardFacts: true,
    outputs: (binding) => [
      { kind: 'equal-directed-segments', first: [binding.h, binding.m], second: [binding.a, binding.p] },
      { kind: 'parallel-directions', first: [binding.h, binding.m], second: [binding.a, binding.p] },
    ],
    dependencies: (binding) => ({ points: [binding.a, binding.b, binding.p, binding.q, binding.h, binding.m], planes: [] }),
  },
  family: 'stereometry',
  chapter: 'parallelism',
  cost: 1,
  *bindings(view) {
    const midpoints = new Map<string, { point: string; key: string }[]>(),
      translations: Translation[] = [],
      changed = view.changedFacts && new Set(view.changedFacts.map((entry) => entry.key));
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind === 'equal-directed-segments') translations.push(claim);
      if (claim.kind === 'division' && radEq(claim.t, HALF)) {
        const key = lineKey([claim.a, claim.b]);
        midpoints.set(key, [...(midpoints.get(key) ?? []), { point: claim.point, key: factKey(claim) }]);
      }
    }
    for (const claim of translations)
      for (const [first, second] of directedPairs(claim.first, claim.second))
        for (const h of midpoints.get(lineKey(first)) ?? [])
          for (const m of midpoints.get(lineKey(second)) ?? []) {
            if (!view.spend()) return;
            if (changed && !changed.has(factKey(claim)) && !changed.has(h.key) && !changed.has(m.key)) continue;
            yield { kind: 'parallel.midpoint-transfer', a: first[0], b: first[1], p: second[0], q: second[1], h: h.point, m: m.point };
          }
  },
  hypotheses(snapshot, binding, facts) {
    const { a, b, p, q, h, m } = binding;
    if (
      !(
        [
          [a, b],
          [p, q],
          [h, m],
          [a, p],
        ] as const
      ).every((ends) => direction(snapshot, ends))
    )
      return null;
    // Either pair of equal directed opposite sides establishes the same translation A→P, B→Q.
    const translated = factKey({ kind: 'equal-directed-segments', first: [a, b], second: [p, q] });
    const displacement = factKey({ kind: 'equal-directed-segments', first: [a, p], second: [b, q] });
    const admitted = findClaim(facts, 'equal-directed-segments', (claim) => {
      const key = factKey(claim);
      return key === translated || key === displacement;
    });
    return admitted ? [admitted, { kind: 'division', point: h, a, b, t: HALF }, { kind: 'division', point: m, a: p, b: q, t: HALF }] : null;
  },
  conclude(_snapshot, { a, p, h, m }) {
    return result(
      { kind: 'equal-directed-segments', first: [h, m], second: [a, p] },
      { kind: 'parallel-directions', first: [h, m], second: [a, p] },
    );
  },
});

export const parallelPerpendicularTransfer = makeRule({
  id: 'parallel.perpendicular-transfer',
  theorem: {
    forwardFacts: true,
    demandScoped: true,
    demandedBy: ['line-perp-plane'],
    inverse: incrementalPerpendicular,
    outputKinds: ['orthogonal-directions'],
    reads: ['parallel-directions', 'equal-directed-segments', 'orthogonal-directions'],
    outputs: (binding) => {
      return [{ kind: 'orthogonal-directions', first: binding.normal, second: binding.second }];
    },
    dependencies: (binding) => ({ points: [...binding.first, ...binding.second, ...binding.normal], planes: [] }),
  },
  family: 'stereometry',
  chapter: 'perpendicularity',
  cost: 1,
  bound: {
    domain: ({ snapshot }, { first, second, normal }) => [first, second, normal].every((ends) => !!direction(snapshot, ends)),
    *select(view, { first, second, normal }) {
      const perpendicular = view.lookup(orthogonal(first, normal));
      if (!perpendicular) return;
      // The old first relation is one of these alternatives; replay sees only that witness.
      for (const kind of ['parallel-directions', 'equal-directed-segments'] as const) {
        if (!view.spend()) return;
        for (const relation of view.matching(
          kind,
          (claim) =>
            (sameLine(claim.first, first) && sameLine(claim.second, second)) ||
            (sameLine(claim.first, second) && sameLine(claim.second, first)),
        )) {
          if (!view.spend()) return;
          yield [relation, perpendicular];
        }
      }
    },
  },
  *bindings(view) {
    const relations: Relation[] = [],
      normals = new Map<string, { normal: LineRef; key: string }[]>(),
      changed = view.changedFacts && new Set(view.changedFacts.map((entry) => entry.key));
    for (const { claim, key: fact } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind === 'parallel-directions' || claim.kind === 'equal-directed-segments') relations.push(claim);
      if (claim.kind === 'orthogonal-directions')
        for (const [carrier, normal] of [
          [claim.first, claim.second],
          [claim.second, claim.first],
        ] as const) {
          const key = lineKey(carrier);
          normals.set(key, [...(normals.get(key) ?? []), { normal, key: fact }]);
        }
    }
    const wanted = view.demandedOutputs && demandedPerpendicularPairs(view);
    for (const claim of relations)
      for (const [first, second] of [
        [claim.first, claim.second],
        [claim.second, claim.first],
      ] as const)
        for (const { normal, key } of normals.get(lineKey(first)) ?? []) {
          // Semi-naive join: unchanged relation/normal pairs already ran in this authenticated domain.
          if (wanted ? !wanted(second, normal) : changed && !changed.has(factKey(claim)) && !changed.has(key)) continue;
          if (!view.spend()) return;
          yield { kind: 'parallel.perpendicular-transfer', first: line(...first), second: line(...second), normal: line(...normal) };
        }
  },
  hypotheses(snapshot, { first, second, normal }, facts) {
    const parallel = parallelRelation(facts, first, second);
    return parallel && [first, second, normal].every((ends) => direction(snapshot, ends)) ? [parallel, orthogonal(first, normal)] : null;
  },
  conclude: (_snapshot, { second, normal }) => result(orthogonal(second, normal)),
});

export const metricEqualSegment = makeRule({
  id: 'metric.equal-segment',
  backwardKinds: ['length-sq'],
  *backward(view) {
    if (view.goal.kind !== 'length-sq') return;
    const relations = view.factsOfKind
      ? [...view.factsOfKind('equal-directed-segments'), ...view.factsOfKind('equal-length')]
      : (view.facts ?? []);
    if (!view.spend()) return;
    // Scanning the relations for the goal's segment is cheap; only an equality that concerns the goal is a proposal that costs.
    for (const relation of relations) {
      if (relation.kind !== 'equal-directed-segments' && relation.kind !== 'equal-length') continue;
      for (const [first, second] of [
        [relation.first, relation.second],
        [relation.second, relation.first],
      ] as const)
        if (sameLine(second, view.goal.segment) && !sameLine(first, second)) {
          if (!view.spend()) return;
          const obligation = equalSegmentObligation(first, second, relation);
          if (obligation) yield obligation;
        }
    }
  },
  theorem: {
    inverse: congruentMetricInverse,
    backwardFacts: ['equal-directed-segments', 'equal-length'],
    outputKinds: ['length-sq'],
    reads: ['equal-directed-segments', 'equal-length', 'length-sq', 'orthogonal-directions'],
    outputs: (binding) => {
      return [{ kind: 'length-sq', segment: binding.second }];
    },
    dependencies: (binding) => ({ points: [...binding.first, ...binding.second], planes: [] }),
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  bound: {
    domain: ({ snapshot }, binding) => !!direction(snapshot, binding.first) && !!direction(snapshot, binding.second),
    *select(view, binding) {
      for (const length of view.matchingShape(
        { kind: 'length-sq', segment: binding.first },
        (claim) => claim.kind === 'length-sq' && radSign(claim.value) > 0,
      ))
        for (const kind of ['equal-directed-segments', 'equal-length'] as const)
          for (const relation of view.matching(
            kind,
            (claim) =>
              (sameLine(claim.first, binding.first) && sameLine(claim.second, binding.second)) ||
              (sameLine(claim.first, binding.second) && sameLine(claim.second, binding.first)),
          )) {
            if (!view.spend()) return;
            yield [relation, length];
          }
    },
  },
  *bindings(view) {
    const translations: (Translation | Extract<Claim, { kind: 'equal-length' }>)[] = [],
      measured = new Set<string>();
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind === 'equal-directed-segments' || claim.kind === 'equal-length') translations.push(claim);
      if (claim.kind === 'length-sq' && radSign(claim.value) > 0) measured.add(lineKey(claim.segment));
    }
    for (const claim of translations)
      for (const [first, second] of [
        [claim.first, claim.second],
        [claim.second, claim.first],
      ] as const) {
        if (!view.spend()) return;
        if (measured.has(lineKey(first))) yield { kind: 'metric.equal-segment', first: line(...first), second: line(...second) };
      }
  },
  hypotheses(snapshot, { first, second }, facts) {
    const matches = (claim: Translation | Extract<Claim, { kind: 'equal-length' }>) =>
      equalSegmentObligation(first, second, claim) !== null;
    const translation = findClaim(facts, 'equal-directed-segments', matches) ?? findClaim(facts, 'equal-length', matches);
    const metric = findClaim(facts, 'length-sq', (claim) => sameLine(claim.segment, first) && radSign(claim.value) > 0);
    return translation && metric && direction(snapshot, first) && direction(snapshot, second) ? [translation, metric] : null;
  },
  conclude(_snapshot, { second }, premises) {
    const metric = premises[1];
    return metric.kind === 'length-sq' ? result({ kind: 'length-sq', segment: second, value: metric.value }) : null;
  },
});

/** If one of two parallel lines is perpendicular to a plane, so is the other. */
export const perpendicularParallelNormal = makeRule({
  id: 'perpendicular.parallel-normal',
  theorem: {
    forwardFacts: true,
    inverse: incrementalPerpendicular,
    outputKinds: ['line-perp-plane'],
    reads: ['parallel-directions', 'equal-directed-segments', 'line-perp-plane'],
    outputs: (binding) => {
      return [{ kind: 'line-perp-plane', line: binding.line, plane: binding.plane }];
    },
    dependencies: (binding) => ({ points: [...binding.line, ...binding.normal], planes: [binding.plane] }),
  },
  family: 'stereometry',
  chapter: 'perpendicularity',
  cost: 1,
  print: 'step',
  bound: {
    domain: ({ snapshot }, { line: carrier, normal }) => [carrier, normal].every((ends) => !!direction(snapshot, ends)),
    *select(view, { line: carrier, normal, plane }) {
      const perpendicular = view.lookup({ kind: 'line-perp-plane', line: line(...normal), plane });
      if (!perpendicular) return;
      for (const kind of ['parallel-directions', 'equal-directed-segments'] as const) {
        if (!view.spend()) return;
        for (const relation of view.matching(
          kind,
          (claim) =>
            (sameLine(claim.first, carrier) && sameLine(claim.second, normal)) ||
            (sameLine(claim.first, normal) && sameLine(claim.second, carrier)),
        )) {
          if (!view.spend()) return;
          yield [relation, perpendicular];
        }
      }
    },
  },
  *bindings(view) {
    // Semi-naive join over an index of the perpendicular lines: unchanged relation/normal pairs already ran in this domain.
    const changed = view.changedFacts && new Set(view.changedFacts.map((entry) => entry.key));
    const relations: { claim: Relation; key: string }[] = [],
      normals = new Map<string, { claim: Extract<Claim, { kind: 'line-perp-plane' }>; key: string }[]>();
    for (const { claim, key } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind === 'parallel-directions' || claim.kind === 'equal-directed-segments') relations.push({ claim, key });
      if (claim.kind === 'line-perp-plane') {
        const at = lineKey(claim.line);
        normals.set(at, [...(normals.get(at) ?? []), { claim, key }]);
      }
    }
    for (const { claim: relation, key } of relations)
      for (const [carrier, normal] of [
        [relation.first, relation.second],
        [relation.second, relation.first],
      ] as const)
        for (const perpendicular of normals.get(lineKey(normal)) ?? []) {
          if (changed && !changed.has(key) && !changed.has(perpendicular.key)) continue;
          if (!view.spend()) return;
          yield {
            kind: 'perpendicular.parallel-normal',
            line: line(...carrier),
            normal: line(...normal),
            plane: perpendicular.claim.plane,
          };
        }
  },
  hypotheses(snapshot, { line: carrier, normal, plane }, facts) {
    const parallel = parallelRelation(facts, carrier, normal);
    const perpendicular = findClaim(facts, 'line-perp-plane', (claim) => sameLine(claim.line, normal) && claim.plane === plane);
    return parallel && perpendicular && [carrier, normal].every((ends) => direction(snapshot, ends)) ? [parallel, perpendicular] : null;
  },
  conclude: (_snapshot, { line: carrier, plane }) => result({ kind: 'line-perp-plane', line: line(...carrier), plane }),
});
