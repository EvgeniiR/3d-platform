import { describe, expect, it } from 'vitest';
import { graphRule, R, world } from '../claim/core.testSupport';
import type { RuleBinding, RuleSpec, RuleView } from '../claim/types';
import { focusRules as inferRules } from './focus';
const focusRules: typeof inferRules = (snapshot, demands, registry, ruleIds, options) =>
  inferRules(snapshot, demands, registry, ruleIds, { finiteOnly: true, ...options });

type ParallelBinding = Extract<RuleBinding, { kind: 'regular.parallel-chords' | 'parallel.transitive' }>;
const chords: ParallelBinding = {
  kind: 'regular.parallel-chords',
  cycle: ['D', 'C', 'B', 'A'],
  first: ['B', 'A'],
  second: ['D', 'C'],
};
const reversed: ParallelBinding = { ...chords, first: ['A', 'B'] };
const transitive = { kind: 'parallel.transitive', first: ['D', 'C'], via: ['C', 'A'], second: ['B', 'A'] } satisfies ParallelBinding;
const snapshot = world();
function observed(binding: ParallelBinding) {
  const seen: RuleView['requestedParallelBindings'][] = [];
  const rule: RuleSpec = {
    ...graphRule(binding, [], [R]),
    *propose(view) {
      seen.push(view.requestedParallelBindings);
      for (const requested of view.requestedParallelBindings ?? []) {
        if (!view.spend()) return;
        if (requested.kind === binding.kind) yield { binding: requested, premises: [] };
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
      requestedParallelBindings: [{ ...transitive, via: ['B', 'D'] }],
    }),
  ];
  return { proposals, charges };
}

describe('per-rule finite parallel property binding hints', () => {
  it('keeps cycle order, orientations and intermediate roles isolated to the requested rule', () => {
    const chordRule = observed(chords),
      transitiveRule = observed(transitive);
    const [focusedChords, focusedTransitive] = focusRules(
      snapshot,
      [chords, reversed, transitive].map((binding) => ({ binding, facts: [] })),
      [chordRule.rule, transitiveRule.rule],
    );
    expect(collect(focusedChords).proposals.map((p) => p.binding)).toEqual([chords, reversed]);
    expect(collect(focusedTransitive).proposals.map((p) => p.binding)).toEqual([transitive]);
    expect(chordRule.seen[0]).toEqual([chords, reversed]);
    expect(transitiveRule.seen[0]).toEqual([transitive]);
    expect(Object.isFrozen(chordRule.seen[0])).toBe(true);
    expect(Object.isFrozen(chordRule.seen[0]?.[0])).toBe(true);
    expect(Object.isFrozen(chordRule.seen[0]?.[0].first)).toBe(true);
    expect(focusedChords.check).toBe(chordRule.rule.check);
    expect(focusedChords.cost).toBe(chordRule.rule.cost);
    expect(focusedChords.family).toBe(chordRule.rule.family);
    expect(focusedChords.chapter).toBe(chordRule.rule.chapter);
  });

  it('provides no unrelated hints and keeps unrequested, disabled and uncharged proposals closed', () => {
    const chordRule = observed(chords),
      transitiveRule = observed(transitive);
    const otherBinding: RuleBinding = { kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' };
    const otherSeen: RuleView['requestedParallelBindings'][] = [];
    const other: RuleSpec = {
      ...graphRule(otherBinding, [], [R]),
      *propose(view) {
        otherSeen.push(view.requestedParallelBindings);
      },
    };
    const [focused, unrequested, focusedOther] = focusRules(
      snapshot,
      [
        { binding: chords, facts: [] },
        { binding: otherBinding, facts: [] },
      ],
      [chordRule.rule, transitiveRule.rule, other],
    );
    expect(collect(unrequested).proposals).toEqual([]);
    expect(transitiveRule.seen).toEqual([]);
    expect(collect(focusedOther).proposals).toEqual([]);
    expect(otherSeen).toEqual([undefined]);
    expect(collect(focused, 0)).toEqual({ proposals: [], charges: 0 });
    expect(chordRule.seen).toEqual([]);
    expect(collect(focused, 2)).toEqual({ proposals: [], charges: 2 });
    expect(collect(focused).proposals.map((p) => p.binding)).toEqual([chords]);
    expect(() => focusRules(snapshot, [{ binding: chords, facts: [] }], [chordRule.rule], [])).toThrow('disables a requested rule');
    expect([...chordRule.rule.propose({ snapshot, facts: [], spend: () => true })]).toEqual([]);
  });
});
