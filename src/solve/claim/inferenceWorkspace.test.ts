import { describe, expect, it, vi } from 'vitest';
import { factKey, freezeSnapshot, immutable, stableKey } from './identity';
import { createInferenceWorkspace, type InferenceMaterializationLimits } from './inferenceWorkspace';
import { exhaustiveInference } from './inferenceOracle.testSupport';
import { extractInference, extractionStats, type InferenceGraph, type InferenceSupportRef } from './inferenceExtraction';
import { replay } from './replay';
import { proofSemanticSignature } from './proofQuality';
import { PILOT_PROOF_CONTEXT as context } from './policy';
import { search, createSearchJob } from './search';
import { compete } from './competition';
import { fixtureAuthority as authority, GOAL, graphRule, q, R, SHARED, source, world, X, Y } from './core.testSupport';
import type { Claim, RuleBinding, RuleSpec } from './types';

const x: RuleBinding = { kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' };
const y: RuleBinding = { kind: 'metric.right-triangle-altitude', at: 'A', a: 'B', b: 'D', foot: 'A' };
const lemma: RuleBinding = { kind: 'square.centre', square: ['A', 'B', 'C', 'D'], centre: 'A' };
const viaX: RuleBinding = { kind: 'incidence.affine', point: 'A', carrier: { kind: 'line', line: ['A', 'C'] } };
const viaY: RuleBinding = { kind: 'incidence.line-in-plane', line: ['A', 'B'], plane: 'base' };
const root: RuleBinding = { kind: 'distance.perpendicular', point: 'D', foot: 'A', plane: 'base' };
const goal = (claim: Claim) => factKey(claim) === factKey(GOAL);
const graphRules = () => [
  source(),
  graphRule(x, [R], [X], 4),
  graphRule(y, [R], [Y], 4),
  graphRule(lemma, [R], [SHARED], 5),
  graphRule(viaX, [SHARED], [X], 1),
  graphRule(viaY, [SHARED], [Y], 1),
  graphRule(root, [X, Y], [GOAL]),
];
const all = (graph: InferenceGraph, fact: number, queueLimit = 4096) => {
  const stats = extractionStats();
  let work = 0;
  const proofs = [...extractInference(graph, [fact], { queueLimit, depth: 32, stats, spend: () => ++work <= 100_000 })].filter(
    (ref): ref is InferenceSupportRef => !!ref,
  );
  return { proofs, stats, work };
};
const shape = (ref: InferenceSupportRef): string => stableKey([ref.node.inference, ref.output, ref.node.premises.map(shape)]);

function populate(rules: readonly RuleSpec[], materializationLimits?: InferenceMaterializationLimits) {
  const workspace = createInferenceWorkspace(world(), context, rules, authority, materializationLimits);
  // Register every finite rule once after its premise identities are known, without asserting derivability.
  const pending = new Set(rules);
  while (pending.size) {
    let added = false;
    for (const rule of pending) {
      const view = {
        snapshot: workspace.snapshot,
        facts: workspace.facts.map((claim) => ({ claim, key: factKey(claim) })),
        spend: () => true,
      };
      for (const proposal of rule.propose(view)) {
        const ids = proposal.premises.map((key) => workspace.fact(key));
        if (ids.some((id) => id === undefined)) continue;
        workspace.intern(proposal.binding, ids as number[]);
        pending.delete(rule);
        added = true;
      }
    }
    if (!added) break;
  }
  return workspace;
}

describe('compact inference and independent finite extraction', () => {
  it('agrees with the exhaustive oracle over shared-lemma and direct-cost grids, including zero cost', () => {
    for (const direct of [0, 2, 4])
      for (const shared of [0, 3, 5, 9]) {
        const rules = graphRules().map((rule) => ({
          ...rule,
          cost: rule.id === x.kind || rule.id === y.kind ? direct : rule.id === lemma.kind ? shared : rule.cost,
        }));
        const workspace = populate(rules),
          fact = workspace.fact(factKey(GOAL))!;
        const oracle = exhaustiveInference(workspace, fact),
          bounded = all(workspace, fact);
        expect(new Set(bounded.proofs.map(shape))).toEqual(new Set(oracle.map(shape)));
        expect(bounded.stats.exhausted).toBe(true);
        const costs = bounded.proofs.map((ref) => {
          const { candidate, store } = workspace.materialize(ref);
          const checked = replay(world(), candidate, store, rules, {}, authority, { context });
          expect(checked.ok).toBe(true);
          return checked.ok ? checked.proof.cost : Infinity;
        });
        expect(Math.min(...costs)).toBe(Math.min(direct * 2, shared + 2));
      }
  });

  it('retains the locally expensive shared lemma and counts its selected concrete application once', () => {
    const rules = graphRules(),
      workspace = createInferenceWorkspace(world(), context, rules, authority);
    const result = search({ snapshot: world(), context, authority, rules, workspace, goal, limits: { alternatives: 1 } });
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') throw Error(result.status);
    expect(result.proof.cost).toBe(7);
    expect(result.proof.applications.filter((app) => app.rule === lemma.kind)).toHaveLength(1);
    expect(result.proof.applications.some((app) => app.rule === x.kind || app.rule === y.kind)).toBe(false);
    expect(result.agenda?.inference?.templates).toBe(7);
    expect(result.agenda?.inference?.witnessLinks).toBeLessThan(12);
    expect(replay(world(), result.candidate, result.store, rules, {}, authority, { context }).ok).toBe(true);
  });

  it('preserves co-output slots and independent equal-fact producer dependencies', () => {
    const rules = [source(), graphRule(x, [R], [X, Y]), graphRule(y, [R], [Y]), graphRule(root, [X, Y], [GOAL])];
    const workspace = populate(rules),
      fact = workspace.fact(factKey(GOAL))!;
    const oracle = exhaustiveInference(workspace, fact),
      bounded = all(workspace, fact);
    expect(new Set(bounded.proofs.map(shape))).toEqual(new Set(oracle.map(shape)));
    expect(bounded.proofs).toHaveLength(2);
    const certificates = bounded.proofs.map((support) => workspace.materialize(support));
    for (const { candidate, store } of certificates)
      expect(replay(world(), candidate, store, rules, {}, authority, { context }).ok).toBe(true);
    expect(certificates.some(({ candidate, store }) => store[candidate.root.app].premises[1].output === 1)).toBe(true);
    expect(
      certificates.some(({ candidate, store }) => store[candidate.root.app].premises[0].app === store[candidate.root.app].premises[1].app),
    ).toBe(true);
  });

  it('never bootstraps unsupported cycles and terminates supported zero-cost cycles', () => {
    const graph: InferenceGraph = {
      namespace: {},
      edges: [
        { id: 0, premises: [1], outputs: [0], estimate: 0 },
        { id: 1, premises: [0], outputs: [1], estimate: 0 },
      ],
      producers: (fact) => [{ inference: fact, output: 0 }],
    };
    expect(all(graph, 0).proofs).toEqual([]);
    expect(exhaustiveInference(graph, 0)).toEqual([]);
    const rules = [source(), graphRule(x, [R], [X]), graphRule({ kind: 'distance.zero', point: 'A', plane: 'base' }, [X], [R])];
    const workspace = populate(rules),
      fact = workspace.fact(factKey(X))!;
    expect(all(workspace, fact).proofs.map(shape)).toEqual(exhaustiveInference(workspace, fact).map(shape));
    const found = search({
      snapshot: world(),
      context,
      authority,
      rules,
      workspace: createInferenceWorkspace(world(), context, rules, authority),
      goal: (claim) => factKey(claim) === factKey(X),
    });
    expect(found.status).toBe('proved');
  });

  it('reports heuristic truncation and charges failed extraction without claiming exhaustion', () => {
    const workspace = populate(graphRules());
    const bounded = all(workspace, workspace.fact(factKey(GOAL))!, 1);
    expect(bounded.stats.dropped).toBeGreaterThan(0);
    expect(bounded.stats.exhausted).toBe(false);
    expect(bounded.work).toBeGreaterThan(bounded.stats.candidates);
    const stats = extractionStats();
    let remaining = 3;
    expect(
      [
        ...extractInference(workspace, [workspace.fact(factKey(GOAL))!], {
          queueLimit: 64,
          depth: 32,
          stats,
          spend: () => remaining-- > 0,
        }),
      ].filter(Boolean),
    ).toEqual([]);
    expect(stats.exhausted).toBe(false);
  });

  it('forks indexes without mutable cross-plan residue and rejects foreign source namespaces', () => {
    const rules = graphRules(),
      workspace = populate(rules),
      fork = workspace.fork();
    expect(fork.edges[0]).toBe(workspace.edges[0]);
    expect(fork.matches(world(), context, [...rules].reverse(), authority)).toBe(true);
    const sourceProof = exhaustiveInference(fork, fork.fact(factKey(R))!)[0];
    fork.establish(fork.fact(factKey(R))!, sourceProof);
    expect(workspace.witness(workspace.fact(factKey(R))!)).toBeUndefined();
    const changed = freezeSnapshot({ ...world(), reservedNames: ['different-context'] });
    expect(fork.matches(changed, context, rules, authority)).toBe(false);
    expect(fork.matches(world(), { ...context, method: 'traces' }, rules, authority)).toBe(false);
    expect(fork.matches(world(), { ...context, curriculum: { provenance: 'explicit', chapters: ['foundations'] } }, rules, authority)).toBe(
      false,
    );
    expect(
      fork.matches(
        world(),
        context,
        rules.map((rule) => ({ ...rule, cost: rule.cost + 1 })),
        authority,
      ),
    ).toBe(false);
    expect(
      fork.matches(
        world(),
        context,
        rules.map((rule) => ({ ...rule, check: (...args) => rule.check(...args) })),
        authority,
      ),
    ).toBe(false);
    const foreign = populate(rules);
    expect(() => foreign.materialize(sourceProof)).toThrow('Foreign inference support');
    expect(() => foreign.establish(0, sourceProof)).toThrow('Foreign inference support');
  });

  it('keeps false rule outputs and unauthorised source facts unavailable', () => {
    const bad = graphRule(x, [R], [{ ...X, value: q('2') } as Claim]);
    const rules = [source(), bad];
    for (const admitted of [authority, { validate: () => false }]) {
      const result = search({
        snapshot: world(),
        context,
        authority: admitted,
        rules,
        workspace: createInferenceWorkspace(world(), context, rules, admitted),
        goal: (claim) => claim.kind === 'length-sq' && claim.segment.includes('C'),
      });
      expect(result.status).toBe('not-found');
    }
  });
});

it('finds compatible construction ownership through an alternative equal fact and rejects conflicting certificates', () => {
  const snapshot = freezeSnapshot({
    ...world(),
    points: { ...world().points, M: { origin: 'auxiliary', definition: { kind: 'midpoint', a: 'A', b: 'B' } } },
  });
  const first: RuleBinding = { kind: 'construction.midpoint', point: 'M', a: 'A', b: 'B' };
  const second: RuleBinding = { ...first, a: 'B', b: 'A' };
  const midpoint: Claim = { kind: 'division', point: 'M', a: 'A', b: 'B', t: q('1/2') };
  const construction: RuleSpec = {
    ...graphRule(first, [], [midpoint, X]),
    *propose(view) {
      for (const binding of [first, second]) {
        if (!view.spend()) return;
        yield { binding, premises: [] };
      }
    },
    check(_snapshot, binding, premises) {
      if (premises.length) return null;
      if (stableKey(binding) === stableKey(first)) return { outputs: [midpoint, X], introduces: ['M'] };
      if (stableKey(binding) === stableKey(second)) return { outputs: [midpoint, Y], introduces: ['M'] };
      return null;
    },
  };
  for (const [recover, prolongedWork] of [
    [false, false],
    [true, false],
    [false, true],
    [true, true],
  ] as const) {
    const rules = [construction, graphRule(root, [X, Y], [GOAL]), ...(recover ? [graphRule(viaX, [Y], [X])] : [])];
    const result = search({
      snapshot,
      ...(prolongedWork ? { prolongedWork: true as const } : {}),
      authority,
      context,
      rules,
      workspace: createInferenceWorkspace(snapshot, context, rules, authority),
      goal,
    });
    expect(result.status).toBe(recover ? 'proved' : 'not-found');
    expect(result.stats.pruned).toContain('incompatible-producers');
    if (prolongedWork) {
      const memory = result.agenda!.inference!;
      expect(memory.recoveryCapturePeak).toBeGreaterThan(0);
      expect(memory.recoveryCapturePeak).toBeLessThanOrEqual(memory.recoveryCaptureLimit!);
      expect(memory.recoveryCaptureCells).toBe(0);
    }
    if (result.status !== 'proved') continue;
    expect(result.proof.applications.filter((app) => app.introduces.includes('M'))).toHaveLength(1);
    expect(replay(snapshot, result.candidate, result.store, rules, {}, authority, { context }).ok).toBe(true);
    // Re-run the bounded and exhaustive extractors over exactly this finite archive.
    const workspace = createInferenceWorkspace(snapshot, context, rules, authority);
    workspace.intern(first, []);
    workspace.intern(second, []);
    workspace.intern(viaX, [workspace.fact(factKey(Y))!]);
    workspace.intern(root, [workspace.fact(factKey(X))!, workspace.fact(factKey(Y))!]);
    const fact = workspace.fact(factKey(GOAL))!;
    const accepted = (refs: InferenceSupportRef[]) =>
      new Set(
        refs.flatMap((ref) => {
          const concrete = workspace.materialize(ref);
          return replay(snapshot, concrete.candidate, concrete.store, rules, {}, authority, { context }).ok
            ? [stableKey(concrete.candidate)]
            : [];
        }),
      );
    expect(accepted(all(workspace, fact).proofs)).toEqual(accepted(exhaustiveInference(workspace, fact)));
  }
});

it('defers incompatible recovery requests beyond four live cursors and drains every request under one shared queue envelope', () => {
  const snapshot = freezeSnapshot({
    ...world(),
    points: { ...world().points, M: { origin: 'auxiliary', definition: { kind: 'midpoint', a: 'A', b: 'B' } } },
  });
  const first: RuleBinding = { kind: 'construction.midpoint', point: 'M', a: 'A', b: 'B' };
  const second: RuleBinding = { ...first, a: 'B', b: 'A' };
  const midpoint: Claim = { kind: 'division', point: 'M', a: 'A', b: 'B', t: q('1/2') };
  const construction: RuleSpec = {
    ...graphRule(first, [], [midpoint, X]),
    *propose(view) {
      for (const binding of [first, second]) {
        if (!view.spend()) return;
        yield { binding, premises: [] };
      }
    },
    check(_snapshot, binding, premises) {
      if (premises.length) return null;
      if (stableKey(binding) === stableKey(first)) return { outputs: [midpoint, X], introduces: ['M'] };
      if (stableKey(binding) === stableKey(second)) return { outputs: [midpoint, Y], introduces: ['M'] };
      return null;
    },
  };
  const bindings: RuleBinding[] = ['A', 'B', 'C', 'D', 'M'].map((foot) => ({
    kind: 'distance.perpendicular',
    point: 'D',
    foot,
    plane: 'base',
  }));
  const premises = [factKey(X), factKey(Y)];
  const conclusion: RuleSpec = {
    ...graphRule(root, [X, Y], [GOAL]),
    *propose(view) {
      if (!premises.every((key) => view.facts.some((fact) => fact.key === key))) return;
      for (const binding of bindings) {
        if (!view.spend()) return;
        yield { binding, premises };
      }
    },
    check(_snapshot, binding, inputs) {
      return bindings.some((candidate) => stableKey(candidate) === stableKey(binding)) &&
        stableKey(inputs.map(factKey)) === stableKey(premises)
        ? { outputs: [GOAL], introduces: [] }
        : null;
    },
  };
  const rules = [construction, conclusion];
  const result = search({
    snapshot,
    authority,
    context,
    rules,
    goal,
    prolongedWork: true,
    workspace: createInferenceWorkspace(snapshot, context, rules, authority),
  });
  expect(result.status).toBe('not-found');
  const memory = result.agenda!.inference!;
  expect(memory.recoveryActivePeak).toBe(4);
  expect(memory.recoveryDeferredPeak).toBeGreaterThan(0);
  expect(memory.recoveryActive).toBe(0);
  expect(memory.recoveryDeferred).toBe(0);
  expect(memory.recoveryQueuePeak).toBeGreaterThan(0);
  expect(memory.recoveryQueuePeak).toBeLessThanOrEqual(memory.recoveryQueueLimit!);
  expect(memory.recoveryQueueCells).toBe(0);
  expect(memory.pendingTemplateCount).toBe(bindings.length);
  expect(result.stats.caps).not.toContain('alternatives');
});

it('scores the same finite complete candidate pool with root-dependent quality and continues after presentation rejection', () => {
  const rules = graphRules();
  const request = { snapshot: world(), authority, context, rules, goal };
  const ordinary = search(request);
  const compact = search({ ...request, workspace: createInferenceWorkspace(world(), context, rules, authority), retainGoals: true });
  expect(ordinary.status).toBe('proved');
  expect(compact.status).toBe('proved');
  if (ordinary.status !== 'proved' || compact.status !== 'proved') throw Error('Expected complete candidates');
  expect(compact.proof.quality).toEqual(ordinary.proof.quality);
  expect(compact.proof.root).toEqual(ordinary.proof.root);
  const rejected = search({
    ...request,
    workspace: createInferenceWorkspace(world(), context, rules, authority),
    renderPolicy: {
      id: 'reject-shared-lemma',
      split(block) {
        if (block.applications.some((app) => app.rule === lemma.kind)) throw Error('Cannot print shared lemma');
        return [block.applications.map((app) => app.id)];
      },
    },
  });
  expect(rejected.status).toBe('proved');
  if (rejected.status !== 'proved') throw Error(rejected.status);
  expect(rejected.proof.cost).toBe(8);
  expect(rejected.agenda?.renderRejectedCount).toBeGreaterThan(0);
  const partition = Object.values(rejected.agenda!.combinationWork).reduce((sum, count) => sum + count, 0);
  expect(partition + rejected.agenda!.inference!.extractionCharges).toBe(rejected.stats.combinations);
});

it('preserves different concrete dependencies of two instances of the same inference', () => {
  const edges = [
    { id: 0, premises: [], outputs: [0], estimate: 1 },
    { id: 1, premises: [], outputs: [0], estimate: 2 },
    { id: 2, premises: [0], outputs: [1], estimate: 0 },
    { id: 3, premises: [1], outputs: [2], estimate: 0 },
    { id: 4, premises: [1], outputs: [3], estimate: 0 },
    { id: 5, premises: [2, 3], outputs: [4], estimate: 0 },
  ];
  const graph: InferenceGraph = {
    namespace: {},
    edges,
    producers: (fact) => edges.flatMap((edge) => (edge.outputs.includes(fact) ? [{ inference: edge.id, output: 0 }] : [])),
  };
  const bounded = all(graph, 4);
  expect(new Set(bounded.proofs.map(shape))).toEqual(new Set(exhaustiveInference(graph, 4).map(shape)));
  expect(bounded.stats.exhausted).toBe(true);
  expect(bounded.proofs).toHaveLength(4);
  expect(bounded.stats.supportInterning.duplicateRoots).toBeGreaterThan(0);
});

it('evaluates quality for each root slot rather than assigning a root-independent edge score', () => {
  const rules = [source(), graphRule(viaX, [R], [X, SHARED], 1)];
  const workspace = populate(rules),
    qualities = [];
  for (const claim of [X, SHARED]) {
    const fact = workspace.fact(factKey(claim))!;
    const quality = (support: InferenceSupportRef) => {
      const concrete = workspace.materialize(support);
      const checked = replay(world(), concrete.candidate, concrete.store, rules, {}, authority, { context });
      if (!checked.ok) throw Error(checked.error);
      return checked.proof.quality!;
    };
    const actual = all(workspace, fact).proofs.map(quality);
    expect(actual).toEqual(exhaustiveInference(workspace, fact).map(quality));
    qualities.push(actual[0]);
  }
  expect(qualities[0].cost).not.toBe(qualities[1].cost);
});

it.each(['facts', 'applications', 'proposals', 'combinations', 'expansions', 'goals', 'depth', 'replayOperations'] as const)(
  'keeps the compact engine within its %s boundary',
  (cap) => {
    const rules = [source(), graphRule(x, [R], [X])];
    const result = search({
      snapshot: world(),
      context,
      authority,
      rules,
      workspace: createInferenceWorkspace(world(), context, rules, authority),
      goal: (claim) => factKey(claim) === factKey(X),
      limits: { [cap]: cap === 'goals' ? 0 : 1 },
    });
    expect(result).toMatchObject({ status: 'not-found', reason: 'budget' });
    expect(result.stats.caps).toContain(cap);
  },
);

it('captures the workspace before the first search slice and isolates later caller mutations', () => {
  const workspace = populate([source()]);
  const job = createSearchJob({
    snapshot: world(),
    context,
    authority,
    rules: [],
    workspace,
    goal: (claim) => factKey(claim) === factKey(R),
  });
  workspace.establish(workspace.fact(factKey(R))!, exhaustiveInference(workspace, workspace.fact(factKey(R))!)[0]);
  let result;
  while (!(result = job.resume(1))) {
    /* Same captured job, no restarts. */
  }
  expect(result.status).toBe('not-found');
});

it('shares identical-source inference records while keeping rival goal obligations and application identities separate', () => {
  const snapshot = freezeSnapshot({ ...world(), section: { kind: 'section', plane: 'base', goalCorners: [] } });
  const rules = graphRules();
  const result = compete({
    plans: [
      { id: 'first', snapshot, rules, goal, goalPolicy: { id: 'reject-all', accept: () => false } },
      { id: 'second', snapshot, rules, goal, goalPolicy: { id: 'accept', accept: () => true } },
    ],
    registry: rules,
    context,
    authority,
    renderPolicy: { id: 'ordinary', split: (block) => [block.applications.map((app) => app.id)] },
    readValue: () => 1,
    equalValues: (a, b) => a === b,
  });
  expect(result.status).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.planId).toBe('second');
  expect(result.attempts[0].found.status).toBe('not-found');
  expect(result.attempts[1].found.agenda?.inference?.inheritedTemplates).toBeGreaterThan(0);
  for (const block of result.renderPlan.blocks)
    for (const app of block.applications) {
      expect(result.proof.applications.find((item) => item.id === app.id)).toBe(app);
    }
});

