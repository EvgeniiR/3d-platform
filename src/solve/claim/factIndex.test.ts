import { describe, expect, it } from 'vitest';
import { q, R, X, Y } from './core.testSupport';
import { createFactIndex } from './factIndex';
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
    index.append([entry(R), entry(R)], budget().spend);
    const full = index.capture(undefined, budget().spend);
    index.append([entry(R)], budget().spend);
    expect(index.capture(undefined, budget().spend)).toBe(full);
  });
});
