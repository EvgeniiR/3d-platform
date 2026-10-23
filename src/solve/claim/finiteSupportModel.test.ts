import { describe, expect, it } from 'vitest';
import { immutable, factKey } from './identity';
import { createInferenceWorkspace, type InferenceWorkspace } from './inferenceWorkspace';
import { createFiniteSupportArenaCompiler, decodeFiniteSupportModel, finiteSupportArenaView } from './finiteSupportArena';
import { verifyFiniteSupportModel, type FiniteSupportModel, type FiniteSupportModelSource } from './finiteSupportModel';
import { fixtureAuthority, world, source, q } from './core.testSupport';
import { PILOT_PROOF_CONTEXT } from './policy';
import type { Claim } from './types';

type Row = readonly [readonly number[], readonly number[]];
/** Pure structural bookkeeping; these fixtures grant no mathematical or publication authority. */
function fixture(rows: readonly Row[], root: number, depth: number, count = 4) {
  const base = createInferenceWorkspace(world(), PILOT_PROOF_CONTEXT, [source()], fixtureAuthority);
  const facts = immutable(
    Array.from({ length: count }, (_, id): Claim => ({ kind: 'length-sq', segment: ['A', 'B'], value: q(String(id + 1)) })),
  );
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
  const workspace: InferenceWorkspace = {
    ...base,
    facts,
    edges,
    namespace: immutable({}),
    matches: (snapshot, context, registry, authority) =>
      snapshot === base.snapshot && context === base.context && registry === base.registry && authority === fixtureAuthority,
  };
  const direct: FiniteSupportModelSource = Object.freeze({ facts, sourceEdges: edges, rootFacts: Object.freeze([root]), depth });
  const compiler = createFiniteSupportArenaCompiler({
    workspace,
    authority: fixtureAuthority,
    goal: (claim) => factKey(claim) === factKey(facts[root]),
    depth,
    coverage: { archive: 'captured-complete', discovery: 'unknown', generation: 'unknown' },
    discoveryRuleIds: [],
    stop: { reason: 'tiny-model-parity', pendingRules: 0, caps: [] },
  });
  let packed = compiler.advance(1000);
  while (packed.status === 'running') packed = compiler.advance(1000);
  if (packed.status !== 'compiled') throw Error(packed.status);
  return { direct, arena: packed.arena };
}
interface Tree {
  edge: number;
  output: number;
  children: Tree[];
}
/** Independent edge scan with ordinary ancestry lists; no bit masks or packed family data. */
function oracle(rows: readonly Row[], fact: number, depth: number, forbidden: readonly number[] = [], guarded = true): Tree[] {
  if (!depth) return [];
  const results: Tree[] = [];
  rows.forEach(([premises, outputs], edge) => {
    const output = outputs.indexOf(fact);
    if (output < 0 || (guarded && outputs.some((id) => forbidden.includes(id)))) return;
    let products: Tree[][] = [[]];
    for (const premise of premises)
      products = products.flatMap((tuple) =>
        oracle(rows, premise, depth - 1, [...forbidden, ...outputs], guarded).map((child) => [...tuple, child]),
      );
    for (const children of products) results.push({ edge, output, children });
  });
  return results;
}
function model(tree: Tree): FiniteSupportModel {
  const nodes: FiniteSupportModel['nodes'][number][] = [];
  const visit = (t: Tree): { node: number; output: number } => {
    const premises = t.children.map(visit),
      node = nodes.length;
    nodes.push({ inference: t.edge, premises });
    return { node, output: t.output };
  };
  const root = visit(tree);
  return { nodes, root };
}
function packedTrees(f: ReturnType<typeof fixture>, family: number): Tree[] {
  const view = finiteSupportArenaView(f.arena),
    result: Tree[] = [];
  for (const id of view.families[family].productions) {
    const p = view.productions[id];
    let products: Tree[][] = [[]];
    for (const child of p.children) products = products.flatMap((tuple) => packedTrees(f, child).map((t) => [...tuple, t]));
    for (const children of products) result.push({ edge: p.inference, output: p.output, children });
  }
  return result;
}