it('interns semantic facts while preserving each theorem output representation for unchanged independent replay', () => {
  const reversed = { ...X, segment: ['C', 'A'] } as Claim;
  const first = graphRule(x, [R], [reversed]);
  const second = graphRule(viaX, [R], [X]);
  const conclusion: RuleSpec = {
    ...graphRule(root, [X], [GOAL, Y]),
    check(_snapshot, _binding, premises) {
      if (premises.length !== 1 || factKey(premises[0]) !== factKey(X)) return null;
      return {
        outputs: [
          GOAL,
          { ...Y, segment: premises[0].kind === 'length-sq' && premises[0].segment[0] === 'C' ? ['D', 'A'] : ['A', 'D'] } as Claim,
        ],
        introduces: [],
      };
    },
  };
  const rules = [source(), first, second, conclusion],
    workspace = populate(rules);
  const proofs = all(workspace, workspace.fact(factKey(GOAL))!).proofs;
  expect(proofs).toHaveLength(2);
  for (const support of proofs) {
    const owned = immutable(support);
    const concrete = workspace.materialize(owned);
    expect(replay(world(), concrete.candidate, concrete.store, rules, {}, authority, { context }).ok).toBe(true);
    expect(workspace.materialize(owned)).toEqual(concrete);
  }
  expect(workspace.statistics().materialization.hits).toBeGreaterThan(0);
});

