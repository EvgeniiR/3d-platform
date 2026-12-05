/** Project a lateral midpoint onto the base using the midline of its triangular face. */
import { RAD_ONE, radEq, radSub } from '../../math/rad';
import type { Cycle, LineRef } from '../claim/types';
import { lengthDemand } from '../planning/metricDemands';
import { figureStructure } from '../planning/structure/figureStructure';
import { sameLine } from '../rules/pilotIncidence';
import { member, parallel, type TraceBoundaryBuilder } from './traceBoundaryBuilder';

export function extendBaseMidlineProjection(g: TraceBoundaryBuilder, cycle: Cycle, available: number): void {
  if (available < 1 || cycle.length !== 4) return;
  for (const { line, ring, foot: baseFoot } of figureStructure(g.base.figure).normals) {
    if (baseFoot === 'centre') continue;
    const offBase = cycle.filter((point) => {
      const share = g.shares.get(point);
      return !ring.includes(point) && (!share || ![share.a, share.b].every((end) => ring.includes(end)));
    });
    if (offBase.length !== 2) continue;
    const onAxis = offBase.find((point) => {
      const placement = g.shares.get(point);
      return placement && sameLine([placement.a, placement.b], line);
    });
    const point = offBase.find((end) => end !== onAxis);
    const share = point ? g.shares.get(point) : undefined;
    const apex = line.find((end) => end !== baseFoot);
    const corner = share && (share.a === apex ? share.b : share.b === apex ? share.a : undefined);
    if (
      !onAxis ||
      !g.goals.some(({ point: sectionCorner }) => sectionCorner === onAxis) ||
      !apex ||
      !point ||
      g.base.points[point]?.origin !== 'given' ||
      !share ||
      !corner ||
      !ring.includes(corner) ||
      !g.native.some((face) => [baseFoot, apex, corner].every((end) => face.includes(end))) ||
      !radEq(share.t, radSub(RAD_ONE, share.t))
    )
      continue;
    const plane = g.facePlane(ring);
    const image = g.s.addAux({ kind: 'midpoint', a: corner, b: baseFoot }, 'H');
    if (!g.s.construct(image)) return;
    const division = g.register({ kind: 'division', point: image, a: corner, b: baseFoot, t: share.t });
    const rise: LineRef = [point, image];
    const normal = { kind: 'line-perp-plane' as const, line, plane };
    const imageNormal = { kind: 'line-perp-plane' as const, line: rise, plane };
    g.inPlane(image, plane);
    g.s.add({ kind: 'similarity.parallel-division', vertex: corner, first: apex, second: baseFoot, point, image }, [
      share,
      division,
      lengthDemand(...line),
    ]);
    g.s.add({ kind: 'perpendicular.parallel-normal', line: rise, normal: line, plane }, [parallel(rise, line), normal]);
    g.s.add({ kind: 'projection.foot-plane', point, foot: image, plane }, [member(image, plane), imageNormal]);
    const sectionAxis: LineRef = [onAxis, baseFoot];
    g.s.add({ kind: 'perpendicular.parallel-normal', line: sectionAxis, normal: line, plane }, [
      g.subparallel(sectionAxis, line),
      normal,
    ]);
    g.s.add({ kind: 'projection.foot-plane', point: onAxis, foot: baseFoot, plane }, [
      member(baseFoot, plane),
      { kind: 'line-perp-plane', line: sectionAxis, plane },
    ]);
    return;
  }
}
