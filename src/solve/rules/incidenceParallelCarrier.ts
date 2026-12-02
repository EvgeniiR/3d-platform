/**
 * A line through a point of a plane parallel to a line of that plane lies in the plane, so every point of it does: the vertex B₁ of
 * a box lies in the plane A, D, C₁ because B₁C₁ ∥ AD, with C₁ and AD in the plane.
 */
import { compare } from '../claim/identity';
import type { Claim, LineRef } from '../claim/types';
import { direction, line, makeRule, planeNormal, result, sameLine } from './pilotIncidence';
import { parallelRelation } from './parallelTransport';

type Relation = Extract<Claim, { kind: 'parallel-directions' | 'equal-directed-segments' }>;

const inPlane = (point: string, plane: string): Claim => ({ kind: 'in-plane', point, plane });
const premises = (through: string, along: LineRef, plane: string): Claim[] => [
  ...new Map([through, ...along].map((point) => [point, inPlane(point, plane)])).values(),
];

export const incidenceParallelCarrier = makeRule({
  id: 'incidence.parallel-carrier',
  theorem: {
    forwardFacts: true,
    demandScoped: true,
    reads: ['parallel-directions', 'equal-directed-segments', 'in-plane'],
    outputKinds: ['in-plane'],
    outputs: ({ point, plane }) => [inPlane(point, plane)],
    dependencies: ({ point, through, along, plane }) => ({ points: [point, through, ...along], planes: [plane] }),
  },
  family: 'definition',
  chapter: 'parallelism',
  cost: 0,
  bound: {
    domain: ({ snapshot }, { point, through, along, plane }) =>
      !!direction(snapshot, [point, through]) && !!direction(snapshot, along) && !!planeNormal(snapshot, plane),
    *select(view, { point, through, along, plane }) {
      const members = premises(through, along, plane).map((claim) => view.lookup(claim));
      if (members.some((member) => !member)) return;
      for (const kind of ['parallel-directions', 'equal-directed-segments'] as const) {
        if (!view.spend()) return;
        for (const relation of view.matching(
          kind,
          (claim) =>
            (sameLine(claim.first, [point, through]) && sameLine(claim.second, along)) ||
            (sameLine(claim.first, along) && sameLine(claim.second, [point, through])),
        )) {
          if (!view.spend()) return;
          yield [relation, ...members] as never;
        }
      }
    },
  },
  *bindings(view) {
    const kinds = (...wanted: Claim['kind'][]) =>
      view.byKind
        ? wanted.flatMap((kind) => (view.byKind!.get(kind) ?? []).map((entry) => entry.claim))
        : view.facts.map((entry) => entry.claim);
    // A demand-scoped proposer joins only for the memberships that are open goals; without a demand every membership is a candidate.
    const demanded = view.demandedOutputs?.flatMap((goal) => (goal.kind === 'in-plane' ? [goal] : []));
    if (demanded && !demanded.length) return;
    const planes = new Set(demanded?.map((goal) => goal.plane));
    const members = new Map<string, Set<string>>(),
      relations: Relation[] = [];
    for (const claim of kinds('in-plane', 'parallel-directions', 'equal-directed-segments')) {
      if (!view.spend()) return;
      if (claim.kind === 'in-plane' && (!demanded || planes.has(claim.plane)))
        members.set(claim.plane, (members.get(claim.plane) ?? new Set<string>()).add(claim.point));
      if (claim.kind === 'parallel-directions' || claim.kind === 'equal-directed-segments') relations.push(claim);
    }
    const wanted = demanded && new Set(demanded.map((goal) => `${goal.point}\n${goal.plane}`));
    for (const [plane, inside] of [...members].sort(([a], [b]) => compare(a, b)))
      for (const relation of relations)
        for (const [carrier, along] of [
          [relation.first, relation.second],
          [relation.second, relation.first],
        ] as const) {
          if (!along.every((end) => inside.has(end))) continue;
          for (const [point, through] of [
            [carrier[0], carrier[1]],
            [carrier[1], carrier[0]],
          ] as const) {
            if (inside.has(point) || !inside.has(through) || sameLine(carrier, along)) continue;
            if (wanted && !wanted.has(`${point}\n${plane}`)) continue;
            if (!view.spend()) return;
            yield { kind: 'incidence.parallel-carrier', point, through, along: line(...along), plane };
          }
        }
  },
  hypotheses(snapshot, { point, through, along, plane }, facts) {
    if (
      !direction(snapshot, [point, through]) ||
      !direction(snapshot, along) ||
      !planeNormal(snapshot, plane) ||
      sameLine([point, through], along)
    )
      return null;
    const relation = parallelRelation(facts, line(point, through), along);
    return relation ? [relation, ...premises(through, along, plane)] : null;
  },
  conclude: (_snapshot, { point, plane }) => result(inPlane(point, plane)),
});

export const INCIDENCE_PARALLEL_RULES = [incidenceParallelCarrier] as const;