describe('direct membership in the full-cooutput ancestor language', () => {
  it('matches the independent complete language across every tiny edge subset, root and depth', () => {
    const optional: Row[] = [
      [[0], [1]],
      [[1], [0]],
      [[0, 0], [2]],
      [
        [1, 0],
        [2, 3],
      ],
      [[2], [3]],
      [[3], [1]],
    ];
    for (let subset = 0; subset < 64; subset++)
      for (const depth of [1, 2, 3, 4])
        for (const root of [1, 2, 3]) {
          const rows: Row[] = [[[], [0]], [[], [0]], ...optional.filter((_, i) => subset & (1 << i))];
          const f = fixture(rows, root, depth),
            trees = oracle(rows, root, depth);
          expect(new Set(packedTrees(f, 0).map((tree) => JSON.stringify(tree)))).toEqual(
            new Set(trees.map((tree) => JSON.stringify(tree))),
          );
          const expected = new Set(trees.map((tree) => JSON.stringify(tree)));
          for (const tree of oracle(rows, root, depth, [], false)) {
            const candidate = model(tree),
              member = expected.has(JSON.stringify(tree));
            expect(verifyFiniteSupportModel(f.direct, candidate).status).toBe(member ? 'member' : 'unsupported');
            expect(decodeFiniteSupportModel(f.arena, candidate).status).toBe(member ? 'decoded' : 'unsupported');
          }
        }
  });
  it('allows shared siblings, independent repeated roles, and duplicate rows while rejecting ancestor collisions', () => {
    const rows: Row[] = [
      [[], [0, 1]],
      [[], [0, 1]],
      [
        [0, 1, 0],
        [2, 3],
      ],
    ];
    const f = fixture(rows, 3, 4);
    const shared: FiniteSupportModel = {
      nodes: [
        { inference: 0, premises: [] },
        { inference: 1, premises: [] },
        {
          inference: 2,
          premises: [
            { node: 0, output: 0 },
            { node: 0, output: 1 },
            { node: 1, output: 0 },
          ],
        },
      ],
      root: { node: 2, output: 1 },
    };
    expect(verifyFiniteSupportModel(f.direct, shared).status).toBe('member');
    expect(decodeFiniteSupportModel(f.arena, shared).status).toBe('decoded');
    const duplicate = { ...shared, nodes: [shared.nodes[0], shared.nodes[0], shared.nodes[2]] };
    expect(verifyFiniteSupportModel(f.direct, duplicate).status).toBe('member');
    expect(decodeFiniteSupportModel(f.arena, duplicate).status).toBe('decoded');
    for (const collision of [false, true]) {
      const g = fixture(
        [
          [[], [0, 1]],
          [[0], collision ? [2, 1] : [2]],
        ],
        2,
        2,
      );
      const candidate = {
        nodes: [
          { inference: 0, premises: [] },
          { inference: 1, premises: [{ node: 0, output: 0 }] },
        ],
        root: { node: 1, output: 0 },
      };
      expect(verifyFiniteSupportModel(g.direct, candidate).status).toBe(collision ? 'unsupported' : 'member');
      expect(decodeFiniteSupportModel(g.arena, candidate).status).toBe(collision ? 'unsupported' : 'decoded');
    }
  });
  it('checks every full output beyond64 and retains the declared depth and selected slot', () => {
    for (const collision of [false, true]) {
      const f = fixture(
        [
          [[], Array.from({ length: 105 }, (_, i) => i)],
          [[104], collision ? [105, 0] : [105]],
        ],
        105,
        2,
        106,
      );
      const candidate = {
        nodes: [
          { inference: 0, premises: [] },
          { inference: 1, premises: [{ node: 0, output: 104 }] },
        ],
        root: { node: 1, output: 0 },
      };
      expect(verifyFiniteSupportModel(f.direct, candidate).status).toBe(collision ? 'unsupported' : 'member');
      expect(decodeFiniteSupportModel(f.arena, candidate).status).toBe(collision ? 'unsupported' : 'decoded');
      expect(verifyFiniteSupportModel({ ...f.direct, depth: 1 }, candidate).status).toBe('unsupported');
    }
  });
  it('rejects disconnected, nonpostorder, wrong-slot and foreign-root models and meters interruptions', () => {
    const f = fixture(
      [
        [[], [0]],
        [[0], [1]],
      ],
      1,
      2,
    );
    const candidate: FiniteSupportModel = {
      nodes: [
        { inference: 0, premises: [] },
        { inference: 1, premises: [{ node: 0, output: 0 }] },
      ],
      root: { node: 1, output: 0 },
    };
    for (const invalid of [
      { ...candidate, root: { node: 0, output: 0 } },
      { ...candidate, nodes: [...candidate.nodes, { inference: 0, premises: [] }] },
      { ...candidate, nodes: [candidate.nodes[0], { inference: 1, premises: [{ node: 1, output: 0 }] }] },
      { ...candidate, nodes: [candidate.nodes[0], { inference: 1, premises: [{ node: 0, output: 1 }] }] },
    ])
      expect(verifyFiniteSupportModel(f.direct, invalid).status).toBe('unsupported');
    for (const limits of [{ work: 0 }, { nodes: 1 }, { references: 0 }, { pairs: 0 }, { bytes: 0 }])
      expect(verifyFiniteSupportModel(f.direct, candidate, { limits }).status).toBe('inconclusive');
    expect(verifyFiniteSupportModel(f.direct, candidate, { cancelled: () => true })).toMatchObject({
      status: 'inconclusive',
      reason: 'cancelled',
    });
    expect(
      verifyFiniteSupportModel(f.direct, candidate, {
        cancelled: () => {
          throw Error('stop callback');
        },
      }).status,
    ).toBe('unsupported');
  });
});
