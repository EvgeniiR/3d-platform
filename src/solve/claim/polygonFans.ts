/** Finite combinatorial alternatives; polygon convexity remains a checked theorem premise. */
import type { Cycle, Triple } from './types';
import { drainInspectionCursor, INSPECTED, inspectionCursor, type InspectionCursor, type InspectionSequence } from './inspectionCursor';

export function validFanCycle(cycle: Cycle): boolean {
  return cycle.length >= 3 && cycle.length <= 40 && new Set(cycle).size === cycle.length;
}

/** Explicit start and triangle-link inspections; a partially built fan stays inside its cursor. */
function* fanSteps(cycle: Cycle): InspectionSequence<readonly Triple[]> {
  if (!validFanCycle(cycle)) return;
  for (let start = 0; start < cycle.length; start++) {
    yield INSPECTED;
    const triangles: Triple[] = [];
    for (let at = 1; at < cycle.length - 1; at++) {
      yield INSPECTED;
      triangles.push([cycle[start], cycle[(start + at) % cycle.length], cycle[(start + at + 1) % cycle.length]]);
    }
    yield { kind: 'value', value: triangles };
  }
}
export function polygonFansCursor(cycle: Cycle): InspectionCursor<readonly Triple[]> {
  return inspectionCursor(fanSteps(cycle));
}
/** All vertex-rooted cyclic fans, with the original paid eager enumeration. */
export function* polygonFans(cycle: Cycle, spend: () => boolean = () => true): Iterable<readonly Triple[]> {
  yield* drainInspectionCursor(polygonFansCursor(cycle), spend);
}
