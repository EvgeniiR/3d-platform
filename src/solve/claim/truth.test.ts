import { describe, expect, it } from 'vitest';
import { parseExact } from '../../math/parse';
import { v3int } from '../../math/vec3';
import { freezeSnapshot } from './identity';
import { holds, resolvePlane, resolvePoint } from './truth';
import type { PointRecord } from './types';
const q = parseExact;
const fixed = (x: number, y: number, z: number): PointRecord => ({
  origin: 'given',
  definition: { kind: 'fixed', position: v3int(x, y, z) },
});
const points = { A: fixed(0, 0, 0), B: fixed(2, 0, 0), C: fixed(2, 2, 0), D: fixed(0, 2, 0), S: fixed(0, 0, 3) };
describe('exact truth without logical admission', () => {
  it('reconstructs relative points and carriers, rejecting cyclic or absent definitions', () => {
    const snapshot = freezeSnapshot({
      points: {
        ...points,
        O: { origin: 'auxiliary', definition: { kind: 'midpoint', a: 'A', b: 'C' } },
        X: { origin: 'auxiliary', definition: { kind: 'midpoint', a: 'X', b: 'B' } },
      },
      planes: { base: { triple: ['A', 'B', 'C'] }, collapsed: { triple: ['A', 'A', 'B'] }, missing: { triple: ['A', 'B', 'Z'] } },
      sources: {},
      reservedNames: [],
    });
    expect(resolvePoint(snapshot, 'O')).toEqual(v3int(1, 1, 0));
    expect(resolvePoint(snapshot, 'X')).toBeNull();
    expect(resolvePlane(snapshot, 'collapsed')).toBeNull();
    expect(resolvePlane(snapshot, 'missing')).toBeNull();
    expect(holds(snapshot, { kind: 'in-plane', point: 'O', plane: 'base' })).toBe(true);
    expect(holds(snapshot, { kind: 'in-plane', point: 'S', plane: 'base' })).toBe(false);
    expect(holds(snapshot, { kind: 'line-perp-plane', line: ['A', 'A'], plane: 'base' })).toBe(false);
  });
  it('certifies every claim family without manufacturing a rule certificate', () => {
    const snapshot = freezeSnapshot({
      points: { ...points, O: { origin: 'given', definition: { kind: 'midpoint', a: 'A', b: 'C' } } },
      planes: { base: { triple: ['A', 'B', 'C'] } },
      sources: {},
      reservedNames: [],
    });
    expect(holds(snapshot, { kind: 'square', cycle: ['A', 'B', 'C', 'D'] })).toBe(true);
    expect(holds(snapshot, { kind: 'centre', point: 'O', square: ['A', 'B', 'C', 'D'] })).toBe(true);
    expect(holds(snapshot, { kind: 'foot-line', point: 'S', line: ['A', 'B'], foot: 'A' })).toBe(true);
    expect(holds(snapshot, { kind: 'line-in-plane', line: ['A', 'B'], plane: 'base' })).toBe(true);
    expect(holds(snapshot, { kind: 'orthogonal-directions', first: ['A', 'S'], second: ['B', 'C'] })).toBe(true);
    expect(holds(snapshot, { kind: 'distance-sq', point: 'S', plane: 'base', value: q('9') })).toBe(true);
    expect(holds(snapshot, { kind: 'distance-sq', point: 'S', plane: 'base', value: q('-9') })).toBe(false);
    expect(holds(snapshot, { kind: 'length-sq', segment: ['A', 'B'], value: q('5') })).toBe(false);
  });
  it('sweeps directed divisions including extrapolation and endpoints', () => {
    for (const t of ['-2', '-1/2', '0', '1/2', '1', '2']) {
      const snapshot = freezeSnapshot({
        points: { ...points, P: { origin: 'given', definition: { kind: 'division', a: 'A', b: 'B', t: q(t) } } },
        planes: {},
        sources: {},
        reservedNames: [],
      });
      expect(holds(snapshot, { kind: 'division', point: 'P', a: 'A', b: 'B', t: q(t) })).toBe(true);
      expect(holds(snapshot, { kind: 'on-line', point: 'P', line: ['B', 'A'] })).toBe(true);
    }
  });
});
