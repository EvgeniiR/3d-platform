/** Hypotenuse transfer through the original right-triangle congruence checker; positions screen roles only. */
import { radEq } from '../../math/rad';
import { vLenSq, vSub } from '../../math/vec3';
import { canonicalLine } from '../claim/identity';
import { equalSegmentObligation } from './metricTransferSchema';
import { holds, resolvePoint } from '../claim/truth';
import type { Claim, ClaimPattern, LineRef, RuleBinding } from '../claim/types';
import type { IncrementalGeometryCursor, IncrementalGeometryEvent, IncrementalGeometryView } from './incrementalGeometry';

const length = (segment: LineRef): ClaimPattern => ({ kind: 'length-sq', segment });
const perpendicular = (at: string, line: LineRef): Extract<Claim, { kind: 'orthogonal-directions' }> => ({
  kind: 'orthogonal-directions',
  first: [at, line[0]],
  second: [at, line[1]],
});
const row = (binding: RuleBinding, premises: readonly ClaimPattern[]): IncrementalGeometryEvent => ({
  kind: 'row',
  obligation: { binding, premises, conditions: [] },
});

export function* congruentMetricInverse(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const snapshot = view.snapshot(),
    goal = view.goal;
  if (goal.kind === 'length-sq') {
    const candidates = new Map<string, LineRef>();
    // Each row rests on one checked fact and the goal, so a wake over newly checked facts reads only those; each loop is
    // charged for the facts of the kinds it reads.
    const kinds: readonly Claim['kind'][] = ['equal-directed-segments', 'equal-length', 'length-sq', 'orthogonal-directions'];
    const facts = view.changedFacts
      ? view.changedFacts().filter((claim) => kinds.includes(claim.kind))
      : (view.factsOfKinds?.(...kinds) ?? view.facts?.() ?? []);
    for (const claim of facts) {
      if (claim.kind !== 'equal-directed-segments' && claim.kind !== 'equal-length') continue;
      if (!view.spend()) return;
      for (const [first, second] of [
        [claim.first, claim.second],
        [claim.second, claim.first],
      ] as const) {
        const goalEnds = canonicalLine(goal.segment),
          target = canonicalLine(second);
        if (goalEnds[0] !== target[0] || goalEnds[1] !== target[1]) continue;
        const obligation = equalSegmentObligation(first, second, claim);
        if (obligation) yield { kind: 'row', obligation };
      }
    }
    for (const claim of facts) {
      if (claim.kind !== 'length-sq' && claim.kind !== 'orthogonal-directions') continue;
      if (!view.spend()) return;
      let proposed: LineRef | undefined;
      if (claim.kind === 'length-sq') proposed = claim.segment;
      if (claim.kind === 'orthogonal-directions') {
        const at = claim.first.find((point) => claim.second.includes(point));
        const a = claim.first.find((point) => point !== at),
          b = claim.second.find((point) => point !== at);
        if (at && a && b && a !== b) proposed = [a, b];
      }
      if (!proposed) continue;
      const first = canonicalLine(proposed),
        second = canonicalLine(goal.segment);
      const key = JSON.stringify(first);
      if (candidates.has(key) || (first[0] === second[0] && first[1] === second[1])) continue;
      candidates.set(key, first);
      const [a, b, c, d] = [...first, ...second].map((point) => resolvePoint(snapshot, point));
      if (!a || !b || !c || !d || !radEq(vLenSq(vSub(a, b)), vLenSq(vSub(c, d)))) continue;
      // A known right triangle supplies a candidate hypotenuse; its length and congruence both remain open school obligations.
      yield row({ kind: 'metric.equal-segment', first, second }, [{ kind: 'equal-length', first, second }, length(first)]);
    }
    return;
  }
  if (goal.kind !== 'equal-length') return;
  const points = view.points(),
    first = canonicalLine(goal.first),
    second = canonicalLine(goal.second);
  if (first[0] === second[0] && first[1] === second[1]) return;
  for (const at of points) {
    if (!view.spend()) return;
    if (first.includes(at) || !holds(snapshot, perpendicular(at, first))) continue;
    const p = resolvePoint(snapshot, at),
      a = resolvePoint(snapshot, first[0]),
      b = resolvePoint(snapshot, first[1]);
    if (!p || !a || !b) continue;
    const legs = [vLenSq(vSub(a, p)), vLenSq(vSub(b, p))];
    for (const other of points) {
      if (!view.spend()) return;
      if (second.includes(other) || !holds(snapshot, perpendicular(other, second))) continue;
      const q = resolvePoint(snapshot, other),
        c = resolvePoint(snapshot, second[0]),
        d = resolvePoint(snapshot, second[1]);
      if (!q || !c || !d) continue;
      const otherLegs = [vLenSq(vSub(c, q)), vLenSq(vSub(d, q))];
      const forward = radEq(legs[0], otherLegs[0]) && radEq(legs[1], otherLegs[1]);
      const reverse = radEq(legs[0], otherLegs[1]) && radEq(legs[1], otherLegs[0]);
      if (!forward && !reverse) continue;
      const sameOrderSharesLeg = at === other && first.some((point, index) => point === second[index]);
      const ends: LineRef = reverse && !(forward && sameOrderSharesLeg) ? [second[1], second[0]] : second;
      const binding: RuleBinding = { kind: 'metric.congruent-right-triangles', first: [at, ...first], second: [other, ...ends] };
      const right = [perpendicular(at, first), perpendicular(other, ends)];
      const shared = at === other ? first.findIndex((point, index) => point === ends[index]) : -1;
      if (shared >= 0) {
        const firstLeg = canonicalLine([at, first[1 - shared]]);
        const secondLeg = canonicalLine([other, ends[1 - shared]]);
        yield row(binding, [...right, { kind: 'equal-length', first: firstLeg, second: secondLeg }]);
        yield row(binding, [...right, length(firstLeg), length(secondLeg)]);
        continue;
      }
      yield row(binding, [...right, length([at, first[0]]), length([at, first[1]]), length([other, ends[0]]), length([other, ends[1]])]);
    }
  }
}
