/** Chord certificates depend only on cyclic incidence and a proved convex parent polygon. */
import type { Cycle, LineRef } from './types';
import { stableKey } from './identity';
import { validFanCycle } from './polygonFans';
import { drainInspectionCursor, INSPECTED, inspectionCursor, type InspectionCursor, type InspectionSequence } from './inspectionCursor';

// Vertices are distinct, so the lexicographically least vertex fixes each orientation's root.
const key = (cycle: Cycle) => {
  const start = cycle.reduce((least, p, i) => (p < cycle[least] ? i : least), 0);
  const forward = [...cycle.slice(start), ...cycle.slice(0, start)];
  const backward = [forward[0], ...forward.slice(1).reverse()];
  return stableKey(forward[1] < backward[1] ? forward : backward);
};
const edgeKey = ([a, b]: LineRef) => stableKey(a < b ? [a, b] : [b, a]);
function split(cycle: Cycle, a: string, b: string): readonly [Cycle, Cycle] | null {
  const i = cycle.indexOf(a),
    j = cycle.indexOf(b);
  if (i < 0 || j < 0 || i === j) return null;
  const lo = Math.min(i, j),
    hi = Math.max(i, j);
  if (hi === lo + 1 || (lo === 0 && hi === cycle.length - 1)) return null;
  return [cycle.slice(lo, hi + 1), [...cycle.slice(hi), ...cycle.slice(0, lo + 1)]];
}

/**
 * Reconstruct the cells by inserting every proposed internal chord. A chord must split one
 * existing cell, so crossing chords fail. Equality with the proposed cells proves coverage
 * and disjoint interiors; convexity is a separate school-theorem premise.
 */
export function certifiesPolygonPartition(cycle: Cycle, parts: readonly Cycle[]): boolean {
  if (!validFanCycle(cycle) || parts.length < 2 || parts.length > cycle.length - 2) return false;
  if (parts.some((part) => !validFanCycle(part) || part.some((p) => !cycle.includes(p)))) return false;
  const proposed = new Set(parts.map(key));
  if (proposed.size !== parts.length) return false;
  const boundary = new Set(cycle.map((p, i) => edgeKey([p, cycle[(i + 1) % cycle.length]])));
  const chords = new Map<string, LineRef>();
  for (const part of parts)
    for (let i = 0; i < part.length; i++) {
      const edge: LineRef = [part[i], part[(i + 1) % part.length]],
        id = edgeKey(edge);
      if (!boundary.has(id)) chords.set(id, edge);
    }
  if (chords.size !== parts.length - 1) return false;
  const cells: Cycle[] = [cycle];
  for (const [a, b] of chords.values()) {
    let found = false;
    for (let i = 0; i < cells.length; i++) {
      const children = split(cells[i], a, b);
      if (!children) continue;
      cells.splice(i, 1, ...children);
      found = true;
      break;
    }
    if (!found) return false;
  }
  return cells.length === proposed.size && cells.every((cell) => proposed.has(key(cell)));
}

export interface PolygonChordPartition {
  readonly cycle: Cycle;
  readonly parts: readonly [Cycle, Cycle];
}
function* chordSteps(cycle: Cycle): InspectionSequence<PolygonChordPartition> {
  if (!validFanCycle(cycle)) return;
  for (let i = 0; i < cycle.length; i++)
    for (let j = i + 2; j < cycle.length; j++) {
      yield INSPECTED;
      const parts = split(cycle, cycle[i], cycle[j]);
      if (parts) yield { kind: 'value', value: { cycle, parts } };
    }
}
export function polygonChordPartitionsCursor(cycle: Cycle): InspectionCursor<PolygonChordPartition> {
  return inspectionCursor(chordSteps(cycle));
}
/** All one-chord partitions, preserving the original pair order and rejected adjacency inspection. */
export function* polygonChordPartitions(cycle: Cycle, spend: () => boolean = () => true): Iterable<PolygonChordPartition> {
  yield* drainInspectionCursor(polygonChordPartitionsCursor(cycle), spend);
}