it('rejects colliding local inference numbers from diverging forks of the same source namespace', () => {
  const rules = [source(), graphRule(x, [R], [X]), graphRule(y, [R], [Y])];
  const workspace = createInferenceWorkspace(world(), context, rules, authority);
  workspace.intern({ kind: 'source.admit', source: 'edge' }, []);
  const left = workspace.fork(),
    right = workspace.fork();
  left.intern(x, [0]);
  right.intern(y, [0]);
  expect(left.namespace).toBe(right.namespace);
  expect(left.edges[1].id).toBe(right.edges[1].id);
  const support = immutable(exhaustiveInference(left, left.fact(factKey(X))!)[0]);
  left.materialize(support);
  left.materialize(support);
  expect(left.statistics().materialization.hits).toBeGreaterThan(0);
  expect(() => right.materialize(support)).toThrow('Foreign inference support');
  expect(() => right.establish(1, support)).toThrow('Foreign inference support');
});

it('suppresses repeated completed roots before materialization without removing distinct concrete certificates', () => {
  const rules = [
    source(),
    graphRule(y, [], [R], 2),
    graphRule(viaX, [R], [SHARED]),
    graphRule(x, [SHARED], [X]),
    graphRule(viaY, [SHARED], [Y]),
    graphRule(root, [X, Y], [GOAL]),
  ];
  const workspace = populate(rules),
    fact = workspace.fact(factKey(GOAL))!;
  const expected = exhaustiveInference(workspace, fact);
  const bounded = all(workspace, fact);
  expect(new Set(bounded.proofs.map(shape))).toEqual(new Set(expected.map(shape)));
  expect(bounded.proofs).toHaveLength(4);
  expect(bounded.stats.supportInterning.duplicateRoots).toBeGreaterThan(0);
  expect(bounded.stats.supportInterning.hits).toBeGreaterThan(0);
  const evidence = (support: InferenceSupportRef) => {
    const concrete = workspace.materialize(support);
    const checked = replay(world(), concrete.candidate, concrete.store, rules, {}, authority, { context });
    if (!checked.ok) throw Error(checked.error);
    return stableKey([concrete.candidate, checked.proof.quality, proofSemanticSignature(checked.proof)]);
  };
  const expectedEvidence = new Set(expected.map(evidence));
  const materialize = vi.spyOn(workspace, 'materialize');
  const actual = bounded.proofs.map(evidence);
  expect(materialize).toHaveBeenCalledTimes(4);
  expect(new Set(actual)).toEqual(expectedEvidence);
  materialize.mockRestore();
});

