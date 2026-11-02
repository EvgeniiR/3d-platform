import { describe, expect, it } from 'vitest';
import { fixtureAuthority, q, R, world, X } from '../claim/core.testSupport';
import { factKey, freezeSnapshot } from '../claim/identity';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { replay } from '../claim/replay';
import { solveOrdinaryFixture } from '../claim/ordinaryFixture.testSupport';
import type { Claim, ClaimPattern } from '../claim/types';
import { metricPythagoras } from '../rules/pilotMetric';
import { areaHeron, areaRightTriangle } from '../rules/triangleArea';
import { focusRules } from './focus';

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

describe('shared school theorem inference', () => {
  it('keeps exact demand descriptors separate from independently checked theorem discovery', () => {
    const demanded = {
      binding: { kind: 'metric.pythagoras' as const, at: 'A', a: 'B', b: 'C' },
      facts: [perpendicular, R, X],
    };
    const focused = focusRules(snapshot, [demanded], registry);
    const metric = focused.find((rule) => rule.id === 'metric.pythagoras')!;
    expect(metric.discovery?.kind).toBe('finite-demands');
    expect(metric.deferredDiscovery).toBeTypeOf('function');
    expect(metric.check).toBe(metricPythagoras.check);
    expect(focused.filter((rule) => rule.id === 'metric.pythagoras')).toHaveLength(1);
    const source = focused.find((rule) => rule.id === 'source.admit')!;
    expect(source.deferredDiscovery).toBeUndefined();
    expect(source.check).toBe(seed.check);
  });

  it('discovers a cheaper unrequested area theorem and independently replays the complete proof', () => {
    const demands = [
      {
        binding: { kind: 'area.heron' as const, triangle: goal.triangle },
        facts: [R, X, { kind: 'length-sq' as const, segment: ['B', 'C'] as const, value: q('2') }],
      },
    ];
    const found = solveOrdinaryFixture({
      snapshot,
      root: goal,
      rules: focusRules(snapshot, demands, registry),
      authority: fixtureAuthority,
      context: PILOT_PROOF_CONTEXT,
      goal: target,
    });
    expect(found.status).toBe('proved');
    if (found.status !== 'proved') return;
    expect(found.proof.applications.map((app) => app.rule)).toContain('area.right-triangle');
    expect(found.proof.applications.map((app) => app.rule)).not.toContain('area.heron');
    expect(found.proof.cost).toBe(1);
    expect(
      replay(found.snapshot, found.candidate, found.store, registry, {}, fixtureAuthority, { context: PILOT_PROOF_CONTEXT }),
    ).toMatchObject({ ok: true });
  });

  it('solves from a semantic goal and checked source inventory when the recipe has no demands', () => {
    const found = solveOrdinaryFixture({
      snapshot,
      root: goal,
      rules: focusRules(snapshot, [], registry, undefined, { goals: [goal] }),
      authority: fixtureAuthority,
      context: PILOT_PROOF_CONTEXT,
      goal: target,
    });
    expect(found.status).toBe('proved');
    if (found.status !== 'proved') return;
    expect(found.proof.applications.at(-1)?.rule).toBe('area.right-triangle');
    expect(found.proof.applications.flatMap((app) => app.introduces)).toEqual([]);
  });

  it('restricts independent enumeration to task objects and preserves explicit work limits', () => {
    const foreign: Claim = { kind: 'orthogonal-directions', first: ['A', 'B'], second: ['A', 'D'] };
    const rule = focusRules(snapshot, [], [metricPythagoras], undefined, { goals: [{ kind: 'length-sq', segment: ['B', 'C'] }] })[0];
    const facts = [R, X, perpendicular, foreign, { kind: 'length-sq' as const, segment: ['A', 'D'] as const, value: q('1') }].map(
      (claim) => ({ claim, key: factKey(claim) }),
    );
    for (const cap of [0, 1, 10, 40, 1000]) {
      let work = 0;
      const proposals = [...rule.propose({ snapshot, facts, spend: () => work < cap && ++work > 0 })];
      expect(work).toBeLessThanOrEqual(cap);
      expect(proposals.every((proposal) => !JSON.stringify(proposal.binding).includes('D'))).toBe(true);
      if (cap === 1000)
        expect(proposals).toContainEqual({
          binding: { kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' },
          premises: [factKey(perpendicular), factKey(R), factKey(X)],
        });
    }
  });
  it('does not publish unrelated output shapes even when their points share the goal scope', () => {
    const demands = [
      {
        binding: { kind: 'area.heron' as const, triangle: goal.triangle },
        facts: [
          R,
          X,
          { kind: 'length-sq' as const, segment: ['B', 'C'] as const, value: q('2') },
          { kind: 'length-sq' as const, segment: ['A', 'D'] as const, value: q('1') },
        ],
      },
    ];
    const rule = focusRules(snapshot, demands, registry).find((rule) => rule.id === 'metric.pythagoras')!;
    const facts: Claim[] = [
      R,
      X,
      perpendicular,
      { kind: 'length-sq', segment: ['A', 'D'], value: q('1') },
      { kind: 'orthogonal-directions', first: ['A', 'B'], second: ['A', 'D'] },
    ];
    let charged = 0;
    const proposals = [
      ...rule.propose({ snapshot, facts: facts.map((claim) => ({ key: factKey(claim), claim })), spend: () => charged++ < 2000 }),
    ];
    expect(proposals).toHaveLength(1);
    expect(proposals[0].binding).toEqual({ kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' });
    expect(charged).toBeLessThan(2000);
  });
});
