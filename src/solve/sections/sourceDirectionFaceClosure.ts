/** A given direction and one reached edge share start a native-face trace by Thales. */
import { RAD_ONE, radEq, radIsZero, radSign, radSub } from '../../math/rad';
import type { LineRef } from '../claim/types';
import type { SectionBoundaryInventory } from '../rules/sectionBoundaryInventory';
import { TraceBoundaryBuilder } from './traceBoundaryBuilder';
import { nativeParallelFacts, reachedPlaneDirections, sourceParallel } from './sourceNativeDirectionClosure';
const sameEdge = (a: LineRef, b: LineRef) => a.every((point) => b.includes(point));
export function extendGivenDirectionFaceTrace(
  g: TraceBoundaryBuilder,
  known: ReadonlySet<string>,
  inventory: SectionBoundaryInventory,
  skip = 0,
): string | null {
  const seeds = reachedPlaneDirections(g, known);
  if (!seeds.length) return null;
  const facts = nativeParallelFacts(g);
  for (const face of g.carriers)
    for (const apex of face)
      for (const through of known) {
        const d = g.shares.get(through);
        if (!d || ![d.a, d.b].includes(apex)) continue;
        const u = d.a === apex ? d.b : d.a;
        if (!face.includes(u)) continue;
        const share = g.share(through, apex, u);
        if (radIsZero(share.t) || radEq(share.t, RAD_ONE)) continue;
        for (const v of face) {
          if (v === apex || v === u) continue;
          const target: LineRef = [apex, v],
            chord: LineRef = [u, v];
          if (
            [...known].some(
              (point) =>
                target.includes(point) || (g.shares.has(point) && sameEdge([g.shares.get(point)!.a, g.shares.get(point)!.b], target)),
            )
          )
            continue;
          const goal = inventory.goalEdges.some((edge) => sameEdge(edge, target));
          const nativeEdge = g.native.some((cycle) => cycle.some((point, at) => sameEdge(target, [point, cycle[(at + 1) % cycle.length]])));
          if (!goal && !nativeEdge) continue;
          const interior = radSign(share.t) > 0 && radSign(radSub(RAD_ONE, share.t)) > 0;
          if (
            goal !== interior ||
            (goal && g.goals.length >= inventory.goalCorners) ||
            (!goal && Object.keys(g.s.auxiliaries).length - g.goals.length >= inventory.auxiliaries)
          )
            continue;
          for (const { line: reference, given } of seeds) {
            const identical = sameEdge(reference, chord);
            if (!identical && !sourceParallel(g, chord, reference, facts, true)) continue;
            if (skip-- > 0) continue;
            if (!given) g.inDirection(reference, g.question.plane);
            if (!identical) g.transferDirection(chord, reference, g.question.plane);
            const plane = g.facePlane(face);
            g.inDirection(chord, plane);
            g.nonparallel(target, chord, [apex, u, v]);
            const point = g.parallelMeet(through, chord, target, plane, 'X', goal);
            g.thales(apex, [u, v], [through, point]);
            return point;
          }
        }
      }
  return null;
}
