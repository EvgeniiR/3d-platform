/** Inverse school criteria propose individual open obligations, independently of any proof recipe. */
import { parseExact } from '../../math/parse';
import { radEq, radIsZero } from '../../math/rad';
import { vCross, vDot, vIsZero, vMid, vSub } from '../../math/vec3';
import { planeFromPoints, type Plane } from '../../geometry/section';
import { canonicalLine, stableKey } from '../claim/identity';
import { definitionParents, definitionWitnesses } from '../definitions/declarations';
import { holds, resolvePoint } from '../claim/truth';
import type { ClaimPattern, LineRef, RuleBinding } from '../claim/types';
import type { IncrementalGeometryCursor, IncrementalGeometryEvent, IncrementalGeometryView } from './incrementalGeometry';

const HALF = parseExact('1/2');
const sameLine = (first: LineRef, second: LineRef) => stableKey(canonicalLine(first)) === stableKey(canonicalLine(second));
const orthogonal = (first: LineRef, second: LineRef): ClaimPattern => ({ kind: 'orthogonal-directions', first, second });
const length = (segment: LineRef): ClaimPattern => ({ kind: 'length-sq', segment });
const row = (binding: RuleBinding, premises: readonly ClaimPattern[]): IncrementalGeometryEvent => ({
  kind: 'row',
  obligation: { binding, premises, conditions: [] },
});

