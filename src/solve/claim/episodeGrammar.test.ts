import { describe, expect, it } from 'vitest';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { EXPLANATION_PROFILE_RULES } from './explanationProfile';
import { explanationProfileFixture } from './explanationProfile.testSupport';
import { fixtureAuthority, GOAL, graphRule, q, R, SHARED, world, X, Y } from './core.testSupport';
import {
  admitEpisodeGrammar,
  enumerateEpisodeDerivations,
  episodeSupportKey,
  priceMaterializedPrimitiveProof,
  recognizeEpisodeSupport,
  solveEpisodeReference,
  type AdmittedEpisodeGrammar,
  type EpisodeManifest,
  type EpisodePremise,
  type EpisodeProduction,
} from './episodeGrammar.testSupport';
import { factKey, freezeSnapshot, immutable, stableKey } from './identity';
import { collectInferenceOracle } from './inferenceOracle.testSupport';
import type { InferenceSupportRef } from './inferenceExtraction';
import { createInferenceWorkspace, type InferenceWorkspace } from './inferenceWorkspace';
import { PILOT_PROOF_CONTEXT } from './policy';
import { replay } from './replay';
import type { Claim, RuleBinding, SourceAuthority } from './types';

function append(ws: InferenceWorkspace, binding: RuleBinding, premises: readonly InferenceSupportRef[] = []): InferenceSupportRef {
  const result = ws.intern(
    binding,
    premises.map((ref) => ref.node.edge.outputs[ref.output]),
  );
  if (!result) throw Error(`Fixture inference rejected: ${binding.kind}`);
  return immutable({ node: { namespace: ws.namespace, edge: result.edge, inference: result.edge.id, premises }, output: 0 });
}
function row(
  id: string,
  support: InferenceSupportRef,
  premises: readonly EpisodePremise[],
  children: EpisodeProduction['children'] = [],
): EpisodeProduction {
  return {
    id,
    edge: support.node.edge as EpisodeProduction['edge'],
    bundle: (support.node.edge as EpisodeProduction['edge']).conclusions,
    premises,
    children,
  };
}
function admitted(manifest: EpisodeManifest): AdmittedEpisodeGrammar {
  const result = admitEpisodeGrammar(manifest);
  if (result.status !== 'admitted') throw Error(JSON.stringify(result));
  return result;
}
function checked(ws: InferenceWorkspace, authority: SourceAuthority, support: InferenceSupportRef) {
  const materialized = ws.materialize(support);
  const result = replay(
    ws.snapshot,
    materialized.candidate,
    materialized.store,
    ws.registry,
    { applications: 32, depth: 32, auxiliaries: 0, replayOperations: 32768 },
    authority,
    { context: ws.context },
  );
  if (!result.ok) throw Error(result.error);
  return { proof: result.proof, materialized };
}
function certificate(ws: InferenceWorkspace, authority: SourceAuthority, support: InferenceSupportRef) {
  const { proof } = checked(ws, authority, support);
  return stableKey({ root: proof.root, applications: [...proof.applications].sort((a, b) => a.id.localeCompare(b.id)) });
}

