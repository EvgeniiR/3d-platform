import { expect, it } from 'vitest';
import { appLocale, setAppLocale } from '../../i18n/locale';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { type CompetitionPlan } from './competition';
import {
  admitEpisodeGrammar,
  enumerateEpisodeDerivations,
  episodeSupportKey,
  priceMaterializedPrimitiveProof,
  PRIMITIVE_EVENT_PRICE,
  recognizeEpisodeSupport,
  solveEpisodeReference,
  type EpisodeManifest,
  type EpisodePremise,
} from './episodeGrammar.testSupport';
import { admitExplanationProfile, EXPLANATION_PROFILE_RULES, renderExplanationProfile } from './explanationProfile';
import { auditExplanationProfile } from './explanationProfileAudit';
import { EXPLANATION_PROFILE_SPEC } from './explanationProfileObligations';
import { explanationProfileFixture } from './explanationProfile.testSupport';
import { compareFiniteSupportPolicies, priceRawSupportOccurrences } from './finiteSupportComparison.testSupport';
import { factKey, immutable } from './identity';
import type { InferenceSupportRef } from './inferenceExtraction';
import { createInferenceWorkspace } from './inferenceWorkspace';
import { finalizePresentation, presentationGaps } from './presentationFinalize';
import { teachingObjective } from './teachingObjective';
import { SECTION_TEACHING_WEIGHTS } from './teachingQuality';
import type { Application, ReplayedProof } from './types';

/** One original native tetrahedron domain, not a mined grammar or a normal-family formatter. */
function nativeTetrahedron() {
  const fixture = explanationProfileFixture();
  const { snapshot, context } = fixture.request;
  const workspace = createInferenceWorkspace(snapshot, context, EXPLANATION_PROFILE_RULES, FIGURE_AUTHORITY);
  const supports = new Map<string, InferenceSupportRef>();
  for (const app of fixture.apps) {
    const premises = app.premises.map((ref) => ({ node: supports.get(ref.app)!.node, output: ref.output }));
    const result = workspace.intern(
      app.binding,
      premises.map((ref) => ref.node.edge.outputs[ref.output]),
    );
    if (!result) throw Error('Original native fixture edge rejected');
    supports.set(
      app.id,
      immutable({ node: { namespace: workspace.namespace, edge: result.edge, inference: result.edge.id, premises }, output: 0 }),
    );
  }
  const select = (predicate: (app: Application) => boolean) => {
    const app = fixture.apps.find(predicate);
    if (!app) throw Error('Missing original native palette producer');
    return supports.get(app.id)!;
  };
  const p1 = select(
    ({ binding: b }) => b.kind === 'incidence.definition' && b.point === 'A' && b.carrier.kind === 'plane' && b.carrier.plane === 'base',
  );
  const p2 = select(({ binding: b }) => b.kind === 'incidence.line-in-plane' && b.line[0] === 'A' && b.line[1] === 'B');
  const p3 = select(({ binding: b }) => b.kind === 'incidence.line-in-plane' && b.line[0] === 'A' && b.line[1] === 'C');
  const p4 = select(({ binding: b }) => b.kind === 'metric.pythagoras-converse' && b.a === 'D' && b.b === 'B');
  const p5 = select(({ binding: b }) => b.kind === 'metric.pythagoras-converse' && b.a === 'D' && b.b === 'C');
  const p6 = select(({ binding: b }) => b.kind === 'perpendicular.two-directions');
  const sources = fixture.apps.filter((app) => app.rule === 'source.admit').map((app) => supports.get(app.id)!);
  const root = supports.get(fixture.root.id)!;
  const rootEdge = workspace.edges[root.node.inference];
  const manifest: EpisodeManifest = {
    workspace,
    authority: FIGURE_AUTHORITY,
    authorityLabel: 'original-figure',
    rootFact: rootEdge.outputs[fixture.request.candidate.root.output],
    allowedRootSlots: [fixture.request.candidate.root.output],
    sources,
    palette: [p1, p2, p3, p4, p5, p6],
    positions: [
      {
        id: 'distance',
        region: [...rootEdge.outputs],
        productions: [
          {
            id: 'native-distance',
            edge: rootEdge,
            bundle: rootEdge.conclusions,
            children: [],
            premises: root.node.premises.map<EpisodePremise>((ref) => {
              if (ref.node === p1.node) return { kind: 'resource', index: 0, output: ref.output };
              if (ref.node === p6.node) return { kind: 'resource', index: 5, output: ref.output };
              const index = sources.findIndex((source) => source.node === ref.node);
              if (index < 0) throw Error('Unexpected native private boundary');
              return { kind: 'source', index, output: ref.output };
            }),
          },
        ],
      },
    ],
  };
  const admission = admitEpisodeGrammar(manifest);
  if (admission.status !== 'admitted') throw Error(JSON.stringify(admission));
  const rootClaim = fixture.root.outputs[fixture.request.candidate.root.output];
  const plan: CompetitionPlan = {
    id: 'native-tetrahedron-episode-comparison',
    snapshot,
    rules: EXPLANATION_PROFILE_RULES,
    goal: (claim) => factKey(claim) === factKey(rootClaim),
    goalPolicy: { id: 'native-metric-goal', accept: () => true },
    renderPolicy: { id: 'native-whole', split: (block) => [block.applications.map((app) => app.id)] },
  };
  let factories = 0;
  const current = {
    workspace,
    plan,
    authority: FIGURE_AUTHORITY,
    fact: manifest.rootFact,
    objective: () => {
      factories++;
      return teachingObjective({
        context: workspace.context,
        registry: workspace.registry,
        plans: [plan],
        weights: SECTION_TEACHING_WEIGHTS,
      });
    },
    finalize(actual: Pick<CompetitionPlan, 'snapshot'>, proof: ReplayedProof) {
      // Every final artifact comes from this callback's actual certificate, never the fixture's saved request.
      const request = {
        snapshot: actual.snapshot,
        context: workspace.context,
        goal: fixture.request.goal,
        candidate: { root: proof.root, applications: proof.applications.map((app) => app.id) },
        store: Object.fromEntries(proof.applications.map((app) => [app.id, app])),
      };
      const admitted = admitExplanationProfile(request);
      if (!admitted.ok) throw Error(admitted.reason);
      const rendered = renderExplanationProfile(admitted);
      const artifactAudit = auditExplanationProfile(request, structuredClone(rendered));
      if (!artifactAudit.ok) throw Error(artifactAudit.reason);
      return finalizePresentation({ rendered, solution: { steps: [...rendered.steps] }, artifactAudit }, proof, actual.snapshot);
    },
    gaps: presentationGaps,
  };
  const weight = (edge: InferenceSupportRef['node']['edge']) =>
    PRIMITIVE_EVENT_PRICE[workspace.edges[edge.id].rule as keyof typeof PRIMITIVE_EVENT_PRICE];
  return { workspace, manifest, admission, p1, current, weight, factories: () => factories };
}

