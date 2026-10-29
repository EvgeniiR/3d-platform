/** Typed line-pair distance readings; exact realization only rejects invalid carriers. */
import { RAD_ONE, RAD_ZERO, radDiv, radFromInt, radMul, radSign, radSub, type Rad } from '../../math/rad';
import { compare, stableKey } from '../claim/identity';
import { incrementalDistanceRoots } from './incrementalDistances';
import type { AngleTarget, Claim, LineRef, RuleView } from '../claim/types';
import { parallelRelation } from './parallelTransport';
import { direction, findClaim, line, makeRule, orthogonal, planeNormal, result, sameLine } from './pilotIncidence';

type LineAngle = Extract<Claim, { kind: 'angle' }> & { readonly target: Extract<AngleTarget, { kind: 'lines' }> };
type Parallel = Extract<Claim, { kind: 'parallel-directions' | 'equal-directed-segments' }>;
const key = (carrier: LineRef) => stableKey(line(...carrier));
const tetraKey = (points: readonly string[]) => stableKey([...points].sort(compare));
const pairMatches = (first: LineRef, second: LineRef, a: LineRef, b: LineRef) =>
  (sameLine(first, a) && sameLine(second, b)) || (sameLine(first, b) && sameLine(second, a));
const nonparallelAngle = (facts: readonly Claim[], first: LineRef, second: LineRef) =>
  findClaim(
    facts,
    'angle',
    (claim): claim is LineAngle =>
      claim.target.kind === 'lines' &&
      pairMatches(first, second, claim.target.first, claim.target.second) &&
      radSign(claim.value.cosSquared) >= 0 &&
      radSign(radSub(RAD_ONE, claim.value.cosSquared)) > 0,
  );
const measured = (facts: readonly Claim[], carrier: LineRef) =>
  findClaim(facts, 'length-sq', (claim) => sameLine(claim.segment, carrier) && radSign(claim.value) > 0);
const member = (point: string, carrier: LineRef): Claim => ({ kind: 'on-line', point, line: carrier });
const contained = (carrier: LineRef, plane: string): Claim => ({ kind: 'line-in-plane', line: carrier, plane });
const distance = (first: LineRef, second: LineRef, value: Rad) => result({ kind: 'distance-between-lines-sq', first, second, value });
function append<K, V>(map: Map<K, V[]>, k: K, value: V) {
  const group = map.get(k) ?? [];
  group.push(value);
  map.set(k, group);
}

/** Charged fact joins name carriers; no native point quadruple enumeration or coordinate lookup. */
function index(view: RuleView) {
  const requested = new Set<string>(),
    members = new Map<string, Set<string>>(),
    normals = new Map<string, LineRef[]>(),
    planes = new Map<string, string[]>(),
    relations = new Map<string, LineRef[]>(),
    parallels: Parallel[] = [],
    angles: LineAngle[] = [],
    nonparallels: Extract<Claim, { kind: 'not-parallel-directions' }>[] = [],
    lengths: Extract<Claim, { kind: 'length-sq' }>[] = [],
    lineDistances = new Map<string, Extract<Claim, { kind: 'distance-to-line-sq' }>[]>(),
    planeDistances = new Map<string, Extract<Claim, { kind: 'distance-sq' }>[]>(),
    volumes = new Set<string>();
  for (const carrier of view.requestedLines ?? []) {
    if (!view.spend()) return null;
    requested.add(key(carrier));
  }
  for (const { claim } of [...view.facts].sort((a, b) => compare(a.key, b.key))) {
    if (!view.spend()) return null;
    if (claim.kind === 'on-line') {
      const group = members.get(key(claim.line)) ?? new Set<string>();
      group.add(claim.point);
      members.set(key(claim.line), group);
    }
    if (claim.kind === 'line-in-plane') append(planes, key(claim.line), claim.plane);
    if (claim.kind === 'length-sq' && radSign(claim.value) > 0) lengths.push(claim);
    if (claim.kind === 'distance-to-line-sq') append(lineDistances, key(claim.line), claim);
    if (claim.kind === 'distance-sq') append(planeDistances, claim.plane, claim);
    if (claim.kind === 'tetra-volume-sq' && radSign(claim.value) > 0) volumes.add(tetraKey(claim.tetra));
    if (claim.kind === 'angle' && claim.target.kind === 'lines' && radSign(radSub(RAD_ONE, claim.value.cosSquared)) > 0)
      angles.push(claim as LineAngle);
    if (claim.kind === 'not-parallel-directions') nonparallels.push(claim);
    if (claim.kind === 'parallel-directions' || claim.kind === 'equal-directed-segments') parallels.push(claim);
    if (claim.kind === 'orthogonal-directions' || claim.kind === 'parallel-directions' || claim.kind === 'equal-directed-segments')
      for (const [a, b] of [
        [claim.first, claim.second],
        [claim.second, claim.first],
      ] as const) {
        if (!view.spend()) return null;
        append(claim.kind === 'orthogonal-directions' ? normals : relations, key(a), line(...b));
      }
  }
  return {
    members,
    normals,
    planes,
    relations,
    parallels,
    angles,
    nonparallels,
    lengths,
    lineDistances,
    planeDistances,
    volumes,
    allows: (a: LineRef, b: LineRef) => !requested.size || (requested.has(key(a)) && requested.has(key(b))),
  };
}

