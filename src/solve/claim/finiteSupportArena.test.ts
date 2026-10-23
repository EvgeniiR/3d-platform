import { describe, expect, it } from 'vitest';
import {
  createFiniteSupportArenaCompiler,
  finiteSupportArenaView,
  decodeFiniteSupportModel,
  FINITE_SUPPORT_ARENA_LIMITS,
  FINITE_SUPPORT_DECODE_LIMITS,
  type FiniteSupportArena,
  type FiniteSupportArenaRequest,
  type FiniteSupportArenaView,
  type FiniteSupportModel,
} from './finiteSupportArena';
import { immutable, factKey, stableKey, freezeSnapshot } from './identity';
import { collectInferenceOracle } from './inferenceOracle.testSupport';
import type { InferenceSupportRef } from './inferenceExtraction';
import { createInferenceWorkspace, type InferenceWorkspace } from './inferenceWorkspace';
import { fixtureAuthority, world, source, q, graphRule, R, X, Y, GOAL } from './core.testSupport';
import { PILOT_PROOF_CONTEXT } from './policy';
import { explanationProfileRequestFixture } from './explanationProfile.testSupport';
import { EXPLANATION_PROFILE_RULES } from './explanationProfile';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { replay } from './replay';
import type { Claim, RuleBinding, RuleSpec } from './types';

/** Explicit bookkeeping archive: only structural claims are made; native fixtures below use original checkers. */
function structural(
  rows: readonly (readonly [readonly number[], readonly number[]])[],
  count = Math.max(0, ...rows.flatMap((row) => row.flat())) + 1,
): InferenceWorkspace {
  const base = createInferenceWorkspace(world(), PILOT_PROOF_CONTEXT, [source()], fixtureAuthority);
  const facts = immutable(
    Array.from({ length: count }, (_, id): Claim => ({ kind: 'length-sq', segment: ['A', 'B'], value: q(String(id + 1)) })),
  );
  const namespace = immutable({});
  const edges = immutable(
    rows.map(([premises, outputs], id) => ({
      id,
      premises,
      outputs,
      estimate: 0,
      key: String(id),
      conclusions: outputs.map((fact) => facts[fact]),
      rule: 'source.admit' as const,
      revision: 1 as const,
      binding: { kind: 'source.admit' as const, source: String(id) },
      requires: [],
      introduces: [],
    })),
  );
  return {
    ...base,
    namespace,
    facts,
    edges,
    matches: (snapshot, context, registry, authority) =>
      snapshot === base.snapshot && context === base.context && registry === base.registry && authority === fixtureAuthority,
    producers() {
      throw Error('Compiler captures the complete source index');
    },
    witness: () => undefined,
  };
}
const request = (workspace: InferenceWorkspace, fact: number, depth = 8): FiniteSupportArenaRequest => ({
  workspace,
  authority: fixtureAuthority,
  goal: (claim) => factKey(claim) === factKey(workspace.facts[fact]),
  depth,
  coverage: { archive: 'captured-complete', discovery: 'prefix', generation: 'unknown' },
  discoveryRuleIds: workspace.registry.map((rule) => rule.id),
  stop: { reason: 'budget', pendingRules: 1, caps: ['combinations'] },
});
function compile(input: FiniteSupportArenaRequest, supply = 64, limits = {}) {
  const compiler = createFiniteSupportArenaCompiler(input, limits);
  for (let i = 0; i < 500000; i++) {
    const state = compiler.advance(supply);
    if (state.status !== 'running') return state;
  }
  throw Error('Test compiler did not terminate');
}
function accepted(input: FiniteSupportArenaRequest, supply = 64): FiniteSupportArena {
  const result = compile(input, supply);
  expect(result.status).toBe('compiled');
  if (result.status !== 'compiled') throw Error(JSON.stringify(result));
  return result.arena;
}
const key = (ref: InferenceSupportRef): string => stableKey([ref.node.inference, ref.output, ref.node.premises.map(key)]);
/** Tiny conformance decoder only; there is no production all-tree enumeration consumer. */
function enumerate(view: FiniteSupportArenaView, family: number): InferenceSupportRef[] {
  const result: InferenceSupportRef[] = [];
  for (const id of view.families[family].productions) {
    const production = view.productions[id];
    let tuples: InferenceSupportRef[][] = [[]];
    for (const child of production.children) tuples = tuples.flatMap((tuple) => enumerate(view, child).map((ref) => [...tuple, ref]));
    for (const premises of tuples)
      result.push({
        node: { namespace: view.namespace, edge: production.edge, inference: production.inference, premises },
        output: production.output,
      });
  }
  return result;
}
function model(ref: InferenceSupportRef): FiniteSupportModel {
  const nodes: FiniteSupportModel['nodes'][number][] = [],
    ids = new Map<InferenceSupportRef['node'], number>();
  const visit = (item: InferenceSupportRef['node']): number => {
    const old = ids.get(item);
    if (old !== undefined) return old;
    const premises = item.premises.map((ref) => ({ node: visit(ref.node), output: ref.output }));
    const id = nodes.length;
    nodes.push({ inference: item.inference, premises });
    ids.set(item, id);
    return id;
  };
  return { nodes, root: { node: visit(ref.node), output: ref.output } };
}
/** Independent bounded edge scan for large bundles; does not use masks, producer indexes or arena tables. */
function largeReference(workspace: InferenceWorkspace, fact: number, forbidden: readonly number[] = [], depth = 8): InferenceSupportRef[] {
  if (!depth) return [];
  const output: InferenceSupportRef[] = [];
  for (const edge of workspace.edges)
    for (let slot = 0; slot < edge.outputs.length; slot++) {
      if (edge.outputs[slot] !== fact || edge.outputs.some((id) => forbidden.includes(id))) continue;
      let tuples: InferenceSupportRef[][] = [[]];
      for (const child of edge.premises)
        tuples = tuples.flatMap((tuple) =>
          largeReference(workspace, child, [...forbidden, ...edge.outputs], depth - 1).map((ref) => [...tuple, ref]),
        );
      for (const premises of tuples)
        output.push({ node: { namespace: workspace.namespace, edge, inference: edge.id, premises }, output: slot });
    }
  return output;
}

