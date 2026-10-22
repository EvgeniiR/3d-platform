import { expect, it } from 'vitest';
import { R, X, graphRule, world } from '../claim/core.testSupport';
import { factKey } from '../claim/identity';
import type { RuleBinding, RuleView } from '../claim/types';
import { compileGoalGraph } from './goalGraph';
import { ownCompleteGoalRules, OWNED_GOAL_LIMITS, OwnedGoalStop } from './ownedGoalRules';

const binding: RuleBinding = { kind: 'metric.equal-segment', first: ['A', 'B'], second: ['A', 'C'] };
function fixture(finite: boolean) {
  const base = graphRule(binding, [], []);
  const rule = finite ? { ...base, boundDiscovery: { version: 1 as const, propose: base.propose } } : base;
  return compileGoalGraph({
    snapshot: world(),
    context: { method: 'synthetic', chapter: 'foundations', allowBeyondSyllabus: false },
    publisher: { id: 'fixture', goalPolicy: 'fixture', presentation: 'fixture', requiredChapters: [] },
    registry: [rule],
    domain: { id: 'fixture', points: ['A', 'B', 'C', 'D'], ruleIds: [rule.id], expansionDepth: 0 },
    roots: [],
    seeds: [{ binding, facts: [] }],
  });
}
const view = { snapshot: world(), facts: [], byKey: new Map(), spend: () => true } as unknown as RuleView;
it('consumes a typed finite job before its original selector and permits one acquisition', () => {
  const owned = ownCompleteGoalRules(fixture(true));
  const rules = owned.acquire(),
    descriptor = rules[0].discovery;
  if (descriptor?.kind !== 'finite-demands') throw Error('Expected finite fixture');
  expect([...descriptor.propose(view, descriptor.demands[0].binding)]).toHaveLength(1);
  expect(owned.diagnostics().selectorCalls).toEqual([0]);
  expect([...descriptor.propose({ ...view, spend: () => false }, descriptor.demands[0].binding)]).toEqual([]);
  expect(owned.diagnostics().selectorCalls).toEqual([0, 0]);
  expect(() => descriptor.propose(view, { ...binding })).toThrow(OwnedGoalStop);
  expect(() => owned.acquire()).toThrow(OwnedGoalStop);
  owned.close();
  expect(() => descriptor.propose(view, descriptor.demands[0].binding)).toThrow(OwnedGoalStop);
});
it('keeps one whole-rule selector and its original ordered-premise guard', () => {
  const owned = ownCompleteGoalRules(fixture(false)),
    rules = owned.acquire();
  const descriptor = rules[0].discovery;
  if (descriptor?.kind !== 'fact-shapes' || !descriptor.propose) throw Error('Expected union fixture');
  expect(owned.diagnostics().jobs).toEqual([{ id: 0, rule: binding.kind, kind: 'whole-rule', bindings: [0] }]);
  expect([...descriptor.propose(view)]).toHaveLength(1);
  expect(owned.diagnostics().selectorCalls).toEqual([0]);
  expect(owned.diagnostics().counters.goalGraphRulesCalls).toBe(1);
  owned.close();
});
it('stops static table overflow before acquisition and runtime quota with a typed error', () => {
  const compiled = fixture(true);
  expect(() => ownCompleteGoalRules({ ...compiled, graph: { ...compiled.graph, enumeration: 'bounded' } })).toThrow(OwnedGoalStop);
  const node = { id: 'unused', goal: { kind: 'length-sq' as const, segment: ['A', 'B'] as const }, alternatives: [], depth: 0 };
  expect(() =>
    ownCompleteGoalRules({ ...compiled, graph: { ...compiled.graph, nodes: Array(OWNED_GOAL_LIMITS.goals + 1).fill(node) } }),
  ).toThrow('goals');
  const owned = ownCompleteGoalRules(compiled),
    descriptor = owned.acquire()[0].discovery;
  if (descriptor?.kind !== 'finite-demands') throw Error('Expected finite fixture');
  const remaining = OWNED_GOAL_LIMITS.resolutions - owned.diagnostics().counters.resolutions;
  for (let i = 0; i < remaining / 2; i++) descriptor.propose(view, descriptor.demands[0].binding);
  expect(() => descriptor.propose(view, descriptor.demands[0].binding)).toThrow('execution stop: resolutions');
  expect(owned.diagnostics().selectorCalls).toHaveLength(remaining / 2);
  expect(owned.diagnostics().counters.resolutions).toBe(OWNED_GOAL_LIMITS.resolutions);
  expect(owned.diagnostics().counters.handleLookups + owned.diagnostics().counters.handleResolutions).toBe(OWNED_GOAL_LIMITS.resolutions);
});

it('preserves every ordered union alternative while rejecting an undeclared repeated role', () => {
  const keys = [factKey(R), factKey(X)];
  const base = graphRule(binding, [R, X], []);
  const rule = {
    ...base,
    *propose() {
      yield { binding, premises: keys };
      yield { binding, premises: [...keys].reverse() };
      yield { binding, premises: [keys[0], keys[0]] };
    },
  };
  const compiled = compileGoalGraph({
    snapshot: world(),
    context: { method: 'synthetic', chapter: 'foundations', allowBeyondSyllabus: false },
    publisher: { id: 'fixture', goalPolicy: 'fixture', presentation: 'fixture', requiredChapters: [] },
    registry: [rule],
    domain: { id: 'fixture', points: ['A', 'B', 'C', 'D'], ruleIds: [rule.id], expansionDepth: 0 },
    roots: [],
    seeds: [
      {
        binding,
        facts: [
          { kind: 'length-sq', segment: ['A', 'B'] },
          { kind: 'length-sq', segment: ['A', 'C'] },
        ],
      },
      {
        binding,
        facts: [
          { kind: 'length-sq', segment: ['A', 'C'] },
          { kind: 'length-sq', segment: ['A', 'B'] },
        ],
      },
    ],
  });
  const owned = ownCompleteGoalRules(compiled),
    descriptor = owned.acquire()[0].discovery;
  if (descriptor?.kind !== 'fact-shapes' || !descriptor.propose) throw Error('Expected union fixture');
  const facts = [R, X].map((claim) => ({ key: factKey(claim), claim }));
  const proposals = [...descriptor.propose({ ...view, facts, byKey: new Map(facts.map((entry) => [entry.key, entry])) })];
  expect(proposals.map((p) => p.premises)).toEqual([keys, [...keys].reverse()]);
  expect(owned.diagnostics().counters.seeds).toBe(2);
  expect(owned.diagnostics().jobs).toHaveLength(1);
});
