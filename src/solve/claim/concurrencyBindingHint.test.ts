import { describe, expect, it } from 'vitest';
import { makeRule, result } from '../rules/pilotIncidence';
import { focusRules } from '../planning/focus';
import { R, world, X } from './core.testSupport';
import { factKey, stableKey } from './identity';
import type { RuleBinding, RuleView } from './types';

const binding: Extract<RuleBinding, { kind: 'position.concurrent' }> = {
  kind: 'position.concurrent',
  segments: [
    ['B', 'A'],
    ['D', 'C'],
    ['A', 'D'],
  ],
  point: 'B',
};
// Injected schema isolates the audited enumeration hook; Hume owns the actual concurrency theorem tests.
const rule = makeRule({
  id: 'position.concurrent',
  family: 'definition',
  chapter: 'parallelism',
  cost: 0,
  *bindings() {},
  hypotheses: (_snapshot, actual) => (stableKey(actual) === stableKey(binding) ? [R] : null),
  conclude: () => result(X),
});
function collect(requestedBindings?: RuleView['requestedBindings'], cap = 100, withPremise = true) {
  let charges = 0;
  const proposals = [
    ...rule.propose({
      snapshot: world(),
      facts: withPremise ? [{ key: factKey(R), claim: R }] : [],
      requestedBindings,
      spend: () => charges < cap && ++charges > 0,
    }),
  ];
  return { proposals, charges };
}

describe('standard concurrency finite-binding opt-in', () => {
  it('uses only exact requested bindings and real premise keys, preserving raw roles', () => {
    expect(collect().proposals).toEqual([]);
    expect(collect([]).proposals).toEqual([]);
    expect(collect([{ kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' }]).proposals).toEqual([]);
    expect(collect([binding], 100, false).proposals).toEqual([]);
    expect(collect([binding, binding]).proposals).toEqual([{ binding, premises: [factKey(R)] }]);
    const [focused] = focusRules(world(), [{ binding, facts: [R] }], [rule]);
    expect(focused.check).toBe(rule.check);
    expect(focused.cost).toBe(0);
    expect(focused.chapter).toBe('parallelism');
    expect([...focused.propose({ snapshot: world(), facts: [{ key: factKey(R), claim: R }], spend: () => true })]).toEqual([
      { binding, premises: [factKey(R)] },
    ]);
  });

  it('charges every opted-in enumeration phase and stops at the supplied budget', () => {
    const complete = collect([binding]);
    expect(complete.proposals).toHaveLength(1);
    expect(complete.charges).toBeGreaterThan(1);
    for (let cap = 0; cap < complete.charges; cap++) expect(collect([binding], cap)).toEqual({ proposals: [], charges: cap });
    expect(collect([binding], complete.charges)).toEqual(complete);
  });
});
