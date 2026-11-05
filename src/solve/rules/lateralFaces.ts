/**
 * Two small facts the angle between faces of a pyramid needs: a translation along a direction of a plane stays in the plane,
 * and two points at equal distances from the ends of a line have the same foot on it. Neither reads a coordinate.
 */
import { compare, factKey } from '../claim/identity';
import type { Claim, PointDefinition } from '../claim/types';
import { radEq, radSign } from '../../math/rad';
import { direction, findClaim, line, makeRule, orthogonal, planeNormal, result, sameLine } from './pilotIncidence';
import { parallelRelation } from './parallelTransport';

type Translation = Extract<PointDefinition, { kind: 'translation' }>;

const inPlane = (point: string, plane: string): Claim => ({ kind: 'in-plane', point, plane });
const unique = (claims: readonly Claim[]): Claim[] => [...new Map(claims.map((claim) => [factKey(claim), claim])).values()];

/**
 * A point obtained from a point of a plane by a translation whose vector is parallel to a line of that plane lies in the
 * plane (the point is the origin moved along a direction the plane contains).
 */
export const incidenceTranslationDirection = makeRule({
  id: 'incidence.translation-direction',
  theorem: {
    forwardFacts: true,
    reads: ['in-plane', 'parallel-directions', 'equal-directed-segments'],
    outputKinds: ['in-plane'],
    outputs: ({ point, plane }) => [{ kind: 'in-plane', point, plane }],
    dependencies: ({ point, origin, from, to, along, plane }) => ({ points: [point, origin, from, to, ...along], planes: [plane] }),
  },
  family: 'definition',
  chapter: 'parallelism',
  cost: 0,
  *bindings(view) {
    // Only a point defined by a translation can be bound: a figure without one reads no fact and is not charged.
    const translated = Object.entries(view.snapshot.points)
      .sort(([a], [b]) => compare(a, b))
      .filter(([, record]) => record.definition.kind === 'translation');
    if (!translated.length) return;
    const planes = new Map<string, Set<string>>(),
      relations: Extract<Claim, { kind: 'parallel-directions' | 'equal-directed-segments' }>[] = [];
    for (const { claim } of view.facts) {
      if (claim.kind !== 'in-plane' && claim.kind !== 'parallel-directions' && claim.kind !== 'equal-directed-segments') continue;
      if (!view.spend()) return;
      if (claim.kind === 'in-plane') planes.set(claim.point, (planes.get(claim.point) ?? new Set<string>()).add(claim.plane));
      if (claim.kind === 'parallel-directions' || claim.kind === 'equal-directed-segments') relations.push(claim);
    }
    for (const [point, record] of translated) {
      if (!view.spend()) return;
      const d = record.definition as Translation;
      for (const plane of [...(planes.get(d.origin) ?? [])].sort(compare))
        for (const relation of relations)
          for (const along of [relation.first, relation.second]) {
            if (!view.spend()) return;
            const other = along === relation.first ? relation.second : relation.first;
            if (sameLine(other, [d.from, d.to]) && along.every((end) => planes.get(end)?.has(plane)))
              yield {
                kind: 'incidence.translation-direction',
                point,
                origin: d.origin,
                from: d.from,
                to: d.to,
                along: line(...along),
                plane,
              };
          }
    }
  },
  hypotheses(snapshot, { point, origin, from, to, along, plane }, facts) {
    const definition = snapshot.points[point]?.definition as Translation | undefined;
    if (
      definition?.kind !== 'translation' ||
      definition.origin !== origin ||
      definition.from !== from ||
      definition.to !== to ||
      !direction(snapshot, [from, to]) ||
      !direction(snapshot, along) ||
      !planeNormal(snapshot, plane)
    )
      return null;
    const expected: Claim = { kind: 'equal-directed-segments', first: [origin, point], second: [from, to] };
    const admitted = findClaim(facts, 'equal-directed-segments', (claim) => factKey(claim) === factKey(expected));
    const relation = parallelRelation(facts, line(from, to), along);
    return admitted && relation
      ? unique([admitted, relation, inPlane(origin, plane), inPlane(along[0], plane), inPlane(along[1], plane)])
      : null;
  },
  conclude: (_snapshot, { point, plane }) => result(inPlane(point, plane)),
});