const distanceLinesCommonPerpendicular = makeRule({
  id: 'distance.lines-common-perpendicular',
  theorem: {
    inverse: incrementalDistanceRoots,
    outputKinds: ['distance-between-lines-sq'],
    reads: ['on-line', 'length-sq', 'orthogonal-directions'],
    outputs: (binding) => [{ kind: 'distance-between-lines-sq', first: binding.first, second: binding.second }],
    dependencies: (binding) => ({ points: [...binding.first, ...binding.second, binding.p, binding.q], planes: [] }),
  },
  family: 'definition',
  chapter: 'perpendicularity',
  cost: 0,
  *bindings(view) {
    const facts = index(view);
    if (!facts) return;
    for (const length of facts.lengths)
      for (const [p, q] of [length.segment, [length.segment[1], length.segment[0]]] as const)
        for (const first of facts.normals.get(key(length.segment)) ?? [])
          for (const second of facts.normals.get(key(length.segment)) ?? []) {
            if (!view.spend()) return;
            if (facts.allows(first, second) && facts.members.get(key(first))?.has(p) && facts.members.get(key(second))?.has(q))
              yield { kind: 'distance.lines-common-perpendicular', first, second, p, q };
          }
  },
  hypotheses(snapshot, { first, second, p, q }, facts) {
    const length = measured(facts, [p, q]);
    return length && [first, second, [p, q] as const].every((carrier) => direction(snapshot, carrier))
      ? [member(p, first), member(q, second), length, orthogonal([p, q], first), orthogonal([p, q], second)]
      : null;
  },
  conclude(_snapshot, { first, second }, premises) {
    const length = premises[2];
    return length.kind === 'length-sq' ? distance(first, second, length.value) : null;
  },
});

