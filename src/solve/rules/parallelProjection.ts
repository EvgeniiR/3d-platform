import { incrementalParallelProjection } from './incrementalParallelProjection';
import { parallelProjectionHypotheses, uniqueProjectionPremises } from './parallelProjectionSchemas';
import { definitionOutputs, definitionPrerequisites, definitionWitnesses } from '../definitions/declarations';
/** Parallel projection is used only through explicit intersections and incidence/parallel premises. */
import { auxiliaryDefinitionMatches, canonicalLine, stableKey } from '../claim/identity';
import { holds } from '../claim/truth';
import type { Claim, RuleBinding, RuleView, ProofSnapshot, LineRef } from '../claim/types';
import { RAD_ONE, radSub } from '../../math/rad';
import { direction, existence, makeRule, result } from './pilotIncidence';

function* requested<K extends RuleBinding['kind']>(view: RuleView, kind: K): Iterable<Extract<RuleBinding, { kind: K }>> {
  for (const binding of view.requestedBindings ?? []) {
    if (!view.spend()) return;
    if (binding.kind === kind) yield binding as Extract<RuleBinding, { kind: K }>;
  }
}
const constructionParallelPlaneIntersection = makeRule({
  id: 'construction.parallel-plane-intersection',
  family: 'construction',
  chapter: 'parallelism',
  cost: 0,
  print: 'step',
  *bindings(view) {
    yield* requested(view, 'construction.parallel-plane-intersection');
  },
  hypotheses(s, b, facts) {
    const record = s.planes[b.plane],
      d = s.points[b.point]?.definition;
    if (
      !record ||
      !('triple' in record) ||
      d?.kind !== 'parallel-plane-intersection' ||
      s.points[b.point]?.origin !== 'auxiliary' ||
      !direction(s, [b.through, b.point]) ||
      !auxiliaryDefinitionMatches(b.point, d, { kind: d.kind, through: b.through, direction: b.direction, plane: record.triple })
    )
      return null;
    const exists = existence(s, [b.through, ...b.direction, ...record.triple], facts);
    return (
      exists &&
      uniqueProjectionPremises([
        ...definitionPrerequisites({ kind: d.kind, through: b.through, direction: b.direction, plane: record.triple }, b.plane),
        ...exists,
      ])
    );
  },
  conclude(s, b) {
    const carrier = s.planes[b.plane];
    if (!carrier || !('triple' in carrier)) return null;
    return {
      outputs: definitionOutputs(
        b.point,
        { kind: 'parallel-plane-intersection', through: b.through, direction: b.direction, plane: carrier.triple },
        b.plane,
      ),
      introduces: [b.point],
    };
  },
});
export const projectionParallelDivision = makeRule({
  id: 'projection.parallel-division',
  theorem: {
    inverse: incrementalParallelProjection,
    reads: ['division', 'on-line', 'parallel-directions', 'not-parallel-directions', 'in-plane', 'not-in-plane'],
  },
  family: 'planimetry',
  chapter: 'parallelism',
  cost: 1,
  print: 'step',
  *bindings(view) {
    yield* requested(view, 'projection.parallel-division');
  },
  hypotheses: parallelProjectionHypotheses,
  conclude(_s, b, p) {
    const d = p[0];
    return d.kind === 'division'
      ? result(
          { kind: 'division', point: b.foot, a: b.firstFoot, b: b.secondFoot, t: d.a === b.a ? d.t : radSub(RAD_ONE, d.t) },
          { kind: 'on-line', point: b.foot, line: [b.firstFoot, b.secondFoot] },
        )
      : null;
  },
});
export const projectionParallelLine = makeRule({
  id: 'projection.parallel-line',
  theorem: {
    inverse: incrementalParallelProjection,
    reads: ['division', 'on-line', 'parallel-directions', 'not-parallel-directions', 'in-plane', 'not-in-plane'],
  },
  family: 'stereometry',
  chapter: 'parallelism',
  cost: 1,
  print: 'step',
  *bindings(view) {
    yield* requested(view, 'projection.parallel-line');
  },
  hypotheses: parallelProjectionHypotheses,
  conclude: (_s, b) => result({ kind: 'on-line', point: b.foot, line: [b.firstFoot, b.secondFoot] }),
});
export const projectionParallelSegment = makeRule({
  id: 'projection.parallel-segment',
  theorem: {
    inverse: incrementalParallelProjection,
    reads: ['division', 'on-line', 'parallel-directions', 'not-parallel-directions', 'in-plane', 'not-in-plane'],
  },
  family: 'stereometry',
  chapter: 'parallelism',
  cost: 1,
  print: 'step',
  *bindings(view) {
    yield* requested(view, 'projection.parallel-segment');
  },
  hypotheses: parallelProjectionHypotheses,
  // The target-plane connectors and parallel original segment certify this parallelogram's projected side.
  conclude: (_s, b) =>
    result(
      { kind: 'equal-directed-segments', first: b.first, second: b.second },
      { kind: 'parallel-directions', first: b.second, second: b.reference },
    ),
});
function replacementCollinearPremises(
  s: ProofSnapshot,
  b: Extract<RuleBinding, { kind: 'incidence.replace-collinear' }>,
): readonly Claim[] | null {
  return direction(s, [b.triangle[0], b.point])
    ? [
        { kind: 'noncollinear', triangle: b.triangle },
        { kind: 'on-line', point: b.point, line: [b.triangle[0], b.triangle[1]] },
      ]
    : null;
}
function* replacementCollinearBindings(view: RuleView): Iterable<Extract<RuleBinding, { kind: 'incidence.replace-collinear' }>> {
  yield* requested(view, 'incidence.replace-collinear');
  const triangles: Extract<Claim, { kind: 'noncollinear' }>[] = [],
    members = new Map<string, Set<string>>();
  for (const { claim } of view.facts) {
    if (!view.spend()) return;
    if (claim.kind === 'noncollinear') triangles.push(claim);
    if (claim.kind === 'on-line') {
      const key = stableKey(canonicalLine(claim.line)),
        points = members.get(key) ?? new Set<string>();
      points.add(claim.point);
      members.set(key, points);
    }
  }
  for (const { triangle } of triangles)
    for (let first = 0; first < 3; first++)
      for (let second = 0; second < 3; second++) {
        if (!view.spend()) return;
        if (first === second) continue;
        const third = 3 - first - second,
          edge: LineRef = [triangle[first], triangle[second]],
          key = stableKey(canonicalLine(edge));
        for (const point of members.get(key) ?? []) {
          if (!view.spend()) return;
          if (point === edge[0] || point === triangle[third]) continue;
          const binding = { kind: 'incidence.replace-collinear' as const, triangle: [edge[0], edge[1], triangle[third]] as const, point };
          if (replacementCollinearPremises(view.snapshot, binding)) yield binding;
        }
      }
}
const incidenceReplaceCollinear = makeRule({
  id: 'incidence.replace-collinear',
  theorem: {
    forwardFacts: ['noncollinear', 'on-line'],
    reads: ['noncollinear', 'on-line'],
    outputKinds: ['noncollinear'],
    outputs: (binding) => [{ kind: 'noncollinear', triangle: [binding.triangle[0], binding.point, binding.triangle[2]] }],
    dependencies: (binding) => ({ points: [...binding.triangle, binding.point], planes: [] }),
  },
  family: 'definition',
  chapter: 'planimetry',
  cost: 0,
  bindings: replacementCollinearBindings,
  hypotheses: replacementCollinearPremises,
  conclude: (_s, b) => result({ kind: 'noncollinear', triangle: [b.triangle[0], b.point, b.triangle[2]] }),
});
const replacementCarrierPremises = (b: Extract<RuleBinding, { kind: 'incidence.replace-carrier' }>) =>
  uniqueProjectionPremises(
    [b.point, ...b.line]
      .filter((point) => !b.carrier.includes(point))
      .map((point) => ({ kind: 'on-line' as const, point, line: b.carrier })),
  );
