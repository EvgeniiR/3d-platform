import { describe, expect, it } from 'vitest';
import {
  admitEpisodeGrammar,
  enumerateEpisodeDerivations,
  episodeSupportKey,
  priceMaterializedPrimitiveProof,
  PRIMITIVE_EVENT_PRICE,
  recognizeEpisodeSupport,
  solveEpisodeReference,
} from './episodeGrammar.testSupport';
import {
  nativeBoxAlternatives,
  nativeTetrahedronAlternatives,
  type NativeEpisodeAlternatives,
} from './episodeNativeAlternatives.testSupport';
import { admitExplanationProfile } from './explanationProfile';
import { EXPLANATION_PROFILE_SPEC } from './explanationProfileObligations';
import { compareFiniteSupportPolicies, priceRawSupportOccurrences } from './finiteSupportComparison.testSupport';
import { factKey, stableKey } from './identity';
import type { InferenceSupportRef } from './inferenceExtraction';
import { collectInferenceOracle } from './inferenceOracle.testSupport';
import { replay } from './replay';

function checked(native: NativeEpisodeAlternatives, support: InferenceSupportRef) {
  const { workspace, manifest } = native;
  const concrete = workspace.materialize(support);
  const result = replay(
    workspace.snapshot,
    concrete.candidate,
    concrete.store,
    workspace.registry,
    { applications: 32, depth: 32, auxiliaries: 0, replayOperations: 32768 },
    manifest.authority,
    { context: workspace.context },
  );
  if (!result.ok) throw Error(result.error);
  const proof = result.proof;
  // Invoke original theorem checkers on this certificate's actual raw ordered hypotheses, without search-session caches.
  for (const app of proof.applications) {
    const rule = workspace.registry.find((rule) => rule.id === app.rule)!;
    const inputs = app.premises.map((ref) => concrete.store[ref.app].outputs[ref.output]);
    const fresh = rule.check(workspace.snapshot, app.binding, inputs);
    expect(fresh).not.toBeNull();
    expect(fresh!.outputs).toEqual(app.outputs);
    expect(fresh!.introduces).toEqual([]);
  }
  const admitted = admitExplanationProfile({ ...native.request, candidate: concrete.candidate, store: concrete.store });
  expect(admitted.ok).toBe(true);
  if (!admitted.ok) throw Error(admitted.reason);
  expect(factKey(concrete.store[proof.root.app].outputs[proof.root.output])).toBe(factKey(native.rootClaim));
  return { ...concrete, proof };
}
const price = (native: NativeEpisodeAlternatives, support: InferenceSupportRef) =>
  priceRawSupportOccurrences(
    support,
    (edge) => PRIMITIVE_EVENT_PRICE[native.workspace.edges[edge.id].rule as keyof typeof PRIMITIVE_EVENT_PRICE],
  );
const concreteKey = (value: ReturnType<typeof checked>) => stableKey({ candidate: value.candidate, store: value.store });
function resources(native: NativeEpisodeAlternatives, mask: number) {
  const ids = new Set<string>();
  for (let i = 0; i < 6; i++)
    if (mask & (1 << i)) for (const id of native.workspace.materialize(native.manifest.palette[i]).candidate.applications) ids.add(id);
  return [...ids].sort();
}