/** Authored graph checkers exercise bookkeeping; these transitions are not geometric primitive derivations. */
function branching(auxiliaryD = false) {
  const inA: Claim = { kind: 'in-plane', point: 'A', plane: 'base' };
  const inB: Claim = { kind: 'in-plane', point: 'B', plane: 'base' };
  const inC: Claim = { kind: 'in-plane', point: 'C', plane: 'base' };
  const orth: Claim = { kind: 'orthogonal-directions', first: ['A', 'B'], second: ['A', 'C'] };
  const adab: Claim = { kind: 'orthogonal-directions', first: ['A', 'D'], second: ['A', 'B'] };
  const adac: Claim = { kind: 'orthogonal-directions', first: ['A', 'D'], second: ['A', 'C'] };
  const base = world();
  const snapshot = freezeSnapshot({
    points: auxiliaryD ? { ...base.points, D: { ...base.points.D, origin: 'auxiliary' } } : base.points,
    planes: base.planes,
    reservedNames: base.reservedNames,
    sources: Object.fromEntries(
      [R, inC, adab, adac].map((claim, i) => [
        `s${i}`,
        { claim, origin: { kind: 'template' as const, clause: `bookkeeping-source-${i}` } },
      ]),
    ),
  });
  const bindings = {
    p1: { kind: 'metric.pythagoras-converse', at: 'A', a: 'B', b: 'C' },
    p2: { kind: 'incidence.definition', point: 'A', carrier: { kind: 'plane', plane: 'base' } },
    left: { kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' },
    alternative: { kind: 'incidence.line-in-plane', line: ['A', 'B'], plane: 'base' },
    right: {
      kind: 'perpendicular.two-directions',
      line: ['A', 'D'],
      first: ['A', 'B'],
      second: ['A', 'C'],
      plane: 'base',
      intersection: 'A',
    },
    root: { kind: 'distance.perpendicular', point: 'D', foot: 'A', plane: 'base' },
  } as const;
  const sourceRules = [R, inC, adab, adac].map((claim, i) => graphRule({ kind: 'source.admit', source: `s${i}` }, [], [claim]));
  const sourceChecker = {
    ...sourceRules[0],
    check: ((snapshot, binding, premises) => {
      for (const rule of sourceRules) {
        const result = rule.check(snapshot, binding, premises);
        if (result) return result;
      }
      return null;
    }) as (typeof sourceRules)[0]['check'],
  };
  const registry = [
    sourceChecker,
    graphRule(bindings.p1, [R], [SHARED, orth]),
    graphRule(bindings.p2, [orth], [inA]),
    graphRule(bindings.left, [SHARED], [X, inB]),
    graphRule(bindings.alternative, [inA], [X, inB]),
    graphRule(bindings.right, [orth, inA], [Y]),
    graphRule(bindings.root, [X, inB, X, Y], [GOAL]),
  ];
  const ws = createInferenceWorkspace(snapshot, PILOT_PROOF_CONTEXT, registry, fixtureAuthority);
  const sources = [0, 1, 2, 3].map((i) => append(ws, { kind: 'source.admit', source: `s${i}` }));
  const p1 = append(ws, bindings.p1, [sources[0]]);
  const p2 = append(ws, bindings.p2, [{ node: p1.node, output: 1 }]);
  const left = append(ws, bindings.left, [p1]);
  const alternative = append(ws, bindings.alternative, [p2]);
  const right = append(ws, bindings.right, [{ node: p1.node, output: 1 }, p2]);
  const root = append(ws, bindings.root, [left, { node: left.node, output: 1 }, left, right]);
  const manifest: EpisodeManifest = {
    workspace: ws,
    authority: fixtureAuthority,
    authorityLabel: 'authored-bookkeeping-fixture',
    rootFact: ws.fact(factKey(GOAL))!,
    allowedRootSlots: [0],
    sources,
    // P3..P6 are distinct zero-price source padding, not six useful derived lemmas.
    palette: [p1, p2, ...sources],
    positions: [
      {
        id: 'root',
        region: [ws.fact(factKey(GOAL))!],
        productions: [
          row(
            'root',
            root,
            [
              { kind: 'child', position: 'left', output: 0 },
              { kind: 'child', position: 'left', output: 1 },
              { kind: 'child', position: 'left', output: 0 },
              { kind: 'child', position: 'right', output: 0 },
            ],
            [
              { position: 'left', bundle: [X, inB] },
              { position: 'right', bundle: [Y] },
            ],
          ),
        ],
      },
      {
        id: 'left',
        parent: 'root',
        region: [ws.fact(factKey(X))!, ws.fact(factKey(inB))!],
        productions: [
          row('left-expensive', left, [{ kind: 'resource', index: 0, output: 0 }]),
          row('left-cheap', alternative, [{ kind: 'resource', index: 1, output: 0 }]),
        ],
      },
      {
        id: 'right',
        parent: 'root',
        region: [ws.fact(factKey(Y))!],
        productions: [
          row('right', right, [
            { kind: 'resource', index: 0, output: 1 },
            { kind: 'resource', index: 1, output: 0 },
          ]),
        ],
      },
    ],
  };
  return { ws, manifest, root, p1, p2, left, alternative };
}
function nativeBox() {
  const fixture = explanationProfileFixture({ mode: 'scalar', a: 3, b: 4, c: 12 });
  const ws = createInferenceWorkspace(fixture.request.snapshot, fixture.request.context!, EXPLANATION_PROFILE_RULES, FIGURE_AUTHORITY);
  const refs = new Map<string, InferenceSupportRef>();
  for (const app of fixture.apps)
    refs.set(
      app.id,
      append(
        ws,
        app.binding,
        app.premises.map((ref) => ({ node: refs.get(ref.app)!.node, output: ref.output })),
      ),
    );
  const root = refs.get(fixture.root.id)!;
  const box = refs.get(fixture.apps.find((app) => app.rule === 'definition.box')!.id)!;
  const incidence = ['A', 'B', 'C'].map((point) =>
    append(ws, { kind: 'incidence.definition', point, carrier: { kind: 'plane', plane: 'base' } }),
  );
  const ab = append(ws, { kind: 'incidence.line-in-plane', line: ['A', 'B'], plane: 'base' }, [incidence[0], incidence[1]]);
  const ac = append(ws, { kind: 'incidence.line-in-plane', line: ['A', 'C'], plane: 'base' }, [incidence[0], incidence[2]]);
  const sources = fixture.apps.filter((app) => app.rule === 'source.admit').map((app) => refs.get(app.id)!);
  const manifest: EpisodeManifest = {
    workspace: ws,
    authority: FIGURE_AUTHORITY,
    authorityLabel: 'original-figure',
    rootFact: root.node.edge.outputs[0],
    allowedRootSlots: [0],
    sources,
    palette: [box, ...incidence, ab, ac],
    positions: [
      {
        id: 'root',
        region: [...root.node.edge.outputs],
        productions: [
          row(
            'native-pythagoras',
            root,
            root.node.premises.map((ref) =>
              ref.node === box.node
                ? { kind: 'resource', index: 0, output: ref.output }
                : { kind: 'source', index: sources.findIndex((source) => source.node === ref.node), output: ref.output },
            ),
          ),
        ],
      },
    ],
  };
  return { ws, manifest, fixture, box };
}

describe('admitted scalar episode reference', () => {
  it('preserves the full original native box bundle and independently replays the four-app E=3 certificate', () => {
    const { ws, manifest, box } = nativeBox(),
      grammar = admitted(manifest);
    expect(box.node.edge.outputs).toHaveLength(70);
    const unusedBoxOutput = box.node.edge.outputs.find((id) => !manifest.positions[0].productions[0].edge.premises.includes(id))!;
    expect(
      admitEpisodeGrammar({
        ...manifest,
        positions: [{ ...manifest.positions[0], region: [...manifest.positions[0].region, unusedBoxOutput] }],
      }),
    ).toMatchObject({ status: 'not-admitted', reason: expect.stringContaining('collision') });

    expect(solveEpisodeReference(grammar, 0).status).toBe('empty');
    for (const k of [2, 4, 6] as const) {
      const enumerated = enumerateEpisodeDerivations(grammar, k),
        result = solveEpisodeReference(grammar, k);
      expect(enumerated.status).toBe('complete');
      if (enumerated.status !== 'complete' || result.status !== 'exact') throw Error('Expected exact native grammar');
      expect(enumerated.derivations).toHaveLength(1);
      expect(result.scalar).toBe(3);
      const { proof } = checked(ws, FIGURE_AUTHORITY, result.support);
      expect(proof.applications).toHaveLength(4);
      expect(priceMaterializedPrimitiveProof(proof)).toBe(3);
      expect(episodeSupportKey(result.support)).toBe(episodeSupportKey(enumerated.derivations[0].support));
    }
    // Existing S0 arity64 remains authoritative: no output projection or cap widening.
    expect(collectInferenceOracle(ws, manifest.rootFact)).toMatchObject({ status: 'inconclusive', limit: 'arity' });
  });

  it('charges overlapping resource masks once and preserves repeated child computation, cooutputs and ordered slots', () => {
    const { ws, manifest } = branching(),
      grammar = admitted(manifest);
    expect(solveEpisodeReference(grammar, 0).status).toBe('empty');
    for (const k of [2, 4, 6] as const) {
      const result = solveEpisodeReference(grammar, k),
        enumeration = enumerateEpisodeDerivations(grammar, k);
      if (result.status !== 'exact' || enumeration.status !== 'complete') throw Error('Expected exact branching grammar');
      expect(result.scalar).toBe(7); // C({P1,P2})=4, private left/right/root=1+1+1.
      expect(result.mask).toBe(3);
      expect(enumeration.derivations).toHaveLength(2);
      const prices = enumeration.derivations.map((entry) =>
        priceMaterializedPrimitiveProof(checked(ws, fixtureAuthority, entry.support).proof),
      );
      expect(prices.sort()).toEqual([7, 8]);
      expect(Math.min(...prices)).toBe(result.scalar);
      const { proof, materialized } = checked(ws, fixtureAuthority, result.support);
      const root = materialized.store[proof.root.app];
      expect(root.premises.map((ref) => ref.output)).toEqual([0, 1, 0, 0]);
      expect(new Set(root.premises.slice(0, 3).map((ref) => ref.app)).size).toBe(1);
      expect(materialized.store[root.premises[0].app].outputs).toHaveLength(2);
    }
  });

  it('matches independent S0 raw-support membership, normalized certificates and scalar minimum', () => {
    const { ws, manifest } = branching(),
      grammar = admitted(manifest);
    const oracle = collectInferenceOracle(ws, manifest.rootFact),
      enumeration = enumerateEpisodeDerivations(grammar, 2);
    expect(oracle.status).toBe('complete');
    if (oracle.status !== 'complete' || enumeration.status !== 'complete') throw Error('Exhaustion required');
    expect(oracle.proofs).toHaveLength(8);
    const selected = oracle.proofs.filter((support) => {
      const result = recognizeEpisodeSupport(grammar, 2, support);
      if (result.status !== 'complete') throw Error('Membership incomplete');
      return result.member;
    });
    expect(selected).toHaveLength(2);
    expect(selected.map(episodeSupportKey).sort()).toEqual(enumeration.derivations.map((entry) => episodeSupportKey(entry.support)).sort());
    expect(selected.map((support) => certificate(ws, fixtureAuthority, support)).sort()).toEqual(
      enumeration.derivations.map((entry) => certificate(ws, fixtureAuthority, entry.support)).sort(),
    );
    const result = solveEpisodeReference(grammar, 2);
    expect(result.status).toBe('exact');
    if (result.status === 'exact')
      expect(result.scalar).toBe(
        Math.min(...selected.map((support) => priceMaterializedPrimitiveProof(checked(ws, fixtureAuthority, support).proof))),
      );
  });

  it('rejects foreign nested private support identity, while accepting independent equal concrete wiring', () => {
    const { manifest } = branching(),
      grammar = admitted(manifest),
      result = solveEpisodeReference(grammar, 2);
    if (result.status !== 'exact') throw Error('Expected exact');
    const child = result.support.node.premises[3];
    const forged = {
      ...result.support,
      node: {
        ...result.support.node,
        premises: [...result.support.node.premises.slice(0, 3), { ...child, node: { ...child.node, namespace: {} } }],
      },
    };
    expect(recognizeEpisodeSupport(grammar, 2, forged)).toEqual({ status: 'complete', member: false });
    expect(recognizeEpisodeSupport(grammar, 2, { ...result.support, node: { ...result.support.node } })).toEqual({
      status: 'complete',
      member: true,
    });
  });

  it('rejects collisions involving unused private and prelude cooutputs before solving', () => {
    const { manifest, p1 } = branching();
    expect(
      admitEpisodeGrammar({
        ...manifest,
        positions: [
          { ...manifest.positions[0], region: [...manifest.positions[0].region, manifest.palette[5].node.edge.outputs[0]] },
          ...manifest.positions.slice(1),
        ],
      }),
    ).toMatchObject({ status: 'not-admitted', reason: expect.stringContaining('collision') });

    const root = manifest.positions[0],
      left = manifest.positions[1];
    expect(
      admitEpisodeGrammar({
        ...manifest,
        positions: [{ ...root, region: [...root.region, p1.node.edge.outputs[1]] }, ...manifest.positions.slice(1)],
      }),
    ).toMatchObject({ status: 'not-admitted', reason: expect.stringContaining('collision') });
    expect(
      admitEpisodeGrammar({ ...manifest, positions: [root, { ...left, region: left.region.slice(0, 1) }, manifest.positions[2]] }),
    ).toMatchObject({ status: 'not-admitted', reason: expect.stringContaining('cooutput') });
    expect(
      admitEpisodeGrammar({
        ...manifest,
        positions: [{ ...root, region: [...root.region, left.region[1]] }, ...manifest.positions.slice(1)],
      }),
    ).toMatchObject({ status: 'not-admitted', reason: expect.stringContaining('collision') });
  });

  it('rejects malformed wiring, raw bundles, unused children and invalid root output slots', () => {
    const { manifest } = branching(),
      root = manifest.positions[0],
      production = root.productions[0];
    const replace = (value: EpisodeProduction) => ({
      ...manifest,
      positions: [{ ...root, productions: [value] }, ...manifest.positions.slice(1)],
    });
    expect(admitEpisodeGrammar({ ...manifest, allowedRootSlots: [1] }).status).toBe('not-admitted');
    expect(admitEpisodeGrammar(replace({ ...production, edge: { ...production.edge } })).status).toBe('not-admitted');
    expect(admitEpisodeGrammar(replace({ ...production, children: [...production.children, production.children[0]] })).status).toBe(
      'not-admitted',
    );
    expect(
      admitEpisodeGrammar(
        replace({ ...production, children: production.children.map((child, i) => (i ? { ...child, bundle: [X] } : child)) }),
      ).status,
    ).toBe('not-admitted');
    expect(admitEpisodeGrammar(replace({ ...production, bundle: [...production.bundle, X] })).status).toBe('not-admitted');
    expect(
      admitEpisodeGrammar(
        replace({ ...production, children: [{ ...production.children[0], bundle: Array<Claim>(129).fill(X) }, production.children[1]] }),
      ).status,
    ).toBe('not-admitted');
    expect(
      admitEpisodeGrammar({
        ...manifest,
        positions: [{ ...root, region: Array(manifest.workspace.facts.length + 1).fill(root.region[0]) }, ...manifest.positions.slice(1)],
      }).status,
    ).toBe('not-admitted');

    const reversedX: Claim = { kind: 'length-sq', segment: ['C', 'A'], value: q('1') };
    expect(factKey(reversedX)).toBe(factKey(X));
    expect(
      admitEpisodeGrammar(
        replace({
          ...production,
          children: production.children.map((child, i) => (i === 0 ? { ...child, bundle: [reversedX, child.bundle[1]] } : child)),
        }),
      ).status,
    ).toBe('not-admitted');
    const left = manifest.positions[1];
    expect(
      admitEpisodeGrammar({
        ...manifest,
        positions: [
          root,
          { ...left, productions: [{ ...left.productions[0], bundle: [reversedX, left.productions[0].bundle[1]] }] },
          manifest.positions[2],
        ],
      }).status,
    ).toBe('not-admitted');

    const orphan = { id: 'unused', parent: 'root', region: [], productions: [] };
    expect(
      admitEpisodeGrammar({
        ...manifest,
        positions: [
          { ...root, productions: [{ ...production, children: [production.children[0], { position: 'unused', bundle: [] }] }] },
          ...manifest.positions.slice(1),
          orphan,
        ],
      }).status,
    ).toBe('not-admitted');
  });

  it('keeps a compact key for repeated shared-child chains', () => {
    // Encoding-only input: this manufactured chain does not satisfy the source rule arity.
    let support = branching().manifest.sources[0];
    const initial = episodeSupportKey(support).length;
    for (let depth = 0; depth < 24; depth++) support = { node: { ...support.node, premises: [support, support] }, output: 0 };
    expect(episodeSupportKey(support).length).toBeLessThan(initial + 24 * 160);
  });

  it('rejects original-workspace auxiliary points before running a recurrence', () => {
    expect(admitEpisodeGrammar(branching(true).manifest)).toMatchObject({
      status: 'not-admitted',
      reason: expect.stringContaining('fixed given points'),
    });
  });

  it('freezes caller tables and support wrappers while preserving original workspace edges', () => {
    const { manifest } = branching();
    const palette = manifest.palette.map((ref) => ({ ...ref, node: { ...ref.node, premises: [...ref.node.premises] } }));
    const positions = manifest.positions.map((position) => ({ ...position, productions: [...position.productions] }));
    const grammar = admitted({ ...manifest, palette, positions });
    palette[0].node.premises.length = 0;
    positions[1].productions.length = 0;
    expect(solveEpisodeReference(grammar, 2)).toMatchObject({ status: 'exact', scalar: 7 });
  });

  it('reports bounded joins/cells/enumeration/work/bytes as inconclusive, never an optimum', () => {
    const { manifest } = branching();
    for (const limit of ['joins', 'cells'] as const) {
      const grammar = admitted({ ...manifest, limits: { [limit]: 0 } });
      expect(solveEpisodeReference(grammar, 2)).toMatchObject({ status: 'inconclusive', limit });
    }
    expect(solveEpisodeReference(admitted({ ...manifest, limits: { joins: 1 } }), 2)).toMatchObject({
      status: 'inconclusive',
      limit: 'joins',
      stats: { joins: 1, cells: 1 },
    });
    expect(enumerateEpisodeDerivations(admitted({ ...manifest, limits: { derivations: 0 } }), 2)).toMatchObject({
      status: 'inconclusive',
      limit: 'derivations',
    });
    for (const limit of ['work', 'bytes'] as const)
      expect(admitEpisodeGrammar({ ...manifest, limits: { [limit]: 0 } })).toMatchObject({ status: 'inconclusive', limit });
  });
});