/** Independent source-edge scan, with no compiler producer index or mask state. */
function closureValid(view: FiniteSupportArenaView, expectedRoots: readonly number[]): boolean {
  const roots = view.roots.map((id) => view.families[id].fact);
  if (new Set(roots).size !== roots.length || stableKey([...roots].sort()) !== stableKey([...expectedRoots].sort())) return false;
  const pending = [...roots],
    demanded = new Set<number>(),
    active = new Set<number>();
  const expected = new Map<number, { inference: number; output: number }[]>();
  while (pending.length) {
    const fact = pending.pop()!;
    if (demanded.has(fact)) continue;
    demanded.add(fact);
    const producers: { inference: number; output: number }[] = [];
    for (const edge of view.sourceEdges)
      for (let output = 0; output < edge.outputs.length; output++) {
        if (edge.outputs[output] !== fact) continue;
        producers.push({ inference: edge.id, output });
        if (!active.has(edge.id)) {
          active.add(edge.id);
          pending.push(...edge.premises);
        }
      }
    expected.set(fact, producers);
  }
  if (view.demands.length !== expected.size || view.demands.some((row) => stableKey(row.producers) !== stableKey(expected.get(row.fact))))
    return false;
  const sorted = (ids: readonly number[]) => stableKey([...ids].sort((a, b) => a - b));
  return (
    sorted(view.activeEdgeIds) === sorted([...active]) &&
    sorted(view.excludedEdgeIds) === sorted(view.sourceEdges.filter((edge) => !active.has(edge.id)).map((edge) => edge.id))
  );
}

