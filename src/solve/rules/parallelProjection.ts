/** Parallel projection is used only through explicit intersections and incidence/parallel premises. */
import { auxiliaryId, factKey, stableKey } from '../claim/identity';
import type { Claim, LineRef, ProofSnapshot, RuleBinding, RuleView } from '../claim/types';
import { RAD_ONE, radSub } from '../../math/rad';
import { direction, existence, findClaim, makeRule, result, sameLine } from './pilotIncidence';

const member = (point: string, plane: string): Claim => ({ kind: 'in-plane', point, plane });
function* requested<K extends RuleBinding['kind']>(view: RuleView, kind: K): Iterable<Extract<RuleBinding, { kind: K }>> {
  for (const binding of view.requestedBindings ?? []) {
    if (!view.spend()) return;
    if (binding.kind === kind) yield binding as Extract<RuleBinding, { kind: K }>;
  }
}
/** A fixed point of the target plane or a proved parallel connector specifies one projection. */
function projection(s: ProofSnapshot, facts: readonly Claim[], point: string, foot: string, plane: string, axis: LineRef): Claim[] | null {
  const inside = member(foot, plane);
  if (point === foot) return [inside];
  if (!direction(s, [point, foot])) return null;
  const connector = findClaim(
    facts,
    'parallel-directions',
    (c) => (sameLine(c.first, [point, foot]) && sameLine(c.second, axis)) || (sameLine(c.second, [point, foot]) && sameLine(c.first, axis)),
  );
  if (connector) return [inside, connector];
  if (axis.includes(foot)) {
    const on = findClaim(facts, 'on-line', (c) => c.point === point && sameLine(c.line, axis));
    if (on) return [inside, on];
  }
  return null;
}
const unique = (claims: readonly Claim[]) => [...new Map(claims.map((c) => [factKey(c), c])).values()];
const axisPremises = (plane: string, axis: LineRef): Claim[] => [member(axis[0], plane), { kind: 'not-in-plane', point: axis[1], plane }];
export const constructionParallelPlaneIntersection = makeRule({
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
      auxiliaryId(d) !== b.point ||
      stableKey(d) !== stableKey({ kind: d.kind, through: b.through, direction: b.direction, plane: record.triple })
    )
      return null;
    const exists = existence(s, [b.through, ...b.direction, ...record.triple], facts);
    return exists && unique([...axisPremises(b.plane, b.direction), ...exists]);
  },
  conclude(_s, b) {
    return {
      outputs: [member(b.point, b.plane), { kind: 'parallel-directions', first: [b.through, b.point], second: b.direction }],
      introduces: [b.point],
    };
  },
});
export const projectionParallelDivision = makeRule({
  id: 'projection.parallel-division',
  family: 'planimetry',
  chapter: 'parallelism',
  cost: 1,
  print: 'step',
  *bindings(view) {
    yield* requested(view, 'projection.parallel-division');
  },
  hypotheses(s, b, facts) {
    const d = findClaim(facts, 'division', (c) => c.point === b.point && sameLine([c.a, c.b], [b.a, b.b]));
    const projections = [
      [b.a, b.firstFoot],
      [b.b, b.secondFoot],
      [b.point, b.foot],
    ].map(([p, f]) => projection(s, facts, p, f, b.plane, b.direction));
    return d && direction(s, [b.firstFoot, b.secondFoot]) && projections.every((p) => p)
      ? unique([d, ...axisPremises(b.plane, b.direction), ...projections.flatMap((p) => p!)])
      : null;
  },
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
  family: 'stereometry',
  chapter: 'parallelism',
  cost: 1,
  print: 'step',
  *bindings(view) {
    yield* requested(view, 'projection.parallel-line');
  },
  hypotheses(s, b, facts) {
    const on = { kind: 'on-line', point: b.point, line: [b.a, b.b] } as const;
    const projections = [
      [b.a, b.firstFoot],
      [b.b, b.secondFoot],
      [b.point, b.foot],
    ].map(([p, f]) => projection(s, facts, p, f, b.plane, b.direction));
    return direction(s, [b.firstFoot, b.secondFoot]) && projections.every((p) => p)
      ? unique([on, ...axisPremises(b.plane, b.direction), ...projections.flatMap((p) => p!)])
      : null;
  },
  conclude: (_s, b) => result({ kind: 'on-line', point: b.foot, line: [b.firstFoot, b.secondFoot] }),
});
export const projectionParallelSegment = makeRule({
  id: 'projection.parallel-segment',
  family: 'stereometry',
  chapter: 'parallelism',
  cost: 1,
  print: 'step',
  *bindings(view) {
    yield* requested(view, 'projection.parallel-segment');
  },
  hypotheses(s, b, facts) {
    const projections = b.first.map((p, i) => projection(s, facts, p, b.second[i], b.plane, b.direction));
    return direction(s, b.second) && projections.every((p) => p)
      ? unique([
          { kind: 'parallel-directions', first: b.first, second: b.reference },
          ...b.reference.map((p) => member(p, b.plane)),
          ...axisPremises(b.plane, b.direction),
          ...projections.flatMap((p) => p!),
        ])
      : null;
  },
  // In the plane through the original segment and either connector, the parallel
  // through its image endpoint lies in the target plane because the segment's
  // direction does. It therefore meets the other connector at its unique target
  // point. The two connectors and the two segments form a parallelogram.
  conclude: (_s, b) =>
    result(
      { kind: 'equal-directed-segments', first: b.first, second: b.second },
      { kind: 'parallel-directions', first: b.second, second: b.reference },
    ),
});
export const incidenceReplaceCollinear = makeRule({
  id: 'incidence.replace-collinear',
  family: 'definition',
  chapter: 'planimetry',
  cost: 0,
  *bindings(view) {
    yield* requested(view, 'incidence.replace-collinear');
  },
  hypotheses(s, b) {
    return direction(s, [b.triangle[0], b.point])
      ? [
          { kind: 'noncollinear', triangle: b.triangle },
          { kind: 'on-line', point: b.point, line: [b.triangle[0], b.triangle[1]] },
        ]
      : null;
  },
  conclude: (_s, b) => result({ kind: 'noncollinear', triangle: [b.triangle[0], b.point, b.triangle[2]] }),
});
export const incidenceReplaceCarrier = makeRule({
  id: 'incidence.replace-carrier',
  family: 'definition',
  chapter: 'foundations',
  cost: 0,
  *bindings(view) {
    yield* requested(view, 'incidence.replace-carrier');
  },
  hypotheses(s, b) {
    return direction(s, b.line)
      ? unique([
          ...[b.point, ...b.line]
            .filter((p) => !b.carrier.includes(p))
            .map((point) => ({ kind: 'on-line' as const, point, line: b.carrier })),
        ])
      : null;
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
