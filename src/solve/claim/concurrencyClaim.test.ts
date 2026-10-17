import { describe, expect, it } from 'vitest';
import { application, candidate, fixed, graphRule, q } from './core.testSupport';
import { factKey, freezeSnapshot } from './identity';
import { PILOT_PROOF_CONTEXT } from './policy';
import { replay } from './replay';
import { claimPoints, holds } from './truth';
import type { Claim, LineRef, RuleBinding } from './types';

type Concurrent = Extract<Claim, { kind: 'segments-concurrent' }>;
const snapshot = freezeSnapshot({
  points: {
    A: fixed(-2, 0, 0),
    B: fixed(2, 0, 0),
    C: fixed(0, -3, 0),
    D: fixed(0, 3, 0),
    E: fixed(0, 0, -5),
    F: fixed(0, 0, 5),
    P: fixed(0, 0, 0),
    alias: fixed(0, 0, 0),
    Bcopy: fixed(2, 0, 0),
    off: fixed(0, 0, 1),
  },
  planes: {},
  sources: {},
  reservedNames: [],
});
const claim: Concurrent = {
  kind: 'segments-concurrent',
  segments: [
    ['A', 'B'],
    ['C', 'D'],
    ['E', 'F'],
  ],
  point: 'P',
};
const orders = [
  [0, 1, 2],
  [0, 2, 1],
  [1, 0, 2],
  [1, 2, 0],
  [2, 0, 1],
  [2, 1, 0],
];

describe('ordered open-segment concurrency claim', () => {
  it('allows endpoint reversals and valid role permutations without sorting the role triple', () => {
    for (const order of orders)
      for (let mask = 0; mask < 8; mask++) {
        const segments = order.map((index, slot) =>
          mask & (1 << slot) ? [...claim.segments[index]].reverse() : claim.segments[index],
        ) as unknown as Concurrent['segments'];
        const reordered: Concurrent = { ...claim, segments };
        expect(holds(snapshot, reordered)).toBe(true);
        const directedOrder = { ...claim, segments: order.map((index) => claim.segments[index]) as unknown as Concurrent['segments'] };
        expect(factKey(reordered)).toBe(factKey(directedOrder));
        if (order.join() !== '0,1,2') expect(factKey(reordered)).not.toBe(factKey(claim));
      }
    expect(claimPoints(snapshot, claim)).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'P']);
  });

  it('preserves the legacy first-two exclusion while allowing a repeated third segment', () => {
    const repeated: Concurrent = { ...claim, segments: [claim.segments[0], claim.segments[1], claim.segments[0]] };
    expect(holds(snapshot, repeated)).toBe(true);
    expect(holds(snapshot, { ...repeated, segments: [claim.segments[0], claim.segments[0], claim.segments[1]] })).toBe(false);
    expect(factKey(repeated)).not.toBe(factKey({ ...repeated, segments: [claim.segments[0], claim.segments[0], claim.segments[1]] }));
    expect(holds(snapshot, { ...claim, point: 'alias' })).toBe(true);
    expect(factKey({ ...claim, point: 'alias' })).not.toBe(factKey(claim));
  });

  it('rejects endpoint, extension, missing-point and zero-carrier realizations', () => {
    for (const third of [['P', 'F'], ['off', 'F'], ['B', 'Bcopy'], ['E', 'E'], ['E', 'missing'], ['E']] as readonly (readonly string[])[])
      expect(holds(snapshot, { ...claim, segments: [claim.segments[0], claim.segments[1], third as LineRef] })).toBe(false);
    for (const point of ['B', 'off', 'missing']) expect(holds(snapshot, { ...claim, point })).toBe(false);
    for (const segments of [claim.segments.slice(0, 2), [...claim.segments, claim.segments[0]]])
      expect(holds(snapshot, { ...claim, segments: segments as unknown as Concurrent['segments'] })).toBe(false);
  });

  it('does not let a true coordinate witness bypass rule premises or source authority', () => {
    const binding: RuleBinding = { kind: 'position.concurrent', segments: claim.segments, point: claim.point };
    const required: Claim = { kind: 'division', point: 'P', a: 'A', b: 'B', t: q('1/2') };
    const app = application(snapshot, binding, [], [claim]),
      graph = candidate([app]);
    const run = (withPremise: boolean, authority: boolean) =>
      replay(
        snapshot,
        graph.candidate,
        graph.store,
        [graphRule(binding, withPremise ? [required] : [], [claim])],
        {},
        { validate: () => authority },
        { context: PILOT_PROOF_CONTEXT },
      );
    expect(holds(snapshot, claim)).toBe(true);
    expect(run(true, true).ok).toBe(false);
    expect(run(false, false).ok).toBe(false);
    expect(run(false, true).ok).toBe(true); // Explicit injected bookkeeping fixture, not the production concurrency theorem.
  });
});
