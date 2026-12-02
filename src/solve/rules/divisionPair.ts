import { theoremLength } from './theoremDeclaration';
/** Same-carrier lengths from proved directed shares, including defining endpoints. */
import { RAD_ONE, RAD_ZERO, radEq, radMul, radSign, radSquare, radSub, type Rad } from '../../math/rad';
import { compare } from '../claim/identity';
import type { Claim, LineRef } from '../claim/types';
import { direction, findClaim, line, makeRule, result, sameLine } from './pilotIncidence';

function located(facts: readonly Claim[], point: string, a: string, b: string): { premise: Claim; t: Rad } | null {
  if (point === a || point === b) {
    const premise = findClaim(facts, 'on-line', (claim) => claim.point === point && sameLine(claim.line, [a, b]));
    return premise ? { premise, t: point === a ? RAD_ZERO : RAD_ONE } : null;
  }
  const premise = findClaim(facts, 'division', (claim) => claim.point === point && sameLine([claim.a, claim.b], [a, b]));
  return premise ? { premise, t: premise.a === a ? premise.t : radSub(RAD_ONE, premise.t) } : null;
}

export const metricDivisionPair = makeRule({
  id: 'metric.division-pair',
  backwardKinds: ['length-sq'],
  *backward(view) {
    const goal = view.goal;
    if (goal.kind !== 'length-sq' || goal.segment[0] === goal.segment[1]) return;
    const divisions = view.factsOfKind?.('division') ?? view.facts ?? [];
    const memberships = view.factsOfKind?.('on-line') ?? view.facts ?? [];
    const carriers = new Map<string, LineRef>();
    for (const claim of divisions) {
      if (claim.kind !== 'division' || !goal.segment.includes(claim.point)) continue;
      if (!view.spend()) return;
      const carrier = line(claim.a, claim.b);
      carriers.set(JSON.stringify(carrier), carrier);
    }
    for (const carrier of carriers.values()) {
      const witnesses: Claim[][] = [[], []];
      for (let at = 0; at < 2; at++) {
        const point = goal.segment[at];
        for (const claim of carrier.includes(point) ? memberships : divisions) {
          // Only the facts about this endpoint are examined; the others are not charged.
          if (!('point' in claim) || claim.point !== point) continue;
          if (!view.spend()) return;
          if (
            carrier.includes(point)
              ? claim.kind === 'on-line' && sameLine(claim.line, carrier)
              : claim.kind === 'division' && sameLine([claim.a, claim.b], carrier)
          )
            witnesses[at].push(claim);
        }
      }
      for (const first of witnesses[0])
        for (const second of witnesses[1]) {
          if (!view.spend()) return;
          yield {
            binding: { kind: 'metric.division-pair', first: goal.segment[0], second: goal.segment[1], a: carrier[0], b: carrier[1] },
            premises: [first, second, { kind: 'length-sq', segment: carrier }],
            conditions: [],
          };
        }
    }
  },
  theorem: {
    backwardEarly: true,
    backwardFacts: ['division', 'on-line'],
    outputKinds: ['length-sq'],
    reads: ['division', 'on-line', 'length-sq'],
    outputs: (binding) => {
      return [theoremLength(binding.first, binding.second)];
    },
    dependencies: (binding) => ({ points: [binding.first, binding.second, binding.a, binding.b], planes: [] }),
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  bound: {
    domain: ({ snapshot }, binding) => binding.first !== binding.second && !!direction(snapshot, [binding.a, binding.b]),
    *select(view, binding) {
      const located = (point: string) =>
        point === binding.a || point === binding.b
          ? [...view.matching('on-line', (claim) => claim.point === point && sameLine(claim.line, [binding.a, binding.b]))]
          : [...view.matching('division', (claim) => claim.point === point && sameLine([claim.a, claim.b], [binding.a, binding.b]))];
      for (const first of located(binding.first))
        for (const second of located(binding.second))
          for (const base of view.matchingShape(
            { kind: 'length-sq', segment: [binding.a, binding.b] },
            (claim) => claim.kind === 'length-sq' && radSign(claim.value) > 0,
          )) {
            if (!view.spend()) return;
            yield [first, second, base];
          }
    },
  },
  *bindings(view) {
    const carriers = new Map<string, { line: LineRef; points: Set<string>; measured: boolean }>();
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      const carrier =
        claim.kind === 'division'
          ? line(claim.a, claim.b)
          : claim.kind === 'on-line'
            ? line(...claim.line)
            : claim.kind === 'length-sq' && radSign(claim.value) > 0
              ? line(...claim.segment)
              : null;
      if (!carrier) continue;
      const key = JSON.stringify(carrier),
        group = carriers.get(key) ?? { line: carrier, points: new Set<string>(), measured: false };
      if (claim.kind === 'division') group.points.add(claim.point);
      if (claim.kind === 'on-line' && carrier.includes(claim.point)) group.points.add(claim.point);
      if (claim.kind === 'length-sq') group.measured = true;
      carriers.set(key, group);
    }
    for (const [, group] of [...carriers].sort(([a], [b]) => compare(a, b))) {
      if (!group.measured) continue;
      const points = [...group.points].sort(compare);
      for (let i = 0; i < points.length; i++)
        for (let j = i + 1; j < points.length; j++) {
          if (!view.spend()) return;
          yield { kind: 'metric.division-pair', first: points[i], second: points[j], a: group.line[0], b: group.line[1] };
        }
    }
  },
  hypotheses(snapshot, binding, facts) {
    if (binding.first === binding.second || !direction(snapshot, [binding.a, binding.b])) return null;
    const first = located(facts, binding.first, binding.a, binding.b),
      second = located(facts, binding.second, binding.a, binding.b),
      base = findClaim(facts, 'length-sq', (claim) => sameLine(claim.segment, [binding.a, binding.b]) && radSign(claim.value) > 0);
    return first && second && base && !radEq(first.t, second.t) ? [first.premise, second.premise, base] : null;
  },
  conclude(_snapshot, binding, premises) {
    const first = located(premises, binding.first, binding.a, binding.b),
      second = located(premises, binding.second, binding.a, binding.b),
      base = premises[2];
    return first && second && base.kind === 'length-sq'
      ? result({
          kind: 'length-sq',
          segment: line(binding.first, binding.second),
          value: radMul(radSquare(radSub(first.t, second.t)), base.value),
        })
      : null;
  },
});

export const DIVISION_PAIR_RULES = [metricDivisionPair] as const;
