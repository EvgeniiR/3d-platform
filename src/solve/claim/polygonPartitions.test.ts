import { describe, expect, it } from 'vitest';
import { factKey } from './identity';
import { certifiesPolygonPartition, polygonChordPartitions } from './polygonPartitions';
import { polygonFans } from './polygonFans';
import { factShape } from './factShape';
import type { Cycle } from './types';

const claimKey = (cycle: Cycle, parts: readonly Cycle[]) => factKey({ kind: 'polygon-partition', cycle, parts });
const cross = (a: number, b: number) => a * b * b - a * a * b;
const twiceArea = (cycle: Cycle) => cycle.reduce((sum, a, i) => sum + cross(Number(a), Number(cycle[(i + 1) % cycle.length])), 0);

describe('convex polygon chord partition certificates', () => {
  it('enumerates every diagonal for the whole supported range with rotation and reversal independent identities', () => {
    for (let size = 3; size <= 40; size++) {
      const cycle = Array.from({ length: size }, (_, i) => String(i));
      const expected = [...polygonChordPartitions(cycle)];
      expect(expected).toHaveLength((size * (size - 3)) / 2);
      const keys = size <= 8 || size === 40 ? expected.map(({ cycle, parts }) => claimKey(cycle, parts)).sort() : [];
      if (keys.length) expect(new Set(keys).size).toBe(expected.length);
      // Check all legal sizes; full identity sweeps are bounded to representative sizes.
      for (const ordered of size <= 8 || size === 40 ? [cycle, [...cycle].reverse(), [...cycle.slice(1), cycle[0]]] : [cycle]) {
        const found = [...polygonChordPartitions(ordered)];
        if (keys.length) expect(found.map(({ cycle, parts }) => claimKey(cycle, parts)).sort()).toEqual(keys);
        for (const partition of found) {
          expect(certifiesPolygonPartition(partition.cycle, partition.parts)).toBe(true);
          expect(partition.parts.reduce((sum, part) => sum + twiceArea(part), 0)).toBe(twiceArea(ordered));
        }
      }
      for (const fan of polygonFans(cycle)) if (size > 3) expect(certifiesPolygonPartition(cycle, fan)).toBe(true);
    }
  });

  it('rejects duplicate pieces, gaps, crossing chords, wrong cycle order and points outside the parent', () => {
    const cycle = ['A', 'B', 'C', 'D', 'E', 'F'];
    for (const parts of [
      [
        ['A', 'B', 'C'],
        ['A', 'B', 'C'],
      ],
      [
        ['A', 'B', 'C'],
        ['D', 'E', 'F'],
      ],
      [
        ['A', 'B', 'D'],
        ['B', 'C', 'E'],
        ['A', 'E', 'F'],
      ],
      [
        ['A', 'C', 'B', 'D'],
        ['A', 'D', 'E', 'F'],
      ],
      [
        ['A', 'B', 'C', 'X'],
        ['A', 'D', 'E', 'F'],
      ],
      [cycle],
    ])
      expect(certifiesPolygonPartition(cycle, parts), JSON.stringify(parts)).toBe(false);
    const parts = [
      ['A', 'B', 'C', 'D'],
      ['D', 'E', 'F', 'A'],
    ];
    expect(certifiesPolygonPartition(cycle, parts)).toBe(true);
    expect(certifiesPolygonPartition(cycle, parts.map((p) => [...p].reverse()).reverse())).toBe(true);
    expect(factShape({ kind: 'polygon-partition', cycle, parts })).toBe(claimKey(cycle, parts));
  });

  it('charges every attempted diagonal and never emits a partial partition', () => {
    const cycle = ['A', 'B', 'C', 'D', 'E', 'F'];
    const complete = [...polygonChordPartitions(cycle)];
    for (let limit = 0; limit < 16; limit++) {
      let spent = 0;
      const partial = [...polygonChordPartitions(cycle, () => ++spent <= limit)];
      expect(spent).toBeLessThanOrEqual(limit + 1);
      expect(partial).toEqual(complete.slice(0, partial.length));
    }
    for (const cycle of [[], ['A', 'B'], ['A', 'B', 'A'], Array.from({ length: 41 }, (_, i) => String(i))]) {
      expect([...polygonChordPartitions(cycle)]).toEqual([]);
      expect(certifiesPolygonPartition(cycle, [])).toBe(false);
    }
  });
});
