/** A right-triangle construction between two equally directed perpendicular edges. */
import { RAD_ONE, RAD_ZERO, radEq, radMul, radSign, radSquare, radSub, radAdd } from '../../math/rad';
import { factKey } from '../claim/identity';
import type { Claim, ClaimPattern, ProofSnapshot, RuleBinding } from '../claim/types';
import { definitionWitnesses } from '../definitions/declarations';
import { parallelHeightLength } from './parallelHeightsInverse';
import { direction, findClaim, line, makeRule, planeNormal, result, sameLine } from './pilotIncidence';
import { theoremLength } from './theoremDeclaration';

type Binding = Extract<RuleBinding, { kind: 'metric.parallel-heights' }>;
function share(point: string, foot: string, top: string, facts: readonly Claim[]) {
  if (point === foot) return { value: RAD_ZERO, evidence: [] as Claim[] };
  if (point === top) return { value: RAD_ONE, evidence: [] as Claim[] };
  const d = findClaim(facts, 'division', (claim) => claim.point === point && sameLine([claim.a, claim.b], [foot, top]));
  if (!d) return null;
  return { value: d.a === foot ? d.t : radSub(RAD_ONE, d.t), evidence: [d] };
}
function data(snapshot: ProofSnapshot, b: Binding, facts: readonly Claim[]) {
  if (b.firstFoot === b.secondFoot || !direction(snapshot, [b.firstFoot, b.secondFoot]) || !planeNormal(snapshot, b.plane)) return null;
  const first = share(b.first, b.firstFoot, b.firstTop, facts),
    second = share(b.second, b.secondFoot, b.secondTop, facts);
  if (
    !first ||
    !second ||
    (b.first !== b.firstFoot && !direction(snapshot, [b.first, b.firstFoot])) ||
    (b.second !== b.secondFoot && !direction(snapshot, [b.second, b.secondFoot]))
  )
    return null;
  const base = findClaim(facts, 'length-sq', (claim) => sameLine(claim.segment, [b.firstFoot, b.secondFoot]) && radSign(claim.value) > 0),
    height = findClaim(facts, 'length-sq', (claim) => sameLine(claim.segment, [b.firstFoot, b.firstTop]) && radSign(claim.value) > 0);
  if (!base || !height) return null;
  const expectedHelper = radEq(first.value, RAD_ZERO)
    ? b.secondFoot
    : radEq(first.value, RAD_ONE)
      ? b.secondTop
      : radEq(first.value, second.value)
        ? b.second
        : null;
  const record = snapshot.points[b.helper];
  const helperShare = record && share(b.helper, b.secondFoot, b.secondTop, definitionWitnesses(b.helper, record.definition));
  if (expectedHelper ? b.helper !== expectedHelper : !helperShare || !radEq(helperShare.value, first.value)) return null;
  return { first, second, base, height, needsHelperDivision: !expectedHelper };
}
export const metricParallelHeights = makeRule({
  id: 'metric.parallel-heights',
  theorem: {
    inverse: parallelHeightLength,
    backwardEarly: true,
    outputKinds: ['length-sq', 'foot-plane'],
    outputs: (binding) => {
      return [
        theoremLength(binding.first, binding.second),
        ...(
          [
            [binding.first, binding.firstFoot],
            [binding.second, binding.secondFoot],
          ] as const
        ).flatMap(([point, foot]): ClaimPattern[] => (point === foot ? [] : [{ kind: 'foot-plane', point, foot, plane: binding.plane }])),
      ];
    },
    dependencies: (binding) => ({
      points: [binding.first, binding.second, binding.firstFoot, binding.secondFoot, binding.firstTop, binding.secondTop, binding.helper],
      planes: [binding.plane],
    }),
  },
  family: 'stereometry',
  chapter: 'perpendicularity',
  cost: 2,
  print: 'step',
  *bindings(view) {
    for (const binding of view.requestedBindings ?? []) {
      if (!view.spend()) return;
      if (binding.kind === 'metric.parallel-heights') yield binding;
    }
  },
  hypotheses(snapshot, b, facts) {
    const d = data(snapshot, b, facts);
    if (!d) return null;
    const required: Claim[] = [
      ...d.first.evidence,
      ...d.second.evidence,
      ...(d.needsHelperDivision ? [{ kind: 'division' as const, point: b.helper, a: b.secondFoot, b: b.secondTop, t: d.first.value }] : []),
      { kind: 'equal-directed-segments', first: [b.firstFoot, b.firstTop], second: [b.secondFoot, b.secondTop] },
      { kind: 'line-perp-plane', line: line(b.firstFoot, b.firstTop), plane: b.plane },
      { kind: 'line-perp-plane', line: line(b.secondFoot, b.secondTop), plane: b.plane },
      { kind: 'in-plane', point: b.firstFoot, plane: b.plane },
      { kind: 'in-plane', point: b.secondFoot, plane: b.plane },
      d.base,
      d.height,
    ];
    return [...new Map(required.map((claim) => [factKey(claim), claim])).values()];
  },
  conclude(snapshot, b, premises) {
    const d = data(snapshot, b, premises);
    if (!d) return null;
    const difference = radSub(d.second.value, d.first.value),
      riseSq = radMul(radSquare(difference), d.height.value);
    const outputs: Claim[] = [{ kind: 'length-sq', segment: line(b.first, b.second), value: radAdd(d.base.value, riseSq) }];
    for (const [point, foot] of [
      [b.first, b.firstFoot],
      [b.second, b.secondFoot],
    ])
      if (point !== foot) outputs.push({ kind: 'foot-plane', point, foot, plane: b.plane });
    return result(...outputs);
  },
});
