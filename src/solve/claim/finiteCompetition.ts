/** Explicit finite-domain execution evidence; ordinary competition remains the policy authority. */
import { immutable, stableKey } from './identity';
import type { CompetitionPlan, CompetitionRequest, CompetitionResult } from './competition';
import { EXACT_EXTRACTION_LIMITS, type ExactExtractionLimits, type ExactExtractionRoot } from './inferenceExtraction';
import type { InferenceWorkspace } from './inferenceWorkspace';
import type { SchoolContinuationPolicy, SchoolRenderPlan } from './schoolRenderPlanTypes';
import { createExactInferenceJob, type ExactInferenceCompletion } from './exactInferenceSearch';
import { objectiveRejection } from './ranking';
import { buildSchoolRenderPlan } from './render';
import { searchLimits } from './replay';
import { TEACHING_WEIGHTS, type TeachingWeights } from './teachingQuality';
import type { CompleteProofObjective, CompletedGoal, SearchLimits, SearchResult, SearchStats } from './types';

/** A callback uses this to distinguish interrupted work from a permanent mathematical/presentation refusal. */
export class FiniteCompetitionInterruption extends Error {}

export interface FiniteCompetitionPlan {
  readonly id: string;
  readonly workspace: InferenceWorkspace;
  readonly roots: readonly ExactExtractionRoot[];
  /** Maximum theorem ancestry is part of the declared proof language, not a resource cap. */
  readonly depth: number;
  readonly graph: 'declared-complete' | 'captured-prefix';
  readonly generation: 'complete' | 'prefix';
}
export interface FiniteCompetitionLimits {
  readonly plans: number;
  /** Counts every materialization/replay evaluation, including permanently rejected candidates. */
  readonly evaluations: number;
  readonly retained: number;
  /** Retained candidate/store UTF-16 canonical content; excludes JS overhead and callback internals. */
  readonly encodedBytes: number;
}
export const FINITE_COMPETITION_LIMITS: Readonly<FiniteCompetitionLimits> = Object.freeze({
  plans: 24,
  evaluations: 256,
  retained: 256,
  encodedBytes: 16 * 1024 * 1024,
});
export interface FiniteCompetitionManifest {
  readonly id: string;
  /** Exactly one original workspace/goal domain for every competition plan, including unopened plans. */
  readonly plans: readonly FiniteCompetitionPlan[];
  readonly limits?: Partial<FiniteCompetitionLimits>;
  readonly extractionLimits?: Partial<ExactExtractionLimits>;
  /** Scheduling only; changing the supply cannot change a completed candidate domain. */
  readonly supply?: number;
  /** Callback policy provenance is declared separately from the built-in current policy. */
  readonly callbacks?: { readonly id: string; readonly deterministic: true };
  readonly cancelled?: () => boolean;
}
export type FiniteCoverageStatus = 'complete' | 'incomplete' | 'unsupported';
export interface FiniteCompetitionCompletion {
  readonly manifest: 'finite-plan-current-policy-v1';
  readonly domain: string;
  readonly limits: Readonly<FiniteCompetitionLimits>;
  readonly extractionLimits: Readonly<ExactExtractionLimits>;
  readonly verdict: 'exact-optimum-in-domain' | 'exhausted-no-admissible-proof-in-domain' | 'bounded-best-found' | 'inconclusive';
  /** Caller declarations identify the finite language; they are not a proof of product/theorem generation completeness. */
  readonly grammar: FiniteCoverageStatus;
  readonly generation: FiniteCoverageStatus;
  readonly extraction: FiniteCoverageStatus;
  readonly checking: FiniteCoverageStatus;
  readonly policy: {
    readonly status: FiniteCoverageStatus;
    readonly authority: 'base' | 'enrolled-teaching' | 'declared-callback';
    readonly callback?: string;
    readonly objective?: string;
    readonly weights?: TeachingWeights;
  };
  readonly publication: FiniteCoverageStatus | 'not-requested';
  readonly plans: readonly {
    readonly id: string;
    readonly opened: boolean;
    readonly depth: number;
    readonly roots: readonly ExactExtractionRoot[];
    readonly snapshot: InferenceWorkspace['snapshot'];
    readonly context: InferenceWorkspace['context'];
    readonly registry: InferenceWorkspace['registry'];
    readonly inference: Readonly<Pick<InferenceWorkspace, 'namespace' | 'facts' | 'edges'>>;
    readonly completion?: ExactInferenceCompletion;
    readonly graph: FiniteCompetitionPlan['graph'];
    readonly generation: FiniteCompetitionPlan['generation'];
    readonly structural: string;
    readonly checked: string;
  }[];
  readonly evaluated: number;
  readonly retained: number;
  readonly encodedBytes: number;
  readonly stops: readonly string[];
}

