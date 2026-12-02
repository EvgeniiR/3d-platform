/** A trace across opposite edges of a rectangle has a right triangle in that face. */
import { RAD_ONE, radEq, radSign, radSub } from '../../math/rad';
import { factKey } from '../claim/identity';
import type { Claim, Cycle, LineRef } from '../claim/types';
import { nativeParallelFacts, sourcePlaneDirections } from './sourceNativeDirectionClosure';
import { TraceBoundaryBuilder, equal, on, parallel } from './traceBoundaryBuilder';

export function extendSectionTraceRightTriangle(g: TraceBoundaryBuilder, cycle: Cycle): void {
  if (cycle.length !== 4 || sourcePlaneDirections(g).length !== 1) return;
  const facts = nativeParallelFacts(g);
  const measured = (segment: LineRef) => ({ kind: 'length-sq' as const, segment });
  const normal = (first: LineRef, second: LineRef) => ({ kind: 'orthogonal-directions' as const, first, second });
  const has = (claim: Claim) => facts.some((fact) => factKey(fact) === factKey(claim));
  for (const face of g.native) {
    if (face.length !== 4) continue;
    for (let i = 0; i < 4; i++)
      for (const sign of [1, -1]) {
        const [a, b, q, p] = Array.from({ length: 4 }, (_, j) => face[(i + 4 + sign * j) % 4]);
        const fixed: LineRef = [a, b],
          firstEdge: LineRef = [a, p],
          secondEdge: LineRef = [b, q];
        if (!has(equal(fixed, [p, q]) as Claim) || !has(normal(fixed, secondEdge))) continue;
        const shareOn = (point: string, [first, last]: LineRef) => {
          if (g.base.points[point]?.origin !== 'given') return null;
          const d = g.shares.get(point);
          if (!d || ![d.a, d.b].includes(first) || ![d.a, d.b].includes(last)) return null;
          const share = g.share(point, first, last);
          return radSign(share.t) > 0 && radSign(radSub(RAD_ONE, share.t)) > 0 ? share : null;
        };
        for (let j = 0; j < cycle.length; j++) {
          const m = cycle[j],
            n = cycle[(j + sign + cycle.length) % cycle.length];
          const lower = shareOn(m, firstEdge),
            upper = shareOn(n, secondEdge);
          if (!lower || !upper || radEq(lower.t, upper.t) || radSign(radSub(upper.t, lower.t)) < 0) continue;
          const plane = g.facePlane(face);
          g.inDirection(fixed, plane);
          g.nonparallel(secondEdge, fixed, [b, q, a]);
          g.nonparallel(fixed, firstEdge, [a, b, p]);
          const h = g.parallelMeet(m, fixed, secondEdge, plane, 'H', false, false);
          const across: LineRef = [m, h],
            rise: LineRef = [h, n];
          const level = g.register({ kind: 'division', point: h, a: b, b: q, t: lower.t });
          g.s.add({ kind: 'section.parallel-intercept', a, b, p, q, h: m, m: h }, [
            equal(fixed, [p, q]),
            { kind: 'not-parallel-directions', first: fixed, second: firstEdge },
            lower,
            on(h, secondEdge),
            parallel(across, fixed),
          ]);
          g.s.add({ kind: 'metric.equal-segment', first: fixed, second: across }, [equal(across, fixed), measured(fixed)]);
          g.s.add({ kind: 'metric.division-pair', first: h, second: n, a: b, b: q }, [level, upper, measured(secondEdge)]);
          g.online(n, secondEdge);
          g.subparallel(rise, secondEdge);
          g.s.add({ kind: 'parallel.perpendicular-transfer', first: fixed, second: across, normal: secondEdge }, [
            parallel(fixed, across),
            normal(fixed, secondEdge),
          ]);
          g.s.add({ kind: 'parallel.perpendicular-transfer', first: secondEdge, second: rise, normal: across }, [
            parallel(secondEdge, rise),
            normal(secondEdge, across),
          ]);
          g.s.add({ kind: 'metric.pythagoras', at: h, a: m, b: n }, [measured(across), measured(rise), normal(across, rise)]);
          return;
        }
      }
  }
}
