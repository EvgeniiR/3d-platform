import { describe, expect, it, vi } from 'vitest';
import { factKey, freezeSnapshot, immutable, stableKey } from './identity';
import { createInferenceWorkspace, isOwnedInferenceWorkspace, type InferenceMaterializationLimits } from './inferenceWorkspace';
import { exhaustiveInference } from './inferenceOracle.testSupport';
import { type InferenceGraph, type InferenceSupportRef } from './inferenceExtraction';
import { replay } from './replay';
import { proofSemanticSignature } from './proofQuality';
import { PILOT_PROOF_CONTEXT as context } from './policy';
import { createLiveInferenceExtraction, type LiveExtractionLimits } from './liveInferenceExtraction';
import { buildRenderPlan } from './render';
import {
  fixtureAuthority as authority,
  application,
  candidate,
  ref,
  GOAL,
  graphRule,
  q,
  R,
  SHARED,
  source,
  world,
  X,
  Y,
} from './core.testSupport';
import type { Claim, RuleBinding, RuleSpec } from './types';

const x: RuleBinding = { kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' };
const y: RuleBinding = { kind: 'metric.right-triangle-altitude', at: 'A', a: 'B', b: 'D', foot: 'A' };
const lemma: RuleBinding = { kind: 'square.centre', square: ['A', 'B', 'C', 'D'], centre: 'A' };
const viaX: RuleBinding = { kind: 'incidence.affine', point: 'A', carrier: { kind: 'line', line: ['A', 'C'] } };
const viaY: RuleBinding = { kind: 'incidence.line-in-plane', line: ['A', 'B'], plane: 'base' };
const root: RuleBinding = { kind: 'distance.perpendicular', point: 'D', foot: 'A', plane: 'base' };
const graphRules = () => [
  source(),
  graphRule(x, [R], [X], 4),
  graphRule(y, [R], [Y], 4),
  graphRule(lemma, [R], [SHARED], 5),
  graphRule(viaX, [SHARED], [X], 1),
  graphRule(viaY, [SHARED], [Y], 1),
  graphRule(root, [X, Y], [GOAL]),
];
const all = (graph: InferenceGraph, facts: number | readonly number[], limits: Partial<LiveExtractionLimits> = {}) => {
  const roots = typeof facts === 'number' ? [facts] : facts;
  const owned = isOwnedInferenceWorkspace(graph)
    ? graph
    : {
        namespace: immutable(graph.namespace),
        edges: immutable(graph.edges),
        producers: graph.producers,
      };
  const cursor = createLiveInferenceExtraction(owned, () => roots, {
    depth: 32,
    limits: { work: 2_000_000, queries: 65536, arms: 65536, answers: 65536, batches: 65536, bytes: 16 * 1024 * 1024, ...limits },
  });
  cursor.close();
  const proofs: InferenceSupportRef[] = [];
  for (let turn = 0; turn < 100000; turn++) {
    const next = cursor.advance(1024);
    if (next.support) proofs.push(next.support);
    if (next.status !== 'running') return { proofs, status: next.status, stats: next.stats, work: next.stats.work };
  }
  throw Error('Bounded live extraction did not settle');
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
  it('publishes frozen snapshots on demand and keeps previously captured revisions unchanged', () => {
    const workspace = createInferenceWorkspace(world(), context, graphRules(), authority);
    workspace.intern({ kind: 'source.admit', source: 'edge' }, []);
    const facts = workspace.facts;
    const edges = workspace.edges;
    const given = workspace.fact(factKey(R))!;
    expect(workspace.facts).toBe(facts);
    expect(workspace.edges).toBe(edges);
    expect(workspace.factAt(given)).toBe(facts[given]);
    expect(workspace.intern(x, [given])?.added).toBe(true);

    expect(facts).toHaveLength(1);
    expect(edges).toHaveLength(1);
    expect(workspace.factCount).toBe(2);
    expect(workspace.edgeCount).toBe(2);
    expect(workspace.facts[0]).toBe(facts[0]);
    expect(workspace.edges[0]).toBe(edges[0]);
    expect(Object.isFrozen(workspace.facts)).toBe(true);
    expect(Object.isFrozen(workspace.edges)).toBe(true);
  });

  it('agrees with the exhaustive oracle over shared-lemma and direct-cost grids, including zero cost', () => {
    for (let direct = 0; direct <= 4; direct++)
      for (let shared = 0; shared <= 9; shared++) {
        const rules = graphRules().map((rule) => ({
          ...rule,
          cost: rule.id === x.kind || rule.id === y.kind ? direct : rule.id === lemma.kind ? shared : 0,
        }));
        for (const ordered of [rules, [...rules].reverse()]) {
          const workspace = populate(ordered),
            fact = workspace.fact(factKey(GOAL))!;
          const oracle = exhaustiveInference(workspace, fact),
            bounded = all(workspace, fact);
          expect(new Set(bounded.proofs.map(shape))).toEqual(new Set(oracle.map(shape)));
          expect(bounded.status).toBe('exhausted');
          const proofs = bounded.proofs.map((support) => {
            const { candidate, store } = workspace.materialize(support);
            const checked = replay(world(), candidate, store, ordered, {}, authority, { context });
            if (!checked.ok) throw Error(checked.error);
            return checked.proof;
          });
          expect(Math.min(...proofs.map((proof) => proof.cost))).toBe(Math.min(direct * 2, shared));
          // Both routes use AC and AD; the shared lemma additionally uses BC.
          expect(Math.min(...proofs.map((proof) => proof.quality!.cost))).toBe(Math.min(direct * 2 + 2, shared + 3));
        }
      }
  });

  it('retains the locally expensive shared lemma and counts its selected concrete application once', () => {
    const rules = graphRules(),
      workspace = populate(rules);
    const candidates = all(workspace, workspace.fact(factKey(GOAL))!).proofs.map((support) => {
      const concrete = workspace.materialize(support);
      const checked = replay(world(), concrete.candidate, concrete.store, rules, {}, authority, { context });
      if (!checked.ok) throw Error(checked.error);
      return checked.proof;
    });
    const proof = candidates.sort((first, second) => first.cost - second.cost)[0];
    expect(proof.cost).toBe(7);
    expect(proof.applications.filter((app) => app.rule === lemma.kind)).toHaveLength(1);
    expect(proof.applications.some((app) => app.rule === x.kind || app.rule === y.kind)).toBe(false);
    expect(workspace.edges).toHaveLength(7);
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
    for (const support of all(workspace, fact).proofs) {
      const concrete = workspace.materialize(support);
      expect(replay(world(), concrete.candidate, concrete.store, rules, {}, authority, { context }).ok).toBe(true);
    }
  });

  it('reports resource exhaustion and charges failed extraction without claiming completion', () => {
    const workspace = populate(graphRules()),
      fact = workspace.fact(factKey(GOAL))!;
    const bounded = all(workspace, fact, { answers: 1 });
    expect(bounded.status).toBe('resource');
    expect(bounded.stats.caps).toContain('answers');
    expect(bounded.work).toBeGreaterThan(bounded.proofs.length);
    const interrupted = all(workspace, fact, { work: 3 });
    expect(interrupted.proofs).toEqual([]);
    expect(interrupted.status).toBe('resource');
    expect(interrupted.stats.caps).toContain('work');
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
      const workspace = createInferenceWorkspace(world(), context, rules, admitted);
      const sourceEdge = workspace.intern({ kind: 'source.admit', source: 'edge' }, []);
      if (sourceEdge) workspace.intern(x, [sourceEdge.edge.outputs[0]]);
      const target = workspace.fact(factKey({ ...X, value: q('2') } as Claim));
      expect(target).toBeUndefined();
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
  for (const recover of [false, true]) {
    const rules = [construction, graphRule(root, [X, Y], [GOAL]), ...(recover ? [graphRule(viaX, [Y], [X])] : [])];
    // Re-run the bounded and exhaustive extractors over exactly this finite archive.
    const workspace = createInferenceWorkspace(snapshot, context, rules, authority);
    workspace.intern(first, []);
    workspace.intern(second, []);
    if (recover) workspace.intern(viaX, [workspace.fact(factKey(Y))!]);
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
    const concrete = all(workspace, fact).proofs.map((support) => workspace.materialize(support));
    const checked = concrete.map((entry) => replay(snapshot, entry.candidate, entry.store, rules, {}, authority, { context }));
    expect(checked.some((entry) => entry.ok)).toBe(recover);
    for (const entry of checked)
      if (entry.ok) expect(entry.proof.applications.filter((app) => app.introduces.includes('M'))).toHaveLength(1);
  }
});

it('scores every complete candidate independently and retains printable rivals after presentation rejection', () => {
  const rules = graphRules(),
    workspace = populate(rules);
  const proofs = all(workspace, workspace.fact(factKey(GOAL))!).proofs.map((support) => {
    const concrete = workspace.materialize(support);
    const checked = replay(world(), concrete.candidate, concrete.store, rules, {}, authority, { context });
    if (!checked.ok) throw Error(checked.error);
    return checked.proof;
  });
  expect(Math.min(...proofs.map((proof) => proof.cost))).toBe(7);
  const printable = proofs.filter((proof) => {
    try {
      buildRenderPlan(world(), proof, rules, {
        policy: {
          id: 'reject-shared-lemma',
          split(block) {
            if (block.applications.some((app) => app.rule === lemma.kind)) throw Error('Cannot print shared lemma');
            return [block.applications.map((app) => app.id)];
          },
        },
      });
      return true;
    } catch {
      return false;
    }
  });
  expect(printable.length).toBeGreaterThan(0);
  expect(printable.length).toBeLessThan(proofs.length);
  expect(Math.min(...printable.map((proof) => proof.cost))).toBe(8);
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
  expect(bounded.status).toBe('exhausted');
  expect(bounded.proofs).toHaveLength(4);
  expect(new Set(bounded.proofs.map(shape)).size).toBe(bounded.proofs.length);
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

it.each(['work', 'queries', 'arms', 'answers', 'batches', 'bytes'] as const)(
  'reports the live extractor %s resource boundary without claiming exhaustive completion',
  (cap) => {
    const workspace = populate([source(), graphRule(x, [R], [X])]);
    const result = all(workspace, workspace.fact(factKey(X))!, { [cap]: 0 });
    expect(result.status).toBe('resource');
    expect(result.stats.caps).toContain(cap);
  },
);

it('isolates later caller witness mutations from an already captured workspace fork', () => {
  const workspace = populate([source()]),
    captured = workspace.fork();
  const fact = workspace.fact(factKey(R))!;
  workspace.establish(fact, all(workspace, fact).proofs[0]);
  expect(workspace.witness(fact)).toBeDefined();
  expect(captured.witness(fact)).toBeUndefined();
});

it('shares immutable source records while independently checking rival goal obligations', () => {
  const rules = graphRules(),
    workspace = populate(rules),
    rival = workspace.fork();
  expect(rival.edges[0]).toBe(workspace.edges[0]);
  for (const [owner, accept] of [
    [workspace, false],
    [rival, true],
  ] as const) {
    const support = all(owner, owner.fact(factKey(GOAL))!).proofs[0];
    const concrete = owner.materialize(support);
    const checked = replay(world(), concrete.candidate, concrete.store, rules, {}, authority, {
      context,
      goalPolicy: { id: String(accept), accept: () => accept },
    });
    expect(checked.ok).toBe(accept);
    if (checked.ok) {
      const plan = buildRenderPlan(world(), checked.proof, rules);
      for (const block of plan.blocks)
        for (const app of block.applications) expect(checked.proof.applications.find((item) => item.id === app.id)).toBe(app);
    }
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
  expect(new Set(bounded.proofs.map(shape)).size).toBe(bounded.proofs.length);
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
  const result = all(workspace, roots),
    supports = result.proofs;
  expect(supports).toHaveLength(2);
  expect(supports[0].node).toBe(supports[1].node);
  expect(new Set(supports.map((support) => support.output))).toEqual(new Set([0, 1]));
  expect(result.status).toBe('exhausted');
});

it('charges reused completed supports and suppresses repeated root emissions', () => {
  const workspace = populate([source(), graphRule(viaX, [R], [X, Y])]);
  const roots = [X, Y, X].map((claim) => workspace.fact(factKey(claim))!);
  const result = all(workspace, roots);
  expect(result.proofs).toHaveLength(2);
  expect(result.status).toBe('exhausted');
  expect(result.stats.supportInterning.hits).toBeGreaterThan(0);
  expect(result.stats.supportInterning.lookups).toBeGreaterThan(0);
  expect(result.stats.supportInterning.premiseVisits).toBeGreaterThan(0);
  expect(result.work).toBeGreaterThan(result.stats.supportInterning.lookups);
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

it('preserves both consumed sibling copies and rejects corrupted concrete ports', () => {
  const snapshot = world();
  const rules = [graphRule(x, [], [X, Y], 3), graphRule(y, [], [Y, SHARED], 5), graphRule(root, [X, Y, Y, SHARED], [GOAL], 1)];
  const workspace = populate(rules);
  const certificates = all(workspace, workspace.fact(factKey(GOAL))!).proofs.map((support) => workspace.materialize(support));
  const graph = certificates.find(({ candidate, store }) => {
    const ports = store[candidate.root.app].premises;
    return ports[0].app === ports[1].app && ports[2].app === ports[3].app && ports[0].app !== ports[2].app;
  })!;
  expect(graph).toBeDefined();
  const conclusion = graph.store[graph.candidate.root.app];
  const first = graph.store[conclusion.premises[0].app],
    second = graph.store[conclusion.premises[2].app];
  expect(conclusion.premises).toEqual([ref(first), ref(first, 1), ref(second), ref(second, 1)]);
  expect(Object.isFrozen(conclusion.premises)).toBe(true);
  const cheaper = application(snapshot, lemma, [], [Y]);
  const store = { ...graph.store, [cheaper.id]: cheaper };
  const checked = replay(snapshot, graph.candidate, store, [...rules, graphRule(lemma, [], [Y])], {}, authority, { context });
  expect(checked).toMatchObject({ ok: true, proof: { cost: 9 } });
  for (const corrupt of [
    { ...conclusion, premises: [ref(first), { ...ref(first, 1), output: 99 }, ref(second), ref(second, 1)] },
    { ...conclusion, premises: [ref(first), { ...ref(first, 1), fact: factKey(X) }, ref(second), ref(second, 1)] },
    { ...conclusion, premises: [ref(first), ref(second), ref(second), ref(second, 1)] },
    { ...conclusion, premises: [ref(conclusion), ref(first, 1), ref(second), ref(second, 1)] },
  ]) {
    const bad = candidate([first, second, corrupt]);
    expect(replay(snapshot, bad.candidate, bad.store, rules, {}, authority, { context }).ok).toBe(false);
  }
  expect(
    replay(snapshot, { ...graph.candidate, applications: [...graph.candidate.applications, cheaper.id] }, store, rules, {}, authority, {
      context,
    }),
  ).toMatchObject({ ok: false, error: 'Unreachable candidate applications' });
  expect(
    replay(snapshot, { ...graph.candidate, root: { ...graph.candidate.root, output: 99 } }, store, rules, {}, authority, { context }).ok,
  ).toBe(false);
});

it('keeps root-output-specific presentations distinct for one shared co-output application', () => {
  const rules = [source(), graphRule(x, [R], [X, Y])],
    workspace = populate(rules);
  const roots = new Set<number>();
  const supports = all(
    workspace,
    [X, Y].map((claim) => workspace.fact(factKey(claim))!),
  ).proofs;
  expect(supports).toHaveLength(2);
  const presentations = supports.map((support) => {
    const concrete = workspace.materialize(support);
    const checked = replay(world(), concrete.candidate, concrete.store, rules, {}, authority, { context });
    if (!checked.ok) throw Error(checked.error);
    const plan = buildRenderPlan(world(), checked.proof, rules, {
      policy: {
        id: 'consumed-output-shape',
        split(block, proof) {
          roots.add(proof.root.output);
          return proof.root.output === 0 ? block.applications.map((app) => [app.id]) : [block.applications.map((app) => app.id)];
        },
      },
    });
    return { root: concrete.candidate.root, blocks: plan.blocks.length };
  });
  expect(roots).toEqual(new Set([0, 1]));
  expect(presentations.find(({ root }) => root.output === 0)?.blocks).toBe(2);
  expect(presentations.find(({ root }) => root.output === 1)?.blocks).toBe(1);
  expect(presentations[0].root.app).toBe(presentations[1].root.app);
});
