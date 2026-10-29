/** Open metric roles from a foot's directed share; coordinate screening supplies no theorem premise. */
import { radDiv } from '../../math/rad';
import { vDot, vLenSq, vSub } from '../../math/vec3';
import { canonicalLine, stableKey } from '../claim/identity';
import { resolvePoint } from '../claim/truth';
import type { BackwardObligation, BackwardView, ClaimPattern, LineRef } from '../claim/types';
const length = (segment: LineRef): ClaimPattern => ({ kind: 'length-sq', segment: canonicalLine(segment) });
export function* footLineMetricPrerequisites({ snapshot, goal, spend }: BackwardView): Iterable<BackwardObligation> {
  if (goal.kind === 'length-sq')
    for (const point of goal.segment) {
      if (!spend()) return;
      const definition = snapshot.points[point]?.definition,
        other = goal.segment.find((end) => end !== point)!;
      if (definition?.kind !== 'foot-line' || definition.point === other) continue;
      const [a, b] = definition.line,
        p = resolvePoint(snapshot, point),
        x = resolvePoint(snapshot, a),
        y = resolvePoint(snapshot, b);
      if (!p || !x || !y) continue;
      const t = radDiv(vDot(vSub(p, x), vSub(y, x)), vLenSq(vSub(y, x)));
      if (!t) continue;
      const division: ClaimPattern = { kind: 'division', point, a, b, t };
      yield definition.line.includes(other)
        ? { binding: { kind: 'metric.division-length', point, a, b }, premises: [division, length([a, b])], conditions: [] }
        : {
            binding: { kind: 'metric.affine-length', point, a, b, vertex: other },
            premises: [division, length([other, a]), length([other, b]), length([a, b])],
            conditions: [],
          };
    }
  else if (goal.kind === 'division') {
    const definition = snapshot.points[goal.point]?.definition;
    if (
      definition?.kind !== 'foot-line' ||
      stableKey(canonicalLine(definition.line)) !== stableKey(canonicalLine([goal.a, goal.b])) ||
      !spend()
    )
      return;
    const [a, b] = definition.line;
    yield {
      binding: { kind: 'metric.foot-line-lengths', point: definition.point, a, b, foot: goal.point },
      premises: [
        { kind: 'foot-line', point: definition.point, line: definition.line, foot: goal.point },
        length([a, b]),
        length([definition.point, a]),
        length([definition.point, b]),
      ],
      conditions: [],
    };
  }
}
