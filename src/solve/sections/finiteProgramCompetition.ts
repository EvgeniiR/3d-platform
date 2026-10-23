/** One original acquisition and shared native run feed the existing finite candidate policy. */
import { radEq, type Rad } from '../../math/rad';
import type { CandidateAccounting, CompetitionAttempt, CompetitionPlan, CompetitionRequest, ProofSelection } from '../claim/competition';
import { selectCheckedCompetition } from '../claim/competitionPolicy';
import { retainFiniteCandidate } from '../claim/finiteCandidateAccumulator';
import { createFiniteCandidateRetentionLedger, type FiniteCompetitionLimits } from '../claim/finiteCompetition';
import { createFiniteMetadataGuard } from '../claim/finitePlanCatalogue';
import { immutable } from '../claim/identity';
import type { Claim, CompleteProofObjective, ObjectivePlan, ReplayedProof, RuleRegistry, SearchStats } from '../claim/types';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import {
  createNativeSectionOptimizationRun,
  chargeResourceOptimizationAcquisition,
  invalidateResourceOptimizationContext,
  resourceOptimizationCheckpoint,
  resourceOptimizationContextView,
  resourceOptimizationRunAccounting,
  resourceOptimizationRunContext,
  resourceOptimizationWorldView,
  runNativeSectionOptimizationWorld,
  runResourceOptimizationAcquisition,
} from '../runtime/resourceOptimization';
import { RESOURCE_OPTIMIZATION_MAXIMUM_DECISIONS } from '../runtime/resourceOptimizationTypes';
import type {
  NativeSectionOptimizationRunRequest,
  ResourceOptimizationAccounting,
  ResourceOptimizationBinding,
  ResourceOptimizationPublishedView,
  ResourceOptimizationWorld,
  ResourceOptimizationWorldObservation,
  ResourceOptimizationView,
} from '../runtime/resourceOptimizationTypes';
import type { SolveInput } from '../types';
import type { AreaAcquisitionLimits } from './areaProposalCursor';
import type { AreaCompositionDescriptor, AreaProposalFactors } from './areaProposalPool';
import { sectionAreaValue } from './goalValue';
import { sectionGoalPolicy } from './goalPolicy';
import type { NativeSectionPublicationView } from './finalize';
import type { NativeSectionProgramView } from './nativeSectionProgram';
import type { NativeSectionRulePlan } from './nativeSectionRuleRender';
import {
  createSectionPlanAcquisition,
  ownsSectionPlanMaterialization,
  sectionPlanAcquisitionSourceFrame,
  type SectionAcquisitionSourceFrame,
  type SectionPlanAcquisition,
  type SectionPlanAcquisitionOptions,
  type SectionPlanAcquisitionProgress,
} from './planAcquisition';
import type { PreparedSectionTask } from './prepare';
import { SECTION_AREA_PLANNERS, SECTION_RULES } from './registry';
import { createSectionRenderPolicy } from './renderPolicy';