it('compares admitted unique E, raw occurrence T and separate actual C pools on one original native tetrahedron', () => {
  const locale = appLocale();
  setAppLocale('en');
  try {
    const native = nativeTetrahedron();
    expect(native.workspace.edges).toHaveLength(16);
    expect(native.manifest.sources).toHaveLength(5);
    for (const k of [0, 2, 4] as const) expect(solveEpisodeReference(native.admission, k).status).toBe('empty');
    const exact = solveEpisodeReference(native.admission, 6),
      enumeration = enumerateEpisodeDerivations(native.admission, 6);
    if (exact.status !== 'exact' || enumeration.status !== 'complete') throw Error('Expected admitted exact native grammar');
    expect(exact.scalar).toBe(15);
    expect(exact.mask).toBe(33); // P1 and P6; the full P6 certificate already contains P1.
    expect(enumeration.derivations).toHaveLength(1);
    const comparison = compareFiniteSupportPolicies({
      current: native.current,
      domain: { id: 'native-tetrahedron-episode-k6', classify: (support) => recognizeEpisodeSupport(native.admission, 6, support) },
      weight: native.weight,
    });
    const { full, restricted, tree } = comparison;
    if (full.status !== 'complete' || restricted.status !== 'complete' || tree.status !== 'complete')
      throw Error('Exhaustive E/T/C comparison required');
    expect(native.factories()).toBe(2);
    expect(full.enumeration.proofs).toHaveLength(1);
    expect(restricted.domain).toMatchObject({ admitted: 1, excluded: 0 });
    expect(full.rejected).toEqual([]);
    expect(restricted.rejected).toEqual([]);
    expect(tree.rows).toHaveLength(1);
    expect(tree.minimum).toBe(17);
    expect(tree.rows[0].price).toMatchObject({ status: 'exact', occurrences: 20 });
    const outside = [0, 2, 4].map((k) => recognizeEpisodeSupport(native.admission, k as 0 | 2 | 4, tree.rows[0].support));
    expect(outside).toEqual(Array(3).fill({ status: 'complete', member: false }));
    expect(episodeSupportKey(tree.rows[0].support)).toBe(episodeSupportKey(enumeration.derivations[0].support));
    expect(episodeSupportKey(exact.support)).toBe(episodeSupportKey(tree.rows[0].support));
    const fullWinner = full.winner,
      restrictedWinner = restricted.winner;
    if (!fullWinner || !restrictedWinner) throw Error('Expected independently finalized native C winners');
    expect(full.controlFallback).toBe(false);
    expect(fullWinner.rating).toMatchObject({ measured: true, cost: 30 });
    expect(fullWinner.score).toBe(30);
    expect(restrictedWinner.proof.applications).toHaveLength(16);
    const unique = priceMaterializedPrimitiveProof(restrictedWinner.proof);
    expect(unique).toBe(exact.scalar);
    const footIncidence = priceRawSupportOccurrences(tree.rows[0].support, (edge) => (edge === native.p1.node.edge ? 1 : 0));
    expect(footIncidence).toMatchObject({ status: 'exact', scalar: 3 });
    if (footIncidence.status !== 'exact') throw Error('Expected exact incidence occurrence count');
    expect(tree.minimum! - unique).toBe(footIncidence.scalar - 1);
    expect(restrictedWinner.proof.root).toEqual(fullWinner.proof.root);
    expect(restrictedWinner.score).toBe(fullWinner.score);
    expect(restrictedWinner.signature).toBe(fullWinner.signature);
    expect(restricted.controlFallback).toBe(full.controlFallback);
    expect(fullWinner.gaps).toEqual([]);
    expect(restrictedWinner.gaps).toEqual([]);
    expect(restrictedWinner.finalized.derivation.coverage.checked).toBeGreaterThan(0);
    expect(restrictedWinner.finalized.artifactAudit).toMatchObject({ ok: true, publication: 'checked-artifact-only' });
    expect(restrictedWinner.finalized.rendered.answerTex).toBe('12');
    expect(EXPLANATION_PROFILE_SPEC.totality).toBe('not-claimed');
  } finally {
    setAppLocale(locale);
  }
});
