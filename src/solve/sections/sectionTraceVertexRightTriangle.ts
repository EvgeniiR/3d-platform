/** An edge point and a neighbouring vertex can form a right triangle in their common face. */
import { RAD_ONE, radSign, radSub } from '../../math/rad';
import { factKey } from '../claim/identity';
import type { Cycle, LineRef } from '../claim/types';
import { nativeParallelFacts } from './sourceNativeDirectionClosure';
import { TraceBoundaryBuilder, parallel } from './traceBoundaryBuilder';

export function extendSectionTraceVertexRightTriangle(g: TraceBoundaryBuilder, cycle: Cycle): void {
  if (cycle.length !== 4) return;
  const rights = new Set(
    nativeParallelFacts(g)
      .filter((fact) => fact.kind === 'orthogonal-directions')
      .map(factKey),
  );
  const length = (segment: LineRef) => ({ kind: 'length-sq' as const, segment });
  for (const [index, point] of cycle.entries()) {
    const division = g.shares.get(point);
    if (!division || g.base.points[point]?.origin !== 'given') continue;
    if (radSign(division.t) <= 0 || radSign(radSub(RAD_ONE, division.t)) <= 0) continue;
    const { a, b } = division;
    const carrier: LineRef = [a, b];
    for (const offset of [1, cycle.length - 1]) {
      const vertex = cycle[(index + offset) % cycle.length];
      for (const at of carrier) {
        const side: LineRef = [at, vertex];
        const right = { kind: 'orthogonal-directions' as const, first: side, second: carrier };
        if (!rights.has(factKey(right))) continue;
        const leg: LineRef = [at, point];
        const angle = { kind: 'orthogonal-directions' as const, first: side, second: leg };
        g.s.add({ kind: 'metric.division-length', a, b, point }, [division, length(carrier)]);
        g.subparallel(leg, carrier);
        g.s.add({ kind: 'parallel.perpendicular-transfer', first: carrier, second: leg, normal: side }, [parallel(carrier, leg), right]);
        g.s.add({ kind: 'metric.pythagoras', at, a: vertex, b: point }, [length(side), length(leg), angle]);
      }
    }
  }
}
