import { expect, it } from 'vitest';
import { fixtureAuthority, q, R, world, X } from '../claim/core.testSupport';
import { factKey, freezeSnapshot } from '../claim/identity';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { replay } from '../claim/replay';
import { solveOrdinaryFixture } from '../claim/ordinaryFixture.testSupport';
import type { Claim, ClaimPattern } from '../claim/types';
import { metricPythagoras } from '../rules/pilotMetric';
import { areaHeron, areaRightTriangle } from '../rules/triangleArea';

const perpendicular: Claim = { kind: 'orthogonal-directions', first: ['A', 'B'], second: ['A', 'C'] };
const goal: ClaimPattern = { kind: 'triangle-area-sq', triangle: ['A', 'B', 'C'] };
const snapshot = freezeSnapshot({
  ...world(),
  sources: Object.fromEntries(
    [R, X, perpendicular].map((claim, at) => [String(at), { claim, origin: { kind: 'template' as const, clause: 'stated-edge' } }]),
  ),
});
const seed: import('../claim/types').RuleSpec = {
  id: 'source.admit',
  revision: 1,
  family: 'definition',
  chapter: 'foundations',
  cost: 0,
  print: 'inline',
  *propose(view) {
    for (const source of Object.keys(view.snapshot.sources)) {
      if (!view.spend()) return;
      yield { binding: { kind: 'source.admit', source }, premises: [] };
    }
  },
  check(actual, binding, premises) {
    return binding.kind === 'source.admit' && !premises.length && actual.sources[binding.source]
      ? { outputs: [actual.sources[binding.source].claim], introduces: [] }
      : null;
  },
};
const registry = [seed, metricPythagoras, areaHeron, areaRightTriangle];
const target = (claim: Claim) =>
  claim.kind === 'triangle-area-sq' && factKey({ ...claim, value: q('0') }) === factKey({ ...goal, value: q('0') });

it('derives the exact right-triangle area from the requested goal and independently replays the proof', () => {
  const found = solveOrdinaryFixture({
    snapshot,
    root: goal,
    rules: registry,
    authority: fixtureAuthority,
    context: PILOT_PROOF_CONTEXT,
    goal: target,
  });
  if (found.status !== 'proved') throw Error(found.status);
  expect(found.value).toEqual({ ...goal, value: q('1/4') });
  expect(found.proof.applications.at(-1)?.rule).toBe('area.right-triangle');
  expect(found.proof.applications.flatMap((app) => app.introduces)).toEqual([]);
  expect(found.proof.cost).toBe(1);
  expect(
    replay(found.snapshot, found.candidate, found.store, registry, {}, fixtureAuthority, { context: PILOT_PROOF_CONTEXT }),
  ).toMatchObject({ ok: true });
});