const METRIC = 'captured-ground-rule-count-v1' as const;
type CurrentWorld = Extract<ResourceOptimizationWorldObservation, { readonly status: 'current' }>;
type CheckedPrice = NonNullable<CurrentWorld['checkedPrice']>;
export interface FiniteProgramCompetitionRequest {
  readonly input: SolveInput;
  readonly run: NativeSectionOptimizationRunRequest;
  readonly acquisition?: Omit<SectionPlanAcquisitionOptions, 'profile'>;
  readonly retention?: Partial<Pick<FiniteCompetitionLimits, 'retained' | 'encodedBytes'>>;
  readonly onProgress?: (view: FiniteProgramCompetitionView) => void;
}
interface FiniteProgramComposition {
  readonly ordinal: number;
  readonly id: string;
  /** Proposal syntax indices only: equality does not permit sharing checked worlds or recipes. */
  readonly world: number;
  readonly header: number;
  readonly prefix: number;
}
interface FiniteProgramRow extends FiniteProgramComposition {
  readonly status: 'constructor-rejected' | 'native-returned' | 'native-interrupted';
  readonly limitation?: string;
  readonly native?: Pick<ResourceOptimizationView, 'status' | 'sourceObservation' | 'scope' | 'mathematical' | 'stop'> & {
    readonly publication?: Pick<ResourceOptimizationPublishedView, 'metric' | 'cost' | 'optimality'>;
  };
  readonly sourceObservation?: ResourceOptimizationView['sourceObservation'];
  readonly domain: 'present' | 'absent' | 'unobserved';
  readonly retention?: 'retained' | 'rejected' | 'stopped';
  readonly reason?: string;
}
interface FiniteProgramCoverage {
  readonly upstreamSeeds: 'complete' | 'prefix' | 'unknown';
  readonly areaContinuations: 'complete' | 'prefix' | 'unknown';
  readonly areaExhausted: boolean;
  readonly auxiliaryOmissions: number;
  readonly compositions: { readonly available: number; readonly consumed: number; readonly pending: number };
  readonly worlds: { readonly declared: number; readonly attempted: number };
  readonly source: { readonly currentObservations: number; readonly otherOrUnknown: number };
  readonly domain: { readonly present: number; readonly absentOrUnknown: number };
  readonly proof: { readonly optimized: number; readonly open: number };
  readonly publication: { readonly checked: number; readonly absent: number };
  readonly query: 'unqualified-section-area';
  /** Legacy reducer.search describes its retained pool, not any of these outer axes. */
  readonly finiteGlobalOptimality: 'not-certified';
  readonly currentTeachingCost: 'not-certified';
}
interface FiniteProgramCompetitionView {
  readonly binding: ResourceOptimizationBinding;
  readonly state: 'ready' | 'pending' | 'exhausted' | 'finished' | 'inconclusive' | 'cancelled' | 'binding-changed';
  readonly reason?: string;
  readonly stop?: { readonly phase: OuterStop['kind']; readonly reason: string };
  readonly acquisition?: SectionPlanAcquisitionProgress;
  readonly coverage: FiniteProgramCoverage;
  readonly rows: readonly FiniteProgramRow[];
  /** Immutable display data for the original binding; this cannot replace a current private receipt. */
  readonly incumbent?: FiniteProgramPublishedSnapshot;
  /** A checked per-world output can survive a later common-selection cutoff without being called the global winner. */
  readonly lastReturnedPublication?: {
    readonly composition: FiniteProgramComposition;
    readonly publication: ResourceOptimizationPublishedView;
  };
  readonly retained: { readonly candidates: number; readonly encodedBytes: number };
  readonly accounting: ResourceOptimizationAccounting;
}
interface FiniteProgramPublishedSnapshot {
  readonly authority: 'checked-original-request-snapshot';
  readonly metric: typeof METRIC;
  readonly composition: FiniteProgramComposition;
  readonly price: CheckedPrice;
  readonly publication: ResourceOptimizationPublishedView;
  readonly selection?: ProofSelection;
}
type FiniteProgramCompetitionResult =
  | (FiniteProgramPublishedSnapshot & { readonly status: 'published-prefix'; readonly view: FiniteProgramCompetitionView })
  | { readonly status: 'inconclusive'; readonly reason: string; readonly view: FiniteProgramCompetitionView };