export function finiteCompetitionLimits(input: Partial<FiniteCompetitionLimits> = {}): Readonly<FiniteCompetitionLimits> {
  const limits = { ...FINITE_COMPETITION_LIMITS, ...input };
  for (const key of Object.keys(FINITE_COMPETITION_LIMITS) as (keyof FiniteCompetitionLimits)[])
    if (!Number.isSafeInteger(limits[key]) || limits[key] < 0 || limits[key] > FINITE_COMPETITION_LIMITS[key])
      throw Error(`Invalid finite competition ${key} limit`);
  return Object.freeze(limits);
}

/** Only known resource/cancellation signals are unknown; ordinary formatter throws retain current refusal semantics. */
export function finiteInterruption(error: unknown): boolean {
  return error instanceof FiniteCompetitionInterruption;
}
export function finiteReplayInterruption(error: string): boolean {
  return /budget/i.test(error) || error === 'Circular point definition';
}

interface PlanSeal {
  readonly plan: CompetitionPlan;
  readonly source: string;
  readonly rules: string;
  readonly checks: readonly unknown[];
  readonly proposers: readonly unknown[];
  readonly goal: CompetitionPlan['goal'];
  readonly goalPolicy: CompetitionPlan['goalPolicy'];
  readonly accepts: CompetitionPlan['goalPolicy']['accept'];
  readonly goalPolicyId: string;
  readonly renderPolicyId?: string;
  readonly requiredChapters: string;
  readonly renderPolicy: CompetitionPlan['renderPolicy'];
  readonly split: unknown;
  readonly edges: InferenceWorkspace['edges'];
  readonly facts: InferenceWorkspace['facts'];
}
const ruleMetadata = (plan: CompetitionPlan) =>
  stableKey(plan.rules.map(({ id, revision, cost, chapter, family, print }) => ({ id, revision, cost, chapter, family, print })));

