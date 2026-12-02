import { rat } from '../../math/rational';
import { incrementalDistanceRoots } from './incrementalDistances';
import { factKey, stableKey } from '../claim/identity';
import type { Claim, LineRef } from '../claim/types';
import { radSign, radEq, radFromRat } from '../../math/rad';
import { boundPremises, direction, findClaim, line, makeRule, planeNormal, result, sameLine } from './pilotIncidence';
import { parallelRelation } from './parallelTransport';

const lineKey = (value: LineRef): string => stableKey(line(...value));
type Parallel = Extract<Claim, { kind: 'parallel-directions' | 'equal-directed-segments' }>;

export const distanceParallelLine = makeRule({
  id: 'distance.parallel-line',
  theorem: {
    inverse: incrementalDistanceRoots,
    outputKinds: ['equal-plane-distances'],
    reads: ['on-line', 'parallel-directions', 'equal-directed-segments', 'line-in-plane'],
    outputs: (binding) => [{ kind: 'equal-plane-distances', first: binding.point, second: binding.other, plane: binding.plane }],
    dependencies: (binding) => ({ points: [binding.point, binding.other, ...binding.line, ...binding.carrier], planes: [binding.plane] }),
  },
  bound: {
    domain: ({ snapshot }, { point, other, line: target, carrier, plane }) =>
      point !== other && !!direction(snapshot, target) && !!direction(snapshot, carrier) && !!planeNormal(snapshot, plane),
    *select(view, { point, other, line: target, carrier, plane }) {
      const members = boundPremises(view, [
        { kind: 'on-line', point, line: target },
        { kind: 'on-line', point: other, line: target },
        { kind: 'line-in-plane', line: carrier, plane },
      ]);
      if (!members) return;
      for (const kind of ['parallel-directions', 'equal-directed-segments'] as const)
        for (const relation of view.matching(
          kind,
          (c) => (sameLine(c.first, target) && sameLine(c.second, carrier)) || (sameLine(c.second, target) && sameLine(c.first, carrier)),
        )) {
          if (!view.spend()) return;
          yield [members[0], members[1], relation, members[2]];
        }
    },
  },
  family: 'stereometry',
  chapter: 'parallelism',
  cost: 1,
  *bindings(view) {
    const parallels: Parallel[] = [],
      contained = new Map<string, string[]>(),
      members = new Map<string, string[]>();
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind === 'parallel-directions' || claim.kind === 'equal-directed-segments') parallels.push(claim);
      if (claim.kind === 'line-in-plane') {
        const key = lineKey(claim.line);
        contained.set(key, [...(contained.get(key) ?? []), claim.plane]);
      }
      if (claim.kind === 'on-line') {
        const key = lineKey(claim.line);
        members.set(key, [...(members.get(key) ?? []), claim.point]);
      }
    }
    for (const parallel of parallels)
      for (const [carrier, target] of [
        [parallel.first, parallel.second],
        [parallel.second, parallel.first],
      ] as const)
        for (const plane of contained.get(lineKey(carrier)) ?? []) {
          const points = members.get(lineKey(target)) ?? [];
          for (let i = 0; i < points.length; i++)
            for (let j = i + 1; j < points.length; j++) {
              if (!view.spend()) return;
              yield {
                kind: 'distance.parallel-line',
                point: points[i],
                other: points[j],
                line: line(...target),
                carrier: line(...carrier),
                plane,
              };
            }
        }
  },
  hypotheses(snapshot, binding, facts) {
    const { point, other, line: target, carrier, plane } = binding;
    const parallel = parallelRelation(facts, target, carrier);
    return point !== other && parallel && direction(snapshot, target) && direction(snapshot, carrier) && planeNormal(snapshot, plane)
      ? [
          { kind: 'on-line', point, line: target },
          { kind: 'on-line', point: other, line: target },
          parallel,
          { kind: 'line-in-plane', line: carrier, plane },
        ]
      : null;
  },
  conclude: (_snapshot, { point, other, plane }) => result({ kind: 'equal-plane-distances', first: point, second: other, plane }),
});

