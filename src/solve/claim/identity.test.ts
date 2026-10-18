import { describe, expect, it } from 'vitest';
import { parseExact } from '../../math/parse';
import { v3int } from '../../math/vec3';
import { applicationShape, auxiliaryId, factKey, freezeSnapshot, hasSnapshotIdentity, immutable, planeId, stableKey } from './identity';
import type { Application, Claim, SnapshotInput, Square } from './types';

const q = parseExact;
describe('semantic proof identities', () => {
  it('shares only owned immutable branches and never caches a public shallow freeze', () => {
    const input = { nested: { value: 1 } };
    const owned = immutable(input);
    expect(immutable({ owned }).owned).toBe(owned);
    input.nested.value = 2;
    expect(owned.nested.value).toBe(1);
    const shallow = Object.freeze({ nested: { value: 1 } });
    const first = stableKey(shallow);
    shallow.nested.value = 3;
    expect(stableKey(shallow)).not.toBe(first);
    const data: SnapshotInput = { points: {}, planes: {}, sources: {}, reservedNames: [] };
    const snapshot = freezeSnapshot(data);
    const mutable = structuredClone(snapshot);
    Object.freeze(mutable);
    expect(hasSnapshotIdentity(mutable)).toBe(true);
    (mutable.reservedNames as string[]).push('changed');
    expect(hasSnapshotIdentity(mutable)).toBe(false);
    expect(hasSnapshotIdentity(immutable({ ...snapshot, id: 'forged' }))).toBe(false);
  });

  it('canonicalizes directed division reversals over signed and endpoint shares', () => {
    for (const [t, reversed] of [
      ['-2', '3'],
      ['-1/2', '3/2'],
      ['0', '1'],
      ['1/2', '1/2'],
      ['1', '0'],
      ['2', '-1'],
    ]) {
      expect(factKey({ kind: 'division', point: 'P', a: 'A', b: 'B', t: q(t) })).toBe(
        factKey({ kind: 'division', point: 'P', a: 'B', b: 'A', t: q(reversed) }),
      );
    }
  });
  it('canonicalizes cycles without conflating a crossed quadrilateral', () => {
    const cycle: Square = ['A', 'B', 'C', 'D'];
    const key = factKey({ kind: 'square', cycle });
    for (const order of [cycle, [...cycle].reverse()])
      for (let i = 0; i < 4; i++)
        expect(factKey({ kind: 'square', cycle: [...order.slice(i), ...order.slice(0, i)] as unknown as Square })).toBe(key);
    expect(factKey({ kind: 'square', cycle: ['A', 'C', 'B', 'D'] })).not.toBe(key);
  });
  it('preserves cycle identities across rotations, reversals, escaped names and mutable inputs', () => {
    const names = ['A', 'A1', 'A\\B', 'A"B', 'A\nB', 'А', 'Z', '10', '2'];
    for (const size of [3, 4, 6, 9, 12, 40]) {
      const cycle = Array.from({ length: size }, (_, i) => `${names[i % names.length]}${i}`);
      const rotations = [cycle, [...cycle].reverse()].flatMap((order) => order.map((_, i) => [...order.slice(i), ...order.slice(0, i)]));
      const canonical = rotations.sort((a, b) => (stableKey(a) < stableKey(b) ? -1 : stableKey(a) > stableKey(b) ? 1 : 0))[0];
      const expected = stableKey({ kind: 'convex-polygon', cycle: canonical });
      for (const rotated of rotations) {
        expect(factKey({ kind: 'convex-polygon', cycle: rotated })).toBe(expected);
        expect(factKey(immutable({ kind: 'convex-polygon', cycle: rotated }))).toBe(expected);
      }
      const shallow = Object.freeze({ kind: 'convex-polygon' as const, cycle: [...cycle] });
      expect(factKey(shallow)).toBe(expected);
      shallow.cycle[0] = 'Changed';
      expect(factKey(shallow)).not.toBe(expected);
    }
  });
  it('preserves semantic point identity despite coincident geometry', () => {
    expect(auxiliaryId({ kind: 'midpoint', a: 'A', b: 'C' })).toBe(auxiliaryId({ kind: 'midpoint', a: 'C', b: 'A' }));
    expect(auxiliaryId({ kind: 'midpoint', a: 'A', b: 'C' })).not.toBe(auxiliaryId({ kind: 'midpoint', a: 'B', b: 'D' }));
    expect(planeId(['A', 'B', 'C'])).toBe(planeId(['C', 'A', 'B']));
    expect(planeId(['A', 'B', 'C'])).not.toBe(planeId(['A', 'B', 'D']));
  });
  it('owns and deeply freezes snapshots including exact coordinates', () => {
    const data: SnapshotInput = {
      points: { A: { origin: 'given', name: 'A', definition: { kind: 'fixed', position: v3int(1, 2, 3) } } },
      planes: {},
      sources: {},
      reservedNames: [],
    };
    const snapshot = freezeSnapshot(data);
    expect(snapshot.points).not.toBe(data.points);
    expect(Object.isFrozen(snapshot.points.A.definition)).toBe(true);
    expect(snapshot.id).toBe(freezeSnapshot({ ...data, points: { ...data.points } }).id);
    expect(() => Object.assign(snapshot.points.A, { name: 'changed' })).toThrow();
  });
  it('keeps display-step shape independent of numeric values and snapshot IDs', () => {
    const app = (value: string): Application => ({
      id: value,
      snapshot: value,
      rule: 'metric.pythagoras',
      revision: 1,
      binding: { kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' },
      premises: [],
      outputs: [{ kind: 'length-sq', segment: ['B', 'C'], value: q(value) }],
      introduces: [],
    });
    expect(applicationShape(app('2'))).toBe(applicationShape(app('8')));
    expect(applicationShape(app('2'))).not.toBe(
      applicationShape({ ...app('2'), binding: { kind: 'metric.pythagoras', at: 'B', a: 'A', b: 'C' } }),
    );
  });
  it('distinguishes dimensioned claims even when object roles match', () => {
    const first: Claim = { kind: 'length-sq', segment: ['A', 'B'], value: q('2') };
    expect(factKey(first)).toBe(factKey({ ...first, segment: ['B', 'A'] }));
    expect(factKey(first)).not.toBe(factKey({ ...first, value: q('3') }));
  });
});