describe('fixed original native episode alternatives', () => {
  it('freezes17 tetrahedron templates before admission and reuses the exact distance edge with swapped criterion roles', () => {
    const native = nativeTetrahedronAlternatives();
    const { canonical, alternative, workspace, manifest } = native;
    expect(workspace.edges).toHaveLength(17);
    expect(manifest.workspace).toBe(workspace);
    expect(manifest.sources).toHaveLength(5);
    expect(manifest.palette).toHaveLength(6);
    expect(native.admission.fragmentApplications).toBe(1);
    expect(Object.isFrozen(workspace.edges)).toBe(true);
    expect(Object.isFrozen(manifest.positions[0].productions)).toBe(true);
    expect(manifest.positions[0].productions).toHaveLength(1);
    expect(alternative.node.edge).toBe(canonical.node.edge);
    expect(alternative.node.premises[0]).toBe(canonical.node.premises[0]);
    expect(alternative.node.premises[2]).toBe(canonical.node.premises[2]);
    const original = canonical.node.premises[1],
      swapped = alternative.node.premises[1];
    expect(swapped.node.edge).not.toBe(original.node.edge);
    const binding = workspace.edges[original.node.inference].binding;
    if (binding.kind !== 'perpendicular.two-directions') throw Error('Expected original criterion');
    expect(workspace.edges[swapped.node.inference].binding).toEqual({ ...binding, first: binding.second, second: binding.first });
    expect(swapped.node.premises).toEqual([1, 0, 3, 2, 5, 4].map((i) => original.node.premises[i]));
    for (const [slot, i] of [1, 0, 3, 2, 5, 4].entries()) {
      expect(swapped.node.premises[slot].node).toBe(original.node.premises[i].node);
      expect(swapped.node.premises[slot].output).toBe(original.node.premises[i].output);
    }
    expect(workspace.edges[swapped.node.inference].conclusions).toEqual(workspace.edges[original.node.inference].conclusions);
  });

  it('completely enumerates two full tetrahedron supports but only the canonical grammar member', () => {
    const native = nativeTetrahedronAlternatives(),
      { workspace, manifest, admission } = native;
    const edges = workspace.edges,
      facts = workspace.facts;
    const full = collectInferenceOracle(workspace, manifest.rootFact);
    expect(full.status).toBe('complete');
    if (full.status !== 'complete') throw Error(`Unexpected native enumeration limit: ${full.limit}`);
    expect(full.proofs).toHaveLength(2);
    expect(new Set(full.proofs.map(episodeSupportKey))).toEqual(new Set([native.canonical, native.alternative].map(episodeSupportKey)));
    expect(full.limits).toMatchObject({ templates: 24, arity: 64, depth: 24, emissions: 4096 });
    for (const k of [0, 2, 4] as const) {
      expect(solveEpisodeReference(admission, k).status).toBe('empty');
      expect(full.proofs.map((support) => recognizeEpisodeSupport(admission, k, support))).toEqual(
        Array(2).fill({ status: 'complete', member: false }),
      );
    }
    const grammar = enumerateEpisodeDerivations(admission, 6),
      exact = solveEpisodeReference(admission, 6);
    if (grammar.status !== 'complete' || exact.status !== 'exact') throw Error('Expected complete admitted grammar');
    expect(grammar.derivations).toHaveLength(1);
    expect(grammar.derivations[0]).toMatchObject({ mask: 33, privateCost: 1 });
    expect(exact.scalar).toBe(15);
    expect(episodeSupportKey(exact.support)).toBe(episodeSupportKey(native.canonical));
    expect(recognizeEpisodeSupport(admission, 6, native.canonical)).toEqual({ status: 'complete', member: true });
    expect(recognizeEpisodeSupport(admission, 6, native.alternative)).toEqual({ status: 'complete', member: false });
    const candidates = full.proofs.map((support) => checked(native, support));
    expect(new Set(candidates.map(concreteKey)).size).toBe(2);
    expect(new Set(candidates.map(({ proof }) => proof.root.app)).size).toBe(2);
    // One shared distance template has two different concrete producer references and therefore two applications.
    expect(new Set(candidates.flatMap(({ proof }) => proof.applications.map((app) => app.id))).size).toBe(18);
    for (let i = 0; i < candidates.length; i++) {
      expect(candidates[i].proof.applications).toHaveLength(16);
      expect(priceMaterializedPrimitiveProof(candidates[i].proof)).toBe(15);
      expect(price(native, full.proofs[i])).toMatchObject({ status: 'exact', scalar: 17, occurrences: 20 });
    }
    expect(workspace.edges).toBe(edges);
    expect(workspace.facts).toBe(facts);
  });

  it('keeps prescribed palette regions exclusive even though a different checked criterion exists', () => {
    const native = nativeTetrahedronAlternatives(),
      root = native.manifest.positions[0];
    const criterionFact = native.alternative.node.premises[1].node.edge.outputs[0];
    expect(admitEpisodeGrammar({ ...native.manifest, positions: [{ ...root, region: [...root.region, criterionFact] }] })).toMatchObject({
      status: 'not-admitted',
      reason: expect.stringContaining('collision'),
    });
  });

  it('admits both original box orderings while preserving complete cooutputs and literal premise slots', () => {
    const native = nativeBoxAlternatives(),
      { workspace, canonical, alternative, manifest } = native;
    const edges = workspace.edges,
      facts = workspace.facts;
    expect(workspace.edges).toHaveLength(10);
    expect(manifest.sources).toHaveLength(2);
    expect(manifest.palette[0].node.edge.outputs).toHaveLength(70);
    expect(manifest.positions[0].productions).toHaveLength(2);
    expect(alternative.node.edge).not.toBe(canonical.node.edge);
    expect(alternative.node.premises[0]).toBe(canonical.node.premises[0]);
    expect(alternative.node.premises[1]).toBe(canonical.node.premises[2]);
    expect(alternative.node.premises[2]).toBe(canonical.node.premises[1]);
    const binding = workspace.edges[canonical.node.inference].binding;
    if (binding.kind !== 'metric.pythagoras') throw Error('Expected original Pythagoras');
    expect(workspace.edges[alternative.node.inference].binding).toEqual({ ...binding, a: binding.b, b: binding.a });
    // The original checker canonicalizes the resulting segment; distinct wiring does not invent a representation change.
    expect(workspace.edges[alternative.node.inference].conclusions).toEqual(workspace.edges[canonical.node.inference].conclusions);
    expect(solveEpisodeReference(native.admission, 0).status).toBe('empty');
    for (const k of [2, 4, 6] as const) {
      const enumeration = enumerateEpisodeDerivations(native.admission, k),
        exact = solveEpisodeReference(native.admission, k);
      if (enumeration.status !== 'complete' || exact.status !== 'exact') throw Error('Expected complete box grammar');
      expect(enumeration.derivations).toHaveLength(2);
      expect(exact.scalar).toBe(3);
      const candidates = enumeration.derivations.map(({ support }) => checked(native, support));
      expect(new Set(candidates.map(concreteKey)).size).toBe(2);
      expect(new Set(candidates.map(({ proof }) => proof.root.app)).size).toBe(2);
      for (let i = 0; i < enumeration.derivations.length; i++) {
        const row = enumeration.derivations[i];
        expect(row).toMatchObject({ mask: 1, privateCost: 2 });
        expect(candidates[i].proof.applications).toHaveLength(4);
        expect(priceMaterializedPrimitiveProof(candidates[i].proof)).toBe(3);
        expect(recognizeEpisodeSupport(native.admission, k, row.support)).toEqual({ status: 'complete', member: true });
        expect(resources(native, row.mask)).toEqual(resources(native, 1));
      }
      expect(new Set(enumeration.derivations.map(({ support }) => episodeSupportKey(support)))).toEqual(
        new Set([canonical, alternative].map(episodeSupportKey)),
      );
    }
    expect(workspace.edges).toBe(edges);
    expect(workspace.facts).toBe(facts);
  });

  it('keeps box S0, raw T and both C lanes inconclusive at the unchanged arity bound', () => {
    const native = nativeBoxAlternatives();
    expect(collectInferenceOracle(native.workspace, native.manifest.rootFact)).toMatchObject({
      status: 'inconclusive',
      limit: 'arity',
      limits: { arity: 64 },
    });
    for (const support of [native.canonical, native.alternative])
      expect(price(native, support)).toMatchObject({ status: 'inconclusive', limit: 'arity' });
    const comparison = compareFiniteSupportPolicies({
      current: {
        workspace: native.workspace,
        authority: native.manifest.authority,
        fact: native.manifest.rootFact,
        plan: {
          id: 'box-arity',
          snapshot: native.workspace.snapshot,
          goal: (claim) => factKey(claim) === factKey(native.rootClaim),
          goalPolicy: { id: 'original-goal', accept: () => true },
        },
        objective: () => {
          throw Error('Enumeration must stop before objective creation');
        },
        finalize: () => {
          throw Error('Enumeration must stop before publication');
        },
        gaps: () => [],
      },
      domain: { id: 'box-k6', classify: (support) => recognizeEpisodeSupport(native.admission, 6, support) },
      weight: (edge) => PRIMITIVE_EVENT_PRICE[native.workspace.edges[edge.id].rule as keyof typeof PRIMITIVE_EVENT_PRICE],
    });
    for (const lane of [comparison.full, comparison.restricted])
      expect(lane).toMatchObject({ status: 'inconclusive', reason: 'enumeration', enumeration: { limit: 'arity' } });
    expect(comparison.tree.status).toBe('inconclusive');
    expect('minimum' in comparison.tree).toBe(false);
  });

  it('records wiring-only controls rather than a native sharing or teacher-quality improvement', () => {
    for (const native of [nativeTetrahedronAlternatives(), nativeBoxAlternatives()]) {
      const enumeration = enumerateEpisodeDerivations(native.admission, 6);
      if (enumeration.status !== 'complete') throw Error('Expected exhausted declared grammar');
      const rows = enumeration.derivations.map((row) => ({
        mask: row.mask,
        privateCost: row.privateCost,
        prelude: resources(native, row.mask),
        unique: priceMaterializedPrimitiveProof(checked(native, row.support).proof),
      }));
      for (let i = 0; i < rows.length; i++) {
        const selected = new Set(rows[i].prelude);
        const sourceIDs = new Set(native.manifest.sources.map((source) => native.workspace.materialize(source).candidate.root.app));
        const certificate = checked(native, enumeration.derivations[i].support);
        const privateIDs = certificate.proof.applications.filter((app) => !selected.has(app.id) && !sourceIDs.has(app.id));
        expect(privateIDs).toHaveLength(1);
        let closure = 0;
        native.manifest.palette.forEach((resource, index) => {
          if (selected.has(native.workspace.materialize(resource).candidate.root.app)) closure |= 1 << index;
        });
        expect(closure).toBe(native.kind === 'tetrahedron' ? 63 : 1);
      }
      if (native.kind === 'box') {
        expect(resources(native, 1)).toHaveLength(1);
        expect(resources(native, 63)).toHaveLength(6);
      }
      expect(new Set(rows.map(stableKey)).size).toBe(1);
      expect(new Set(rows.map((row) => row.unique)).size).toBe(1);
    }
    expect(EXPLANATION_PROFILE_SPEC.totality).toBe('not-claimed');
  });
});
