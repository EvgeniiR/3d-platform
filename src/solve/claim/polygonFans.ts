/** Finite combinatorial alternatives; polygon convexity remains a checked theorem premise. */
import type { Cycle, Triple } from './types';

export function validFanCycle(cycle: Cycle): boolean {
  return cycle.length >= 3 && cycle.length <= 40 && new Set(cycle).size === cycle.length;
}

/** All vertex-rooted cyclic fans, with paid enumeration when used inside proof search. */
export function* polygonFans(cycle: Cycle, spend: () => boolean = () => true): Iterable<readonly Triple[]> {
  if (!validFanCycle(cycle)) return;
  for (let start = 0; start < cycle.length; start++) {
    if (!spend()) return;
    const triangles: Triple[] = [];
    for (let at = 1; at < cycle.length - 1; at++) {
      if (!spend()) return;
      triangles.push([cycle[start], cycle[(start + at) % cycle.length], cycle[(start + at + 1) % cycle.length]]);
    }
    yield triangles;
  }
}
