import { writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { appLocale, setAppLocale, type AppLocale } from '../../i18n/locale';
import type { CompetitionPlan } from './competition';
import { nativeTetrahedronAlternatives, type NativeEpisodeAlternatives } from './episodeNativeAlternatives.testSupport';
import {
  episodeSupportKey,
  priceMaterializedPrimitiveProof,
  PRIMITIVE_EVENT_PRICE,
  recognizeEpisodeSupport,
} from './episodeGrammar.testSupport';
import { admitExplanationProfile, renderExplanationProfile } from './explanationProfile';
import { auditExplanationProfile } from './explanationProfileAudit';
import { EXPLANATION_PROFILE_SPEC } from './explanationProfileObligations';
import { compareFiniteSupportPolicies, priceRawSupportOccurrences } from './finiteSupportComparison.testSupport';
import { factKey, stableKey } from './identity';
import { FiniteOracleInterruption } from './inferencePolicyOracle.testSupport';
import { DISPLAYED_DERIVATION_CONTRACT, finalizePresentation, presentationGaps } from './presentationFinalize';
import { searchLimits } from './replay';
import { teachingObjective } from './teachingObjective';
import { SECTION_TEACHING_WEIGHTS } from './teachingQuality';
import type {
  CompleteProofObjective,
  EvidenceRef,
  ObjectiveMeasurement,
  ObjectiveRating,
  ObjectiveRejection,
  ReplayedProof,
} from './types';

const certificateKey = (root: EvidenceRef) => stableKey(root);
const sortedDifference = (full: readonly string[], restricted: readonly string[]) =>
  [...new Set(full)].filter((key) => !restricted.includes(key)).sort();
interface RatingRow {
  readonly root: EvidenceRef;
  readonly certificate: string;
  readonly applications: readonly string[];
  readonly rating: ObjectiveRating | ObjectiveRejection;
  readonly measurement?: ObjectiveMeasurement;
}
interface Ledger {
  readonly objective: CompleteProofObjective;
  readonly classifiedBeforeConstruction: number;
  readonly ratings: RatingRow[];
}
interface PublicationTrace {
  readonly lane: number;
  readonly proofRoot: EvidenceRef;
  readonly candidateRoot: EvidenceRef;
  readonly candidateApplications: readonly string[];
  readonly storeApplications: readonly string[];
  readonly snapshot: string;
  r6Root?: EvidenceRef;
  rootStageOwner?: readonly string[];
  p03Gaps?: readonly string[];
  failure?: { readonly stage: string; readonly reason: string };
}

function compareNative(native: NativeEpisodeAlternatives, locale: AppLocale) {
  const { workspace, manifest, admission } = native;
  const plan: CompetitionPlan = {
    id: 'native-tetrahedron-episode-comparison',
    snapshot: workspace.snapshot,
    rules: workspace.registry,
    goal: (claim) => factKey(claim) === factKey(native.rootClaim),
    goalPolicy: { id: 'native-metric-goal', accept: () => true },
    renderPolicy: { id: 'native-whole', split: (block) => [block.applications.map((app) => app.id)] },
  };
  const membership: { support: string; result: ReturnType<typeof recognizeEpisodeSupport> }[] = [];
  const ledgers: Ledger[] = [];
  const publications: PublicationTrace[] = [];
  const comparison = compareFiniteSupportPolicies({
    current: {
      workspace,
      plan,
      authority: manifest.authority,
      fact: manifest.rootFact,
      objective() {
        const objective = teachingObjective({
          context: workspace.context,
          registry: workspace.registry,
          plans: [plan],
          weights: SECTION_TEACHING_WEIGHTS,
        });
        const ledger: Ledger = { objective, classifiedBeforeConstruction: membership.length, ratings: [] };
        ledgers.push(ledger);
        return {
          ...objective,
          rank(actualPlan, proof, registry) {
            const rating = objective.rank(actualPlan, proof, registry);
            ledger.ratings.push({
              root: proof.root,
              certificate: certificateKey(proof.root),
              applications: proof.applications.map((app) => app.id),
              rating,
              measurement: objective.measurement?.(),
            });
            return rating;
          },
        };
      },
      finalize(actual: Pick<CompetitionPlan, 'snapshot'>, proof: ReplayedProof) {
        // Only original metadata comes from A; candidate/store always come from this actual callback proof.
        const request = {
          snapshot: actual.snapshot,
          context: workspace.context,
          goal: native.request.goal,
          candidate: { root: proof.root, applications: proof.applications.map((app) => app.id) },
          store: Object.fromEntries(proof.applications.map((app) => [app.id, app])),
        };
        const trace: PublicationTrace = {
          lane: ledgers.length - 1,
          proofRoot: proof.root,
          candidateRoot: request.candidate.root,
          candidateApplications: request.candidate.applications,
          storeApplications: Object.keys(request.store),
          snapshot: request.snapshot.id,
        };
        publications.push(trace);
        let stage = 'r6-admission';
        try {
          const admitted = admitExplanationProfile(request);
          if (!admitted.ok) {
            stage = `r6-${admitted.stage}`;
            if (admitted.status === 'inconclusive') throw new FiniteOracleInterruption(admitted.reason);
            throw Error(admitted.reason);
          }
          trace.r6Root = admitted.presentation.proof.root;
          stage = 'r6-render';
          const rendered = renderExplanationProfile(admitted);
          trace.rootStageOwner = Object.values(rendered.diagnostics).find((owners) => owners.includes(proof.root.app));
          stage = 'r6-artifact-audit';
          const artifactAudit = auditExplanationProfile(request, structuredClone(rendered));
          if (!artifactAudit.ok) {
            stage = `r6-audit-${artifactAudit.stage}`;
            if (artifactAudit.status === 'inconclusive') throw new FiniteOracleInterruption(artifactAudit.reason);
            throw Error(artifactAudit.reason);
          }
          stage = 'p03-finalization';
          const finalized = finalizePresentation(
            { rendered, solution: { steps: [...rendered.steps] }, artifactAudit, callback: trace },
            proof,
            actual.snapshot,
          );
          trace.p03Gaps = presentationGaps(finalized);
          return finalized;
        } catch (error) {
          trace.failure = { stage, reason: String(error) };
          throw error;
        }
      },
      gaps: presentationGaps,
    },
    domain: {
      id: 'native-tetrahedron-canonical-palette-k6',
      classify(support) {
        const result = recognizeEpisodeSupport(admission, 6, support);
        membership.push({ support: episodeSupportKey(support), result });
        return result;
      },
    },
    weight: (edge) => PRIMITIVE_EVENT_PRICE[workspace.edges[edge.id].rule as keyof typeof PRIMITIVE_EVENT_PRICE],
  });
  const ledgerRows = () =>
    ledgers.map(({ objective, classifiedBeforeConstruction, ratings }, index) => ({
      lane: index === 0 ? 'full' : 'restricted',
      objective: objective.id,
      incompletePolicy: objective.incomplete,
      classifiedBeforeConstruction,
      measurement: objective.measurement?.(),
      ratings,
    }));
  const { full, restricted, tree } = comparison;
  if (full.status !== 'complete' || restricted.status !== 'complete' || tree.status !== 'complete')
    return {
      comparison,
      ledgers,
      publications,
      summary: { locale, status: 'inconclusive' as const, full, restricted, tree, membership, ledgers: ledgerRows(), publications },
    };
  const supports = full.enumeration.proofs.map((support) => {
    const concrete = workspace.materialize(support);
    return {
      support: episodeSupportKey(support),
      root: concrete.candidate.root,
      certificate: certificateKey(concrete.candidate.root),
      member: recognizeEpisodeSupport(admission, 6, support),
      rawTree: priceRawSupportOccurrences(
        support,
        (edge) => PRIMITIVE_EVENT_PRICE[workspace.edges[edge.id].rule as keyof typeof PRIMITIVE_EVENT_PRICE],
      ),
    };
  });
  const summarize = (lane: typeof full) => ({
    status: lane.status,
    enumeration: { status: lane.enumeration.status, limits: lane.enumeration.limits, stats: lane.enumeration.stats },
    supports: lane === full ? supports.length : lane.domain?.admitted,
    concreteCertificates: new Set(
      supports.filter((row) => lane === full || (row.member.status === 'complete' && row.member.member)).map((row) => row.certificate),
    ).size,
    domain: lane.domain,
    evaluated: lane.evaluated,
    controlFallback: lane.controlFallback,
    rejected: lane.rejected.map(({ support, stage, reason }) => ({ support: episodeSupportKey(support), stage, reason })),
    publishable: lane.publishable.map((entry) => ({
      support: episodeSupportKey(entry.support),
      certificate: certificateKey(entry.proof.root),
      root: entry.proof.root,
      applications: entry.proof.applications.map((app) => app.id),
      uniqueE: priceMaterializedPrimitiveProof(entry.proof),
      rating: entry.rating,
      score: entry.score,
      signature: entry.signature,
      gaps: entry.gaps,
      callback: entry.finalized.callback,
      artifact: entry.finalized.rendered,
      artifactAudit: entry.finalized.artifactAudit,
      p03: entry.finalized.derivation,
    })),
    winner: lane.winner
      ? {
          certificate: certificateKey(lane.winner.proof.root),
          root: lane.winner.proof.root,
          score: lane.winner.score,
          signature: lane.winner.signature,
          completenessTier: Number(lane.winner.gaps.length > 0),
          regime: lane.controlFallback ? 'control-base' : ledgers[0].objective.id,
        }
      : undefined,
  });
  const f = summarize(full),
    r = summarize(restricted);
  const fullCertificates = supports.map((row) => row.certificate);
  const restrictedCertificates = supports
    .filter((row) => row.member.status === 'complete' && row.member.member)
    .map((row) => row.certificate);
  const fullPrintable = f.publishable.map((row) => row.certificate),
    restrictedPrintable = r.publishable.map((row) => row.certificate);
  const comparable = f.winner && r.winner && f.winner.regime === r.winner.regime && f.winner.completenessTier === r.winner.completenessTier;
  const losses = {
    excludedCertificates: sortedDifference(fullCertificates, restrictedCertificates),
    lostPublishableCertificates: sortedDifference(fullPrintable, restrictedPrintable),
    goalPublicationFailure: !!f.winner && !r.winner,
    selectedCertificateChanged: f.winner && r.winner ? f.winner.certificate !== r.winner.certificate : undefined,
    selectedSignatureChanged: f.winner && r.winner ? f.winner.signature !== r.winner.signature : undefined,
    score: comparable
      ? { status: 'comparable' as const, restrictedMinusFull: r.winner!.score - f.winner!.score }
      : { status: 'not-comparable' as const, reason: 'Missing winner, different control regime, or different completeness tier' },
    teachingBenefit: 'not-established-by-a-direction-order-control',
  };
  const canonical = certificateKey(workspace.materialize(native.canonical).candidate.root);
  const canonicalRating = ledgers[0].ratings.find((row) => row.certificate === canonical)?.rating;
  return {
    comparison,
    ledgers,
    publications,
    summary: {
      locale,
      status: 'complete' as const,
      snapshot: workspace.snapshot.id,
      context: workspace.context,
      registry: workspace.registry.map(({ id, revision, cost, family, chapter, print }) => ({
        id,
        revision,
        cost,
        family,
        chapter,
        print,
      })),
      plan: { id: plan.id, goalPolicy: plan.goalPolicy!.id, renderPolicy: plan.renderPolicy!.id, rootFact: manifest.rootFact },
      configuration: {
        evaluations: 'existing-default-64',
        replay: searchLimits(undefined, workspace.snapshot),
        rawTree: 'existing-defaults',
        episode: admission.stats,
        r6: EXPLANATION_PROFILE_SPEC,
      },
      supports,
      membership,
      full: f,
      restricted: r,
      tree: {
        status: tree.status,
        minimum: tree.minimum,
        rows: tree.rows.map((row) => ({ support: episodeSupportKey(row.support), price: row.price })),
      },
      ledgers: ledgerRows(),
      publications,
      losses,
      canonicalCalibration: { expectedC: 30, actualRating: canonicalRating },
    },
  };
}

it('separates native certificate exclusion, printable coverage, goal publication and actual teaching-policy loss in both locales', () => {
  const savedLocale = appLocale();
  const native = nativeTetrahedronAlternatives();
  const facts = native.workspace.facts,
    edges = native.workspace.edges;
  const rows: ReturnType<typeof compareNative>['summary'][] = [];
  try {
    expect(edges).toHaveLength(17);
    for (const locale of ['en', 'ru'] as const) {
      setAppLocale(locale);
      const run = compareNative(native, locale);
      rows.push(run.summary);
      const { full, restricted, tree } = run.comparison;
      if (full.status !== 'complete' || restricted.status !== 'complete' || tree.status !== 'complete' || run.summary.status !== 'complete')
        throw Error(`No exhaustive policy-loss claim: ${JSON.stringify(run.summary)}`);
      expect(full.enumeration.proofs).toHaveLength(2);
      expect(restricted.domain).toMatchObject({ admitted: 1, excluded: 1 });
      expect(full.rejected).toEqual([]);
      expect(restricted.rejected).toEqual([]);
      expect(full.publishable).toHaveLength(2);
      expect(restricted.publishable).toHaveLength(1);
      expect(run.ledgers).toHaveLength(2);
      expect(run.ledgers[0].objective).not.toBe(run.ledgers[1].objective);
      expect(run.ledgers.map((ledger) => ledger.classifiedBeforeConstruction)).toEqual([0, 2]);
      expect(run.ledgers.map((ledger) => ledger.objective.measurement?.().rated)).toEqual([2, 1]);
      expect(run.summary.full.concreteCertificates).toBe(2);
      expect(run.summary.restricted.concreteCertificates).toBe(1);
      expect(run.summary.losses.excludedCertificates).toHaveLength(1);
      expect(run.summary.losses.lostPublishableCertificates).toHaveLength(1);
      expect(run.summary.losses.goalPublicationFailure).toBe(false);
      const canonical = run.summary.canonicalCalibration.actualRating;
      expect(canonical).toMatchObject({ measured: true, cost: 30 }); // Original singleton calibration, never an alternate-cost assumption.
      for (const entry of [...full.publishable, ...restricted.publishable]) {
        const trace = entry.finalized.callback;
        expect(trace.failure).toBeUndefined();
        expect(trace.proofRoot).toEqual(entry.proof.root);
        expect(trace.candidateRoot).toEqual(entry.proof.root);
        expect(trace.r6Root).toEqual(entry.proof.root);
        expect([...trace.candidateApplications].sort()).toEqual(entry.proof.applications.map((app) => app.id).sort());
        expect([...trace.storeApplications].sort()).toEqual([...trace.candidateApplications].sort());
        expect(trace.rootStageOwner).toEqual([entry.proof.root.app]);
        expect(entry.finalized.rendered.locale).toBe(locale);
        expect(entry.finalized.artifactAudit).toMatchObject({ ok: true, publication: 'checked-artifact-only' });
        expect(entry.finalized.derivation.contract).toBe(DISPLAYED_DERIVATION_CONTRACT);
        expect(entry.finalized.derivation.coverage.checked).toBeGreaterThan(0);
        expect(entry.gaps).toEqual([]);
        expect(trace.p03Gaps).toEqual([]);
      }
      expect(native.workspace.facts).toBe(facts);
      expect(native.workspace.edges).toBe(edges);
      expect(EXPLANATION_PROFILE_SPEC.totality).toBe('not-claimed');
    }
    if (rows[0].status === 'complete' && rows[1].status === 'complete') {
      expect(rows[1].losses).toEqual(rows[0].losses);
      expect(rows[1].full.winner).toEqual(rows[0].full.winner);
      expect(rows[1].restricted.winner).toEqual(rows[0].restricted.winner);
    }
  } finally {
    setAppLocale(savedLocale);
    const output = process.env.SOLVER_EPISODE_POLICY_LOSS_EVIDENCE;
    if (output)
      writeFileSync(
        output,
        JSON.stringify(
          {
            sourceRevision: process.env.SOLVER_EPISODE_POLICY_LOSS_REVISION ?? 'unrecorded',
            fixture: 'nativeTetrahedronAlternatives',
            rows,
          },
          (_, value) => (typeof value === 'bigint' ? value.toString() : value),
          2,
        ),
      );
  }
});