type Length = Extract<Claim, { kind: 'length-sq' }>;
const measured = (facts: readonly Claim[], a: string, b: string): Length | undefined =>
  findClaim(facts, 'length-sq', (claim) => sameLine(claim.segment, line(a, b)) && radSign(claim.value) > 0);

/**
 * The foot of a point on a line follows from its distances to the line's two ends alone: a second point at the same
 * distances from both ends (the congruent triangles on the line as their common side) has the same foot, and the same
 * distance to it as the first point once that is measured.
 */
export const projectionCommonFoot = makeRule({
  id: 'projection.common-foot',
  theorem: {
    forwardFacts: true,
    reads: ['foot-line', 'length-sq'],
    outputKinds: ['foot-line', 'orthogonal-directions', 'length-sq'],
    outputs: ({ point, line: carrier, foot }) => [
      { kind: 'foot-line', point, line: carrier, foot },
      orthogonal(line(point, foot), carrier),
      { kind: 'length-sq', segment: line(point, foot) },
    ],
    dependencies: ({ point, other, line: carrier, foot }) => ({ points: [point, other, ...carrier, foot], planes: [] }),
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  *bindings(view) {
    const feet: Extract<Claim, { kind: 'foot-line' }>[] = [],
      distances = new Map<string, Map<string, Length>>();
    // Only feet and lengths are read: the other facts are not charged, and a foot is paired with a point only when it can match.
    for (const { claim } of view.facts) {
      if (claim.kind !== 'foot-line' && claim.kind !== 'length-sq') continue;
      if (!view.spend()) return;
      if (claim.kind === 'foot-line') feet.push(claim);
      if (claim.kind === 'length-sq' && claim.segment[0] !== claim.segment[1] && radSign(claim.value) > 0)
        for (const [from, to] of [claim.segment, [claim.segment[1], claim.segment[0]]] as const)
          distances.set(from, (distances.get(from) ?? new Map<string, Length>()).set(to, claim));
    }
    for (const fact of feet) {
      if (!distances.get(fact.point)?.has(fact.foot)) continue;
      for (const [point, reach] of [...distances].sort(([a], [b]) => compare(a, b))) {
        if (point === fact.point || fact.line.includes(point) || point === fact.foot || !fact.line.every((end) => reach.has(end))) continue;
        if (!view.spend()) return;
        yield { kind: 'projection.common-foot', point, other: fact.point, line: line(...fact.line), foot: fact.foot };
      }
    }
  },
  hypotheses(snapshot, { point, other, line: carrier, foot }, facts) {
    if (point === other || carrier.includes(point) || carrier.includes(other) || point === foot) return null;
    if (!direction(snapshot, carrier) || !direction(snapshot, [point, foot]) || !direction(snapshot, [other, foot])) return null;
    const known = findClaim(facts, 'foot-line', (claim) => claim.point === other && claim.foot === foot && sameLine(claim.line, carrier));
    const sides = carrier.map((end) => [measured(facts, other, end), measured(facts, point, end)] as const);
    if (!known || sides.some(([first, second]) => !first || !second || !radEq(first.value, second.value))) return null;
    const height = measured(facts, other, foot);
    return height ? unique([known, ...sides.flatMap(([first, second]) => [first!, second!]), height]) : null;
  },
  conclude: (_snapshot, { point, line: carrier, foot }, premises) => {
    const height = premises.at(-1);
    return height?.kind === 'length-sq'
      ? result({ kind: 'foot-line', point, line: carrier, foot }, orthogonal(line(point, foot), carrier), {
          kind: 'length-sq',
          segment: line(point, foot),
          value: height.value,
        })
      : null;
  },
});

export const LATERAL_FACE_RULES = [incidenceTranslationDirection, projectionCommonFoot] as const;