export interface FiniteProgramCompetition {
  /** Advance producer syntax as necessary, then execute at most one intact composition under the same run. */
  advance(options?: { readonly acquisitionSupply?: number; readonly decisionAllowance?: number }): Promise<FiniteProgramCompetitionView>;
  /** A cumulative producer allowance never replaces the common deadline or any spent runtime capacity. */
  grant(allowance: Partial<AreaAcquisitionLimits>): Promise<FiniteProgramCompetitionView>;
  view(): FiniteProgramCompetitionView;
  /** One common selection tail. Repeated calls return the same original-request data snapshot, never fresh authority. */
  finish(): FiniteProgramCompetitionResult;
  cancel(): FiniteProgramCompetitionView;
}
interface AdvanceOptions {
  readonly acquisitionSupply?: number;
  readonly decisionAllowance?: number;
}
export interface FiniteProgramCompetitionDiagnostics {
  /** Compact untrusted syntax data: every selection is resolved against the live private producer again. */
  inventory(): readonly FiniteProgramComposition[];
  acquire(supply: number): Promise<FiniteProgramCompetitionView>;
  advance(selection: FiniteProgramComposition, options?: AdvanceOptions): Promise<FiniteProgramCompetitionView>;
}
const diagnosticFrontiers = new WeakMap<FiniteProgramCompetition, FiniteProgramCompetitionDiagnostics>();
/** Engineering-only test access. A copied facade cannot expose inventory or alter a live frontier. */
export function finiteProgramCompetitionDiagnostics(competition: FiniteProgramCompetition): FiniteProgramCompetitionDiagnostics {
  const owned = diagnosticFrontiers.get(competition);
  if (!owned) throw Error('Foreign finite program competition');
  return owned;
}
function advanceOptions(input: AdvanceOptions): AdvanceOptions {
  if (!input || typeof input !== 'object' || Array.isArray(input) || ![Object.prototype, null].includes(Object.getPrototypeOf(input)))
    throw Error('Expected plain frontier allocation data');
  const result: { acquisitionSupply?: number; decisionAllowance?: number } = {};
  const keys = Reflect.ownKeys(input);
  if (keys.length > 2) throw Error('Unknown frontier allocation');
  for (const key of keys) {
    if (key !== 'acquisitionSupply' && key !== 'decisionAllowance') throw Error('Unknown frontier allocation');
    const descriptor = Object.getOwnPropertyDescriptor(input, key)!;
    if (!('value' in descriptor)) throw Error('Frontier allocation cannot execute getters');
    const value: unknown = descriptor.value;
    if (value === undefined) continue;
    if (
      typeof value !== 'number' ||
      !Number.isSafeInteger(value) ||
      value < 0 ||
      (key === 'acquisitionSupply' && value > 65_536) ||
      (key === 'decisionAllowance' && value > RESOURCE_OPTIMIZATION_MAXIMUM_DECISIONS)
    )
      throw Error('Invalid frontier allocation');
    result[key] = value;
  }
  return result;
}
function resolveDiagnosticSelection(
  selection: FiniteProgramComposition,
  factors: AreaProposalFactors,
  consumed: ReadonlySet<number>,
): number {
  if (!selection || typeof selection !== 'object' || ![Object.prototype, null].includes(Object.getPrototypeOf(selection)))
    throw Error('Expected diagnostic composition data');
  const descriptors = Object.getOwnPropertyDescriptors(selection),
    keys = Reflect.ownKeys(descriptors);
  if (
    keys.length !== 5 ||
    keys.some(
      (key) =>
        typeof key !== 'string' ||
        !['ordinal', 'id', 'world', 'header', 'prefix'].includes(key) ||
        !('value' in Reflect.get(descriptors, key)),
    )
  )
    throw Error('Invalid diagnostic composition data');
  const ordinal: unknown = descriptors.ordinal.value;
  if (typeof ordinal !== 'number' || !Number.isSafeInteger(ordinal) || ordinal < 0 || ordinal >= factors.compositions.length)
    throw Error('Diagnostic ordinal is outside the current inventory');
  if (consumed.has(ordinal)) throw Error('Diagnostic ordinal is already consumed');
  const current = compositionView(factors.compositions[ordinal], ordinal);
  if (Object.keys(current).some((key) => Reflect.get(descriptors, key).value !== Reflect.get(current, key)))
    throw Error('Diagnostic composition differs from the current issued inventory');
  return ordinal;
}
interface NativeEntry {
  readonly composition: FiniteProgramComposition;
  readonly descriptor: AreaCompositionDescriptor;
  readonly task: PreparedSectionTask;
  readonly world: ResourceOptimizationWorld;
  readonly plan: CompetitionPlan;
  readonly current: CurrentWorld;
  readonly programView: NativeSectionProgramView;
  readonly publicationView: NativeSectionPublicationView;
  readonly price: CheckedPrice;
}
class OuterStop extends Error {
  constructor(
    readonly kind: 'source' | 'runtime' | 'native' | 'retention' | 'callback',
    message: string,
  ) {
    super(message);
  }
}
const zeroLegacySearchStats = (): SearchStats => ({
  proposals: 0,
  combinations: 0,
  expansions: 0,
  goals: 0,
  applications: 0,
  facts: 0,
  discarded: 0,
  pruned: [],
  caps: [],
});
const nativeRowView = (view: ResourceOptimizationView): NonNullable<FiniteProgramRow['native']> => ({
  status: view.status,
  sourceObservation: view.sourceObservation,
  scope: view.scope,
  mathematical: view.mathematical,
  stop: view.stop,
  ...(view.publication
    ? { publication: { metric: view.publication.metric, cost: view.publication.cost, optimality: view.publication.optimality } }
    : {}),
});
const compositionView = (descriptor: AreaCompositionDescriptor, ordinal: number): FiniteProgramComposition =>
  Object.freeze({ ordinal, id: descriptor.id, world: descriptor.world, header: descriptor.header, prefix: descriptor.prefix });

/** This worker-local join issues no source, theorem or publication handles of its own. */
export async function createFiniteProgramCompetition(
  request: FiniteProgramCompetitionRequest,
): Promise<
  | { readonly status: 'ready'; readonly competition: FiniteProgramCompetition }
  | { readonly status: 'unsupported' | 'inconclusive'; readonly reason: string }