export function* incrementalPerpendicular(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const goal = view.goal;
  if (goal.kind === 'planes-perpendicular') {
    for (const [first, second] of [
      [goal.first, goal.second],
      [goal.second, goal.first],
    ] as const) {
      const points = view.points();
      for (let a = 0; a < points.length; a++)
        for (let b = a + 1; b < points.length; b++) {
          if (!view.spend()) return;
          const line: LineRef = [points[a], points[b]];
          if (
            !holds(view.snapshot(), { kind: 'line-in-plane', line, plane: first }) ||
            !holds(view.snapshot(), { kind: 'line-perp-plane', line, plane: second })
          )
            continue;
          yield row({ kind: 'perpendicular.planes', first, second, line }, [
            { kind: 'line-in-plane', line, plane: first },
            { kind: 'line-perp-plane', line, plane: second },
          ]);
        }
    }
  } else if (goal.kind === 'line-perp-plane' && holds(view.snapshot(), goal)) {
    for (const at of goal.line) {
      if (!view.spend()) return;
      const definition = view.snapshot().points[at]?.definition;
      for (const witness of definition ? definitionWitnesses(at, definition) : []) {
        if (
          witness.kind !== 'foot-line' ||
          !goal.line.includes(witness.point) ||
          witness.point === at ||
          !witness.line.every((point) => holds(view.snapshot(), { kind: 'in-plane', point, plane: goal.plane }))
        )
          continue;
        const triple = [witness.point, ...witness.line] as const;
        if (new Set(triple).size !== 3) continue;
        const section = yield { kind: 'acquire', request: { kind: 'plane', triple } };
        if (!section || section === goal.plane) continue;
        yield row({ kind: 'perpendicular.plane-section', first: section, second: goal.plane, edge: witness.line, line: goal.line, at }, [
          { kind: 'planes-perpendicular', first: section, second: goal.plane },
          { kind: 'line-in-plane', line: witness.line, plane: section },
          { kind: 'line-in-plane', line: witness.line, plane: goal.plane },
          { kind: 'line-in-plane', line: goal.line, plane: section },
          orthogonal(goal.line, witness.line),
          { kind: 'on-line', point: at, line: witness.line },
          { kind: 'on-line', point: at, line: goal.line },
        ]);
      }
    }
    const points = view.points();
    for (let a = 0; a < points.length; a++)
      for (let b = a + 1; b < points.length; b++) {
        if (!view.spend()) return;
        const normal: LineRef = [points[a], points[b]];
        if (
          sameLine(goal.line, normal) ||
          !holds(view.snapshot(), { kind: 'parallel-directions', first: goal.line, second: normal }) ||
          !holds(view.snapshot(), { kind: 'line-perp-plane', line: normal, plane: goal.plane })
        )
          continue;
        yield row({ kind: 'perpendicular.parallel-normal', line: goal.line, normal, plane: goal.plane }, [
          { kind: 'parallel-directions', first: goal.line, second: normal },
          { kind: 'line-perp-plane', line: normal, plane: goal.plane },
        ]);
      }
  } else if (goal.kind === 'orthogonal-directions' && holds(view.snapshot(), goal)) {
    const proposedPlanes: { normal: LineRef; line: LineRef; plane: Plane }[] = [];
    // This untrusted existential-role screen avoids equivalent carrier proposals; it never aliases admitted object identities.
    const newCarrier = (normal: LineRef, line: LineRef, plane: Plane) => {
      if (
        proposedPlanes.some(
          (known) =>
            sameLine(normal, known.normal) &&
            sameLine(line, known.line) &&
            vIsZero(vCross(known.plane.normal, plane.normal)) &&
            radIsZero(vDot(known.plane.normal, vSub(plane.point, known.plane.point))),
        )
      )
        return false;
      proposedPlanes.push({ normal, line, plane });
      return true;
    };
    // An already admitted carrier needs no constructor request and keeps the original source normal available.
    for (const [normal, line] of [
      [goal.first, goal.second],
      [goal.second, goal.first],
    ] as const)
      for (const plane of Object.keys(view.snapshot().planes)) {
        if (!view.spend()) return;
        if (
          !holds(view.snapshot(), { kind: 'line-perp-plane', line: normal, plane }) ||
          !holds(view.snapshot(), { kind: 'line-in-plane', line, plane })
        )
          continue;
        yield row({ kind: 'perpendicular.plane-direction', normal, line, plane }, [
          { kind: 'line-perp-plane', line: normal, plane },
          { kind: 'line-in-plane', line, plane },
        ]);
      }
    // A median becomes an altitude only after the two equal side lengths and its defining half-share are proved.
    for (const [median, base] of [
      [goal.first, goal.second],
      [goal.second, goal.first],
    ] as const)
      for (const midpoint of median) {
        if (!view.spend()) return;
        const definition = view.snapshot().points[midpoint]?.definition;
        if (
          !definition ||
          (definition.kind !== 'midpoint' && definition.kind !== 'division') ||
          (definition.kind === 'division' && !radEq(definition.t, HALF)) ||
          !sameLine([definition.a, definition.b], base)
        )
          continue;
        const vertex = median.find((point) => point !== midpoint)!;
        yield row({ kind: 'metric.isosceles-altitude', vertex, a: definition.a, b: definition.b, midpoint }, [
          { kind: 'division', point: midpoint, a: definition.a, b: definition.b, t: HALF },
          length([vertex, definition.a]),
          length([vertex, definition.b]),
          length([definition.a, definition.b]),
        ]);
      }
    // Direction transfer works for disjoint carriers as well as carriers sharing a named intersection.
    for (const [normal, second] of [
      [goal.first, goal.second],
      [goal.second, goal.first],
    ] as const)
      for (const at of normal)
        for (const end of view.points()) {
          if (!view.spend()) return;
          const first: LineRef = [at, end];
          if (
            at === end ||
            sameLine(first, second) ||
            !holds(view.snapshot(), { kind: 'parallel-directions', first, second }) ||
            !holds(view.snapshot(), orthogonal(normal, first) as import('../claim/types').Claim)
          )
            continue;
          yield row({ kind: 'parallel.perpendicular-transfer', first, second, normal }, [
            { kind: 'parallel-directions', first, second },
            orthogonal(normal, first),
          ]);
        }
    // A part of a segment between its end and its midpoint has the segment's direction: the perpendicular to the
    // whole segment, which a theorem about the divided triangle states, is the perpendicular to the part.
    for (const [normal, second] of [
      [goal.first, goal.second],
      [goal.second, goal.first],
    ] as const)
      for (const point of second) {
        if (!view.spend()) return;
        const definition = view.snapshot().points[point]?.definition;
        if (definition?.kind !== 'midpoint' && !(definition?.kind === 'division' && radEq(definition.t, HALF))) continue;
        const other = second.find((end) => end !== point)!;
        if (other !== definition.a && other !== definition.b) continue;
        const first = canonicalLine([definition.a, definition.b]);
        if (sameLine(first, second) || !holds(view.snapshot(), orthogonal(normal, first) as import('../claim/types').Claim)) continue;
        yield row({ kind: 'parallel.perpendicular-transfer', first, second, normal }, [
          { kind: 'parallel-directions', first, second },
          orthogonal(normal, first),
        ]);
      }
    let operandCarrier = false;
    // Definition operands expose a normal section without assigning the constructed endpoint a new identity.
    for (const [normal, line] of [
      [goal.first, goal.second],
      [goal.second, goal.first],
    ] as const) {
      const snapshot = view.snapshot(),
        a = resolvePoint(snapshot, normal[0]),
        b = resolvePoint(snapshot, normal[1]),
        c = resolvePoint(snapshot, line[0]),
        d = resolvePoint(snapshot, line[1]);
      if (!a || !b || !c || !d) continue;
      const ancestry = new Set<string>();
      const pending = [...line];
      while (pending.length) {
        if (!view.spend()) return;
        const point = pending.shift()!;
        const definition = snapshot.points[point]?.definition;
        if (!definition) continue;
        for (const parent of definitionParents(definition))
          if (!ancestry.has(parent)) {
            ancestry.add(parent);
            pending.push(parent);
          }
      }
      const operands = [...ancestry].sort(
        (first, second) =>
          Number(snapshot.points[first]?.definition.kind !== 'fixed') - Number(snapshot.points[second]?.definition.kind !== 'fixed') ||
          first.localeCompare(second),
      );
      for (const at of line)
        for (let first = 0; first < operands.length; first++)
          for (let second = first + 1; second < operands.length; second++) {
            if (!view.spend()) return;
            const triple = [at, operands[first], operands[second]] as const;
            if (new Set(triple).size !== 3) continue;
            const positions = triple.map((point) => resolvePoint(view.snapshot(), point));
            if (positions.some((point) => !point)) continue;
            const proposed = planeFromPoints(positions[0]!, positions[1]!, positions[2]!);
            if (!proposed || !vIsZero(vCross(vSub(b, a), proposed.normal))) continue;
            // The original plane admission verifies all operands; exact geometry only prioritizes this role.
            const probe = { ...view.snapshot(), planes: { ...view.snapshot().planes, probe: { triple } } };
            if (!holds(probe, { kind: 'line-in-plane', line, plane: 'probe' }) || !newCarrier(normal, line, proposed)) continue;
            const plane = yield { kind: 'acquire', request: { kind: 'plane', triple } };
            if (!plane) continue;
            operandCarrier = true;
            yield row({ kind: 'perpendicular.plane-direction', normal, line, plane }, [
              { kind: 'line-perp-plane', line: normal, plane },
              { kind: 'line-in-plane', line, plane },
            ]);
          }
    }
    if (operandCarrier) return;
    // An existing third point can expose a carrier plane; its normal remains a separate checked obligation.
    if (!goal.first.some((point) => goal.second.includes(point)))
      for (const [normal, line] of [
        [goal.first, goal.second],
        [goal.second, goal.first],
      ] as const) {
        const a = resolvePoint(view.snapshot(), normal[0]),
          b = resolvePoint(view.snapshot(), normal[1]),
          c = resolvePoint(view.snapshot(), line[0]),
          d = resolvePoint(view.snapshot(), line[1]);
        if (!a || !b || !c || !d) continue;
        for (const third of view.points()) {
          if (!view.spend()) return;
          if (line.includes(third)) continue;
          const position = resolvePoint(view.snapshot(), third);
          const proposed = position && planeFromPoints(c, d, position);
          if (!proposed || !vIsZero(vCross(vSub(b, a), proposed.normal)) || !newCarrier(normal, line, proposed)) continue;
          const plane = yield { kind: 'acquire', request: { kind: 'plane', triple: [line[0], line[1], third] } };
          if (!plane) continue;
          yield row({ kind: 'perpendicular.plane-direction', normal, line, plane }, [
            { kind: 'line-perp-plane', line: normal, plane },
            { kind: 'line-in-plane', line, plane },
          ]);
        }
      }
    // A perpendicular to a plane is perpendicular to every contained direction. The midpoint and carrier plane remain requests.
    if (!goal.first.some((point) => goal.second.includes(point)))
      for (const [normal, line] of [
        [goal.first, goal.second],
        [goal.second, goal.first],
      ] as const) {
        if (!view.spend()) return;
        const a = resolvePoint(view.snapshot(), normal[0]),
          b = resolvePoint(view.snapshot(), normal[1]),
          c = resolvePoint(view.snapshot(), line[0]),
          d = resolvePoint(view.snapshot(), line[1]);
        if (!a || !b || !c || !d) continue;
        const proposed = planeFromPoints(c, d, vMid(a, b));
        if (!proposed || !vIsZero(vCross(vSub(b, a), proposed.normal))) continue;
        const midpoint = yield { kind: 'acquire', request: { kind: 'midpoint', a: normal[0], b: normal[1], preferredName: 'M' } };
        if (!midpoint || !resolvePoint(view.snapshot(), midpoint)) continue;
        const plane = yield { kind: 'acquire', request: { kind: 'plane', triple: [line[0], line[1], midpoint] } };
        if (!plane || !holds(view.snapshot(), { kind: 'line-perp-plane', line: normal, plane })) continue;
        yield row({ kind: 'perpendicular.plane-direction', normal, line, plane }, [
          { kind: 'line-perp-plane', line: normal, plane },
          { kind: 'line-in-plane', line, plane },
        ]);
      }
  }
}