function* replacementCarrierBindings(view: RuleView): Iterable<Extract<RuleBinding, { kind: 'incidence.replace-carrier' }>> {
  yield* requested(view, 'incidence.replace-carrier');
  const groups = new Map<string, { carrier: LineRef; points: Set<string> }>();
  for (const { claim } of view.facts) {
    if (!view.spend()) return;
    if (claim.kind !== 'on-line') continue;
    const carrier = canonicalLine(claim.line),
      key = stableKey(carrier),
      group = groups.get(key) ?? { carrier, points: new Set(carrier) };
    group.points.add(claim.point);
    groups.set(key, group);
  }
  for (const { carrier, points } of groups.values()) {
    const domain = [...points];
    for (let first = 0; first < domain.length; first++)
      for (let second = first + 1; second < domain.length; second++) {
        if (!view.spend()) return;
        const line: LineRef = [domain[first], domain[second]];
        if (!direction(view.snapshot, line) || stableKey(canonicalLine(line)) === stableKey(carrier)) continue;
        for (const point of domain) {
          if (!view.spend()) return;
          if (line.includes(point)) continue;
          yield { kind: 'incidence.replace-carrier', point, line, carrier };
        }
      }
  }
}
export const incidenceReplaceCarrier = makeRule({
  id: 'incidence.replace-carrier',
  theorem: {
    forwardFacts: ['on-line'],
    outputKinds: ['on-line'],
    reads: ['on-line'],
    outputs: (binding) => [{ kind: 'on-line', point: binding.point, line: binding.line }],
    dependencies: (binding) => ({ points: [binding.point, ...binding.line, ...binding.carrier], planes: [] }),
  },
  backwardKinds: ['on-line'],
  *backward(view) {
    if (view.goal.kind !== 'on-line') return;
    const { point, line } = view.goal,
      candidates = new Map<string, readonly [string, string]>();
    for (const id of [point, ...line]) {
      if (!view.spend()) return;
      const definition = view.snapshot.points[id]?.definition;
      if (!definition) continue;
      for (const witness of definitionWitnesses(id, definition))
        if (witness.kind === 'on-line') candidates.set(stableKey(canonicalLine(witness.line)), witness.line);
    }
    for (const [key, carrier] of candidates) {
      if (!view.spend()) return;
      if (key === stableKey(canonicalLine(line))) continue;
      const binding = { kind: 'incidence.replace-carrier' as const, point, line, carrier };
      if (view.geometricScreening && ![point, ...line].every((id) => holds(view.snapshot, { kind: 'on-line', point: id, line: carrier })))
        continue;
      yield { binding, premises: replacementCarrierPremises(binding), conditions: [] };
    }
  },
  family: 'definition',
  chapter: 'foundations',
  cost: 0,
  bindings: replacementCarrierBindings,
  hypotheses(s, b) {
    return direction(s, b.line) ? replacementCarrierPremises(b) : null;
  },
  conclude: (_s, b) => result({ kind: 'on-line', point: b.point, line: b.line }),
});
export const PARALLEL_PROJECTION_RULES = [
  constructionParallelPlaneIntersection,
  projectionParallelDivision,
  projectionParallelLine,
  projectionParallelSegment,
  incidenceReplaceCollinear,
  incidenceReplaceCarrier,
] as const;
