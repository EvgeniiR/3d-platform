import { expect, it } from 'vitest';
import { fixtureAuthority, GOAL, R, X, Y, graphRule, source, world } from '../claim/core.testSupport';
import { factKey } from '../claim/identity';
import { createInferenceWorkspace } from '../claim/inferenceWorkspace';
import { replay, searchLimits } from '../claim/replay';
import { createSearchJob } from '../claim/search';
import type { RuleBinding, RuleRegistry, RuleView, SearchResult } from '../claim/types';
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

it('consumes finite and whole-rule jobs through actual inference search and original replay', () => {
  const snapshot = world();
  const context = { method: 'synthetic', chapter: 'foundations', allowBeyondSyllabus: false } as const;
  const finiteBase = graphRule(binding, [R], [X, Y]);
  const wholeBinding: RuleBinding = { kind: 'distance.perpendicular', point: 'D', foot: 'A', plane: 'base' };
  const wholeBase = graphRule(wholeBinding, [X, Y], [GOAL]);
  let owned: ReturnType<typeof ownCompleteGoalRules>;
  const callbackJobs: number[] = [];
  const beforeSelector = (rule: string) => {
    const diagnostics = owned.diagnostics(),
      job = diagnostics.jobs.find((entry) => entry.rule === rule)!;
    const receipts = diagnostics.selectorCalls.filter((id) => id === job.id).length;
    expect(receipts).toBeGreaterThan(callbackJobs.filter((id) => id === job.id).length);
    callbackJobs.push(job.id);
  };
  // Injected original fixture checks isolate lowering/agenda bookkeeping from geometric theorem coverage.
  const registry: RuleRegistry = [
    source(),
    {
      ...finiteBase,
      boundDiscovery: {
        version: 1,
        *propose(view) {
          beforeSelector(finiteBase.id);
          yield* finiteBase.propose(view);
        },
      },
    },
    {
      ...wholeBase,
      *propose(view) {
        beforeSelector(wholeBase.id);
        yield* wholeBase.propose(view);
      },
    },
  ];
  const compiled = compileGoalGraph({
    snapshot,
    context,
    publisher: { id: 'fixture', goalPolicy: 'fixture', presentation: 'fixture', requiredChapters: [] },
    registry,
    domain: { id: 'fixture', points: ['A', 'B', 'C', 'D'], ruleIds: registry.map((rule) => rule.id), expansionDepth: 0 },
    roots: [{ kind: 'distance-sq', point: 'D', plane: 'base' }],
    seeds: [
      { binding: { kind: 'source.admit', source: 'edge' }, facts: [] },
      { binding, facts: [{ kind: 'length-sq', segment: ['A', 'B'] }] },
      {
        binding: wholeBinding,
        facts: [
          { kind: 'length-sq', segment: ['A', 'C'] },
          { kind: 'length-sq', segment: ['A', 'D'] },
        ],
      },
    ],
  });
  owned = ownCompleteGoalRules(compiled);
  const rules = owned.acquire();
  const finite = rules.find((rule) => rule.id === finiteBase.id)!.discovery;
  const whole = rules.find((rule) => rule.id === wholeBase.id)!.discovery;
  if (finite?.kind !== 'finite-demands' || whole?.kind !== 'fact-shapes' || !whole.propose)
    throw Error('Missing finite and whole-rule fixture descriptors');
  const empty: RuleView = { snapshot, facts: [], byKey: new Map(), spend: () => true };
  expect([...finite.propose(empty, finite.demands[0].binding)]).toEqual([]);
  expect([...whole.propose(empty)]).toEqual([]);
  expect(callbackJobs).toHaveLength(2);
  const zeroYieldJobs = [...callbackJobs];
  const limits = searchLimits({
    facts: 16,
    applications: 16,
    proposals: 256,
    combinations: 128,
    expansions: 128,
    goals: 16,
    depth: 8,
    auxiliaries: 0,
    goalCorners: 0,
    alternatives: 4,
    replayOperations: 2048,
  });
  const job = createSearchJob({
    snapshot,
    context,
    rules,
    authority: fixtureAuthority,
    workspace: createInferenceWorkspace(snapshot, context, registry, fixtureAuthority),
    goal: (claim) => factKey(claim) === factKey(GOAL),
    limits,
  });
  let result: SearchResult | undefined;
  for (let turn = 0; turn < 16 && !result; turn++) result = job.resume(64);
  expect(result?.status).toBe('proved');
  if (result?.status !== 'proved') throw Error('Tiny owned fixture did not prove its root within the fixed turns');
  expect(result.stats.caps).toEqual([]);
  expect(result.proof.applications).toHaveLength(3);
  const derived = result.proof.applications.find((app) => app.rule === finiteBase.id)!;
  expect(derived.outputs).toEqual([X, Y]);
  expect(result.store[result.candidate.root.app].premises).toEqual([
    { app: derived.id, output: 0, fact: factKey(X) },
    { app: derived.id, output: 1, fact: factKey(Y) },
  ]);
  expect(new Set(callbackJobs.slice(2))).toEqual(new Set(zeroYieldJobs));
  const diagnostics = owned.diagnostics();
  expect(new Set(diagnostics.selectorCalls)).toEqual(new Set(diagnostics.jobs.map((entry) => entry.id)));
  expect(replay(snapshot, result.candidate, result.store, registry, limits, fixtureAuthority, { context }).ok).toBe(true);
  owned.close();
  expect(() => owned.close()).not.toThrow();
  expect(() => finite.propose(empty, finite.demands[0].binding)).toThrow('terminal');
  expect(() => whole.propose!(empty)).toThrow('terminal');
});
