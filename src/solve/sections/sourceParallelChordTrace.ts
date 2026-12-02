/** One given partial chord transfers a trace between the parallel sides of a checked parallelogram face. */
import { RAD_ONE, radAdd, radEq, radIsZero, radSign, radSub } from '../../math/rad';
import type { LineRef, Square } from '../claim/types';
import type { SectionBoundaryInventory } from '../rules/sectionBoundaryInventory';
import { nativeFaceShape } from './sourceParallelFaceClosure';
import { reachedPlaneDirections } from './sourceNativeDirectionClosure';
import { TraceBoundaryBuilder, on, parallel } from './traceBoundaryBuilder';
const sameLine = (a: LineRef, b: LineRef) => a.every((point) => b.includes(point));

export function extendParallelChordTrace(
  g: TraceBoundaryBuilder,
  known: ReadonlySet<string>,
  inventory: SectionBoundaryInventory,
  skip = 0,
): string | null {
  const directions = reachedPlaneDirections(g, known);
  if (!directions.length) return null;
  for (const face of g.native) {
    if (face.length !== 4) continue;
    const shape = nativeFaceShape(g, face as Square);
    if (!shape) continue;
    for (let start = 0; start < 4; start++)
      for (const reverse of [false, true]) {
        const cycle = [0, 1, 2, 3].map((at) => face[(start + (reverse ? 4 - at : at)) % 4]) as unknown as Square;
        const [a, b, c, d] = cycle,
          target: LineRef = [a, b];
        if (
          [...known].some(
            (point) =>
              target.includes(point) || (g.shares.has(point) && sameLine([g.shares.get(point)!.a, g.shares.get(point)!.b], target)),
          )
        )
          continue;
        for (const { line: seed, given } of directions)
          for (const [reference, end] of [seed, [seed[1], seed[0]] as LineRef]) {
            const share = g.shares.get(reference);
            if (end !== c || !share || !sameLine([share.a, share.b], target)) continue;
            const p = g.share(reference, a, b);
            for (const through of known) {
              const source = g.shares.get(through);
              if (!source || !sameLine([source.a, source.b], [d, c])) continue;
              const q = g.share(through, d, c),
                t = radSub(radAdd(p.t, q.t), RAD_ONE);
              if (radIsZero(t) || radEq(t, RAD_ONE)) continue;
              const goal = inventory.goalEdges.some((edge) => sameLine(edge, target));
              const interior = radSign(t) > 0 && radSign(radSub(RAD_ONE, t)) > 0;
              if (
                goal !== interior ||
                (goal && g.goals.length >= inventory.goalCorners) ||
                (!goal && Object.keys(g.s.auxiliaries).length - g.goals.length >= inventory.auxiliaries)
              )
                continue;
              if (skip-- > 0) continue;
              const plane = g.facePlane(face),
                along: LineRef = [reference, c];
              const anchor = radIsZero(p.t) ? b : a,
                witness: LineRef = [anchor, reference];
              g.inDirection(along, plane);
              if (!given) g.inDirection(along, g.question.plane);
              g.nonparallel(witness, along, [anchor, reference, c]);
              g.subparallel(witness, target);
              g.subparallel(along, along);
              g.transferNonparallel(target, along, witness, along);
              const point = g.parallelMeet(through, along, target, plane, 'X', goal);
              g.s.add({ kind: 'section.parallel-chord-intercept', cycle, reference, through, point }, [
                shape,
                p,
                q,
                on(point, target),
                parallel([through, point], along),
              ]);
              g.register({ kind: 'division', point, a, b, t });
              return point;
            }
          }
      }
  }
  return null;
}