const distanceLinesParallel = makeRule({
  id: 'distance.lines-parallel',
  theorem: {
    inverse: incrementalDistanceRoots,
    outputKinds: ['distance-between-lines-sq'],
    reads: ['on-line', 'parallel-directions', 'distance-to-line-sq'],
    outputs: (binding) => [{ kind: 'distance-between-lines-sq', first: binding.first, second: binding.second }],
    dependencies: (binding) => ({ points: [...binding.first, ...binding.second, binding.point], planes: [] }),
  },
  family: 'stereometry',
  chapter: 'parallelism',
  cost: 1,
  *bindings(view) {
    const facts = index(view);
    if (!facts) return;
    for (const relation of facts.parallels)
      for (const [a, b] of [
        [relation.first, relation.second],
        [relation.second, relation.first],
      ] as const) {
        if (!view.spend()) return;
        const first = line(...a),
          second = line(...b);
        if (!facts.allows(first, second)) continue;
        for (const measured of facts.lineDistances.get(key(first)) ?? []) {
          if (!view.spend()) return;
          if (facts.members.get(key(second))?.has(measured.point))
            yield { kind: 'distance.lines-parallel', first, second, point: measured.point };
        }
      }
  },
  hypotheses(snapshot, { first, second, point }, facts) {
    const relation = parallelRelation(facts, first, second),
      metric = findClaim(
        facts,
        'distance-to-line-sq',
        (claim) => claim.point === point && sameLine(claim.line, first) && radSign(claim.value) >= 0,
      );
    return relation && metric && [first, second].every((carrier) => direction(snapshot, carrier))
      ? [relation, member(point, second), metric]
      : null;
  },
  conclude(_snapshot, { first, second }, premises) {
    const metric = premises[2];
    return metric.kind === 'distance-to-line-sq' ? distance(first, second, metric.value) : null;
  },
});

const distanceLinesCoplanar = makeRule({
  id: 'distance.lines-coplanar',
  theorem: {
    inverse: incrementalDistanceRoots,
    outputKinds: ['distance-between-lines-sq'],
    reads: ['line-in-plane', 'angle'],
    outputs: (binding) => [{ kind: 'distance-between-lines-sq', first: binding.first, second: binding.second }],
    dependencies: (binding) => ({ points: [...binding.first, ...binding.second], planes: [binding.plane] }),
  },
  family: 'definition',
  chapter: 'perpendicularity',
  cost: 0,
  *bindings(view) {
    const facts = index(view);
    if (!facts) return;
    for (const {
      target: { first, second },
    } of facts.angles)
      for (const plane of facts.planes.get(key(first)) ?? []) {
        if (!view.spend()) return;
        if (facts.allows(first, second) && facts.planes.get(key(second))?.includes(plane))
          yield { kind: 'distance.lines-coplanar', first, second, plane };
      }
  },
  hypotheses(snapshot, { first, second, plane }, facts) {
    const angle = nonparallelAngle(facts, first, second);
    return angle && planeNormal(snapshot, plane) && [first, second].every((carrier) => direction(snapshot, carrier))
      ? [contained(first, plane), contained(second, plane), angle]
      : null;
  },
  conclude: (_snapshot, { first, second }) => distance(first, second, RAD_ZERO),
});

