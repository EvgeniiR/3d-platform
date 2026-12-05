/** A given direction through one reached edge share crosses a parallelogram face by the intercept theorem. */
import { RAD_ONE, radEq, radIsZero, radSign, radSub } from '../../math/rad';
import { factKey } from '../claim/identity';
import type { LineRef } from '../claim/types';
import type { SectionBoundaryInventory } from '../rules/sectionBoundaryInventory';
import { TraceBoundaryBuilder, equal, on, parallel } from './traceBoundaryBuilder';
import { nativeParallelFacts, reachedPlaneDirections, sourceParallel } from './sourceNativeDirectionClosure';
const sameEdge = (a: LineRef, b: LineRef) => a.every((point) => b.includes(point));

/**
 * In a native parallelogram `a b q p` the line through a reached point `h` of the side `ap` parallel to the side `ab`
 * meets the opposite side `bq` where the same directed share of `bq` lies (`section.parallel-intercept`).
 */
export function extendParallelogramDirectionTrace(
  g: TraceBoundaryBuilder,
  known: ReadonlySet<string>,
  inventory: SectionBoundaryInventory,
  skip = 0,
  accept?: (frame: readonly [string, string, string, string]) => boolean,
): string | null {
  const seeds = reachedPlaneDirections(g, known);
  if (!seeds.length) return null;
  const facts = nativeParallelFacts(g);
  for (const face of g.native) {
    if (face.length !== 4) continue;
    for (let start = 0; start < 4; start++)
      for (const reverse of [false, true]) {
        const [a, b, q, p] = [0, 1, 2, 3].map((i) => face[(start + (reverse ? 4 - i : i)) % 4]);
        if (accept && !accept([a, b, q, p])) continue;
        const side: LineRef = [a, b],
          start_: LineRef = [a, p],
          target: LineRef = [b, q];
        const claim = { kind: 'equal-directed-segments' as const, first: side, second: [p, q] as LineRef };
        if (!facts.some((fact) => factKey(fact) === factKey(claim))) continue;
        if (
          [...known].some(
            (point) => target.includes(point) || sameEdge(target, [g.shares.get(point)?.a ?? '', g.shares.get(point)?.b ?? '']),
          )
        )
          continue;
        const goal = inventory.goalEdges.some((edge) => sameEdge(edge, target));
        if (!goal || g.goals.length >= inventory.goalCorners) continue;
        for (const h of known) {
          const d = g.shares.get(h);
          if (!d || !sameEdge([d.a, d.b], start_) || radIsZero(d.t) || radEq(d.t, RAD_ONE)) continue;
          if (radSign(d.t) <= 0 || radSign(radSub(RAD_ONE, d.t)) <= 0) continue;
          for (const { line: reference, given } of seeds) {
            if (!sourceParallel(g, side, reference, facts)) continue;
            if (skip-- > 0) continue;
            const plane = g.facePlane(face);
            if (!given) g.inDirection(reference, g.question.plane);
            if (!sameEdge(side, reference)) g.transferDirection(side, reference, g.question.plane);
            g.inDirection(side, plane);
            g.nonparallel(target, side, [a, b, q]);
            g.nonparallel(side, start_, [a, b, p]);
            const point = g.parallelMeet(h, side, target, plane, 'X', true);
            const share = g.share(h, a, p);
            g.s.add({ kind: 'section.parallel-intercept', a, b, p, q, h, m: point }, [
              equal(side, [p, q]),
              { kind: 'not-parallel-directions', first: side, second: start_ },
              share,
              on(point, target),
              parallel([h, point], side),
            ]);
            g.register({ kind: 'division', point, a: b, b: q, t: share.t });
            return point;
          }
        }
      }
  }
  return null;
}