export const distanceEqualTransfer = makeRule({
  id: 'distance.equal-transfer',
  theorem: {
    inverse: incrementalDistanceRoots,
    outputKinds: ['distance-sq'],
    reads: ['equal-plane-distances', 'distance-sq'],
    outputs: (binding) => {
      return [{ kind: 'distance-sq', point: binding.point, plane: binding.plane }];
    },
    dependencies: (binding) => ({ points: [binding.point, binding.other], planes: [binding.plane] }),
  },
  family: 'stereometry',
  chapter: 'parallelism',
  cost: 1,
  *bindings(view) {
    const equalities: Extract<Claim, { kind: 'equal-plane-distances' }>[] = [],
      measured = new Set<string>();
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind === 'equal-plane-distances') equalities.push(claim);
      if (claim.kind === 'distance-sq') measured.add(stableKey([claim.point, claim.plane]));
    }
    for (const equality of equalities)
      for (const [point, other] of [
        [equality.first, equality.second],
        [equality.second, equality.first],
      ] as const) {
        if (!view.spend()) return;
        if (measured.has(stableKey([other, equality.plane])))
          yield { kind: 'distance.equal-transfer', point, other, plane: equality.plane };
      }
  },
  hypotheses(snapshot, { point, other, plane }, facts) {
    const expected: Claim = { kind: 'equal-plane-distances', first: point, second: other, plane };
    const equality = findClaim(facts, 'equal-plane-distances', (claim) => factKey(claim) === factKey(expected));
    const metric = findClaim(facts, 'distance-sq', (claim) => claim.point === other && claim.plane === plane && radSign(claim.value) >= 0);
    return point !== other && equality && metric && planeNormal(snapshot, plane) ? [equality, metric] : null;
  },
  conclude(_snapshot, { point, plane }, premises) {
    const metric = premises[1];
    return metric.kind === 'distance-sq' ? result({ kind: 'distance-sq', point, plane, value: metric.value }) : null;
  },
});

export const projectionFootPlane = makeRule({
  id: 'projection.foot-plane',
  theorem: {
    backwardEarly: true,
    outputKinds: ['foot-plane'],
    reads: ['in-plane', 'line-perp-plane'],
    outputs: (binding) => [{ kind: 'foot-plane', point: binding.point, foot: binding.foot, plane: binding.plane }],
    dependencies: (binding) => ({ points: [binding.point, binding.foot], planes: [binding.plane] }),
  },
  family: 'definition',
  chapter: 'perpendicularity',
  cost: 0,
  backwardKinds: ['foot-plane'],
  *backward({ snapshot, goal, spend }) {
    if (goal.kind !== 'foot-plane' || !direction(snapshot, [goal.point, goal.foot]) || !planeNormal(snapshot, goal.plane) || !spend())
      return;
    yield {
      binding: { kind: 'projection.foot-plane', point: goal.point, foot: goal.foot, plane: goal.plane },
      premises: [
        { kind: 'in-plane', point: goal.foot, plane: goal.plane },
        { kind: 'line-perp-plane', line: line(goal.point, goal.foot), plane: goal.plane },
      ],
      conditions: [],
    };
  },
  bound: {
    domain: ({ snapshot }, { point, plane, foot }) => !!direction(snapshot, [point, foot]) && !!planeNormal(snapshot, plane),
    *select(view, { point, plane, foot }) {
      const premises = boundPremises(view, [
        { kind: 'in-plane', point: foot, plane },
        { kind: 'line-perp-plane', line: [point, foot], plane },
      ]);
      if (premises) yield premises;
    },
  },
  *bindings(view) {
    const normals: Extract<Claim, { kind: 'line-perp-plane' }>[] = [],
      members = new Set<string>();
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind === 'line-perp-plane') normals.push(claim);
      if (claim.kind === 'in-plane') members.add(stableKey([claim.point, claim.plane]));
    }
    for (const normal of normals)
      for (const [point, foot] of [normal.line, [normal.line[1], normal.line[0]]] as const) {
        if (!view.spend()) return;
        if (members.has(stableKey([foot, normal.plane]))) yield { kind: 'projection.foot-plane', point, foot, plane: normal.plane };
      }
  },
  hypotheses(snapshot, { point, plane, foot }) {
    return direction(snapshot, [point, foot]) && planeNormal(snapshot, plane)
      ? [
          { kind: 'in-plane', point: foot, plane },
          { kind: 'line-perp-plane', line: [point, foot], plane },
        ]
      : null;
  },
  conclude: (_snapshot, { point, plane, foot }) => result({ kind: 'foot-plane', point, plane, foot }),
});