const distanceLinesPlane = makeRule({
  id: 'distance.lines-plane',
  theorem: {
    inverse: incrementalDistanceRoots,
    outputKinds: ['distance-between-lines-sq'],
    reads: ['line-in-plane', 'on-line', 'parallel-directions', 'angle', 'not-parallel-directions', 'distance-sq'],
    outputs: (binding) => [{ kind: 'distance-between-lines-sq', first: binding.first, second: binding.second }],
    dependencies: (binding) => ({
      points: [...binding.first, ...binding.second, ...binding.carrier, binding.point],
      planes: [binding.plane],
    }),
  },
  family: 'stereometry',
  chapter: 'parallelism',
  cost: 1,
  *bindings(view) {
    const facts = index(view);
    if (!facts) return;
    const pairs: { first: LineRef; second: LineRef }[] = facts.angles.map((angle) => angle.target);
    // A nonparallel pair may name the actual in-plane carrier before its parallel transport.
    for (const relation of facts.nonparallels) {
      pairs.push(relation);
      for (const [first, carrier] of [
        [relation.first, relation.second],
        [relation.second, relation.first],
      ])
        for (const second of facts.relations.get(key(carrier)) ?? []) {
          if (!view.spend()) return;
          pairs.push({ first, second });
        }
    }
    for (const pair of pairs)
      for (const [a, b] of [
        [pair.first, pair.second],
        [pair.second, pair.first],
      ] as const) {
        if (!view.spend()) return;
        const first = line(...a),
          second = line(...b);
        if (!facts.allows(first, second)) continue;
        for (const carrier of facts.relations.get(key(second)) ?? [])
          for (const plane of facts.planes.get(key(first)) ?? []) {
            if (!view.spend()) return;
            if (!facts.planes.get(key(carrier))?.includes(plane)) continue;
            for (const metric of facts.planeDistances.get(plane) ?? []) {
              if (!view.spend()) return;
              if (facts.members.get(key(second))?.has(metric.point))
                yield { kind: 'distance.lines-plane', first, second, plane, carrier, point: metric.point };
            }
          }
      }
  },
  hypotheses(snapshot, { first, second, plane, carrier, point }, facts) {
    const relation = parallelRelation(facts, second, carrier),
      angle =
        nonparallelAngle(facts, first, second) ??
        findClaim(
          facts,
          'not-parallel-directions',
          (claim) => pairMatches(first, second, claim.first, claim.second) || pairMatches(first, carrier, claim.first, claim.second),
        ),
      metric = findClaim(facts, 'distance-sq', (claim) => claim.point === point && claim.plane === plane && radSign(claim.value) >= 0);
    return relation && angle && metric && planeNormal(snapshot, plane) && [first, second, carrier].every((c) => direction(snapshot, c))
      ? [contained(first, plane), contained(carrier, plane), relation, member(point, second), angle, metric]
      : null;
  },
  conclude(_snapshot, { first, second }, premises) {
    const metric = premises[5];
    return metric.kind === 'distance-sq' ? distance(first, second, metric.value) : null;
  },
});

const distanceLinesVolume = makeRule({
  id: 'distance.lines-volume',
  theorem: {
    inverse: incrementalDistanceRoots,
    outputKinds: ['distance-between-lines-sq'],
    reads: ['tetra-volume-sq', 'length-sq', 'angle'],
    outputs: (binding) => [{ kind: 'distance-between-lines-sq', first: binding.first, second: binding.second }],
    dependencies: (binding) => ({ points: [...binding.first, ...binding.second], planes: [] }),
  },
  family: 'formula',
  chapter: 'volumes',
  cost: 1,
  print: 'step',
  *bindings(view) {
    const facts = index(view);
    if (!facts) return;
    for (const {
      target: { first, second },
    } of facts.angles) {
      if (!view.spend()) return;
      if (facts.allows(first, second) && facts.volumes.has(tetraKey([...first, ...second])))
        yield { kind: 'distance.lines-volume', first, second };
    }
  },
  hypotheses(snapshot, { first, second }, facts) {
    if (new Set([...first, ...second]).size !== 4 || ![first, second].every((carrier) => direction(snapshot, carrier))) return null;
    const volume = findClaim(
        facts,
        'tetra-volume-sq',
        (claim) => tetraKey(claim.tetra) === tetraKey([...first, ...second]) && radSign(claim.value) > 0,
      ),
      a = measured(facts, first),
      b = measured(facts, second),
      angle = nonparallelAngle(facts, first, second);
    return volume && a && b && angle ? [volume, a, b, angle] : null;
  },
  conclude(_snapshot, { first, second }, premises) {
    const [volume, a, b, angle] = premises;
    if (volume.kind !== 'tetra-volume-sq' || a.kind !== 'length-sq' || b.kind !== 'length-sq' || angle.kind !== 'angle') return null;
    const sineSquared = radSub(RAD_ONE, angle.value.cosSquared),
      value = radDiv(radMul(radFromInt(36), volume.value), radMul(radMul(a.value, b.value), sineSquared));
    return value && radSign(value) > 0 ? distance(first, second, value) : null;
  },
});

export const SKEW_DISTANCE_RULES = [
  distanceLinesCommonPerpendicular,
  distanceLinesParallel,
  distanceLinesCoplanar,
  distanceLinesPlane,
  distanceLinesVolume,
] as const;