describe('finite full-cooutput support arena', () => {
  it('preserves the legacy serialized family and production layout after shared source/model extraction', () => {
    const workspace = structural([
      [[], [0]],
      [[0], [1]],
    ]);
    const view = finiteSupportArenaView(accepted(request(workspace, 1, 2)));
    expect(view.families).toEqual([
      { id: 0, fact: 1, remainingDepth: 2, productions: [0] },
      { id: 1, fact: 0, remainingDepth: 1, productions: [1] },
    ]);
    expect(view.productions.map(({ id, family, inference, output, children }) => ({ id, family, inference, output, children }))).toEqual([
      { id: 0, family: 0, inference: 1, output: 0, children: [1] },
      { id: 1, family: 1, inference: 0, output: 0, children: [] },
    ]);
  });
  it.each([1, 2, 7, 64])('matches unchanged independent S0 structural sets at supply%s', (supply) => {
    const workspace = structural([
      [[], [0]],
      [[], [0]],
      [[0], [1]],
      [[1], [2]],
      [[1], [3]],
      [[2, 3], [4]],
    ]);
    const oracle = collectInferenceOracle(workspace, 4);
    expect(oracle.status).toBe('complete');
    const handle = accepted(request(workspace, 4), supply),
      view = finiteSupportArenaView(handle);
    const supports = enumerate(view, view.roots[0]);
    expect(supports).toHaveLength(4);
    expect(new Set(supports.map(key))).toEqual(new Set(oracle.proofs.map(key)));
    for (const support of supports) {
      const decoded = decodeFiniteSupportModel(handle, model(support));
      expect(decoded.status).toBe('decoded');
      if (decoded.status === 'decoded') expect(key(decoded.support)).toBe(key(support));
    }
  });
  it('preserves independent repeated roles and nonzero cooutput slots', () => {
    const workspace = structural([
      [[], [0, 1]],
      [[], [0, 1]],
      [
        [0, 1, 0],
        [2, 3],
      ],
    ]);
    const handle = accepted(request(workspace, 3)),
      view = finiteSupportArenaView(handle),
      supports = enumerate(view, view.roots[0]);
    expect(supports).toHaveLength(8);
    expect(new Set(supports.map(key))).toEqual(new Set(collectInferenceOracle(workspace, 3).proofs.map(key)));
    expect(supports.every((ref) => ref.output === 1)).toBe(true);
    const mixed = supports.find((ref) => ref.node.premises[0].node.inference !== ref.node.premises[2].node.inference)!;
    const decoded = decodeFiniteSupportModel(handle, model(mixed));
    expect(decoded.status).toBe('decoded');
    if (decoded.status === 'decoded') expect(key(decoded.support)).toBe(key(mixed));
  });
  it('keeps supported cycles, complete cooutput ancestry and explicit finite depth', () => {
    for (const rows of [
      [
        [[1], [0]],
        [[0], [1]],
      ],
      [
        [[1], [0]],
        [[0], [1]],
        [[], [1]],
      ],
      [
        [[0], [2]],
        [[], [0, 2]],
      ],
    ] as const) {
      const workspace = structural(rows),
        fact = rows.length === 2 && rows[0][1][0] === 2 ? 2 : 0;
      const view = finiteSupportArenaView(accepted(request(workspace, fact)));
      expect(new Set(view.roots.flatMap((id) => enumerate(view, id)).map(key))).toEqual(
        new Set(collectInferenceOracle(workspace, fact).proofs.map(key)),
      );
    }
    const workspace = structural([
      [[], [0]],
      [[0], [1]],
      [[1], [2]],
    ]);
    const short = finiteSupportArenaView(accepted(request(workspace, 2, 2)));
    expect(enumerate(short, short.roots[0])).toEqual([]);
    expect(enumerate(finiteSupportArenaView(accepted(request(workspace, 2, 3))), 0)).toHaveLength(1);
  });
  it('slices only unreachable templates while retaining sparse original IDs and all cooutputs', () => {
    const rows: [number[], number[]][] = [[[], [0]]];
    for (let i = 0; i < 40; i++) rows.push([[], [1]]);
    rows.push([[0], [2]]);
    const workspace = structural(rows),
      view = finiteSupportArenaView(accepted(request(workspace, 2)));
    expect(view.activeEdgeIds).toEqual([0, 41]);
    expect(view.excludedEdgeIds).toHaveLength(40);
    expect(view.productions.map((production) => production.inference)).toContain(41);
    for (const production of view.productions) expect(production.edge).toBe(workspace.edges[production.inference]);
    for (const demand of view.demands)
      expect(demand.producers).toEqual(
        workspace.edges.flatMap((edge) =>
          edge.outputs.flatMap((fact, output) => (fact === demand.fact ? [{ inference: edge.id, output }] : [])),
        ),
      );
    const decoded = decodeFiniteSupportModel(accepted(request(workspace, 2)), {
      nodes: [
        { inference: 0, premises: [] },
        { inference: 41, premises: [{ node: 0, output: 0 }] },
      ],
      root: { node: 1, output: 0 },
    });
    expect(decoded.status).toBe('decoded');
  });
  it('independently verifies producer closure and rejects an omitted alternative certificate', () => {
    const workspace = structural([
      [[], [0]],
      [[], [0]],
      [[0], [1]],
      [[], [2]],
    ]);
    const view = finiteSupportArenaView(accepted(request(workspace, 1)));
    expect(closureValid(view, [1])).toBe(true);
    expect(
      closureValid(
        { ...view, demands: view.demands.map((row) => (row.fact === 0 ? { ...row, producers: row.producers.slice(1) } : row)) },
        [1],
      ),
    ).toBe(false);
    expect(
      closureValid(
        { ...view, activeEdgeIds: view.activeEdgeIds.filter((id) => id !== 0), excludedEdgeIds: [...view.excludedEdgeIds, 0] },
        [1],
      ),
    ).toBe(false);
  });
  it('rejects numeric IDs that alias the same semantic fact', () => {
    const workspace = structural([
      [[], [0]],
      [[], [1]],
    ]);
    (workspace as { facts: typeof workspace.facts }).facts = Object.freeze([workspace.facts[0], workspace.facts[0]]);
    const result = compile(request(workspace, 0));
    expect(result.status).toBe('unsupported');
    if (result.status === 'unsupported') expect(result.reason).toContain('Duplicate semantic');
  });
  it('admits105 full outputs under independent large-bundle reference without changing S0', () => {
    const workspace = structural([
      [[], Array.from({ length: 105 }, (_, i) => i)],
      [[0, 104], [105]],
    ]);
    const handle = accepted(request(workspace, 105)),
      view = finiteSupportArenaView(handle);
    expect(view.sourceEdges[0].outputs).toHaveLength(105);
    expect(new Set(enumerate(view, view.roots[0]).map(key))).toEqual(new Set(largeReference(workspace, 105).map(key)));
    expect(collectInferenceOracle(workspace, 105).status).toBe('inconclusive');
    const decoded = decodeFiniteSupportModel(handle, model(enumerate(view, view.roots[0])[0]));
    expect(decoded.status).toBe('decoded');
    if (decoded.status === 'decoded') expect(decoded.support.node.premises[1].output).toBe(104);
    expect(Object.keys(view.families[0]).sort()).toEqual(['fact', 'id', 'productions', 'remainingDepth']);
  });
  it('preserves an actual105-output native definition application through original replay', () => {
    const planes = Object.fromEntries(Array.from({ length: 7 }, (_, id) => [`alias${id}`, { triple: ['A', 'B', 'C'] as const }]));
    const fixture = explanationProfileRequestFixture({ mode: 'scalar', planes });
    const workspace = createInferenceWorkspace(
      fixture.request.snapshot,
      fixture.request.context,
      EXPLANATION_PROFILE_RULES,
      FIGURE_AUTHORITY,
    );
    const roots = new Map<string, { node: number; output: number }>();
    const nodes: FiniteSupportModel['nodes'][number][] = [];
    for (const app of fixture.apps) {
      const premises = app.premises.map((ref) => ({ node: roots.get(ref.app)!.node, output: ref.output }));
      const edge = workspace.intern(
        app.binding,
        premises.map((ref) => workspace.edges[nodes[ref.node].inference].outputs[ref.output]),
      );
      expect(edge).not.toBeNull();
      nodes.push({ inference: edge!.edge.id, premises });
      roots.set(app.id, { node: nodes.length - 1, output: 0 });
    }
    const target = fixture.root.outputs[0];
    const handle = accepted({
      ...request(workspace, workspace.fact(factKey(target))!),
      authority: FIGURE_AUTHORITY,
      discoveryRuleIds: EXPLANATION_PROFILE_RULES.map((rule) => rule.id),
    });
    expect(finiteSupportArenaView(handle).sourceEdges.find((edge) => edge.rule === 'definition.box')!.outputs).toHaveLength(105);
    const decoded = decodeFiniteSupportModel(handle, { nodes, root: roots.get(fixture.root.id)! });
    expect(decoded.status).toBe('decoded');
    if (decoded.status !== 'decoded') throw Error(JSON.stringify(decoded));
    const concrete = workspace.materialize(decoded.support);
    expect(
      replay(workspace.snapshot, concrete.candidate, concrete.store, workspace.registry, {}, FIGURE_AUTHORITY, {
        context: workspace.context,
      }).ok,
    ).toBe(true);
    expect(Object.values(concrete.store).find((app) => app.rule === 'definition.box')!.outputs).toHaveLength(105);
  });
  it('keeps consumer-local point ownership for original independent replay', () => {
    const snapshot = freezeSnapshot({
      ...world(),
      points: { ...world().points, M: { origin: 'auxiliary', definition: { kind: 'midpoint', a: 'A', b: 'B' } } },
    });
    const owner: RuleBinding = { kind: 'construction.midpoint', point: 'M', a: 'A', b: 'B' };
    const division: Claim = { kind: 'division', point: 'M', a: 'A', b: 'B', t: q('1/2') };
    const orphan: RuleBinding = { kind: 'incidence.affine', point: 'M', carrier: { kind: 'line', line: ['A', 'B'] } };
    const valid: RuleBinding = { kind: 'metric.pythagoras', at: 'M', a: 'A', b: 'B' };
    const root: RuleBinding = { kind: 'distance.perpendicular', point: 'D', foot: 'A', plane: 'base' };
    const construction: RuleSpec = { ...graphRule(owner, [], [division]), check: () => ({ outputs: [division], introduces: ['M'] }) };
    const workspace = createInferenceWorkspace(
      snapshot,
      PILOT_PROOF_CONTEXT,
      [construction, graphRule(orphan, [], [X]), graphRule(valid, [division], [X]), graphRule(root, [division, X], [GOAL])],
      fixtureAuthority,
    );
    for (const [binding, claims] of [
      [owner, []],
      [orphan, []],
      [valid, [division]],
      [root, [division, X]],
    ] as const)
      expect(
        workspace.intern(
          binding,
          claims.map((claim) => workspace.fact(factKey(claim))!),
        ),
      ).not.toBeNull();
    const handle = accepted(request(workspace, workspace.fact(factKey(GOAL))!)),
      view = finiteSupportArenaView(handle);
    const statuses = enumerate(view, view.roots[0]).map((support) => {
      const decoded = decodeFiniteSupportModel(handle, model(support));
      expect(decoded.status).toBe('decoded');
      if (decoded.status !== 'decoded') throw Error('Structural member expected');
      const actual = workspace.materialize(decoded.support);
      return replay(snapshot, actual.candidate, actual.store, workspace.registry, {}, fixtureAuthority, { context: workspace.context }).ok;
    });
    expect(statuses.sort()).toEqual([false, true]);
  });
  it.each([false, true])('preserves raw representation alternatives for original materialization (reject=%s)', (rejectReversed) => {
    const reverse = { ...X, segment: ['C', 'A'] } as Claim;
    const first: RuleBinding = { kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' };
    const second: RuleBinding = { kind: 'incidence.affine', point: 'A', carrier: { kind: 'line', line: ['A', 'C'] } };
    const root: RuleBinding = { kind: 'distance.perpendicular', point: 'D', foot: 'A', plane: 'base' };
    const consumer: RuleSpec = {
      ...graphRule(root, [X], [GOAL, Y]),
      check(_snapshot, _binding, premises) {
        const reversed = premises[0]?.kind === 'length-sq' && premises[0].segment[0] === 'C';
        if (rejectReversed && reversed) return null;
        return { outputs: [GOAL, { ...Y, segment: reversed ? ['D', 'A'] : ['A', 'D'] } as Claim], introduces: [] };
      },
    };
    const workspace = createInferenceWorkspace(
      world(),
      PILOT_PROOF_CONTEXT,
      [source(), graphRule(first, [R], [reverse]), graphRule(second, [R], [X]), consumer],
      fixtureAuthority,
    );
    for (const [binding, claims] of [
      [{ kind: 'source.admit', source: 'edge' }, []],
      [second, [R]],
      [first, [R]],
      [root, [X]],
    ] as const)
      expect(
        workspace.intern(
          binding,
          claims.map((claim) => workspace.fact(factKey(claim))!),
        ),
      ).not.toBeNull();
    const handle = accepted(request(workspace, workspace.fact(factKey(GOAL))!)),
      view = finiteSupportArenaView(handle);
    let acceptedCount = 0,
      rejected = 0;
    for (const support of enumerate(view, view.roots[0])) {
      const decoded = decodeFiniteSupportModel(handle, model(support));
      expect(decoded.status).toBe('decoded');
      if (decoded.status !== 'decoded') throw Error('Expected member');
      try {
        const actual = workspace.materialize(decoded.support);
        expect(
          replay(workspace.snapshot, actual.candidate, actual.store, workspace.registry, {}, fixtureAuthority, {
            context: workspace.context,
          }).ok,
        ).toBe(true);
        acceptedCount++;
      } catch (error) {
        if (!(error instanceof Error) || error.message !== 'Incompatible concrete inference') throw error;
        rejected++;
      }
    }
    expect(acceptedCount).toBe(rejectReversed ? 1 : 2);
    expect(rejected).toBe(rejectReversed ? 1 : 0);
  });
  it('derives roots from all matching captured facts without witnesses and preserves metadata before suspension', () => {
    const workspace = structural([[[], [0]]], 3),
      input = request(workspace, 0);
    const mutable = {
      ...input,
      goal: () => true,
      coverage: { ...input.coverage },
      discoveryRuleIds: [...input.discoveryRuleIds],
      stop: { ...input.stop, caps: [...input.stop.caps] },
    };
    const compiler = createFiniteSupportArenaCompiler(mutable);
    mutable.coverage.discovery = 'complete';
    mutable.discoveryRuleIds.length = 0;
    mutable.stop.caps.length = 0;
    let state = compiler.advance();
    while (state.status === 'running') state = compiler.advance();
    expect(state.status).toBe('compiled');
    if (state.status !== 'compiled') throw Error('Expected roots');
    const view = finiteSupportArenaView(state.arena);
    expect(view.roots.map((id) => view.families[id].fact)).toEqual([0, 1, 2]);
    expect(view.coverage.discovery).toBe('prefix');
    expect(view.stop.caps).toEqual(['combinations']);
    expect(view.discoveryRuleIds).toEqual(['source.admit']);
  });
  it.each(Object.keys(FINITE_SUPPORT_ARENA_LIMITS) as (keyof typeof FINITE_SUPPORT_ARENA_LIMITS)[])(
    'stops explicitly at zero and positive%s reservation',
    (limit) => {
      const input = request(
          structural([
            [[], [0]],
            [[0, 0], [1]],
          ]),
          1,
        ),
        baseline = compile(input);
      expect(baseline.status).toBe('compiled');
      for (const bound of [0, baseline.stats[limit] - 1]) {
        const state = compile(input, 7, { [limit]: bound });
        expect(state.status).toBe('inconclusive');
        if (state.status === 'inconclusive') expect(state.reason).toBe(limit);
        expect(state.stats[limit]).toBeLessThanOrEqual(bound);
      }
    },
  );
  it('keeps early stop pending and latches cancellation, goal exceptions and changed views', () => {
    const workspace = structural([[[], [0]]]),
      compiler = createFiniteSupportArenaCompiler(request(workspace, 0));
    compiler.advance(1);
    expect(compiler.completion().status).toBe('running');
    expect(compiler.cancel().status).toBe('inconclusive');
    expect(compiler.advance().status).toBe('inconclusive');
    const fault = createFiniteSupportArenaCompiler({
      ...request(workspace, 0),
      goal() {
        throw Error('fault');
      },
    });
    expect(fault.advance(1000).status).toBe('unsupported');
    expect(fault.advance().status).toBe('unsupported');
    const arena = accepted(request(workspace, 0));
    (workspace as { edges: typeof workspace.edges }).edges = Object.freeze([...workspace.edges]);
    expect(() => finiteSupportArenaView(arena)).toThrow('changed');
    expect(decodeFiniteSupportModel(arena, { nodes: [], root: { node: 0, output: 0 } }).status).toBe('unsupported');
  });
  it('rejects invalid source authority and unknown handles', () => {
    const workspace = structural([[[], [0]]]);
    expect(compile({ ...request(workspace, 0), authority: { ...fixtureAuthority } }).status).toBe('unsupported');
    expect(() => finiteSupportArenaView({ profile: 'finite-support-arena-v2' })).toThrow('Unknown');
  });
});

describe('bounded finite support model membership', () => {
  const fixture = () => {
    const workspace = structural([
      [[], [0]],
      [[0], [1]],
      [[0], [2]],
      [[1, 2], [3]],
    ]);
    const arena = accepted(request(workspace, 3));
    const proof: FiniteSupportModel = {
      nodes: [
        { inference: 0, premises: [] },
        { inference: 1, premises: [{ node: 0, output: 0 }] },
        { inference: 2, premises: [{ node: 0, output: 0 }] },
        {
          inference: 3,
          premises: [
            { node: 1, output: 0 },
            { node: 2, output: 0 },
          ],
        },
      ],
      root: { node: 3, output: 0 },
    };
    return { workspace, arena, proof };
  };
  it('checks one shared node under every consumer-local family without assigning a global family choice', () => {
    const { arena, proof, workspace } = fixture(),
      decoded = decodeFiniteSupportModel(arena, proof);
    expect(decoded.status).toBe('decoded');
    expect(decoded.stats.pairs).toBeGreaterThan(proof.nodes.length);
    if (decoded.status === 'decoded') {
      expect(decoded.support.node.namespace).toBe(workspace.namespace);
      expect(decoded.support.node.premises[0].node.premises[0].node).toBe(decoded.support.node.premises[1].node.premises[0].node);
    }
  });
  it.each(Object.keys(FINITE_SUPPORT_DECODE_LIMITS) as (keyof typeof FINITE_SUPPORT_DECODE_LIMITS)[])(
    'bounds zero/positive decoder%s without accepting prefixes',
    (limit) => {
      const { arena, proof } = fixture(),
        baseline = decodeFiniteSupportModel(arena, proof);
      expect(baseline.status).toBe('decoded');
      for (const bound of [0, baseline.stats[limit] - 1]) {
        const state = decodeFiniteSupportModel(arena, proof, { limits: { [limit]: bound } });
        expect(state.status).toBe('inconclusive');
        expect(state.stats[limit]).toBeLessThanOrEqual(bound);
      }
    },
  );
  it('supports explicit cancellation and classifies predicate exceptions', () => {
    const { arena, proof } = fixture();
    expect(decodeFiniteSupportModel(arena, proof, { cancelled: () => true }).status).toBe('inconclusive');
    expect(
      decodeFiniteSupportModel(arena, proof, {
        cancelled() {
          throw Error('fault');
        },
      }).status,
    ).toBe('unsupported');
  });
  it('checks callback-enlarged role dimensions before any borrowed vector copy', () => {
    const { arena, proof } = fixture();
    const mutable = { ...proof, nodes: proof.nodes.map((row) => ({ inference: row.inference, premises: [...row.premises] })) };
    let calls = 0;
    const result = decodeFiniteSupportModel(arena, mutable, {
      cancelled() {
        calls++;
        if (calls === 2) mutable.nodes[0].premises = new Array(513).fill({ node: 0, output: 0 });
        return false;
      },
    });
    expect(result.status).toBe('inconclusive');
    expect(result.stats.references).toBe(0);
    expect(result.stats.bytes).toBeLessThan(1000);
  });
  it('rejects disconnected padding, cyclic rows, wrong output slots and outside depth paths', () => {
    const { arena, proof } = fixture();
    expect(decodeFiniteSupportModel(arena, { ...proof, nodes: [...proof.nodes, { inference: 0, premises: [] }] }).status).toBe(
      'unsupported',
    );
    expect(
      decodeFiniteSupportModel(arena, { nodes: [{ inference: 1, premises: [{ node: 0, output: 0 }] }], root: { node: 0, output: 0 } })
        .status,
    ).toBe('unsupported');
    expect(decodeFiniteSupportModel(arena, { ...proof, root: { node: 3, output: 1 } }).status).toBe('unsupported');
    const short = accepted(request(fixture().workspace, 3, 2));
    expect(decodeFiniteSupportModel(short, proof).status).toBe('unsupported');
  });
});
