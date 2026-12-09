import { describe, expect, it, vi } from 'vitest';
import * as identity from './identity';
import { q, R, X, Y } from './core.testSupport';
import { createFactIndex } from './factIndex.testSupport';
import { factShape } from './factShape';
import { factKey } from './identity';
import type { Claim, ProposalWorkPhase } from './types';
const entry = (claim: Claim) => ({ key: factKey(claim), claim });
function budget(cap = 1000) {
  const phases: ProposalWorkPhase[] = [];
  return {
    phases,
    spend(phase: ProposalWorkPhase = 'legacy') {
      if (phases.length >= cap) return false;
      phases.push(phase);
      return true;
    },
  };
}
describe('search-local immutable fact captures', () => {
  it('merges varying shape counts in exact key order with unchanged interruption and cache charges', () => {
    for (const count of [2, 3, 4, 7, 16, 31]) {
      const claims: Claim[] = Array.from({ length: count }, (_, bucket) =>
        Array.from({ length: 1 + (bucket % 5) }, (_, value): Claim => ({
          kind: 'length-sq',
          segment: [`A${bucket}`, `B${bucket}`],
          value: q(String(value + 1)),
        })),
      ).flat();
      const index = createFactIndex();
      expect(index.append([...claims].reverse().map(entry), budget(100000).spend)).toBe(true);
      const shapes = [...new Set(claims.map(factShape))].reverse();
      const requested = ['missing-shape', ...shapes, shapes[0], 'missing-shape'];
      const needed = 1 + requested.length + claims.length;
      for (let cap = 0; cap < needed; cap++) expect(index.capture(requested, budget(cap).spend)).toBeNull();
      const paid = budget(needed);
      const captured = index.capture(requested, paid.spend)!;
      expect(captured.map(({ key }) => key)).toEqual(claims.map(factKey).sort());
      expect(paid.phases).toEqual(Array(needed).fill('selection'));
      expect(Object.isFrozen(captured)).toBe(true);
      const cached = budget(1 + requested.length);
      expect(index.capture(requested, cached.spend)).toBe(captured);
      expect(cached.phases).toHaveLength(1 + requested.length);
    }
  });

  it('bounds comparison growth when capturing many independent sorted buckets', () => {
    const buckets = 64,
      perBucket = 8;
    const claims: Claim[] = Array.from({ length: buckets }, (_, bucket) =>
      Array.from({ length: perBucket }, (_, value): Claim => ({
        kind: 'length-sq',
        segment: [`A${bucket}`, `B${bucket}`],
        value: q(String(value + 1)),
      })),
    ).flat();
    const index = createFactIndex();
    index.append([...claims].reverse().map(entry), budget(100000).spend);
    const shapes = [...new Set(claims.map(factShape))].reverse();
    const expected = claims.map(factKey).sort();
    const comparisons = vi.spyOn(identity, 'compare');
    try {
      const captured = index.capture(shapes, budget(100000).spend)!;
      expect(captured.map(({ key }) => key)).toEqual(expected);
      expect(comparisons).toHaveBeenCalled();
      expect(comparisons.mock.calls.length).toBeLessThanOrEqual(4 * buckets + 2 * claims.length * (Math.ceil(Math.log2(buckets)) + 1));
    } finally {
      comparisons.mockRestore();
    }
  });

  it('keeps in-flight slices immutable and reuses them across unrelated growth', () => {
    const index = createFactIndex(),
      paid = budget();
    expect(index.append([entry(R), entry(X)], paid.spend)).toBe(true);
    const shape = [factShape(R)],
      first = index.capture(shape, paid.spend)!;
    expect(first.map((e) => e.key)).toEqual([factKey(R)]);
    expect(index.append([entry(Y)], paid.spend)).toBe(true);
    expect(index.capture(shape, paid.spend)).toBe(first);
    const changed: Claim = { kind: 'length-sq', segment: ['A', 'B'], value: q('4') };
    expect(index.append([entry(changed)], paid.spend)).toBe(true);
    const next = index.capture(shape, paid.spend)!;
    expect(next).not.toBe(first);
    expect(next.map((e) => e.key)).toEqual([factKey(R), factKey(changed)].sort());
    expect(first.map((e) => e.key)).toEqual([factKey(R)]);
    expect(Object.isFrozen(first)).toBe(true);
    expect(Object.isFrozen(first[0].claim)).toBe(true);
  });

  it('publishes no partial append or revision when copying an existing bucket exhausts the cap', () => {
    const index = createFactIndex();
    index.append([entry(R)], budget().spend);
    const previous = index.revision;
    const changed: Claim = { kind: 'length-sq', segment: ['A', 'B'], value: q('4') };
    expect(index.append([entry(changed), entry(X)], budget(1).spend)).toBe(false);
    expect(index.revision).toBe(previous);
    expect(index.capture(undefined, budget().spend)).toEqual([entry(R)]);
    expect(index.append([entry(changed), entry(X)], budget().spend)).toBe(true);
    expect(index.capture(undefined, budget().spend)).toHaveLength(3);
    expect(index.revision.previous).toBe(previous);
  });

  it('keeps an interrupted wildcard capture out of the capture cache', () => {
    const index = createFactIndex();
    index.append([entry(Y), entry(X), entry(R)], budget().spend);
    // One charge for the lookup and one per published entry: every smaller cap is interrupted.
    for (let cap = 0; cap < 4; cap++) expect(index.capture(undefined, budget(cap).spend)).toBeNull();
    const paid = budget();
    const full = index.capture(undefined, paid.spend)!;
    expect(full.map((e) => e.key)).toEqual([R, X, Y].map(factKey).sort());
    expect(paid.phases).toHaveLength(4);
    expect(paid.phases.every((p) => p === 'selection')).toBe(true);
    const cached = budget();
    expect(index.capture(undefined, cached.spend)).toBe(full);
    expect(cached.phases).toHaveLength(1);
    expect(index.capture([], budget().spend)).toEqual([]);
  });

  it('orders the wildcard slice by key for any append order and charges only the entries published since', () => {
    const claims: Claim[] = [
      R,
      X,
      Y,
      ...['2', '3', '5', '7', '11'].map((n): Claim => ({ kind: 'length-sq', segment: ['A', 'B'], value: q(n) })),
    ];
    const expected = claims.map(factKey).sort();
    for (let seed = 1; seed <= 20; seed++) {
      let state = seed;
      const shuffled = [...claims].sort(() => ((state = (state * 48271) % 2147483647) % 3) - 1);
      const index = createFactIndex();
      const split = 1 + (seed % (shuffled.length - 1));
      index.append(shuffled.slice(0, split).map(entry), budget().spend);
      const first = budget();
      index.capture(undefined, first.spend);
      expect(first.phases).toHaveLength(1 + split);
      index.append(shuffled.slice(split).map(entry), budget().spend);
      const second = budget();
      const all = index.capture(undefined, second.spend)!;
      expect(second.phases).toHaveLength(1 + shuffled.length - split);
      expect(all.map((e) => e.key)).toEqual(expected);
      const again = budget();
      expect(index.capture(undefined, again.spend)).toBe(all);
      expect(again.phases).toHaveLength(1);
    }
  });

  it('rejects forged keys and deduplicates input aliases without changing a complete capture', () => {
    const index = createFactIndex();
    expect(() => index.append([{ key: factKey(X), claim: R }], budget().spend)).toThrow('Fact index key mismatch');
    expect(index.capture(undefined, budget().spend)).toEqual([]);
    const raw: Claim = { kind: 'length-sq', segment: ['B', 'A'], value: q('1') };
    index.append([entry(raw), entry(R)], budget().spend);
    const full = index.capture(undefined, budget().spend)!;
    expect(full).toHaveLength(1);
    expect(full[0].claim).toEqual(raw);
    const revision = index.revision;
    index.append([entry(R)], budget().spend);
    expect(index.capture(undefined, budget().spend)).toBe(full);
    expect(index.revision).toBe(revision);
    expect(full[0].claim).toEqual(raw);
  });

  it('publishes shape buckets for exactly the captured slice and retains their version after growth', () => {
    const index = createFactIndex();
    const changed: Claim = { kind: 'length-sq', segment: ['B', 'A'], value: q('4') };
    index.append([entry(Y), entry(changed), entry(X), entry(R)], budget().spend);
    const shapes = [factShape(R), factShape(X)];
    const facts = index.capture(shapes, budget().spend)!;
    const byShape = index.shaped(facts)!;
    expect([...byShape.keys()].sort()).toEqual([...shapes].sort());
    for (const shape of shapes) {
      expect(byShape.get(shape)).toEqual(facts.filter((fact) => factShape(fact.claim) === shape));
      expect(Object.isFrozen(byShape.get(shape))).toBe(true);
    }
    expect(
      [...byShape.values()]
        .flat()
        .map((fact) => fact.key)
        .sort(),
    ).toEqual(facts.map((fact) => fact.key));
    expect(index.shaped([...facts])).toBeUndefined();
    const late: Claim = { kind: 'length-sq', segment: ['A', 'B'], value: q('9') };
    index.append([entry(late)], budget().spend);
    const next = index.capture(shapes, budget().spend)!;
    expect(index.shaped(next)!.get(factShape(R))).toContainEqual(entry(late));
    expect(byShape.get(factShape(R))).toEqual([entry(R), entry(changed)].sort((a, b) => a.key.localeCompare(b.key)));
    expect(byShape.has(factShape(Y))).toBe(false);
    expect(index.shaped(index.capture([], budget().spend)!)!.size).toBe(0);
    const all = index.capture(undefined, budget().spend)!;
    expect(
      [...index.shaped(all)!.values()]
        .flat()
        .map((fact) => fact.key)
        .sort(),
    ).toEqual(all.map((fact) => fact.key));
  });

  it('does not share shape directories between source contexts or publish an interrupted selection', () => {
    const first = createFactIndex(),
      second = createFactIndex();
    const other: Claim = { kind: 'length-sq', segment: ['A', 'B'], value: q('25') };
    first.append([entry(R), entry(X)], budget().spend);
    second.append([entry(other)], budget().spend);
    expect(first.capture([factShape(R), factShape(X)], budget(3).spend)).toBeNull();
    const a = first.capture([factShape(R)], budget().spend)!;
    const b = second.capture([factShape(R)], budget().spend)!;
    expect(first.shaped(a)!.get(factShape(R))).toEqual([entry(R)]);
    expect(second.shaped(b)!.get(factShape(R))).toEqual([entry(other)]);
    expect(first.shaped(b)).toBeUndefined();
    expect(second.shaped(a)).toBeUndefined();
    expect(first.capture([factShape(R)], budget().spend)).toBe(a);
  });
});
