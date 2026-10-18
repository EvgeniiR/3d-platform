import { describe, expect, it } from 'vitest';
import { graphRule, R, world } from '../claim/core.testSupport';
import type { RuleBinding, RuleSpec, RuleView } from '../claim/types';
import { focusRules as inferRules } from './focus';
const focusRules: typeof inferRules = (snapshot, demands, registry, ruleIds, options) =>
  inferRules(snapshot, demands, registry, ruleIds, { finiteOnly: true, ...options });

type RatioBinding = Extract<RuleBinding, { kind: 'measure.ratio-lengths' | 'measure.ratio-scale' }>;
const length: RatioBinding = { kind: 'measure.ratio-lengths', numerator: ['B', 'A'], denominator: ['D', 'C'] };
const reversed: RatioBinding = { ...length, numerator: ['A', 'B'] };
const scale: RatioBinding = { kind: 'measure.ratio-scale', numerator: ['D', 'C'], denominator: ['B', 'A'] };
const snapshot = world();
function observed(binding: RatioBinding) {
  const seen: RuleView['requestedLengthRatios'][] = [];
  const rule: RuleSpec = {
    ...graphRule(binding, [], [R]),
    *propose(view) {
      seen.push(view.requestedLengthRatios);
      for (const pair of view.requestedLengthRatios ?? []) {
        if (!view.spend()) return;
        yield { binding: { kind: binding.kind, ...pair }, premises: [] };
      }
    },
  };
  return { rule, seen };
}
function collect(rule: RuleSpec, limit = 100) {
  let charges = 0;
  const proposals = [
    ...rule.propose({
      snapshot,
      facts: [],
      spend: () => charges < limit && ++charges > 0,
      // The caller cannot leak a different goal into the focused rule's hints.
      requestedLengthRatios: [{ numerator: ['A', 'D'], denominator: ['B', 'C'] }],
    }),
  ];
  return { proposals, charges };
}

describe('per-rule ordered length-ratio proposal hints', () => {
  it('retains endpoint orientation and ratio roles, isolated to each requested rule', () => {
    const lengths = observed(length),
      scales = observed(scale);
    const [focusedLengths, focusedScales] = focusRules(
      snapshot,
      [length, reversed, scale].map((binding) => ({ binding, facts: [] })),
      [lengths.rule, scales.rule],
    );
    expect(collect(focusedLengths).proposals.map((p) => p.binding)).toEqual([length, reversed]);
    expect(collect(focusedScales).proposals.map((p) => p.binding)).toEqual([scale]);
    expect(lengths.seen[0]).toEqual([length, reversed].map(({ numerator, denominator }) => ({ numerator, denominator })));
    expect(scales.seen[0]).toEqual([{ numerator: scale.numerator, denominator: scale.denominator }]);
    expect(Object.isFrozen(lengths.seen[0])).toBe(true);
    expect(focusedLengths.check).toBe(lengths.rule.check);
    expect(focusedLengths.cost).toBe(lengths.rule.cost);
    expect(focusedLengths.family).toBe(lengths.rule.family);
    expect(focusedLengths.chapter).toBe(lengths.rule.chapter);
  });

  it('passes no unrelated hints and keeps unrequested and budget-exhausted enumeration closed', () => {
    const lengths = observed(length),
      scales = observed(scale);
    const unrelatedBinding: RuleBinding = { kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' };
    const unrelatedSeen: RuleView['requestedLengthRatios'][] = [];
    const unrelated: RuleSpec = {
      ...graphRule(unrelatedBinding, [], [R]),
      *propose(view) {
        unrelatedSeen.push(view.requestedLengthRatios);
      },
    };
    const [focusedLengths, unrequested, focusedOther] = focusRules(
      snapshot,
      [
        { binding: length, facts: [] },
        { binding: unrelatedBinding, facts: [] },
      ],
      [lengths.rule, scales.rule, unrelated],
    );
    expect(collect(unrequested).proposals).toEqual([]);
    expect(scales.seen).toEqual([]);
    expect(collect(focusedOther).proposals).toEqual([]);
    expect(unrelatedSeen).toEqual([undefined]);
    expect(collect(focusedLengths, 0)).toEqual({ proposals: [], charges: 0 });
    expect(lengths.seen).toEqual([]);
    expect(collect(focusedLengths, 2)).toEqual({ proposals: [], charges: 2 });
    expect(collect(focusedLengths).proposals.map((p) => p.binding)).toEqual([length]);
    expect(() => focusRules(snapshot, [{ binding: length, facts: [] }], [lengths.rule], [])).toThrow('disables a requested rule');
    expect([...lengths.rule.propose({ snapshot, facts: [], spend: () => true })]).toEqual([]);
  });
});
