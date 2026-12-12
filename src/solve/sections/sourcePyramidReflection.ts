/** Reflect one reached lateral point into a missing corner of its invariant section. */
import { RAD_ONE, radSign, radSub } from '../../math/rad';
import { planeTriple } from '../claim/planes';
import type { LineRef, Triple } from '../claim/types';
import type { PyramidDiameterMirror } from '../rules/figureReflections';
import { sameLine } from '../rules/pilotIncidence';
import { reflectedAnchorShares } from '../rules/pyramidReflectedCut';
import type { SectionBoundaryInventory } from '../rules/sectionBoundaryInventory';
import { member, nc, on, parallel, TraceBoundaryBuilder } from './traceBoundaryBuilder';

export function extendPyramidReflection(
  g: TraceBoundaryBuilder,
  known: ReadonlySet<string>,
  inventory: SectionBoundaryInventory,
  mirrors: readonly PyramidDiameterMirror[],
  allowsCarrier: (carrier: Triple) => boolean,
  skip: number,
): string | null {
  const triple = planeTriple(g.base, g.question.plane);
  if (!triple || g.goals.length >= inventory.goalCorners) return null;
  const anchorOrders = triple.map((fixed): Triple => {
    const [first, second] = triple.filter((id) => id !== fixed);
    return [fixed, first, second];
  });
  for (const { plane: mirror, base, images, lateralImages } of mirrors) {
    const [apex] = mirror;
    const invariance = anchorOrders
      .map((anchors) => ({ anchors, shares: reflectedAnchorShares(anchors, images, (id) => g.shares.get(id)) }))
      .find(({ shares }) => shares);
    if (!invariance?.shares) continue;
    const { anchors, shares } = invariance;
    for (const original of known) {
      const cut = g.shares.get(original);
      if (!cut || ![cut.a, cut.b].includes(apex) || radSign(cut.t) <= 0 || radSign(radSub(RAD_ONE, cut.t)) <= 0) continue;
      const from = cut.a === apex ? cut.b : cut.a;
      const image = lateralImages.get(from);
      if (!image) continue;
      const { vertex: to, carrier: diagonal } = image;
      const target: LineRef = [apex, to];
      if (!inventory.goalEdges.some((edge) => sameLine(edge, target))) continue;
      if (
        [...known].some((point) => {
          const division = g.shares.get(point);
          return target.includes(point) || (!!division && sameLine([division.a, division.b], target));
        })
      )
        continue;
      const pair: LineRef = [from, to];
      if (!allowsCarrier(diagonal) || skip-- > 0) continue;
      const plane = g.question.plane;
      const carrier = g.facePlane(diagonal);
      g.inDirection(pair, carrier);
      g.nonparallel(target, pair, diagonal);
      const point = g.parallelMeet(original, pair, target, carrier, 'X', true, false);
      g.noncollinearTriangle(anchors);
      g.s.add({ kind: 'section.pyramid-reflected-cut', mirror, plane, anchors, pair, original, point }, [
        { kind: 'regular-polygon', cycle: base },
        nc(anchors),
        ...anchors.map((id) => member(id, plane)),
        ...shares,
        member(original, plane),
        cut,
        on(point, target),
        parallel([original, point], pair),
      ]);
      g.register({ kind: 'division', point, a: apex, b: to, t: cut.a === apex ? cut.t : radSub(RAD_ONE, cut.t) });
      g.events.push({ kind: 'parallel', carrier, through: original, along: pair, target: point, edge: target });
      return point;
    }
  }
  return null;
}