it('keeps distinct co-output roots while sharing their completed support node', () => {
  const workspace = populate([source(), graphRule(viaX, [R], [X, Y])]);
  const roots = [X, Y].map((claim) => workspace.fact(factKey(claim))!);
  const stats = extractionStats();
  const supports = [...extractInference(workspace, roots, { queueLimit: 64, depth: 32, stats, spend: () => true })].filter(
    (support): support is InferenceSupportRef => !!support,
  );
  expect(supports).toHaveLength(2);
  expect(supports[0].node).toBe(supports[1].node);
  expect(new Set(supports.map((support) => support.output))).toEqual(new Set([0, 1]));
  expect(stats.supportInterning.duplicateRoots).toBe(0);
  expect(stats.exhausted).toBe(true);
});

it('charges completed nodes, ordered references and duplicate-root lookups even when their cache entries are reused', () => {
  const workspace = populate([source(), graphRule(viaX, [R], [X, Y])]);
  const roots = [X, Y, X].map((claim) => workspace.fact(factKey(claim))!);
  const stats = extractionStats();
  let work = 0;
  const supports = [...extractInference(workspace, roots, { queueLimit: 64, depth: 32, stats, spend: () => ++work < 1000 })].filter(
    Boolean,
  );
  expect(supports).toHaveLength(2);
  expect(stats.exhausted).toBe(true);
  expect(stats.supportInterning).toMatchObject({ lookups: 6, premiseVisits: 3, rootLookups: 3, hits: 4, duplicateRoots: 1 });
  expect(work).toBe(
    stats.ordering +
      stats.states +
      stats.choices +
      stats.supportInterning.lookups +
      stats.supportInterning.premiseVisits +
      stats.supportInterning.rootLookups,
  );
});