/** Captures actual callback/object/view authority before execution; no archive or context crosses a plan boundary. */
export function sealFinitePlans(
  request: CompetitionRequest<unknown, SchoolContinuationPolicy | undefined>,
  plans: readonly CompetitionPlan[],
  context: CompetitionRequest<unknown>['context'],
  manifest: FiniteCompetitionManifest,
): () => void {
  if (!manifest.id.trim() || manifest.plans.length !== plans.length || new Set(manifest.plans.map(({ id }) => id)).size !== plans.length)
    throw Error('Invalid finite plan manifest');
  const seals: PlanSeal[] = [];
  for (const plan of plans) {
    const entry = manifest.plans.find(({ id }) => id === plan.id);
    if (!entry || !entry.workspace.matches(plan.snapshot, context, request.registry, request.authority))
      throw Error('Finite workspace authority mismatch');
    if (!['declared-complete', 'captured-prefix'].includes(entry.graph) || !['complete', 'prefix'].includes(entry.generation))
      throw Error('Invalid finite coverage declaration');
    const ids = new Set(plan.rules.map(({ id }) => id));
    if (entry.workspace.edges.some(({ rule }) => !ids.has(rule))) throw Error('Finite graph exceeds focused plan rules');
    seals.push({
      plan,
      source: stableKey(plan.snapshot),
      rules: ruleMetadata(plan),
      checks: plan.rules.map(({ check }) => check),
      proposers: plan.rules.map(({ propose }) => propose),
      goal: plan.goal,
      goalPolicy: plan.goalPolicy,
      accepts: plan.goalPolicy.accept,
      goalPolicyId: plan.goalPolicy.id,
      renderPolicyId: plan.renderPolicy?.id,
      requiredChapters: stableKey(plan.requiredChapters),
      renderPolicy: plan.renderPolicy,
      split: plan.renderPolicy?.split,
      edges: entry.workspace.edges,
      facts: entry.workspace.facts,
    });
  }
  const finalizer = request.finalize,
    gaps = request.gaps,
    readValue = request.readValue,
    equalValues = request.equalValues;
  const renderPolicy = request.renderPolicy,
    renderId = renderPolicy.id,
    renderSplit = renderPolicy.split;
  const school = request.schoolPresentation;
  const schoolMethods = [school?.id, school?.select, school?.group, school?.split];
  const teaching = request.teaching;
  const teachingData = stableKey(
    teaching ? { domain: teaching.domain, incomplete: teaching.incomplete, weights: teaching.weights } : undefined,
  );
  const teachingAdmits = teaching?.admits;
  const objective = request.completeObjective;
  const objectiveMethods = [objective?.id, objective?.rank, objective?.measurement, objective?.incomplete];
  const manifestInput = request.finite;
  const manifestData = stableKey(
    manifest.plans.map(({ id, roots, depth, graph, generation }) => ({ id, roots, depth, graph, generation })),
  );
  const requestPlanRefs = [...request.plans];
  const inputWorkspaceRefs = request.finite!.plans.map(({ workspace }) => workspace);
  return () => {
    if (
      request.finalize !== finalizer ||
      request.gaps !== gaps ||
      request.readValue !== readValue ||
      request.equalValues !== equalValues ||
      request.renderPolicy !== renderPolicy ||
      renderPolicy.id !== renderId ||
      renderPolicy.split !== renderSplit ||
      request.schoolPresentation !== school ||
      [school?.id, school?.select, school?.group, school?.split].some((value, index) => value !== schoolMethods[index]) ||
      request.teaching !== teaching ||
      request.teaching?.admits !== teachingAdmits ||
      stableKey(
        request.teaching
          ? { domain: request.teaching.domain, incomplete: request.teaching.incomplete, weights: request.teaching.weights }
          : undefined,
      ) !== teachingData ||
      request.completeObjective !== objective ||
      [objective?.id, objective?.rank, objective?.measurement, objective?.incomplete].some(
        (value, index) => value !== objectiveMethods[index],
      ) ||
      request.finite !== manifestInput ||
      stableKey(request.finite!.plans.map(({ id, roots, depth, graph, generation }) => ({ id, roots, depth, graph, generation }))) !==
        manifestData ||
      request.plans.length !== requestPlanRefs.length ||
      request.plans.some((plan, index) => plan !== requestPlanRefs[index]) ||
      request.finite!.plans.some(({ workspace }, index) => workspace !== inputWorkspaceRefs[index])
    )
      throw new FiniteCompetitionInterruption('Finite publication contract changed');
    for (const seal of seals) {
      const entry = manifest.plans.find(({ id }) => id === seal.plan.id);
      if (
        !entry ||
        entry.workspace.edges !== seal.edges ||
        entry.workspace.facts !== seal.facts ||
        !entry.workspace.matches(seal.plan.snapshot, context, request.registry, request.authority) ||
        stableKey(seal.plan.snapshot) !== seal.source ||
        ruleMetadata(seal.plan) !== seal.rules ||
        seal.plan.rules.some(({ check, propose }, index) => check !== seal.checks[index] || propose !== seal.proposers[index]) ||
        seal.plan.goal !== seal.goal ||
        seal.plan.goalPolicy !== seal.goalPolicy ||
        seal.plan.goalPolicy.accept !== seal.accepts ||
        seal.plan.goalPolicy.id !== seal.goalPolicyId ||
        seal.plan.renderPolicy?.id !== seal.renderPolicyId ||
        stableKey(seal.plan.requiredChapters) !== seal.requiredChapters ||
        seal.plan.renderPolicy !== seal.renderPolicy ||
        seal.plan.renderPolicy?.split !== seal.split
      )
        throw new FiniteCompetitionInterruption('Finite plan or workspace changed');
    }
  };
}

export interface FiniteCompetitionState {
  readonly manifest: FiniteCompetitionManifest;
  readonly limits: Readonly<FiniteCompetitionLimits>;
  readonly plans: Map<string, { structural: string; checked: string; completion?: ExactInferenceCompletion }>;
  readonly stops: Set<string>;
  evaluated: number;
  retained: number;
  encodedBytes: number;
  objectiveAuthority: FiniteCompetitionCompletion['policy']['authority'];
  objectiveId?: string;
  weights?: TeachingWeights;
  assertUnchanged: () => void;
  finish<Value>(result: CompetitionResult<Value, SchoolRenderPlan>): FiniteCompetitionCompletion;
}

