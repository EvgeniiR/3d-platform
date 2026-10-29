/** One original parallel-projection hypothesis owner serves checking and untrusted role discovery. */
import type { Claim, LineRef, ProofSnapshot, RuleBinding } from '../claim/types';
import { factKey } from '../claim/identity';
import { direction, findClaim, sameLine } from './pilotIncidence';
const member = (point: string, plane: string): Claim => ({ kind: 'in-plane', point, plane });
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
export const uniqueProjectionPremises = (claims: readonly Claim[]) => [...new Map(claims.map((c) => [factKey(c), c])).values()];
export const projectionAxisPremises = (plane: string, axis: LineRef): Claim[] => [
  member(axis[0], plane),
  { kind: 'not-in-plane', point: axis[1], plane },
];

export type ParallelProjectionBinding = Extract<
  RuleBinding,
  { kind: 'projection.parallel-division' | 'projection.parallel-line' | 'projection.parallel-segment' }
>;
export function parallelProjectionHypotheses(
  s: ProofSnapshot,
  b: ParallelProjectionBinding,
  facts: readonly Claim[],
): readonly Claim[] | null {
  switch (b.kind) {
    case 'projection.parallel-division': {
      const d = findClaim(facts, 'division', (c) => c.point === b.point && sameLine([c.a, c.b], [b.a, b.b]));
      const projections = [
        [b.a, b.firstFoot],
        [b.b, b.secondFoot],
        [b.point, b.foot],
      ].map(([p, f]) => projection(s, facts, p, f, b.plane, b.direction));
      return d && direction(s, [b.firstFoot, b.secondFoot]) && projections.every((p) => p)
        ? uniqueProjectionPremises([d, ...projectionAxisPremises(b.plane, b.direction), ...projections.flatMap((p) => p!)])
        : null;
    }
    case 'projection.parallel-line': {
      const on = { kind: 'on-line', point: b.point, line: [b.a, b.b] } as const;
      const projections = [
        [b.a, b.firstFoot],
        [b.b, b.secondFoot],
        [b.point, b.foot],
      ].map(([p, f]) => projection(s, facts, p, f, b.plane, b.direction));
      return direction(s, [b.firstFoot, b.secondFoot]) && projections.every((p) => p)
        ? uniqueProjectionPremises([on, ...projectionAxisPremises(b.plane, b.direction), ...projections.flatMap((p) => p!)])
        : null;
    }
    case 'projection.parallel-segment': {
      const projections = b.first.map((p, i) => projection(s, facts, p, b.second[i], b.plane, b.direction));
      return direction(s, b.second) && projections.every((p) => p)
        ? uniqueProjectionPremises([
            { kind: 'parallel-directions', first: b.first, second: b.reference },
            ...b.reference.map((p) => member(p, b.plane)),
            ...projectionAxisPremises(b.plane, b.direction),
            ...projections.flatMap((p) => p!),
          ])
        : null;
    }
  }
}
