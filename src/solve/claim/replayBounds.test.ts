import { expect, it } from 'vitest';
import { application, candidate, R, source, world } from './core.testSupport';
import { factKey, freezeSnapshot, stableKey } from './identity';
import { PILOT_PROOF_CONTEXT as context } from './policy';
import { replayOrdinaryAcyclicProgram } from './replay';

it('distinguishes a restrictive given-definition depth allowance from an invalid circular definition', () => {
  const snapshot = freezeSnapshot({
    ...world(),
    points: {
      K: { origin: 'given', definition: { kind: 'midpoint', a: 'L', b: 'A' } },
      L: { origin: 'given', definition: { kind: 'midpoint', a: 'M', b: 'A' } },
      M: { origin: 'given', definition: { kind: 'midpoint', a: 'A', b: 'B' } },
      ...world().points,
    },
  });
  const authority = { validate: (current: typeof snapshot) => stableKey(current) === stableKey(snapshot) };
  const leaf = application(snapshot, { kind: 'source.admit', source: 'edge' }, [], [R]);
  const wire = candidate([leaf]);
  const goalPolicy = {
    id: 'source-target',
    accept: (_snapshot: unknown, proof: { root: { fact: string } }) => proof.root.fact === factKey(R),
  };
  expect(
    replayOrdinaryAcyclicProgram(snapshot, wire.candidate, wire.store, [source()], { depth: 1 }, authority, { context, goalPolicy }),
  ).toMatchObject({ ok: false, kind: 'inconclusive', error: 'Circular point definition' });
  expect(
    replayOrdinaryAcyclicProgram(snapshot, wire.candidate, wire.store, [source()], { depth: 24 }, authority, { context, goalPolicy }).ok,
  ).toBe(true);
  const cyclic = freezeSnapshot({
    ...snapshot,
    points: { ...snapshot.points, M: { origin: 'given', definition: { kind: 'midpoint', a: 'K', b: 'A' } } },
  });
  const cyclicLeaf = application(cyclic, leaf.binding, [], [R]);
  const cyclicWire = candidate([cyclicLeaf]);
  expect(
    replayOrdinaryAcyclicProgram(
      cyclic,
      cyclicWire.candidate,
      cyclicWire.store,
      [source()],
      { depth: 24 },
      { validate: (current) => stableKey(current) === stableKey(cyclic) },
      { context, goalPolicy },
    ),
  ).toMatchObject({ ok: false, kind: 'invalid', error: 'Circular point definition' });
});
