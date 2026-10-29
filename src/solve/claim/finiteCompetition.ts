/** Explicit finite-domain execution evidence; ordinary competition remains the policy authority. */
import { immutable, stableKey } from './identity';
import type { CompetitionPlan, CompetitionRequest, CompetitionResult } from './competition';
import { EXACT_EXTRACTION_LIMITS, type ExactExtractionLimits, type ExactExtractionRoot } from './inferenceExtraction';
import type { InferenceWorkspace } from './inferenceWorkspace';
import type { SchoolContinuationPolicy, SchoolRenderPlan } from './schoolRenderPlanTypes';
import { createExactInferenceJob, type ExactInferenceCompletion } from './exactInferenceSearch';
import { retainFiniteCandidate, type FiniteCandidateRetentionState } from './finiteCandidateAccumulator';
import { searchLimits } from './replay';
import { TEACHING_WEIGHTS, type TeachingWeights } from './teachingQuality';
import { domainWeights } from './teachingEnrollment';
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
const FINITE_COMPETITION_LIMITS: Readonly<FiniteCompetitionLimits> = Object.freeze({
  plans: 24,
  evaluations: 256,
  retained: 256,
  encodedBytes: 16 * 1024 * 1024,
});
/** Canonical retention maxima only; reading them creates no ledger or inference allowance. */
export const FINITE_CANDIDATE_RETENTION_LIMITS: Readonly<Pick<FiniteCompetitionLimits, 'retained' | 'encodedBytes'>> = Object.freeze({
  retained: FINITE_COMPETITION_LIMITS.retained,
  encodedBytes: FINITE_COMPETITION_LIMITS.encodedBytes,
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
type FiniteCoverageStatus = 'complete' | 'incomplete' | 'unsupported';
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

function finiteCompetitionLimits(input: Partial<FiniteCompetitionLimits> = {}): Readonly<FiniteCompetitionLimits> {
  const limits = { ...FINITE_COMPETITION_LIMITS, ...input };
  for (const key of Object.keys(FINITE_COMPETITION_LIMITS) as (keyof FiniteCompetitionLimits)[])
    if (!Number.isSafeInteger(limits[key]) || limits[key] < 0 || limits[key] > FINITE_COMPETITION_LIMITS[key])
      throw Error(`Invalid finite competition ${key} limit`);
  return Object.freeze(limits);
}

declare const retentionLedgerBrand: unique symbol;
/** Issued budget accounting only; this handle grants no mathematical or publication authority. */
export interface FiniteCandidateRetentionLedger extends FiniteCandidateRetentionState {
  readonly [retentionLedgerBrand]: true;
}
export interface FiniteCandidateRetentionLedgerView {
  readonly limits: Readonly<Pick<FiniteCompetitionLimits, 'retained' | 'encodedBytes'>>;
  readonly retained: number;
  readonly encodedBytes: number;
  readonly counters: 'cumulative-monotone';
}
interface RetentionRecord {
  readonly limits: FiniteCandidateRetentionLedgerView['limits'];
  retained: number;
  encodedBytes: number;
}
const retentionLedgers = new WeakMap<FiniteCandidateRetentionState, RetentionRecord>();
function makeRetentionLedger<Limits extends FiniteCandidateRetentionState['limits']>(assertUnchanged: () => void, limits: Limits) {
  const fixedLimits = Object.freeze({ ...limits });
  finiteCompetitionLimits({ retained: fixedLimits.retained, encodedBytes: fixedLimits.encodedBytes });
  const record: RetentionRecord = {
    limits: Object.freeze({ retained: fixedLimits.retained, encodedBytes: fixedLimits.encodedBytes }),
    retained: 0,
    encodedBytes: 0,
  };
  const ledger = { assertUnchanged } as FiniteCandidateRetentionLedger & { readonly limits: Readonly<Limits> };
  Object.defineProperty(ledger, 'limits', { value: fixedLimits, enumerable: true, configurable: false, writable: false });
  for (const key of ['retained', 'encodedBytes'] as const)
    Object.defineProperty(ledger, key, {
      enumerable: true,
      configurable: false,
      get: () => record[key],
      set: (value: number) => {
        if (!Number.isSafeInteger(value) || value < record[key] || value > record.limits[key])
          throw Error('Invalid monotone finite retention counter update');
        record[key] = value;
      },
    });
  retentionLedgers.set(ledger, record);
  return ledger;
}
/** Authenticate issuance before reading private counters; supplied fields/methods and copied views are never trusted. */
export function finiteCandidateRetentionLedgerView(ledger: FiniteCandidateRetentionState): FiniteCandidateRetentionLedgerView | undefined {
  const record = retentionLedgers.get(ledger);
  return (
    record &&
    Object.freeze({ limits: record.limits, retained: record.retained, encodedBytes: record.encodedBytes, counters: 'cumulative-monotone' })
  );
}

/** The canonical retention ledger is shared by admitted legacy graphs and checked native-event collectors. */
export function createFiniteCandidateRetentionLedger(
  assertUnchanged: () => void,
  input: Partial<Pick<FiniteCompetitionLimits, 'retained' | 'encodedBytes'>> = {},
): FiniteCandidateRetentionLedger {
  if (
    typeof assertUnchanged !== 'function' ||
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(input))
  )
    throw Error('Expected finite retention guard and plain limits');
  const keys = Reflect.ownKeys(input);
  if (keys.length > 2) throw Error('Unknown finite retention limit');
  const supplied: { retained?: number; encodedBytes?: number } = {};
  for (const key of keys) {
    if (key !== 'retained' && key !== 'encodedBytes') throw Error('Unknown finite retention limit');
    const descriptor = Object.getOwnPropertyDescriptor(input, key)!;
    if (!('value' in descriptor)) throw Error('Finite retention limits cannot execute getters');
    supplied[key] = descriptor.value as number;
  }
  const limits = finiteCompetitionLimits(supplied);
  return makeRetentionLedger(assertUnchanged, Object.freeze({ retained: limits.retained, encodedBytes: limits.encodedBytes }));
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

export interface FiniteCompetitionState extends FiniteCandidateRetentionState {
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
  if (request.plans.some((plan) => plan.proofLanguage !== undefined))
    throw Error('Finite ancestor manifests do not admit the ordinary acyclic program language');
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
  return createFiniteCompetitionAccounting(request, manifest, limits);
}

/** Internal accounting shared by already admitted legacy manifests and opaque outer catalogues. */
export function createFiniteCompetitionAccounting(
  request: CompetitionRequest<unknown, SchoolContinuationPolicy | undefined>,
  manifest: FiniteCompetitionManifest,
  limits: Readonly<FiniteCompetitionLimits>,
): FiniteCompetitionState {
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
  const state: FiniteCompetitionState = Object.assign(
    makeRetentionLedger(() => {}, limits),
    {
      manifest,
      plans: new Map(),
      stops: new Set<string>(),
      evaluated: 0,
      objectiveAuthority: 'base' as const,
      finish<Value>(result: CompetitionResult<Value, SchoolRenderPlan>): FiniteCompetitionCompletion {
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
    },
  );
  return state;
}

export interface FiniteCompetitionAttempt {
  readonly id: string;
  readonly allocatedLimits: SearchLimits;
  readonly found: SearchResult<SchoolRenderPlan>;
}

export interface FiniteCollector {
  readonly attempts: readonly FiniteCompetitionAttempt[];
  readonly extraction: Readonly<ExactExtractionLimits>;
  readonly opened: number;
  readonly done: boolean;
  /** Advances the same active child; supply is scheduling, never a new allowance. */
  advance(supply: number): void;
  cancel(reason?: string): void;
}

/** One exact event collector for legacy draining and outer-session slicing; policy stays in competitionPolicy. */
export function createFiniteCollector(
  request: CompetitionRequest<unknown, SchoolContinuationPolicy | undefined>,
  scheduled: readonly CompetitionPlan[],
  replayLimits: SearchLimits,
  objective: CompleteProofObjective | undefined,
  state: FiniteCompetitionState,
  aggregateLimits?: Readonly<ExactExtractionLimits>,
): FiniteCollector {
  const attempts: FiniteCompetitionAttempt[] = [];
  const extraction = { work: 0, choices: 0, states: 0, emissions: 0, records: 0, bytes: 0 };
  const dimensions = Object.keys(EXACT_EXTRACTION_LIMITS) as (keyof ExactExtractionLimits)[];
  type Completed = CompletedGoal<SchoolRenderPlan> & { readonly store: import('./types').ApplicationStore };
  let opened = 0;
  let terminal = false;
  let active:
    | {
        readonly plan: CompetitionPlan;
        readonly entry: FiniteCompetitionPlan;
        readonly allocatedLimits: SearchLimits;
        readonly job: ReturnType<typeof createExactInferenceJob>;
        readonly completed: Completed[];
        previous: ExactInferenceCompletion;
        applications: number;
        discarded: number;
      }
    | undefined;
  const account = () => {
    if (!active) return;
    const current = active.job.completion();
    state.evaluated += current.evaluated - active.previous.evaluated;
    for (const key of dimensions) {
      const delta = current.extraction.stats[key] - active.previous.extraction.stats[key];
      if (delta < 0) throw Error('Nonmonotone finite extraction accounting');
      extraction[key] += delta;
      if (aggregateLimits && extraction[key] > aggregateLimits[key]) throw Error('Finite aggregate extraction exceeded');
    }
    active.previous = current;
  };
  const close = () => {
    if (!active) return;
    account();
    const { plan, entry, job, allocatedLimits, completed } = active;
    const completion = job.completion();
    state.plans.set(plan.id, { structural: completion.extraction.status, checked: completion.status, completion: immutable(completion) });
    if (completion.status === 'unsupported' || completion.status === 'inconclusive')
      state.stops.add(`${plan.id}: ${completion.reason ?? completion.status}`);
    const stats: SearchStats = {
      proposals: 0,
      combinations: completion.extraction.stats.choices,
      expansions: completion.extraction.stats.work,
      goals: completion.evaluated,
      applications: active.applications,
      facts: entry.workspace.facts.length,
      discarded: active.discarded,
      caps: [],
      pruned: [],
    };
    const first = completed[0];
    const found: SearchResult<SchoolRenderPlan> = first
      ? {
          status: 'proved',
          ...first,
          stats,
          completedGoals: completed,
          goalCollection: { retained: completed.length, omitted: 0 },
          search: completion.status === 'complete' || completion.status === 'exhausted' ? 'exhausted' : 'bounded',
        }
      : {
          status: 'not-found',
          reason: state.stops.size ? 'budget' : active.discarded ? 'presentation' : 'closure-exhausted',
          store: {},
          stats,
        };
    attempts.push({ id: plan.id, allocatedLimits, found });
    active = undefined;
    if (state.stops.size) terminal = true;
  };
  const cancel = (reason = 'cancelled') => {
    state.stops.add(reason);
    if (active) {
      active.job.cancel();
      close();
    }
    terminal = true;
  };
  return {
    get attempts() {
      return attempts;
    },
    get extraction() {
      return Object.freeze({ ...extraction });
    },
    get opened() {
      return opened;
    },
    get done() {
      return terminal || (!active && attempts.length === scheduled.length);
    },
    cancel,
    advance(supply) {
      if (!Number.isSafeInteger(supply) || supply <= 0 || supply > 1_000_000) throw Error('Invalid finite scheduling supply');
      if (terminal || (!active && attempts.length === scheduled.length)) return;
      try {
        if (state.manifest.cancelled?.()) {
          cancel();
          return;
        }
        state.assertUnchanged();
        if (!active) {
          if (opened >= state.limits.plans) {
            cancel('plans');
            return;
          }
          const plan = scheduled[attempts.length];
          const entry = state.manifest.plans.find(({ id }) => id === plan.id)!;
          const allocatedLimits = Object.freeze(searchLimits(replayLimits, plan.snapshot));
          const limits = { ...EXACT_EXTRACTION_LIMITS, ...state.manifest.extractionLimits };
          if (aggregateLimits) for (const key of dimensions) limits[key] = Math.min(limits[key], aggregateLimits[key] - extraction[key]);
          // Opening is charged before the original job forks/allocates its private state.
          opened++;
          const job = createExactInferenceJob({
            workspace: entry.workspace,
            authority: request.authority,
            roots: entry.roots,
            depth: entry.depth,
            limits,
            replayLimits: allocatedLimits,
            evaluations: state.limits.evaluations - state.evaluated,
            goal: plan.goal,
            goalPolicy: plan.goalPolicy,
          });
          const initial = job.completion();
          active = {
            plan,
            entry,
            allocatedLimits,
            job,
            completed: [],
            applications: 0,
            discarded: 0,
            previous: {
              ...initial,
              evaluated: 0,
              extraction: {
                ...initial.extraction,
                stats: { ...initial.extraction.stats, work: 0, choices: 0, states: 0, emissions: 0, records: 0, bytes: 0 },
              },
            },
          };
          account();
        }
        const next = active.job.advance(supply);
        account();
        const event = next.event;
        if (event?.kind === 'checked') {
          const retained = retainFiniteCandidate({ request, plan: active.plan, event, objective, state });
          if (retained.status === 'stopped') {
            cancel(retained.reason);
            return;
          }
          if (retained.status === 'rejected') active.discarded++;
          else if (retained.status === 'render-error') {
            if (finiteInterruption(retained.error)) {
              cancel(String(retained.error));
              return;
            }
            active.discarded++;
          } else {
            active.applications += event.candidate.applications.length;
            active.completed.push(retained.completedGoal);
          }
        } else if (event?.kind === 'rejected') active.discarded++;
        if (next.completion.status !== 'running') close();
      } catch (error) {
        if (!finiteInterruption(error)) throw error;
        cancel(String(error));
      }
    },
  };
}

/** Legacy finite-v1 retains its admission and caps; it simply drains the same resumable collector. */
export function collectFiniteCompetition(
  request: CompetitionRequest<unknown, SchoolContinuationPolicy | undefined>,
  scheduled: readonly CompetitionPlan[],
  replayLimits: SearchLimits,
  objective: CompleteProofObjective | undefined,
  state: FiniteCompetitionState,
): readonly FiniteCompetitionAttempt[] {
  const supply = state.manifest.supply ?? 64;
  if (!Number.isSafeInteger(supply) || supply <= 0 || supply > 1_000_000) throw Error('Invalid finite scheduling supply');
  const collector = createFiniteCollector(request, scheduled, replayLimits, objective, state);
  while (!collector.done) collector.advance(supply);
  return collector.attempts;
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
  if (state.objectiveAuthority === 'enrolled-teaching')
    state.weights = immutable(
      request.teaching?.weights ?? (request.teaching && domainWeights(request.teaching.domain)) ?? TEACHING_WEIGHTS,
    );
}
