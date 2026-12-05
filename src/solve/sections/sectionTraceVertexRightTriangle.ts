/** An edge point and a neighbouring vertex can form a right triangle in their common face. */
import { RAD_ONE, radSign, radSub } from '../../math/rad';
import { factKey } from '../claim/identity';
import type { Cycle, LineRef } from '../claim/types';
import { nativeParallelFacts } from './sourceNativeDirectionClosure';
import { TraceBoundaryBuilder, contained, parallel } from './traceBoundaryBuilder';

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

/** A cut along a native face diagonal and a normal edge has a right corner from the face declaration. */
export function extendNativeDiagonalRightAngle(g: TraceBoundaryBuilder, cycle: Cycle): void {
  if (cycle.length !== 4) return;
  let facts: ReturnType<typeof nativeParallelFacts> | undefined;
  for (const [index, start] of cycle.entries()) {
    const end = cycle[(index + 1) % cycle.length];
    const face = g.native.find(
      (ring) => ring.length === 4 && ring.includes(start) && ring[(ring.indexOf(start) + 2) % 4] === end,
    );
    if (!face) continue;
    const plane = g.facePlane(face);
    const adjacent: LineRef[] = [
      [start, cycle[(index + 3) % 4]],
      [end, cycle[(index + 2) % 4]],
    ];
    facts ??= nativeParallelFacts(g);
    const perpendicular = facts.find(
      (claim) =>
        claim.kind === 'line-perp-plane' &&
        claim.plane === plane &&
        adjacent.some((side) => claim.line.every((point) => side.includes(point))),
    );
    if (!perpendicular || perpendicular.kind !== 'line-perp-plane') continue;
    const line = g.contain([start, end], plane);
    g.s.add({ kind: 'perpendicular.plane-direction', normal: perpendicular.line, line, plane }, [
      perpendicular,
      contained(line, plane),
    ]);
    return;
  }
}