export function createFiniteCompetitionState(
  request: CompetitionRequest<unknown, SchoolContinuationPolicy | undefined>,
): FiniteCompetitionState {
  const input = request.finite!;
  if (request.engine !== undefined) throw Error('Finite graph admission does not request a heuristic engine');
  // Bound borrowed vector dimensions before allocating any owned manifest copy.
  if (!input.id.trim() || input.id.length > 1024 || input.plans.length > 24 || request.plans.length > 24)
    throw Error('Outside finite manifest plan envelope');
  let roots = 0,
    selectors = 0,
    bytes = 0;
  for (const entry of input.plans) {
    if (!entry.id.trim() || entry.id.length > 1024 || !Number.isSafeInteger(entry.depth) || entry.depth < 1 || entry.depth > 24)
      throw Error('Outside finite manifest identity/depth envelope');
    roots += entry.roots.length;
    bytes += 2 * entry.id.length + 64 + 48 * entry.roots.length;
    if (roots > 4096 || bytes > 1_048_576) throw Error('Outside finite root manifest envelope');
    for (const root of entry.roots) {
      if (!Number.isSafeInteger(root.fact) || root.fact < 0) throw Error('Invalid finite root');
      selectors += root.producers?.length ?? 0;
      bytes += 32 * (root.producers?.length ?? 0);
      if (selectors > 1536 || bytes > 1_048_576) throw Error('Outside finite producer manifest envelope');
      for (const producer of root.producers ?? [])
        if (
          !Number.isSafeInteger(producer.inference) ||
          producer.inference < 0 ||
          !Number.isSafeInteger(producer.output) ||
          producer.output < 0
        )
          throw Error('Invalid finite producer');
    }
  }
  const manifest: FiniteCompetitionManifest = Object.freeze({
    ...input,
    plans: Object.freeze(input.plans.map((entry) => Object.freeze({ ...entry, roots: immutable(entry.roots) }))),
    ...(input.extractionLimits ? { extractionLimits: Object.freeze({ ...input.extractionLimits }) } : {}),
    ...(input.callbacks ? { callbacks: Object.freeze({ ...input.callbacks }) } : {}),
  });
  const limits = finiteCompetitionLimits(manifest.limits);
  const captured = new Map(
    manifest.plans.map(({ id, workspace }) => [
      id,
      Object.freeze({
        snapshot: workspace.snapshot,
        context: workspace.context,
        registry: workspace.registry,
        inference: Object.freeze({ namespace: workspace.namespace, facts: workspace.facts, edges: workspace.edges }),
      }),
    ]),
  );
  const state: FiniteCompetitionState = {
    manifest,
    limits,
    plans: new Map(),
    stops: new Set(),
    evaluated: 0,
    retained: 0,
    encodedBytes: 0,
    objectiveAuthority: 'base',
    assertUnchanged: () => {},
    finish(result) {
      try {
        state.assertUnchanged();
      } catch (error) {
        state.stops.add(String(error));
      }
      const entries = manifest.plans.map((entry) => ({
        id: entry.id,
        opened: state.plans.has(entry.id) && state.plans.get(entry.id)?.checked !== 'curriculum-excluded',
        depth: entry.depth,
        roots: entry.roots,
        ...captured.get(entry.id)!,
        ...(state.plans.get(entry.id)?.completion ? { completion: state.plans.get(entry.id)!.completion } : {}),
        graph: entry.graph,
        generation: entry.generation,
        structural: state.plans.get(entry.id)?.structural ?? 'unopened',
        checked: state.plans.get(entry.id)?.checked ?? 'unopened',
      }));
      const completed = (status: string) => status === 'complete' || status === 'exhausted' || status === 'curriculum-excluded';
      const extraction = entries.some(({ structural }) => structural === 'unsupported')
        ? 'unsupported'
        : entries.every(({ structural }) => completed(structural))
          ? 'complete'
          : 'incomplete';
      const checking = entries.some(({ checked }) => checked === 'unsupported')
        ? 'unsupported'
        : entries.every(({ checked }) => completed(checked))
          ? 'complete'
          : 'incomplete';
      const grammar = entries.every(({ graph }) => graph === 'declared-complete') ? 'complete' : 'incomplete';
      const generation = entries.every(({ generation }) => generation === 'complete') ? 'complete' : 'incomplete';
      const custom = state.objectiveAuthority === 'declared-callback';
      const policyAuthority = state.objectiveAuthority;
      const authenticated = !custom || (manifest.callbacks?.deterministic === true && !!manifest.callbacks.id.trim());
      const policy = !authenticated ? 'unsupported' : checking === 'complete' && state.stops.size === 0 ? 'complete' : 'incomplete';
      const publication = !request.finalize
        ? 'not-requested'
        : state.stops.size || checking !== 'complete' || extraction !== 'complete' || result.status === 'invalid-input'
          ? 'incomplete'
          : 'complete';
      const exact =
        grammar === 'complete' &&
        generation === 'complete' &&
        extraction === 'complete' &&
        checking === 'complete' &&
        policy === 'complete' &&
        publication === 'complete' &&
        state.stops.size === 0;
      // Custom callbacks are complete only for their explicitly declared policy, never authenticated as current product policy.
      const currentPolicyExact = exact && !custom;
      return {
        manifest: 'finite-plan-current-policy-v1',
        domain: manifest.id,
        limits,
        extractionLimits: Object.freeze({ ...EXACT_EXTRACTION_LIMITS, ...manifest.extractionLimits }),
        verdict: currentPolicyExact
          ? result.status === 'proved'
            ? 'exact-optimum-in-domain'
            : 'exhausted-no-admissible-proof-in-domain'
          : result.status === 'proved'
            ? 'bounded-best-found'
            : 'inconclusive',
        grammar,
        generation,
        extraction,
        checking,
        policy: {
          status: policy,
          authority: policyAuthority,
          ...(state.objectiveId ? { objective: state.objectiveId } : {}),
          ...(state.weights ? { weights: state.weights } : {}),
          ...(manifest.callbacks ? { callback: manifest.callbacks.id } : {}),
        },
        publication,
        plans: entries,
        evaluated: state.evaluated,
        retained: state.retained,
        encodedBytes: state.encodedBytes,
        stops: [...state.stops],
      };
    },
  };
  return state;
}