> {
  // The genuine runtime creates the only deadline/wallet before any input copy, metadata or producer work.
  const started = createNativeSectionOptimizationRun(request.run);
  if (started.status !== 'ready') return started;
  const run = started.run,
    context = resourceOptimizationRunContext(run);
  let acquisition: SectionPlanAcquisition | undefined,
    frame: SectionAcquisitionSourceFrame | undefined,
    retention: ReturnType<typeof createFiniteCandidateRetentionLedger> | undefined,
    original: SolveInput,
    guard: ReturnType<typeof createFiniteMetadataGuard>,
    progress: SectionPlanAcquisitionProgress,
    factors: AreaProposalFactors;
  const originalInputDescriptor = Object.getOwnPropertyDescriptor(request, 'input');
  let state: FiniteProgramCompetitionView['state'] = 'ready',
    reason: string | undefined,
    busy = false,
    next = 0,
    pending: string | undefined,
    terminal: FiniteProgramCompetitionResult | undefined,
    typedStop: FiniteProgramCompetitionView['stop'],
    owningNativeStop: OuterStop | undefined,
    incumbent: FiniteProgramPublishedSnapshot | undefined,
    lastReturnedPublication: FiniteProgramCompetitionView['lastReturnedPublication'];
  const rows: FiniteProgramRow[] = [],
    entries: NativeEntry[] = [],
    stops = new Set<string>();
  const consumed = new Set<number>(),
    attemptedWorlds = new Set<number>(),
    plans: CompetitionPlan[] = [],
    attempts: CompetitionAttempt<NativeSectionRulePlan>[] = [];
  const census = () =>
    chargeResourceOptimizationAcquisition(run, {
      ...(acquisition ? { acquisition } : {}),
      ...(retention ? { retention } : {}),
    });
  const charge = () => {
    const charged = census();
    if (charged.status !== 'charged') {
      const sourceChanged = charged.status === 'unsupported' && charged.code === 'acquisition-not-current';
      if (sourceChanged) invalidateResourceOptimizationContext(context);
      throw new OuterStop(sourceChanged ? 'source' : 'runtime', `${charged.code}: ${charged.reason}`);
    }
  };
  const locallyCancelled = () => state === 'cancelled';
  const assertCurrent = () => {
    // Audit before new guard work as well as afterward; a stopped wallet cannot hide later source work.
    if (acquisition || retention) charge();
    if (!resourceOptimizationCheckpoint(context))
      throw new OuterStop('runtime', `Shared run ${resourceOptimizationContextView(context).status}`);
    try {
      const currentInput = Object.getOwnPropertyDescriptor(request, 'input');
      if (
        !originalInputDescriptor ||
        !('value' in originalInputDescriptor) ||
        !currentInput ||
        !('value' in currentInput) ||
        currentInput.value !== originalInputDescriptor.value
      )
        throw Error('The original input reference was replaced');
      guard.assertUnchanged();
      if (acquisition) {
        const current = sectionPlanAcquisitionSourceFrame(acquisition);
        if (!frame || current !== frame || current.input !== original) throw Error('Original acquisition frame changed');
      }
    } catch (error) {
      invalidateResourceOptimizationContext(context);
      throw new OuterStop('source', String(error));
    }
    if (acquisition || retention) charge();
  };
  const stop = (error: unknown) => {
    // The parent still records authentic historical debit after a deadline, source failure or callback stop.
    try {
      const charged = census();
      if (charged.status === 'unsupported' && charged.code === 'acquisition-not-current') {
        invalidateResourceOptimizationContext(context);
        error = new OuterStop('source', charged.reason);
      }
    } catch (accountingError) {
      error = new OuterStop('runtime', `${String(error)}; acquisition accounting: ${String(accountingError)}`);
    }
    const status = resourceOptimizationContextView(context).status;
    state =
      state === 'cancelled'
        ? 'cancelled'
        : status === 'binding-changed'
          ? 'binding-changed'
          : status === 'cancelled'
            ? 'cancelled'
            : 'inconclusive';
    reason = error instanceof Error ? error.message : String(error);
    typedStop = { phase: error instanceof OuterStop ? error.kind : 'callback', reason };
    stops.add(reason);
  };
  try {
    const initialization = await runResourceOptimizationAcquisition(run, () => {
      if (
        Reflect.ownKeys(request).some(
          (key) => typeof key !== 'string' || !['input', 'run', 'acquisition', 'retention', 'onProgress'].includes(key),
        )
      )
        return { status: 'unsupported' as const, reason: 'An unqualified outer request cannot carry extra query commitments' };
      if (!originalInputDescriptor || !('value' in originalInputDescriptor))
        throw new OuterStop('source', 'The original input must be an own data property');
      guard = createFiniteMetadataGuard({ input: request.input, acquisition: request.acquisition, retention: request.retention });
      original = immutable(request.input);
      // The current native query profile has no named-method or performed-prefix commitments.
      if (original.method !== undefined && original.method !== 'synthetic')
        return { status: 'unsupported' as const, reason: 'The unqualified native query profile requires a synthetic method' };
      if (original.route !== undefined)
        return { status: 'unsupported' as const, reason: 'A qualified route requires its native query adapter' };
      retention = createFiniteCandidateRetentionLedger(assertCurrent, request.retention);
      charge();
      const created = createSectionPlanAcquisition(original, SECTION_AREA_PLANNERS, {
        ...request.acquisition,
        profile: 'section-area-cooperative-factors-v1',
      });
      guard.assertUnchanged();
      if (created.status !== 'ready') return { status: 'unsupported' as const, reason: `${created.status}: ${created.reason}` };
      acquisition = created.acquisition;
      frame = sectionPlanAcquisitionSourceFrame(acquisition);
      if (frame.input !== original) throw new OuterStop('source', 'Acquisition replaced the owned original input');
      assertCurrent();
      progress = acquisition.progress();
      factors = acquisition.factors();
      assertCurrent();
      return { status: 'ready' as const };
    });
    if (initialization.status !== 'ready') return initialization;
  } catch (error) {
    stop(error);
    acquisition?.cancel();
    return { status: 'inconclusive', reason: error instanceof Error ? error.message : String(error) };
  }
  // These values come only from the genuine factories above; they are never supplied as injectable authority ports.
  const producer = acquisition!,
    source = frame!,
    ledger = retention!;
  const view = (): FiniteProgramCompetitionView => {
    const accounting = resourceOptimizationRunAccounting(run);
    const currentSources = rows.filter((row) => row.sourceObservation === 'current').length;
    const presentDomains = rows.filter((row) => row.domain === 'present').length;
    const optimized = rows.filter(
      (row) => row.native?.mathematical?.completion === 'optimum' || row.native?.mathematical?.completion === 'infeasible',
    ).length;
    const published = rows.filter((row) => row.native?.publication !== undefined).length;
    return immutable({
      binding: resourceOptimizationContextView(context).binding,
      state,
      ...((reason ?? pending) ? { reason: reason ?? pending } : {}),
      ...(typedStop ? { stop: typedStop } : {}),
      acquisition: progress,
      coverage: {
        upstreamSeeds: progress.area.seedCoverage,
        areaContinuations: progress.area.generation,
        areaExhausted: progress.area.areaExhausted,
        auxiliaryOmissions: progress.area.auxiliaryOmissions,
        compositions: {
          available: factors.compositions.length,
          consumed: consumed.size,
          pending: Math.max(0, factors.compositions.length - consumed.size),
        },
        worlds: { declared: factors.worlds.length, attempted: attemptedWorlds.size },
        source: { currentObservations: currentSources, otherOrUnknown: rows.length - currentSources },
        domain: { present: presentDomains, absentOrUnknown: rows.length - presentDomains },
        proof: { optimized, open: rows.length - optimized },
        publication: { checked: published, absent: rows.length - published },
        query: 'unqualified-section-area' as const,
        finiteGlobalOptimality: 'not-certified' as const,
        currentTeachingCost: 'not-certified' as const,
      },
      rows,
      ...(incumbent ? { incumbent } : {}),
      ...(lastReturnedPublication ? { lastReturnedPublication } : {}),
      retained: { candidates: ledger.retained, encodedBytes: ledger.encodedBytes },
      accounting,
    });
  };
  const notify = () => {
    assertCurrent();
    try {
      request.onProgress?.(view());
    } finally {
      assertCurrent();
    }
  };
  const ownsTask = (task: PreparedSectionTask, descriptor: AreaCompositionDescriptor) => {
    assertCurrent();
    if (
      !ownsSectionPlanMaterialization(producer, task, descriptor.handle) ||
      task.input !== source.input ||
      task.question !== source.question ||
      task.context !== source.context ||
      task.plans.length !== 1
    ) {
      invalidateResourceOptimizationContext(context);
      throw new OuterStop('source', 'Materialization does not belong to this exact original request and composition');
    }
  };
  const readPublished = (world: ResourceOptimizationWorld, task: PreparedSectionTask, descriptor: AreaCompositionDescriptor) => {
    ownsTask(task, descriptor);
    const current = resourceOptimizationWorldView(world, run);
    ownsTask(task, descriptor);
    if (current.status !== 'current') throw new OuterStop('native', current.reason);
    if (current.task !== task) {
      invalidateResourceOptimizationContext(context);
      throw new OuterStop('source', 'Native world belongs to another materialized task');
    }
    const programView = current.programView,
      publicationView = current.publicationView,
      price = current.checkedPrice;
    if (!current.program || !current.publication || !current.domain || !current.witness || !programView || !publicationView || !price) {
      if (current.program || current.publication || programView || publicationView || price)
        throw new OuterStop('native', 'The published native tuple is incomplete');
      return { status: 'source-only' as const, current };
    }
    const prepared = task.plans[0];
    if (
      programView.task !== task ||
      programView.input !== source.input ||
      programView.snapshot !== prepared.snapshot ||
      programView.recipe !== prepared.recipe ||
      programView.plan.id !== prepared.recipe.id ||
      programView.plan.snapshot !== prepared.snapshot ||
      programView.context !== source.context ||
      programView.registry !== SECTION_RULES ||
      publicationView.program !== current.program ||
      publicationView.locale !== resourceOptimizationContextView(context).binding.locale ||
      programView.language !== 'acyclic-program-v1' ||
      publicationView.language !== 'acyclic-program-v1' ||
      price.metric !== METRIC ||
      price.language !== 'acyclic-program-v1' ||
      price.basis !== 'checked-used-resource-union' ||
      !Number.isSafeInteger(price.cost) ||
      price.cost < 0 ||
      current.view.publication?.cost !== price.cost ||
      publicationView.renderPlan.cost !== programView.proof.cost
    )
      throw new OuterStop('native', 'Current native program, publication, task and P0 price do not form one checked tuple');
    ownsTask(task, descriptor);
    return { status: 'published' as const, current, programView, publicationView, price };
  };
  const authenticate = (entry: NativeEntry) => {
    try {
      const fresh = readPublished(entry.world, entry.task, entry.descriptor);
      if (
        fresh.status !== 'published' ||
        fresh.current.domain !== entry.current.domain ||
        fresh.current.witness !== entry.current.witness ||
        fresh.current.program !== entry.current.program ||
        fresh.current.publication !== entry.current.publication ||
        fresh.programView.proof !== entry.programView.proof ||
        fresh.programView.candidate !== entry.programView.candidate ||
        fresh.programView.store !== entry.programView.store ||
        fresh.publicationView.renderPlan !== entry.publicationView.renderPlan ||
        fresh.publicationView.solution !== entry.publicationView.solution ||
        fresh.publicationView.evidence !== entry.publicationView.evidence ||
        fresh.price.cost !== entry.price.cost
      )
        throw new OuterStop('native', 'A retained native event differs from its current private receipt');
      return fresh;
    } catch (error) {
      if (error instanceof OuterStop) owningNativeStop = error;
      throw error;
    }
  };
  const entryFor = (plan: CompetitionPlan, proof: NativeSectionProgramView['proof']) => {
    const entry = entries.find((item) => item.plan === plan && item.programView.proof === proof);
    if (!entry) throw new OuterStop('native', 'The candidate has no private native receipt in this competition');
    return entry;
  };
  const objective: CompleteProofObjective = Object.freeze({
    id: METRIC,
    rank(plan: ObjectivePlan, proof: ReplayedProof, registry: RuleRegistry) {
      const entry = entries.find((item) => item.plan === plan && item.programView.proof === proof);
      if (!entry || registry !== SECTION_RULES) throw new OuterStop('native', 'The P0 objective has no bound published price');
      const fresh = authenticate(entry);
      return { cost: fresh.price.cost, signature: `${entry.composition.ordinal}:${proof.root.fact}` };
    },
  });
  const competitionRequest = (): CompetitionRequest<Rad, undefined, NativeSectionRulePlan> => ({
    plans,
    context: source.context,
    authority: SECTION_AUTHORITY,
    registry: SECTION_RULES,
    renderPolicy: createSectionRenderPolicy(plans.map((plan) => plan.snapshot)),
    completeObjective: objective,
    readValue(plan, claim) {
      const entry = entries.find((item) => item.plan === plan);
      if (!entry) throw new OuterStop('native', 'Value reader has no owned composition');
      return sectionAreaValue(entry.task.plans[0].recipe, claim);
    },
    equalValues: radEq,
    finalize(plan, proof, renderPlan) {
      const entry = entryFor(plan, proof),
        fresh = authenticate(entry);
      if (renderPlan !== fresh.publicationView.renderPlan) throw new OuterStop('native', 'Selected native render plan differs');
      return entry.publicationView;
    },
  });
  const candidates = (): CandidateAccounting => ({
    available: factors.compositions.length,
    attempted: consumed.size,
    completed: rows.length,
    batchSize: 1,
    budget: factors.compositions.length,
    capHit: consumed.size < factors.compositions.length || !progress.area.areaExhausted,
    unsearchedPlanIds: factors.compositions.filter((_descriptor, ordinal) => !consumed.has(ordinal)).map((descriptor) => descriptor.id),
  });
  // Prefix display and terminal adoption use the same existing reducer, never a local ranking shortcut.
  const selectPrefix = (): FiniteProgramPublishedSnapshot => {
    assertCurrent();
    if (!attempts.length) throw new OuterStop('native', 'No retained current published candidate');
    owningNativeStop = undefined;
    const selected = selectCheckedCompetition(competitionRequest(), {
      plans,
      context: source.context,
      attempts,
      candidates: candidates(),
      completeObjective: objective,
      finite: { stops, assertUnchanged: assertCurrent },
      finalCheck({ plan, found }) {
        const entry = entryFor(plan, found.proof),
          fresh = authenticate(entry);
        if (
          found.candidate !== fresh.programView.candidate ||
          found.store !== fresh.programView.store ||
          found.renderPlan !== fresh.publicationView.renderPlan
        )
          throw new OuterStop('native', 'Common selection changed the retained native tuple');
        // Fresh source/receipt authentication above; this is the issuer's original immutable proof, not a second replay.
        return { ok: true, proof: fresh.programView.proof };
      },
    });
    assertCurrent();
    if (owningNativeStop) throw owningNativeStop;
    if (selected.status !== 'selected') throw new OuterStop('native', `No current published candidate: ${selected.status}`);
    const entry = entries.find((item) => item.plan.id === selected.planId && item.programView.proof === selected.proof);
    if (!entry) throw new OuterStop('native', 'Common selector returned a foreign native candidate');
    const fresh = authenticate(entry);
    if (
      selected.candidate !== fresh.programView.candidate ||
      selected.store !== fresh.programView.store ||
      selected.snapshot !== fresh.programView.snapshot ||
      selected.renderPlan !== fresh.publicationView.renderPlan ||
      selected.finalized !== entry.publicationView ||
      selected.selection?.score !== fresh.price.cost
    )
      throw new OuterStop('native', 'Selected data do not match the original private source/program/publication and price');
    assertCurrent();
    const publication: ResourceOptimizationPublishedView = {
      metric: METRIC,
      cost: fresh.price.cost,
      locale: fresh.publicationView.locale,
      language: 'acyclic-program-v1',
      solution: fresh.publicationView.solution,
      evidence: fresh.publicationView.evidence,
      authority: 'checked-request-snapshot',
      optimality: fresh.current.view.publication!.optimality,
    };
    return immutable({
      authority: 'checked-original-request-snapshot',
      metric: METRIC,
      composition: entry.composition,
      price: fresh.price,
      publication,
      selection: selected.selection,
    });
  };
  const finish = (): FiniteProgramCompetitionResult => {
    if (terminal) return terminal;
    if (busy) throw Error('Cannot finish an active native world or acquisition operation');
    try {
      incumbent = selectPrefix();
      state = 'finished';
      terminal = immutable({ status: 'published-prefix', ...incumbent, view: view() });
    } catch (error) {
      stop(error);
      terminal = immutable({ status: 'inconclusive', reason: reason!, view: view() });
    }
    producer.cancel();
    entries.length = plans.length = attempts.length = 0;
    return terminal;
  };
  const advance = async (options: AdvanceOptions = {}, selection?: FiniteProgramComposition): Promise<FiniteProgramCompetitionView> => {
    options = advanceOptions(options);
    if (terminal || state === 'cancelled' || state === 'binding-changed' || state === 'inconclusive') return view();
    if (busy) throw Error('One shared run can advance only one composition at a time');
    busy = true;
    try {
      assertCurrent();
      pending = undefined;
      let ordinal = selection === undefined ? next : resolveDiagnosticSelection(selection, factors, consumed);
      await runResourceOptimizationAcquisition(run, () => {
        if (!factors.compositions[ordinal]) progress = producer.advance(options.acquisitionSupply ?? 64);
        progress = producer.progress();
        factors = producer.factors();
        assertCurrent();
      });
      if (selection !== undefined) ordinal = resolveDiagnosticSelection(selection, factors, consumed);
      const descriptor = factors.compositions[ordinal];
      if (!descriptor) {
        state = progress.area.areaExhausted ? 'exhausted' : 'pending';
        pending = progress.area.pending ?? progress.state;
        notify();
        return view();
      }
      const materialized = await runResourceOptimizationAcquisition(run, () => {
        const value = producer.materialize(descriptor.handle);
        progress = producer.progress();
        factors = producer.factors();
        return value;
      });
      assertCurrent();
      if (materialized.status === 'pending' || materialized.status === 'capacity') {
        state = 'pending';
        pending = materialized.reason;
        notify();
        return view();
      }
      const composition = compositionView(descriptor, ordinal);
      if (materialized.status === 'rejected') {
        rows.push({ ...composition, status: 'constructor-rejected', domain: 'unobserved', limitation: materialized.limitation });
        consumed.add(ordinal);
        while (consumed.has(next)) next++;
      } else {
        const task = materialized.task;
        ownsTask(task, descriptor);
        attemptedWorlds.add(descriptor.world);
        const rowIndex = rows.length;
        rows.push({ ...composition, status: 'native-interrupted', domain: 'unobserved' });
        consumed.add(ordinal);
        while (consumed.has(next)) next++;
        const executed = await runNativeSectionOptimizationWorld(run, {
          task,
          sourceLabel: `${ordinal}:${descriptor.id}`,
          decisionAllowance: options.decisionAllowance,
        });
        rows[rowIndex] = {
          ...composition,
          status: 'native-returned',
          native: nativeRowView(executed.view),
          sourceObservation: executed.view.sourceObservation,
          domain: 'unobserved',
        };
        // Preserve an issued original-bound output at a deadline; an explicitly cancelled reply cannot replace display state.
        const cancelledReply = locallyCancelled() || resourceOptimizationContextView(context).status === 'cancelled';
        if (!cancelledReply && executed.view.publication)
          lastReturnedPublication = immutable({ composition, publication: executed.view.publication });
        ownsTask(task, descriptor);
        const observed = readPublished(executed.world, task, descriptor);
        rows[rowIndex] = {
          ...rows[rowIndex],
          sourceObservation: observed.current.view.sourceObservation,
          domain: observed.current.domain ? 'present' : 'absent',
        };
        const published = observed.status === 'published' ? observed : undefined;
        let retentionStatus: FiniteProgramRow['retention'], retentionReason: string | undefined;
        if (published) {
          const recipe = task.plans[0].recipe;
          const plan: CompetitionPlan = Object.freeze({
            id: `composition:${composition.ordinal}:${recipe.id}`,
            snapshot: published.programView.snapshot,
            rules: published.programView.registry,
            goal: (claim: Claim) => sectionAreaValue(recipe, claim) !== null,
            goalPolicy: sectionGoalPolicy(published.programView.snapshot, source.context),
          });
          const entry: NativeEntry = { ...published, composition, descriptor, task, world: executed.world, plan };
          entries.push(entry);
          plans.push(plan);
          owningNativeStop = undefined;
          const retained = retainFiniteCandidate({
            request: { registry: SECTION_RULES, renderPolicy: createSectionRenderPolicy([plan.snapshot]) },
            plan,
            event: { candidate: published.programView.candidate, store: published.programView.store, proof: published.programView.proof },
            objective,
            state: ledger,
            render: () => authenticate(entry).publicationView.renderPlan,
          });
          retentionStatus = retained.status === 'render-error' ? 'stopped' : retained.status;
          retentionReason =
            retained.status === 'render-error' ? String(retained.error) : retained.status === 'retained' ? undefined : retained.reason;
          rows[rowIndex] = { ...rows[rowIndex], retention: retentionStatus, ...(retentionReason ? { reason: retentionReason } : {}) };
          charge();
          if (retained.status === 'retained')
            attempts.push({
              id: plan.id,
              allocatedLimits: published.programView.validationLimits,
              found: { status: 'proved', ...retained.completedGoal, stats: zeroLegacySearchStats(), search: 'bounded' },
            });
          else if (retained.status !== 'rejected') {
            rows[rowIndex] = { ...rows[rowIndex], retention: retentionStatus, reason: retentionReason };
            if (owningNativeStop) throw owningNativeStop;
            if (retained.status === 'render-error') throw retained.error;
            throw new OuterStop('retention', retained.reason);
          }
        }
        rows[rowIndex] = {
          ...rows[rowIndex],
          ...(retentionStatus ? { retention: retentionStatus } : {}),
          ...(retentionReason ? { reason: retentionReason } : {}),
        };
      }
      if (attempts.length) incumbent = selectPrefix();
      state = progress.area.areaExhausted && consumed.size === factors.compositions.length ? 'exhausted' : 'ready';
      notify();
    } catch (error) {
      stop(error);
    } finally {
      busy = false;
    }
    return view();
  };
  const competition: FiniteProgramCompetition = Object.freeze({
    advance: (options: AdvanceOptions = {}) => advance(options),
    async grant(allowance: Partial<AreaAcquisitionLimits>) {
      if (terminal || state === 'cancelled' || state === 'binding-changed' || state === 'inconclusive') return view();
      if (busy) throw Error('Cannot grant during an active native world or acquisition operation');
      busy = true;
      try {
        await runResourceOptimizationAcquisition(run, () => {
          assertCurrent();
          progress = producer.grant(allowance);
          factors = producer.factors();
          assertCurrent();
        });
        state = 'ready';
        pending = undefined;
        notify();
      } catch (error) {
        stop(error);
      } finally {
        busy = false;
      }
      return view();
    },
    view,
    finish,
    cancel() {
      if (!terminal) {
        state = 'cancelled';
        reason = 'Outer competition cancelled';
        stops.add(reason);
        typedStop = { phase: 'runtime', reason };
        invalidateResourceOptimizationContext(context);
        progress = producer.cancel();
      }
      return view();
    },
  });
  diagnosticFrontiers.set(
    competition,
    Object.freeze({
      inventory() {
        assertCurrent();
        return immutable(factors.compositions.map(compositionView));
      },
      async acquire(supply: number) {
        if (typeof supply !== 'number' || !Number.isSafeInteger(supply) || supply < 0) throw Error('Invalid diagnostic acquisition supply');
        const options = advanceOptions({ acquisitionSupply: supply });
        if (terminal || state === 'cancelled' || state === 'binding-changed' || state === 'inconclusive') return view();
        if (busy) throw Error('One shared run already owns an acquisition or world operation');
        busy = true;
        try {
          await runResourceOptimizationAcquisition(run, () => {
            assertCurrent();
            progress = producer.advance(options.acquisitionSupply);
            factors = producer.factors();
            assertCurrent();
          });
          state = progress.area.areaExhausted && consumed.size === factors.compositions.length ? 'exhausted' : 'ready';
          notify();
        } catch (error) {
          stop(error);
        } finally {
          busy = false;
        }
        return view();
      },
      async advance(selection: FiniteProgramComposition, options: AdvanceOptions = {}) {
        assertCurrent();
        resolveDiagnosticSelection(selection, factors, consumed);
        return advance(options, selection);
      },
    }),
  );
  return Object.freeze({ status: 'ready', competition });
}
