/** Equal directed edges normal to a common plane put their division points in one right triangle. */
import { parseExact } from '../../math/parse';
import { RAD_ONE, RAD_ZERO, radEq, radSign, radSub } from '../../math/rad';
import { factShape } from '../claim/factShape';
import { planeTriple } from '../claim/planes';
import type { Claim, ClaimPattern, LineRef } from '../claim/types';
import { definitionWitnesses } from '../definitions/declarations';
import { structuralIndex } from '../planning/structure';
import { sameLine } from './pilotIncidence';
import type { IncrementalGeometryCursor, IncrementalGeometryView } from './incrementalGeometry';
import { acquireSemanticPlane } from './incrementalObjects';

const HALF = parseExact('1/2');
type Division = Extract<Claim, { kind: 'division' }>;
const length = (a: string, b: string): ClaimPattern => ({ kind: 'length-sq', segment: [a, b] });

export function* parallelHeightLength(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const goal = view.goal;
  if (goal.kind !== 'length-sq' || !view.requestedGoals?.().some((root) => factShape(root) === factShape(goal))) return;
  const snapshot = view.snapshot();
  const division = (point: string) => {
    const record = snapshot.points[point];
    return record && definitionWitnesses(point, record.definition).find((claim): claim is Division => claim.kind === 'division');
  };
  const [left, right] = goal.segment.map(division);
  if (!left || !right || new Set([left.a, left.b, right.a, right.b]).size !== 4) return;
  if ([left, right].some(({ t }) => radEq(t, RAD_ZERO) || radEq(t, RAD_ONE))) return;
  // Transfer a midpoint first, then an interior point in preference to extending an edge.
  const constructionRank = ({ t }: Division) => (radEq(t, HALF) ? 0 : radSign(t) > 0 && radSign(radSub(RAD_ONE, t)) > 0 ? 1 : 2);
  const [first, second] = constructionRank(right) < constructionRank(left) ? [right, left] : [left, right];
  const normals = structuralIndex(snapshot).structure.normals;
  const shareFrom = (point: Division, start: string) => (point.a === start ? point.t : radSub(RAD_ONE, point.t));
  const basePlanes = normals
    .filter((normal) => sameLine(normal.line, [first.a, first.b]))
    .sort(
      (a, b) =>
        radSign(radSub(shareFrom(first, a.foot), shareFrom(first, b.foot))) ||
        Number(b.ring.includes(second.a)) - Number(a.ring.includes(second.a)),
    );
  for (const normal of basePlanes) {
    if (!normal.ring.includes(normal.foot)) continue;
    const other = normals.find(
      (candidate) =>
        sameLine(candidate.line, [second.a, second.b]) &&
        candidate.ring.length === normal.ring.length &&
        candidate.ring.every((vertex) => normal.ring.includes(vertex)),
    );
    if (!other) continue;
    while (!view.spend()) yield { kind: 'checkpoint' };
    const firstFoot = normal.foot,
      secondFoot = other.foot;
    const firstTop = first.a === firstFoot ? first.b : first.a;
    const secondTop = second.a === secondFoot ? second.b : second.a;
    const firstShare = shareFrom(first, firstFoot);
    const secondShare = shareFrom(second, secondFoot);
    const equal = radEq(firstShare, secondShare);
    const helper = equal
      ? second.point
      : yield {
          kind: 'acquire',
          request: {
            kind: 'definition',
            definition: radEq(firstShare, HALF)
              ? { kind: 'midpoint', a: secondFoot, b: secondTop }
              : { kind: 'division', a: secondFoot, b: secondTop, t: firstShare },
            preferredName: 'H',
            structural: true,
          },
        };
    if (!helper) continue;
    const ring = normal.ring;
    const existing = Object.keys(snapshot.planes).find((id) => planeTriple(snapshot, id)?.every((p) => ring.includes(p)));
    const plane = existing ?? (yield* acquireSemanticPlane(view, [ring[0], ring[1], ring[2]]));
    if (!plane) continue;
    const firstAxis: LineRef = [firstFoot, firstTop],
      secondAxis: LineRef = [secondFoot, secondTop];
    yield {
      kind: 'row',
      obligation: {
        binding: {
          kind: 'metric.parallel-heights',
          first: first.point,
          second: second.point,
          firstFoot,
          secondFoot,
          firstTop,
          secondTop,
          helper,
          plane,
        },
        premises: [
          first,
          second,
          ...(equal ? [] : [{ kind: 'division' as const, point: helper, a: secondFoot, b: secondTop, t: firstShare }]),
          { kind: 'equal-directed-segments', first: firstAxis, second: secondAxis },
          { kind: 'line-perp-plane', line: firstAxis, plane },
          { kind: 'line-perp-plane', line: secondAxis, plane },
          { kind: 'in-plane', point: firstFoot, plane },
          { kind: 'in-plane', point: secondFoot, plane },
          length(firstFoot, secondFoot),
          length(firstFoot, firstTop),
        ],
        conditions: [],
      },
    };
    return;
  }
}