export interface FiniteCompetitionAttempt {
  readonly id: string;
  readonly allocatedLimits: SearchLimits;
  readonly found: SearchResult<SchoolRenderPlan>;
}

/** Admission only: shared competition owns every objective comparison and publication decision. */
export function collectFiniteCompetition(
  request: CompetitionRequest<unknown, SchoolContinuationPolicy | undefined>,
  scheduled: readonly CompetitionPlan[],
  replayLimits: SearchLimits,
  objective: CompleteProofObjective | undefined,
  state: FiniteCompetitionState,
): readonly FiniteCompetitionAttempt[] {
  const attempts: FiniteCompetitionAttempt[] = [];
  const supply = state.manifest.supply ?? 64;
  if (!Number.isSafeInteger(supply) || supply <= 0 || supply > 1_000_000) throw Error('Invalid finite scheduling supply');
  for (const plan of scheduled) {
    if (attempts.length >= state.limits.plans || state.manifest.cancelled?.()) {
      state.stops.add(attempts.length >= state.limits.plans ? 'plans' : 'cancelled');
      break;
    }
    const entry = state.manifest.plans.find(({ id }) => id === plan.id)!;
    const allocatedLimits = Object.freeze(searchLimits(replayLimits, plan.snapshot));
    const job = createExactInferenceJob({
      workspace: entry.workspace,
      authority: request.authority,
      roots: entry.roots,
      depth: entry.depth,
      limits: state.manifest.extractionLimits,
      replayLimits: allocatedLimits,
      evaluations: state.limits.evaluations - state.evaluated,
      goal: plan.goal,
      goalPolicy: plan.goalPolicy,
    });
    const completed: (CompletedGoal<SchoolRenderPlan> & { readonly store: import('./types').ApplicationStore })[] = [];
    let localApplications = 0;
    const beforeEvaluations = state.evaluated;
    let discarded = 0;
    for (;;) {
      if (state.manifest.cancelled?.()) {
        state.stops.add('cancelled');
        job.cancel();
        break;
      }
      let next: ReturnType<typeof job.advance>;
      try {
        state.assertUnchanged();
        next = job.advance(supply);
      } catch (error) {
        if (!finiteInterruption(error)) throw error;
        state.stops.add(String(error));
        job.cancel();
        break;
      }
      state.evaluated = beforeEvaluations + next.completion.evaluated;
      const event = next.event;
      if (event?.kind === 'checked') {
        let rating;
        try {
          // Preserve the existing objective's own ledger, including its pre-render pool effects.
          rating = objective?.rank(plan, event.proof, request.registry);
          state.assertUnchanged();
        } catch (error) {
          state.stops.add(`objective: ${String(error)}`);
          job.cancel();
          break;
        }
        if (objectiveRejection(rating)) {
          discarded++;
        } else
          try {
            const renderPlan = buildSchoolRenderPlan(plan.snapshot, event.proof, request.registry, {
              policy: plan.renderPolicy ?? request.renderPolicy,
              schoolPresentation: request.schoolPresentation,
            });
            state.assertUnchanged();
            const bytes = 2 * stableKey([event.candidate, event.store]).length;
            if (state.retained >= state.limits.retained || state.encodedBytes + bytes > state.limits.encodedBytes) {
              state.stops.add(state.retained >= state.limits.retained ? 'retained' : 'encodedBytes');
              job.cancel();
              break;
            }
            state.retained++;
            state.encodedBytes += bytes;
            localApplications += event.candidate.applications.length;
            completed.push(Object.freeze({ candidate: event.candidate, store: event.store, proof: event.proof, renderPlan }));
          } catch (error) {
            if (finiteInterruption(error)) {
              state.stops.add(String(error));
              job.cancel();
              break;
            }
            // The existing renderer's ordinary exception is a permanent presentation refusal.
            discarded++;
          }
      } else if (event?.kind === 'rejected') discarded++;
      if (next.completion.status !== 'running') break;
    }
    const completion = job.completion();
    state.plans.set(plan.id, { structural: completion.extraction.status, checked: completion.status, completion: immutable(completion) });
    if (completion.status === 'unsupported' || completion.status === 'inconclusive')
      state.stops.add(`${plan.id}: ${completion.reason ?? completion.status}`);
    const stats: SearchStats = {
      proposals: 0,
      combinations: completion.extraction.stats.choices,
      expansions: completion.extraction.stats.work,
      goals: completion.evaluated,
      applications: localApplications,
      facts: entry.workspace.facts.length,
      discarded,
      caps: [],
      pruned: [],
    };
    const first = completed[0];
    const found: SearchResult<SchoolRenderPlan> = first
      ? {
          status: 'proved',
          ...first,
          stats,
          // Every root keeps its own isolated original archive; the shared selection expands these before publication.
          completedGoals: completed,
          goalCollection: { retained: completed.length, omitted: 0 },
          search: completion.status === 'complete' || completion.status === 'exhausted' ? 'exhausted' : 'bounded',
        }
      : { status: 'not-found', reason: state.stops.size ? 'budget' : discarded ? 'presentation' : 'closure-exhausted', store: {}, stats };
    attempts.push({ id: plan.id, allocatedLimits, found });
    if (state.stops.size) break;
  }
  return attempts;
}