describe('bounded immutable-support materialization reuse', () => {
  it('reuses completed immutable applications while assembling and independently replaying the full store each time', () => {
    const rules = graphRules();
    const workspace = populate(rules);
    const support = immutable(exhaustiveInference(workspace, workspace.fact(factKey(GOAL))!)[3]);
    const first = workspace.materialize(support);
    const cold = workspace.statistics().materialization;
    expect(cold).toMatchObject({ hits: 0, misses: cold.visits, retainedNodes: cold.visits, saturated: false });
    const second = workspace.materialize(support);
    const warm = workspace.statistics().materialization;
    expect(second).toEqual(first);
    expect(second.candidate.applications).toEqual(Object.keys(second.store).sort());
    for (const id of first.candidate.applications) expect(second.store[id]).toBe(first.store[id]);
    expect(warm.hits).toBe(cold.visits);
    expect(warm.misses).toBe(cold.misses);
    expect(warm.retainedNodes).toBe(cold.retainedNodes);
    expect(warm.retainedBytes).toBe(cold.retainedBytes);
    for (const concrete of [first, second])
      expect(replay(world(), concrete.candidate, concrete.store, rules, {}, authority, { context }).ok).toBe(true);
  });

  it('keeps cached co-output applications shared while validating each requested root output', () => {
    const rules = [source(), graphRule(viaX, [R], [X, Y])];
    const workspace = populate(rules);
    const firstSupport = immutable(exhaustiveInference(workspace, workspace.fact(factKey(X))!)[0]);
    const first = workspace.materialize(firstSupport);
    const second = workspace.materialize({ node: firstSupport.node, output: 1 });
    expect(first.candidate.root.app).toBe(second.candidate.root.app);
    expect(first.candidate.root.output).toBe(0);
    expect(second.candidate.root.output).toBe(1);
    expect(second.candidate.root.fact).toBe(factKey(Y));
    expect(second.store[first.candidate.root.app]).toBe(first.store[first.candidate.root.app]);
    expect(() => workspace.materialize({ node: firstSupport.node, output: 2 })).toThrow('Invalid inference output slot');
    for (const concrete of [first, second])
      expect(replay(world(), concrete.candidate, concrete.store, rules, {}, authority, { context }).ok).toBe(true);
  });

  it('starts fresh memo state in each fork and rejects foreign supports even after warming the source workspace', () => {
    const rules = graphRules();
    const workspace = populate(rules);
    const support = immutable(exhaustiveInference(workspace, workspace.fact(factKey(GOAL))!)[0]);
    const first = workspace.materialize(support);
    workspace.materialize(support);
    const before = workspace.statistics().materialization;
    const fork = workspace.fork();
    expect(fork.statistics().materialization).toMatchObject({ visits: 0, hits: 0, misses: 0, retainedNodes: 0, retainedBytes: 0 });
    const isolated = fork.materialize(support);
    expect(isolated).toEqual(first);
    expect(isolated.store[isolated.candidate.root.app]).not.toBe(first.store[first.candidate.root.app]);
    expect(fork.statistics().materialization.hits).toBe(0);
    fork.materialize(support);
    expect(fork.statistics().materialization.hits).toBeGreaterThan(0);
    expect(workspace.statistics().materialization).toEqual(before);
    expect(() => populate(rules).materialize(support)).toThrow('Foreign inference support');
  });

  it.each([
    ['mutable', false],
    ['shallow-frozen', true],
  ] as const)('does not reuse a rewired %s support node', (_label, shallowFreeze) => {
    const rules = [source(), graphRule(y, [], [R]), graphRule(viaX, [R], [X])];
    const workspace = populate(rules);
    const alternatives = exhaustiveInference(workspace, workspace.fact(factKey(X))!);
    const mutable = { ...alternatives[0].node, premises: [immutable(alternatives[0].node.premises[0])] };
    const node = shallowFreeze ? Object.freeze(mutable) : mutable;
    const support = { node, output: 0 };
    const first = workspace.materialize(support);
    node.premises[0] = immutable(alternatives[1].node.premises[0]);
    const second = workspace.materialize(support);
    expect(first.candidate.root.app).not.toBe(second.candidate.root.app);
    expect(first.candidate.root.fact).toBe(second.candidate.root.fact);
    expect(workspace.statistics().materialization.bypasses).toBe(2);
    for (const concrete of [first, second])
      expect(replay(world(), concrete.candidate, concrete.store, rules, {}, authority, { context }).ok).toBe(true);
  });

  it.each([
    { nodes: 0, encodedBytes: 1_048_576 },
    { nodes: 2, encodedBytes: 1_048_576 },
    { nodes: 4096, encodedBytes: 0 },
    { nodes: 4096, encodedBytes: 128 },
  ])('preserves every concrete certificate when the materialization memo saturates at %o', (limits) => {
    const rules = graphRules();
    const workspace = populate(rules, limits);
    const supports = exhaustiveInference(workspace, workspace.fact(factKey(GOAL))!);
    for (const support of supports) {
      const expected = workspace.materialize(support);
      const owned = immutable(support);
      for (let repeat = 0; repeat < 2; repeat++) {
        const actual = workspace.materialize(owned);
        expect(actual).toEqual(expected);
        expect(replay(world(), actual.candidate, actual.store, rules, {}, authority, { context }).ok).toBe(true);
        const stats = workspace.statistics().materialization;
        expect(stats.retainedNodes).toBeLessThanOrEqual(limits.nodes);
        expect(stats.retainedBytes).toBeLessThanOrEqual(limits.encodedBytes);
      }
    }
    expect(workspace.statistics().materialization.saturated).toBe(true);
    expect(workspace.statistics().materialization.bypasses).toBeGreaterThan(0);
  });

  it.each([-1, 0.5, Infinity, NaN])('refuses the invalid materialization cache limit %s', (limit) => {
    for (const limits of [
      { nodes: limit, encodedBytes: 1024 },
      { nodes: 2, encodedBytes: limit },
    ])
      expect(() => populate([source()], limits)).toThrow('Invalid materialization cache limit');
  });
});
