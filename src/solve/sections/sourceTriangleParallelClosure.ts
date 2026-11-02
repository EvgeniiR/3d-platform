/** Equal signed shares transfer a proved native-edge direction between triangular faces. */
import { RAD_ONE, radEq, radIsZero, radSign, radSub } from '../../math/rad';
import type { LineRef } from '../claim/types';
import type { SectionBoundaryInventory } from '../rules/sectionBoundaryInventory';
import { TraceBoundaryBuilder, nc } from './traceBoundaryBuilder';
import { nativeParallelFacts, sourceParallel } from './sourceNativeDirectionClosure';

const sameEdge = (first: LineRef, second: LineRef) => first.every((point) => second.includes(point));
export function extendTriangleParallelTrace(
  g: TraceBoundaryBuilder,
  known: ReadonlySet<string>,
  inventory: SectionBoundaryInventory,
  skip = 0,
): string | null {
  const onEdge = (point: string, edge: LineRef) => {
    const share = g.shares.get(point);
    return edge.includes(point) || (!!share && sameEdge([share.a, share.b], edge));
  };
  const nativeFacts = nativeParallelFacts(g);
  for (const face of g.carriers) {
    const triangle = face.slice(0, 3);
    if (triangle.length !== 3) continue;
    for (const apex of triangle) {
      const [a, b] = triangle.filter((point) => point !== apex);
      const first = [...known].find((point) => g.shares.has(point) && onEdge(point, [apex, a]));
      const second = [...known].find((point) => g.shares.has(point) && onEdge(point, [apex, b]));
      if (!first || !second || first === second) continue;
      const p = g.share(first, apex, a),
        q = g.share(second, apex, b);
      if (radIsZero(p.t) || radEq(p.t, RAD_ONE) || !radEq(p.t, q.t)) continue;
      const along: LineRef = [a, b];
      for (const other of g.carriers) {
        const otherTriangle = other.slice(0, 3);
        if (otherTriangle.length !== 3) continue;
        for (const vertex of otherTriangle) {
          const side = otherTriangle.filter((point) => point !== vertex) as unknown as LineRef;
          if (!sourceParallel(g, side, along, nativeFacts, true)) continue;
          for (const [near, far] of [side, [side[1], side[0]] as LineRef]) {
            const target: LineRef = [vertex, far];
            if ([...known].some((point) => onEdge(point, target))) continue;
            const through = [...known].find((point) => g.shares.has(point) && onEdge(point, [vertex, near]));
            if (!through) continue;
            const share = g.share(through, vertex, near);
            if (radIsZero(share.t) || radEq(share.t, RAD_ONE)) continue;
            const goal = inventory.goalEdges.some((edge) => sameEdge(edge, target));
            const interior = radSign(share.t) > 0 && radSign(radSub(RAD_ONE, share.t)) > 0;
            if (
              goal !== interior ||
              (goal && g.goals.length >= inventory.goalCorners) ||
              (!goal && Object.keys(g.s.auxiliaries).length - g.goals.length >= inventory.auxiliaries)
            )
              continue;
            if (skip-- > 0) continue;
            g.noncollinearTriangle([apex, a, b]);
            g.s.add({ kind: 'section.thales-converse', apex, first: along, second: [first, second] }, [nc([apex, a, b]), p, q]);
            g.inDirection([first, second], g.question.plane);
            g.transferDirection(along, [first, second], g.question.plane);
            if (!sameEdge(side, along)) g.transferDirection(side, along, g.question.plane);
            const plane = g.facePlane(other);
            g.inDirection(side, plane);
            g.nonparallel(target, side, [vertex, near, far]);
            const point = g.parallelMeet(through, side, target, plane, 'X', goal);
            g.thales(vertex, [near, far], [through, point]);
            return point;
          }
        }
      }
    }
  }
  return null;
}