/** One actual rating per original certificate; selection reuses the exact pre-render ledger effect. */
export function memoizeFiniteObjective(objective: CompleteProofObjective | undefined): CompleteProofObjective | undefined {
  if (!objective) return undefined;
  const cache = new WeakMap<import('./types').ReplayedProof, Map<string, ReturnType<CompleteProofObjective['rank']>>>();
  return {
    id: objective.id,
    incomplete: objective.incomplete,
    ...(objective.measurement ? { measurement: () => objective.measurement!() } : {}),
    rank(plan, proof, registry) {
      let plans = cache.get(proof);
      if (!plans) cache.set(proof, (plans = new Map()));
      const key = stableKey([plan.id, plan.snapshot]);
      let rating = plans.get(key);
      if (rating === undefined) {
        rating = objective.rank(plan, proof, registry);
        plans.set(key, rating);
      }
      return rating;
    },
  };
}

export function failedFiniteCompetition(manifest: FiniteCompetitionManifest, reason: string): FiniteCompetitionCompletion {
  return {
    manifest: 'finite-plan-current-policy-v1',
    domain: typeof manifest.id === 'string' ? manifest.id : 'invalid-domain',
    limits: FINITE_COMPETITION_LIMITS,
    extractionLimits: EXACT_EXTRACTION_LIMITS,
    verdict: 'inconclusive',
    grammar: 'unsupported',
    generation: 'unsupported',
    extraction: 'unsupported',
    checking: 'unsupported',
    policy: { status: 'unsupported', authority: 'declared-callback' },
    publication: 'incomplete',
    plans: [],
    evaluated: 0,
    retained: 0,
    encodedBytes: 0,
    stops: [reason],
  };
}

/** Record what the original factory actually resolved, including control enrollment and explicit null weights. */
export function resolveFiniteObjective(
  state: FiniteCompetitionState,
  request: CompetitionRequest<unknown, SchoolContinuationPolicy | undefined>,
  objective: CompleteProofObjective | undefined,
): void {
  state.objectiveAuthority = request.completeObjective ? 'declared-callback' : objective ? 'enrolled-teaching' : 'base';
  state.objectiveId = objective?.id;
  if (state.objectiveAuthority === 'enrolled-teaching') state.weights = immutable(request.teaching?.weights ?? TEACHING_WEIGHTS);
}