/** The perpendicular-distance rule remains available when a separate foot claim is unnecessary. */
export const distanceFromFoot = makeRule({
  id: 'distance.from-foot',
  theorem: {
    inverse: incrementalDistanceRoots,
    outputKinds: ['distance-sq'],
    reads: ['foot-plane', 'length-sq'],
    outputs: (binding) => [{ kind: 'distance-sq', point: binding.point, plane: binding.plane }],
    dependencies: (binding) => ({ points: [binding.point, binding.foot], planes: [binding.plane] }),
  },
  family: 'definition',
  chapter: 'perpendicularity',
  cost: 0,
  *bindings(view) {
    const feet: Extract<Claim, { kind: 'foot-plane' }>[] = [],
      measured = new Set<string>();
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind === 'foot-plane') feet.push(claim);
      if (claim.kind === 'length-sq') measured.add(lineKey(claim.segment));
    }
    for (const { point, foot, plane } of feet) {
      if (!view.spend()) return;
      if (measured.has(lineKey([point, foot]))) yield { kind: 'distance.from-foot', point, foot, plane };
    }
  },
  hypotheses(snapshot, { point, plane, foot }, facts) {
    const metric = findClaim(facts, 'length-sq', (claim) => sameLine(claim.segment, [point, foot]) && radSign(claim.value) > 0);
    return metric && direction(snapshot, [point, foot]) && planeNormal(snapshot, plane)
      ? [{ kind: 'foot-plane', point, plane, foot }, metric]
      : null;
  },
  conclude(_snapshot, { point, plane }, premises) {
    const metric = premises[1];
    return metric.kind === 'length-sq' ? result({ kind: 'distance-sq', point, plane, value: metric.value }) : null;
  },
});

/** Reflection about a point of a plane preserves that plane and unsigned distances to it. */
export const distanceCentralSymmetry = makeRule({
  id: 'distance.central-symmetry',
  theorem: {
    inverse: incrementalDistanceRoots,
    outputKinds: ['equal-plane-distances'],
    reads: ['division', 'in-plane'],
    outputs: (binding) => {
      return [{ kind: 'equal-plane-distances', first: binding.first, second: binding.second, plane: binding.plane }];
    },
    dependencies: (binding) => ({ points: [binding.first, binding.second, binding.centre], planes: [binding.plane] }),
  },
  family: 'stereometry',
  chapter: 'parallelism',
  cost: 1,
  print: 'step',
  *bindings(view) {
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind !== 'division' || !radEq(claim.t, radFromRat(rat(1, 2)))) continue;
      for (const { claim: member } of view.facts) {
        if (!view.spend()) return;
        if (member.kind === 'in-plane' && member.point === claim.point)
          yield { kind: 'distance.central-symmetry', first: claim.a, second: claim.b, centre: claim.point, plane: member.plane };
      }
    }
  },
  hypotheses(snapshot, { first, second, centre, plane }, facts) {
    const midpoint = findClaim(
      facts,
      'division',
      (claim) => claim.point === centre && sameLine([claim.a, claim.b], [first, second]) && radEq(claim.t, radFromRat(rat(1, 2))),
    );
    return first !== centre && second !== centre && direction(snapshot, [first, second]) && planeNormal(snapshot, plane) && midpoint
      ? [midpoint, { kind: 'in-plane', point: centre, plane }]
      : null;
  },
  conclude: (_snapshot, { first, second, plane }) => result({ kind: 'equal-plane-distances', first, second, plane }),
});
