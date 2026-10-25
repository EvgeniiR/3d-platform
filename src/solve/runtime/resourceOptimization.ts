/** One worker-local lifetime for finite resource optimization; views carry no proof authority. */
import { appLocale } from '../../i18n/locale';
import { EXPLORATION_LIMITS } from '../exploration/types';
import { finiteMetadataEnvelope, FINITE_CATALOGUE_LIMITS } from '../claim/finitePlanCatalogue';
import { immutable } from '../claim/identity';
import { searchLimits } from '../claim/replay';
import { SYMBOLIC_LIMITS, type SymbolicLimits } from '../claim/boundedCnf';
import { QUALIFIED_DEMAND_LIMITS } from '../claim/qualifiedDemand';
import { QUALIFIED_WITNESS_LIMITS } from '../claim/qualifiedDemandWitness';
import {
  RESOURCE_CLOSURE_METRIC,
  RESOURCE_CLOSURE_LIMITS,
  RESOURCE_CLOSURE_FINALIZE_WORK,
  createResourceClosureOracle,
  resourceClosureProblemView,
  resourceClosureWitnessView,
  type ResourceClosureProblem,
  type ResourceClosureWitness,
  type ResourceClosureStats,
  type ResourceClosureLimits,
} from '../claim/resourceClosure';
import {
  RESOURCE_CLOSURE_ENCODING_WORK,
  compileResourceClosureDecision,
  decodeResourceClosureAssignment,
  type ResourceClosureEncodingStats,
  type ResourceClosureDecodeStats,
} from '../claim/resourceClosureEncoding';
import {
  NATIVE_BOX_PROGRAM_PROFILE,
  NATIVE_BOX_PROGRAM_SOURCE_LIMITS,
  createNativeBoxProgramSource,
  nativeBoxProgramSourceDescriptorView,
  nativeBoxProgramSourceStats,
  type NativeBoxProgramSource,
  type NativeBoxProgramSourceLimits,
  type NativeBoxProgramSourceStats,
} from '../sections/nativeBoxProgramSource';
import {
  NATIVE_PROGRAM_MATERIALIZE_LIMITS,
  nativeProgramRawKey,
  type NativeProgramMaterializationLimits,
} from '../sections/nativeProgramCatalogue';
import {
  NATIVE_SECTION_DOMAIN_LIMITS,
  createNativeSectionDomain,
  nativeSectionDomainView,
  checkNativeSectionDomainWitness,
  type NativeSectionDomain,
  type NativeSectionDomainOptions,
  type NativeSectionDomainStats,
  type NativeSectionDomainView,
} from '../sections/nativeSectionDomain';
import {
  nativeSectionProgramView,
  nativeSectionProgramStats,
  checkNativeSectionProgram,
  NativeSectionProgramInterruption,
  type CheckedSectionProgram,
  type NativeSectionProgramStats,
  type NativeSectionProgramView,
  type NativeSectionProgramRequest,
} from '../sections/nativeSectionProgram';
import {
  createQualifiedNativeSectionQuery,
  sealQualifiedNativeSectionPrefix,
  sealQualifiedNativeSectionCommitment,
  qualifiedNativeSectionCapabilities,
  qualifiedNativeSectionDomainBinding,
  qualifiedNativeSectionDomainView,
  qualifiedNativeSectionProgramView,
  qualifiedNativeSectionSourceStatistics,
  qualifiedNativeSectionSourceTracksProgram,
  type QualifiedNativeSectionDomain,
  type QualifiedNativeSectionOptions,
  type QualifiedNativeSectionStatistics,
  type CheckedQualifiedNativeSectionProgram,
} from '../sections/qualifiedNativeSection';
import {
  createQualifiedNativeSectionResourceDomain,
  qualifiedNativeSectionResourceDomainView,
  qualifiedNativeSectionResourceDomainStatistics,
  checkQualifiedNativeSectionResourceWitness,
  type QualifiedNativeSectionResourceDomain,
  type QualifiedNativeSectionResourceStatistics,
} from '../sections/qualifiedNativeSectionResource';
import {
  prepareNativeSectionExplorationSource,
  NATIVE_SECTION_EXPLORATION_SELECTION_WORK,
  NATIVE_SECTION_EXPLORATION_ACQUISITION_LIMITS,
} from '../sections/nativeSectionExplorationSource';
import {
  publishNativeSectionProgram,
  nativeSectionPublicationView,
  type NativeSectionPublication,
  type NativeSectionPublicationView,
} from '../sections/finalize';
import {
  NATIVE_SECTION_PUBLICATION_LIMITS,
  type NativeSectionPublicationLimits,
  type NativeSectionPublicationStats,
} from '../sections/nativeSectionPublicationBudget';
import {
  nativeSectionRuleActionRequirements,
  presentNativeSectionRuleAction,
  nativeSectionRuleActionView,
  type AuditedNativeSectionRuleAction,
} from '../sections/nativeSectionRuleAction';
import { prepareSection, type PreparedSectionTask } from '../sections/prepare';
import type { SectionPlanAcquisition } from '../sections/planAcquisition';
import { SECTION_AREA_PLANNERS } from '../sections/registry';
import { BROWSER_SAT_LIMITS, browserSatUnsatReceipt, runBrowserSatDecision, type BrowserSatLedger } from './browserSat';
import {
  createResourceOptimizationAcquisitionLedger,
  chargeResourceOptimizationAcquisitionLedger,
  resourceOptimizationAcquisitionLedgerView,
  type ResourceOptimizationAcquisitionCharge,
  type ResourceOptimizationAcquisitionChargeResult,
  type ResourceOptimizationAcquisitionLedger,
} from './resourceOptimizationAcquisition';
import {
  RESOURCE_OPTIMIZATION_MAXIMUM_WALL_MILLISECONDS,
  RESOURCE_OPTIMIZATION_MAXIMUM_DECISIONS,
  RESOURCE_OPTIMIZATION_PHASES,
  type ResourceOptimizationBinding,
  type ResourceOptimizationContext,
  type ResourceOptimizationContextView,
  type ResourceOptimizationPhase,
  type ResourceOptimizationPhaseLedger,
  type ResourceOptimizationStop,
  type NativeSectionOptimizationRequest,
  type ResourceOptimizationView,
  type ResourceOptimizationLimits,
  type ResourceOptimizationFailure,
  type ResourceOptimizationScope,
  type ResourceOptimizationMathematicalView,
  type ResourceOptimizationPublishedView,
  type ResourceOptimizationNativeAttempt,
  type ResourceOptimizationDecisionView,
  type ResourceOptimizationAcquisition,
  type ResourceOptimizationAccounting,
  type NativeSectionOptimizationRunRequest,
  type QualifiedNativeSectionExecutionRunRequest,
  type QualifiedNativeSectionAttemptLimits,
  type NativeSectionOptimizationWorldRequest,
  type ResourceOptimizationRun,
  type ResourceOptimizationWorld,
  type ResourceOptimizationWorldExecution,
  type ResourceOptimizationWorldObservation,
  type ResourceOptimizationWorldDelivery,
  type NativeSectionOptimizationJob,
} from './resourceOptimizationTypes';

export { RESOURCE_OPTIMIZATION_MAXIMUM_WALL_MILLISECONDS } from './resourceOptimizationTypes';
export type {
  NativeSectionOptimizationRequest,
  ResourceOptimizationBinding,
  ResourceOptimizationContext,
  ResourceOptimizationContextView,
  ResourceOptimizationPhase,
  ResourceOptimizationView,
} from './resourceOptimizationTypes';

interface OwnedContext {
  readonly binding: ResourceOptimizationBinding;
  readonly started: number;
  readonly deadline: number;
  readonly wallMilliseconds: number;
  readonly signal?: AbortSignal;
  readonly phases: Record<
    ResourceOptimizationPhase,
    { -readonly [K in keyof ResourceOptimizationPhaseLedger]: ResourceOptimizationPhaseLedger[K] }
  >;
  observed: number;
  stop?: ResourceOptimizationStop;
}

const contexts = new WeakMap<ResourceOptimizationContext, OwnedContext>();
const natural = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

/** Start before acquisition or admission; tightening a child stage never restarts this deadline. */
export function createResourceOptimizationContext(options: {
  readonly binding: ResourceOptimizationBinding;
  readonly wallMilliseconds: number;
  /** Absolute monotonic timestamp captured by the service before posting the worker command. */
  readonly deadlineAt?: number;
  readonly signal?: AbortSignal;
}):
  | { readonly status: 'ready'; readonly context: ResourceOptimizationContext }
  | { readonly status: 'unsupported'; readonly reason: string } {
  const { binding, wallMilliseconds, deadlineAt, signal } = options;
  if (
    !binding ||
    typeof binding.requestKey !== 'string' ||
    !binding.requestKey.length ||
    binding.requestKey.length > 1_000_000 ||
    !natural(binding.workerEpoch) ||
    !natural(binding.sequence) ||
    !['ru', 'en'].includes(binding.locale) ||
    !Number.isFinite(wallMilliseconds) ||
    wallMilliseconds < 0 ||
    wallMilliseconds > RESOURCE_OPTIMIZATION_MAXIMUM_WALL_MILLISECONDS ||
    (deadlineAt !== undefined && !Number.isFinite(deadlineAt))
  )
    return { status: 'unsupported', reason: 'Invalid finite optimization binding or deadline' };
  if (binding.locale !== appLocale()) return { status: 'unsupported', reason: 'Finite optimization locale is not current' };
  const observed = performance.now();
  const deadline = Math.min(observed + wallMilliseconds, deadlineAt === undefined ? Infinity : deadlineAt - performance.timeOrigin);
  const started = deadline - wallMilliseconds;
  const context = Object.freeze({}) as ResourceOptimizationContext;
  contexts.set(context, {
    binding: Object.freeze({
      requestKey: binding.requestKey,
      workerEpoch: binding.workerEpoch,
      sequence: binding.sequence,
      locale: binding.locale,
    }),
    started,
    deadline,
    wallMilliseconds,
    signal,
    phases: Object.fromEntries(
      RESOURCE_OPTIMIZATION_PHASES.map((phase) => [
        phase,
        {
          calls: 0,
          completed: 0,
          interrupted: 0,
          failed: 0,
          wallMilliseconds: 0,
        },
      ]),
    ) as OwnedContext['phases'],
    observed,
  });
  return Object.freeze({ status: 'ready', context });
}

function ownedContext(context: ResourceOptimizationContext): OwnedContext {
  const owned = contexts.get(context);
  if (!owned) throw Error('Foreign finite optimization context');
  return owned;
}

function observeContext(owned: OwnedContext): number {
  const now = Math.max(owned.observed, performance.now());
  owned.observed = now;
  if (owned.binding.locale !== appLocale()) owned.stop = 'binding-changed';
  else if (!owned.stop) {
    if (owned.signal?.aborted) owned.stop = 'cancelled';
    else if (now >= owned.deadline) owned.stop = 'deadline';
  }
  return now;
}

/** Cheap cooperative checkpoint; native source/receipt authentication stays in its issuer. */
export function resourceOptimizationCheckpoint(context: ResourceOptimizationContext): boolean {
  const owned = ownedContext(context);
  observeContext(owned);
  return !owned.stop;
}

/** A source or request replacement is permanent even if its labels later happen to match again. */
export function invalidateResourceOptimizationContext(context: ResourceOptimizationContext): void {
  const owned = ownedContext(context);
  observeContext(owned);
  owned.stop = 'binding-changed';
}

function snapshotContext(owned: OwnedContext, now = owned.observed): ResourceOptimizationContextView {
  const phases = {} as Record<ResourceOptimizationPhase, ResourceOptimizationPhaseLedger>;
  for (const phase of RESOURCE_OPTIMIZATION_PHASES) phases[phase] = Object.freeze({ ...owned.phases[phase] });
  return Object.freeze({
    binding: owned.binding,
    wallMilliseconds: owned.wallMilliseconds,
    elapsedMilliseconds: Math.max(0, now - owned.started),
    remainingMilliseconds: owned.stop ? 0 : Math.max(0, owned.deadline - now),
    status: owned.stop ?? 'active',
    phases: Object.freeze(phases),
  });
}

export function resourceOptimizationContextView(context: ResourceOptimizationContext): ResourceOptimizationContextView {
  const owned = ownedContext(context);
  return snapshotContext(owned, observeContext(owned));
}

class ResourceOptimizationInterruption extends Error {
  constructor(readonly reason: ResourceOptimizationStop) {
    super(`Finite optimization ${reason}`);
  }
}

/** Accounting only: callers still authenticate all native/program/runtime receipts themselves. */
export async function runResourceOptimizationPhase<T>(
  context: ResourceOptimizationContext,
  phase: ResourceOptimizationPhase,
  operation: () => T | Promise<T>,
): Promise<T> {
  const owned = ownedContext(context);
  const started = observeContext(owned);
  if (owned.stop) throw new ResourceOptimizationInterruption(owned.stop);
  const ledger = owned.phases[phase];
  if (!ledger) throw Error('Unknown finite optimization phase');
  ledger.calls++;
  try {
    const result = await operation();
    observeContext(owned);
    if (owned.stop) throw new ResourceOptimizationInterruption(owned.stop);
    ledger.completed++;
    return result;
  } catch (error) {
    observeContext(owned);
    if (owned.stop) {
      ledger.interrupted++;
      throw new ResourceOptimizationInterruption(owned.stop);
    }
    ledger.failed++;
    throw error;
  } finally {
    ledger.wallMilliseconds += Math.max(0, observeContext(owned) - started);
  }
}

interface ResourceSearchLimits {
  readonly decisions: number;
  readonly compilation: SymbolicLimits;
  readonly compilationWork: number;
  readonly decodingWork: number;
  readonly decodingBytes: number;
  readonly finalizeWork: number;
  readonly runtimeSlices: number;
  readonly proofBytes: number;
  readonly runtimeWallMilliseconds: number;
  readonly conflictsPerSlice: number;
  readonly decisionsPerSlice: number;
  readonly closureLimits?: Partial<ResourceClosureLimits>;
}
const RESOURCE_SEARCH_LIMITS: ResourceSearchLimits = Object.freeze({
  decisions: RESOURCE_OPTIMIZATION_MAXIMUM_DECISIONS,
  compilation: SYMBOLIC_LIMITS,
  compilationWork: RESOURCE_CLOSURE_ENCODING_WORK,
  decodingWork: RESOURCE_CLOSURE_LIMITS.work,
  decodingBytes: RESOURCE_CLOSURE_LIMITS.bytes,
  finalizeWork: RESOURCE_CLOSURE_FINALIZE_WORK,
  runtimeSlices: BROWSER_SAT_LIMITS.maxSlices,
  proofBytes: BROWSER_SAT_LIMITS.proofBytes,
  runtimeWallMilliseconds: BROWSER_SAT_LIMITS.wallMilliseconds,
  conflictsPerSlice: BROWSER_SAT_LIMITS.conflictsPerSlice,
  decisionsPerSlice: BROWSER_SAT_LIMITS.decisionsPerSlice,
});
interface ResourceSearchCounters {
  readonly compilation: SymbolicLimits;
  readonly compilationWork: number;
  readonly decodingWork: number;
  readonly decodingBytes: number;
  readonly finalizeWork: number;
  readonly runtimeSlices: number;
  readonly proofBytes: number;
  readonly modelBytes: number;
  readonly wasmBytesPeak: number;
  readonly explicitJsBufferBytesPeak: number;
}
interface ResourceSearchDecision {
  readonly maximumCost: number;
  readonly status: 'sat' | 'checked-unsat' | 'inconclusive' | 'verification-failed';
  readonly reason?: string;
  readonly compilation?: ResourceClosureEncodingStats;
  readonly runtime?: BrowserSatLedger;
  readonly decode?: ResourceClosureDecodeStats;
  readonly checkedCost?: number;
}
interface ResourceSearchView {
  readonly metric: 'captured-ground-rule-count-v1';
  readonly depth: number;
  readonly lowerBound?: number;
  readonly lowerEvidence: 'nonnegative-unit-prices' | 'checked-cnf-unsat';
  readonly upperBound?: number;
  readonly status: 'open' | 'optimum' | 'infeasible' | 'no-incumbent' | 'invalidated';
  readonly stop?: string;
  readonly failure?: ResourceOptimizationFailure;
  readonly counters: ResourceSearchCounters;
  readonly decisions: readonly ResourceSearchDecision[];
}
interface ResourceSearchResult {
  readonly view: ResourceSearchView;
  readonly witness?: ResourceClosureWitness;
}

/** This internal routine grants P0 data authority only; native delivery remains in its caller. */
async function searchResourceProblem(request: {
  readonly context: ResourceOptimizationContext;
  readonly problem: ResourceClosureProblem;
  readonly limits: ResourceSearchLimits;
  readonly seed?: ResourceClosureWitness;
  /** Calls the genuine native-domain getter; success is not inferred from a callback boolean. */
  readonly assertCurrent: () => void;
  readonly candidate: (witness: ResourceClosureWitness) => Promise<void>;
  readonly progress: (view: ResourceSearchView) => void | Promise<void>;
}): Promise<ResourceSearchResult> {
  const { context, problem, limits } = request;
  const source = resourceClosureProblemView(problem);
  if (
    source.metric !== RESOURCE_CLOSURE_METRIC ||
    source.goalContract !== 'unqualified-raw-roots' ||
    ('profile' in source && source.profile !== 'raw-unit-full-bundle-v1')
  )
    throw Error('The native section optimizer requires the unqualified raw unit profile');
  let lowerBound = 0;
  let lowerEvidence: ResourceSearchView['lowerEvidence'] = 'nonnegative-unit-prices';
  let witness: ResourceClosureWitness | undefined;
  let infeasible = false;
  let stop: string | undefined;
  let operationalFailure: ResourceOptimizationFailure | undefined;
  const compilation = { variables: 0, clauses: 0, literals: 0, bytes: 0 };
  const spent = {
    compilationWork: 0,
    decodingWork: 0,
    decodingBytes: 0,
    finalizeWork: 0,
    runtimeSlices: 0,
    proofBytes: 0,
    modelBytes: 0,
    wasmBytesPeak: 0,
    explicitJsBufferBytesPeak: 0,
  };
  const decisions: ResourceSearchDecision[] = [];
  const checkpoint = () => resourceOptimizationCheckpoint(context);
  const guard = () => {
    request.assertCurrent();
    const view = resourceOptimizationContextView(context);
    if (view.status !== 'active') throw new ResourceOptimizationInterruption(view.status);
  };
  const view = (): ResourceSearchView => {
    const current = resourceOptimizationContextView(context);
    const invalidated = current.status === 'binding-changed';
    return Object.freeze({
      metric: RESOURCE_CLOSURE_METRIC,
      depth: source.depth,
      ...(!invalidated ? { lowerBound } : {}),
      lowerEvidence,
      ...(!invalidated && witness ? { upperBound: witness.cost } : {}),
      status: invalidated
        ? 'invalidated'
        : infeasible
          ? 'infeasible'
          : !witness
            ? 'no-incumbent'
            : lowerBound === witness.cost
              ? 'optimum'
              : 'open',
      ...(stop ? { stop } : {}),
      ...(operationalFailure ? { failure: operationalFailure } : {}),
      counters: Object.freeze({ compilation: Object.freeze({ ...compilation }), ...spent }),
      decisions: Object.freeze([...decisions]),
    });
  };
  const announce = async () => {
    guard();
    await request.progress(view());
    guard();
  };
  const closureOptions = () => ({
    limits: {
      ...limits.closureLimits,
      work: Math.min(limits.closureLimits?.work ?? limits.decodingWork, limits.decodingWork - spent.decodingWork),
      bytes: Math.min(limits.closureLimits?.bytes ?? limits.decodingBytes, limits.decodingBytes - spent.decodingBytes),
    },
    finalizeWork: limits.finalizeWork - spent.finalizeWork,
    checkpoint,
  });
  const chargeEncoding = (stats: ResourceClosureEncodingStats | undefined) => {
    if (!stats) return;
    spent.compilationWork += stats.work;
    for (const key of Object.keys(compilation) as (keyof SymbolicLimits)[]) compilation[key] += stats.cnf[key];
  };
  const chargeDecode = (stats: ResourceClosureDecodeStats) => {
    spent.decodingWork += stats.work;
    spent.decodingBytes += stats.bytes;
    spent.finalizeWork += stats.closure?.finalizeWork ?? 0;
  };
  const chargeRuntime = (ledger: BrowserSatLedger) => {
    spent.runtimeSlices += ledger.slices;
    spent.proofBytes += ledger.proofBytes;
    spent.modelBytes += ledger.modelBytes;
    spent.wasmBytesPeak = Math.max(spent.wasmBytesPeak, ledger.wasmMemoryBytes);
    spent.explicitJsBufferBytesPeak = Math.max(spent.explicitJsBufferBytesPeak, ledger.jsBufferBytesPeak);
  };
  try {
    guard();
    if (request.seed) witness = resourceClosureWitnessView(problem, request.seed);
    else {
      const before = { work: spent.decodingWork, bytes: spent.decodingBytes, finalize: spent.finalizeWork };
      const chargeClosure = (stats: ResourceClosureStats) => {
        spent.decodingWork = before.work + stats.work;
        spent.decodingBytes = before.bytes + stats.bytes;
        spent.finalizeWork = before.finalize + stats.finalizeWork;
      };
      const seeded = await runResourceOptimizationPhase(context, 'initial-witness', async () => {
        const created = createResourceClosureOracle(problem, source.resources, closureOptions());
        chargeClosure(created.stats);
        if (created.status !== 'running') return created;
        let result = created.oracle.advance(2048);
        chargeClosure(result.stats);
        while (result.status === 'running') {
          guard();
          await new Promise<void>((resolve) => setTimeout(resolve, 0));
          guard();
          result = created.oracle.advance(2048);
          chargeClosure(result.stats);
        }
        return result;
      });
      guard();
      if (seeded.status === 'infeasible') infeasible = true;
      else if (seeded.status === 'feasible') witness = resourceClosureWitnessView(problem, seeded.witness);
      else stop = `initial-witness:${seeded.reason}`;
    }
    if (witness) {
      await announce();
      guard();
      await request.candidate(witness);
      guard();
    }
    await announce();
    while (witness && lowerBound < witness.cost && decisions.length < limits.decisions) {
      guard();
      const maximumCost = lowerBound + Math.floor((witness.cost - 1 - lowerBound) / 2);
      const compiled = await runResourceOptimizationPhase(context, 'compile', () => {
        const result = compileResourceClosureDecision(
          problem,
          {
            maximumCost,
            generation: resourceOptimizationContextView(context).binding.sequence,
          },
          {
            limits: Object.fromEntries(
              (Object.keys(compilation) as (keyof SymbolicLimits)[]).map((key) => [key, limits.compilation[key] - compilation[key]]),
            ) as unknown as SymbolicLimits,
            work: limits.compilationWork - spent.compilationWork,
            checkpoint,
          },
        );
        chargeEncoding(result.stats);
        return result;
      });
      guard();
      if (compiled.status !== 'compiled') {
        stop = `compilation:${compiled.reason}`;
        decisions.push(Object.freeze({ maximumCost, status: 'inconclusive', reason: stop, compilation: compiled.stats }));
        break;
      }
      const remainingSlices = limits.runtimeSlices - spent.runtimeSlices;
      if (!remainingSlices) {
        stop = 'runtime:slices';
        decisions.push(Object.freeze({ maximumCost, status: 'inconclusive', reason: stop, compilation: compiled.stats }));
        break;
      }
      const runtime = await runResourceOptimizationPhase(context, 'runtime', async () => {
        const result = await runBrowserSatDecision(compiled.decision, {
          wallMilliseconds: Math.min(limits.runtimeWallMilliseconds, resourceOptimizationContextView(context).remainingMilliseconds),
          maxSlices: remainingSlices,
          conflictsPerSlice: limits.conflictsPerSlice,
          decisionsPerSlice: limits.decisionsPerSlice,
          proofBytes: limits.proofBytes - spent.proofBytes,
          signal: ownedContext(context).signal,
        });
        chargeRuntime(result.ledger);
        return result;
      });
      guard();
      if (runtime.status === 'checked-unsat') {
        const receipt = browserSatUnsatReceipt(runtime.receipt, compiled.decision);
        guard();
        if (!receipt || receipt.binding.maximumCost !== maximumCost || receipt.binding.problemIdentity !== problem.identity) {
          stop = 'runtime:unverified-unsat';
          decisions.push(
            Object.freeze({
              maximumCost,
              status: 'verification-failed',
              reason: stop,
              compilation: compiled.stats,
              runtime: runtime.ledger,
            }),
          );
          break;
        }
        lowerBound = maximumCost + 1;
        lowerEvidence = 'checked-cnf-unsat';
        decisions.push(Object.freeze({ maximumCost, status: 'checked-unsat', compilation: compiled.stats, runtime: runtime.ledger }));
      } else if (runtime.status === 'sat') {
        const decoded = await runResourceOptimizationPhase(context, 'decode', () => {
          const result = decodeResourceClosureAssignment(compiled.decision, runtime.model, {
            work: limits.decodingWork - spent.decodingWork,
            bytes: limits.decodingBytes - spent.decodingBytes,
            finalizeWork: limits.finalizeWork - spent.finalizeWork,
            closureLimits: limits.closureLimits,
            checkpoint,
          });
          chargeDecode(result.stats);
          return result;
        });
        guard();
        if (decoded.status !== 'feasible') {
          stop = `decode:${decoded.reason}`;
          decisions.push(
            Object.freeze({
              maximumCost,
              status: 'verification-failed',
              reason: stop,
              compilation: compiled.stats,
              runtime: runtime.ledger,
              decode: decoded.stats,
            }),
          );
          break;
        }
        const next = resourceClosureWitnessView(problem, decoded.witness);
        if (next.cost < lowerBound || next.cost > maximumCost || next.cost >= witness.cost) {
          stop = 'bounds:inconsistent-checked-candidate';
          // A conflicting pair of certificates cannot remain a certified interval.
          lowerBound = 0;
          lowerEvidence = 'nonnegative-unit-prices';
          if (next.cost < witness.cost) witness = next;
          decisions.push(
            Object.freeze({
              maximumCost,
              status: 'verification-failed',
              reason: stop,
              compilation: compiled.stats,
              runtime: runtime.ledger,
              decode: decoded.stats,
            }),
          );
          break;
        }
        witness = next;
        decisions.push(
          Object.freeze({
            maximumCost,
            status: 'sat',
            checkedCost: witness.cost,
            compilation: compiled.stats,
            runtime: runtime.ledger,
            decode: decoded.stats,
          }),
        );
        await announce();
        // A native/publication refusal of this wire cannot become any paid-set constraint.
        await request.candidate(witness);
        guard();
      } else {
        stop = `runtime:${runtime.reason}`;
        decisions.push(
          Object.freeze({ maximumCost, status: 'inconclusive', reason: stop, compilation: compiled.stats, runtime: runtime.ledger }),
        );
        break;
      }
      await announce();
    }
    if (witness && lowerBound < witness.cost && !stop) stop = 'decision-budget';
    guard();
  } catch (error) {
    const state = resourceOptimizationContextView(context);
    if (error instanceof ResourceExecutionFailure) operationalFailure = error.failure;
    const diagnostic = error instanceof Error ? error.message.slice(0, 512) : 'Unknown operation failure';
    stop = state.status !== 'active' ? state.status : `verification-or-callback-failure:${diagnostic}`;
  }
  // The production wrapper performs the final genuine source/locale authentication.
  return Object.freeze({
    view: view(),
    ...(resourceOptimizationContextView(context).status !== 'binding-changed' && witness ? { witness } : {}),
  });
}

type MutableNumbers<T> = { -readonly [K in keyof T]: number };
type WorkPair = { readonly work: number; readonly bytes: number };
// Every phase of one command shares these attempts; the next command owns a fresh wallet.
const QUALIFIED_COMMAND_ATTEMPTS = EXPLORATION_LIMITS.jobs;
const scaledWorkPair = (limit: WorkPair, count: number): WorkPair => ({ work: limit.work * count, bytes: limit.bytes * count });
const QUALIFICATION_LIMITS = Object.freeze({
  // One command reauthenticates several retained frames; each issuer keeps its tighter per-operation guard.
  capture: Object.freeze({ work: FINITE_CATALOGUE_LIMITS.guardWork, bytes: FINITE_CATALOGUE_LIMITS.guardBytes }),
  compiler: Object.freeze({ work: QUALIFIED_DEMAND_LIMITS.work, bytes: QUALIFIED_DEMAND_LIMITS.bytes }),
  erasure: Object.freeze({ work: QUALIFIED_WITNESS_LIMITS.work, bytes: QUALIFIED_WITNESS_LIMITS.bytes }),
  monitor: Object.freeze({ work: QUALIFIED_WITNESS_LIMITS.work, bytes: QUALIFIED_WITNESS_LIMITS.bytes }),
  conversion: Object.freeze({ work: QUALIFIED_DEMAND_LIMITS.work, bytes: QUALIFIED_DEMAND_LIMITS.bytes }),
  adapter: Object.freeze({ work: RESOURCE_CLOSURE_LIMITS.work, bytes: RESOURCE_CLOSURE_LIMITS.bytes }),
});
type QualificationCounters = { [K in keyof typeof QUALIFICATION_LIMITS]: { work: number; bytes: number } };
interface ResourceExecutionLimits {
  readonly source: NativeBoxProgramSourceLimits;
  readonly domain: { readonly work: number; readonly bytes: number };
  readonly admission: ResourceClosureLimits;
  readonly search: ResourceSearchLimits;
  readonly materialization: NativeProgramMaterializationLimits;
  readonly native: {
    readonly work: number;
    readonly metadataFields: number;
    readonly metadataBytes: number;
    readonly replayOperations: number;
  };
  readonly publication: NativeSectionPublicationLimits;
  readonly qualification: Readonly<Record<keyof typeof QUALIFICATION_LIMITS, WorkPair>>;
  readonly qualificationAttempts: QualifiedNativeSectionAttemptLimits;
}
class ResourceExecutionFailure extends Error {
  constructor(readonly failure: ResourceOptimizationFailure) {
    super(failure.diagnostic ?? failure.code);
  }
}
const issuedExecutionFailures = new WeakMap<object, ResourceOptimizationFailure>();
function issuedResourceExecutionFailure(failure: ResourceOptimizationFailure): ResourceExecutionFailure {
  const error = new ResourceExecutionFailure(failure);
  issuedExecutionFailures.set(error, failure);
  return error;
}
function executionFailure(code: ResourceOptimizationFailure['code'], diagnostic?: string): never {
  throw issuedResourceExecutionFailure(Object.freeze({ code, ...(diagnostic ? { diagnostic } : {}) }));
}
function tighten<T extends object>(
  defaults: T,
  overrides?: Partial<{ [K in keyof T]: number }>,
  fractional: readonly string[] = [],
): { [K in keyof T]: number } {
  const result = { ...defaults } as { [K in keyof T]: number };
  if (overrides === undefined) return result;
  if (
    !overrides ||
    typeof overrides !== 'object' ||
    Array.isArray(overrides) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(overrides))
  )
    executionFailure('unsupported-request', 'Limits must be plain records');
  for (const key of Reflect.ownKeys(overrides)) {
    const descriptor = Object.getOwnPropertyDescriptor(overrides, key)!;
    if (typeof key !== 'string' || !Object.hasOwn(defaults, key) || !('value' in descriptor))
      executionFailure('unsupported-request', 'Unknown limit or accessor');
    const value = descriptor.value;
    const valid = fractional.includes(key) ? typeof value === 'number' && Number.isFinite(value) && value >= 0 : natural(value);
    if (!valid || value > Number(defaults[key as keyof T]))
      executionFailure('unsupported-request', 'Limits may only tighten fixed capacities');
    result[key as keyof T] = value;
  }
  return result;
}
function executionLimits(overrides: ResourceOptimizationLimits = {}, qualified = false, sourceStages = 1): ResourceExecutionLimits {
  if (![1, 2, 3].includes(sourceStages) || (!qualified && sourceStages !== 1))
    executionFailure('unsupported-request', 'Invalid qualified source command stages');
  finiteMetadataEnvelope(overrides);
  const allowed = [
    'decisions',
    'acquisition',
    'source',
    'domain',
    'admission',
    'compilation',
    'decoding',
    'runtime',
    'materialization',
    'native',
    'publication',
    'qualification',
  ];
  if (Reflect.ownKeys(overrides).some((key) => typeof key !== 'string' || !allowed.includes(key)))
    executionFailure('unsupported-request', 'Unknown optimization limit group');
  const decisions = overrides.decisions ?? RESOURCE_OPTIMIZATION_MAXIMUM_DECISIONS;
  if (!natural(decisions) || decisions > RESOURCE_OPTIMIZATION_MAXIMUM_DECISIONS)
    executionFailure('unsupported-request', 'Invalid decision count');
  const compilation = tighten(
    { ...RESOURCE_SEARCH_LIMITS.compilation, work: RESOURCE_SEARCH_LIMITS.compilationWork },
    overrides.compilation,
  );
  if (!qualified && overrides.qualification?.attempts !== undefined)
    executionFailure('unsupported-request', 'Qualified attempt limits require a qualified command');
  const qualificationAttempts = tighten(
    { compilations: QUALIFIED_COMMAND_ATTEMPTS, continuations: QUALIFIED_COMMAND_ATTEMPTS },
    overrides.qualification?.attempts,
  );
  const bridges = qualified ? qualificationAttempts.continuations : 1;
  const { closureLimits, ...decodeOverrides } = overrides.decoding ?? {};
  const decoding = tighten(
    {
      work: RESOURCE_SEARCH_LIMITS.decodingWork * bridges,
      bytes: RESOURCE_SEARCH_LIMITS.decodingBytes * bridges,
      finalizeWork: RESOURCE_SEARCH_LIMITS.finalizeWork * bridges,
    },
    decodeOverrides,
  );
  const runtime = tighten(
    {
      wallMilliseconds: RESOURCE_SEARCH_LIMITS.runtimeWallMilliseconds,
      maxSlices: RESOURCE_SEARCH_LIMITS.runtimeSlices,
      conflictsPerSlice: RESOURCE_SEARCH_LIMITS.conflictsPerSlice,
      decisionsPerSlice: RESOURCE_SEARCH_LIMITS.decisionsPerSlice,
      proofBytes: RESOURCE_SEARCH_LIMITS.proofBytes,
    },
    overrides.runtime,
    ['wallMilliseconds'],
  );
  if (!runtime.conflictsPerSlice || !runtime.decisionsPerSlice)
    executionFailure('unsupported-request', 'A runtime slice needs positive limits');
  const replay = searchLimits({ depth: RESOURCE_CLOSURE_LIMITS.depth, auxiliaries: 0, goalCorners: 0 });
  const qualification = {} as { -readonly [K in keyof typeof QUALIFICATION_LIMITS]: WorkPair };
  if (
    overrides.qualification &&
    Reflect.ownKeys(overrides.qualification).some(
      (key) => typeof key !== 'string' || (key !== 'attempts' && !Object.hasOwn(QUALIFICATION_LIMITS, key)),
    )
  )
    executionFailure('unsupported-request', 'Unknown qualified execution allowance');
  for (const key of Object.keys(QUALIFICATION_LIMITS) as (keyof typeof QUALIFICATION_LIMITS)[]) {
    const count = !qualified
      ? 1
      : key === 'compiler'
        ? qualificationAttempts.compilations
        : key === 'conversion' || key === 'erasure' || key === 'monitor'
          ? bridges
          : 1;
    qualification[key] = tighten(scaledWorkPair(QUALIFICATION_LIMITS[key], count), overrides.qualification?.[key]);
  }
  return {
    // One preparation plus up to two saved histories share this one command wallet; each issuer keeps its original cap.
    source: tighten({ ...NATIVE_BOX_PROGRAM_SOURCE_LIMITS, work: NATIVE_BOX_PROGRAM_SOURCE_LIMITS.work * sourceStages }, overrides.source),
    domain: tighten(NATIVE_SECTION_DOMAIN_LIMITS, overrides.domain),
    admission: tighten({ ...RESOURCE_CLOSURE_LIMITS, ...scaledWorkPair(RESOURCE_CLOSURE_LIMITS, bridges) }, overrides.admission),
    search: {
      decisions,
      compilation: {
        variables: compilation.variables,
        clauses: compilation.clauses,
        literals: compilation.literals,
        bytes: compilation.bytes,
      },
      compilationWork: compilation.work,
      decodingWork: decoding.work,
      decodingBytes: decoding.bytes,
      finalizeWork: decoding.finalizeWork,
      runtimeSlices: runtime.maxSlices,
      proofBytes: runtime.proofBytes,
      runtimeWallMilliseconds: runtime.wallMilliseconds,
      conflictsPerSlice: runtime.conflictsPerSlice,
      decisionsPerSlice: runtime.decisionsPerSlice,
      ...(closureLimits ? { closureLimits: tighten(RESOURCE_CLOSURE_LIMITS, closureLimits) } : {}),
    },
    materialization: tighten(
      {
        ...NATIVE_PROGRAM_MATERIALIZE_LIMITS,
        ...(qualified ? { work: NATIVE_BOX_PROGRAM_SOURCE_LIMITS.work, bytes: NATIVE_BOX_PROGRAM_SOURCE_LIMITS.bytes } : {}),
      },
      overrides.materialization,
    ),
    native: tighten(
      {
        work: FINITE_CATALOGUE_LIMITS.guardWork,
        metadataFields: FINITE_CATALOGUE_LIMITS.fields,
        metadataBytes: FINITE_CATALOGUE_LIMITS.borrowedBytes,
        replayOperations: replay.replayOperations,
      },
      overrides.native,
    ),
    publication: tighten(NATIVE_SECTION_PUBLICATION_LIMITS, overrides.publication),
    qualification,
    qualificationAttempts,
  };
}
function emptySourceStats(): MutableNumbers<NativeBoxProgramSourceStats> {
  return {
    work: 0,
    bytes: 0,
    guardWork: 0,
    proposals: 0,
    combinations: 0,
    expansions: 0,
    checkerCalls: 0,
    facts: 0,
    templates: 0,
    rawAtoms: 0,
    rawCases: 0,
  };
}
function emptyNativeStats(): MutableNumbers<NativeSectionProgramStats> {
  return {
    work: 0,
    metadataFields: 0,
    metadataBytes: 0,
    stockFrameChecks: 0,
    stockFields: 0,
    sourceRevalidations: 0,
    taskFrameChecks: 0,
    replayOperations: 0,
    applications: 0,
    orderedRoles: 0,
    fullOutputs: 0,
  };
}
function zeroPublicationStats(): MutableNumbers<NativeSectionPublicationStats> {
  return { applications: 0, ruleChecks: 0, activeOutputs: 0, orderedRoles: 0, displayFragments: 0, physicalRows: 0, artifactBytes: 0 };
}
function addNumbers<T extends object>(target: MutableNumbers<T>, value: T, before?: T): void {
  for (const key of Object.keys(target) as (keyof T)[]) {
    const next = Number(value[key]),
      previous = before ? Number(before[key]) : 0;
    if (!natural(next) || !natural(previous) || next < previous || !Number.isSafeInteger(target[key] + next - previous))
      executionFailure('callback-failure', 'Nonmonotonic or invalid owned accounting');
    target[key] += next - previous;
  }
}
function remainingPair(limit: { readonly work: number; readonly bytes: number }, spent: { readonly work: number; readonly bytes: number }) {
  return { work: Math.max(0, limit.work - spent.work), bytes: Math.max(0, limit.bytes - spent.bytes) };
}
/** A command total never relaxes the original capacity of an individual issuer. */
function boundedRemainingPair(operation: WorkPair, limit: WorkPair, spent: WorkPair): WorkPair {
  const remaining = remainingPair(limit, spent);
  return { work: Math.min(operation.work, remaining.work), bytes: Math.min(operation.bytes, remaining.bytes) };
}
function searchMathematics(view: ResourceSearchView): ResourceOptimizationMathematicalView | undefined {
  if (view.status === 'invalidated' || view.lowerBound === undefined) return undefined;
  return Object.freeze({
    metric: RESOURCE_CLOSURE_METRIC,
    lowerBound: view.lowerBound,
    lowerEvidence: view.lowerEvidence,
    ...(view.upperBound === undefined ? {} : { upperBound: view.upperBound, upperEvidence: 'independently-checked-raw-witness' as const }),
    ...(view.status === 'infeasible' ? { infeasibilityEvidence: 'complete-original-depth-all-paid-closure' as const } : {}),
    completion: view.status,
  });
}
function searchFailure(stop: string | undefined): ResourceOptimizationFailure | undefined {
  if (!stop) return undefined;
  const code: ResourceOptimizationFailure['code'] =
    stop === 'decision-budget'
      ? 'decision-budget'
      : stop === 'deadline' || stop === 'cancelled' || stop === 'binding-changed'
        ? stop
        : stop.startsWith('initial-witness:')
          ? 'initial-witness-budget'
          : stop.startsWith('compilation:')
            ? 'compilation-budget'
            : stop === 'runtime:unverified-unsat'
              ? 'runtime-verification-failed'
              : stop.startsWith('runtime:')
                ? 'runtime-inconclusive'
                : stop.startsWith('decode:')
                  ? 'assignment-rejected'
                  : stop.startsWith('bounds:')
                    ? 'inconsistent-certificates'
                    : 'callback-failure';
  return Object.freeze({ code, diagnostic: stop });
}
type MutableSearchCounters = {
  -readonly [K in keyof ResourceSearchCounters]: K extends 'compilation' ? MutableNumbers<SymbolicLimits> : number;
};
type QualifiedExecutionHeader = QualifiedNativeSectionExecutionRunRequest & {
  readonly profile: typeof NATIVE_BOX_PROGRAM_PROFILE;
  readonly goalContract: 'qualified-section-area';
};
type ResourceExecutionHeader = NativeSectionOptimizationRunRequest | QualifiedExecutionHeader;
interface ResourceRunWallet {
  readonly request: ResourceExecutionHeader;
  readonly context: ResourceOptimizationContext;
  readonly acquisition: ResourceOptimizationAcquisitionLedger;
  readonly limits: ResourceExecutionLimits;
  readonly source: MutableNumbers<NativeBoxProgramSourceStats>;
  readonly domain: { work: number; bytes: number; nativeApplications: number; nativeOutputs: number };
  readonly admission: MutableNumbers<ResourceClosureStats>;
  readonly native: MutableNumbers<NativeSectionProgramStats>;
  readonly publication: MutableNumbers<NativeSectionPublicationStats>;
  readonly materialization: { work: number; bytes: number };
  readonly search: MutableSearchCounters;
  readonly programStats: WeakMap<CheckedSectionProgram, NativeSectionProgramStats>;
  readonly decisions: ResourceOptimizationDecisionView[];
  readonly queryBinding: { work: number; bytes: number };
  readonly inputKeys: WeakMap<object, string>;
  readonly qualification: QualificationCounters;
  readonly qualificationAttempts: { -readonly [K in keyof QualifiedNativeSectionAttemptLimits]: number };
  readonly qualifiedSources: WeakMap<NativeBoxProgramSource, QualifiedNativeSectionStatistics>;
  readonly sourceStats: WeakMap<NativeBoxProgramSource, NativeBoxProgramSourceStats>;
  readonly qualifiedResources: WeakMap<QualifiedNativeSectionResourceDomain, QualifiedNativeSectionResourceStatistics>;
  qualifiedSource?: NativeBoxProgramSource;
  selectionWork: number;
  sourceInput?: string;
  searchStarted: boolean;
  busy: boolean;
  halted?: ResourceOptimizationFailure;
}
interface ResourceWorldFrame {
  readonly run: ResourceOptimizationRun;
  readonly view: ResourceOptimizationView;
  readonly task?: PreparedSectionTask;
  readonly domain?: NativeSectionDomain;
  readonly witness?: ResourceClosureWitness;
  readonly mathematicalWitness?: ResourceClosureWitness;
  readonly program?: CheckedSectionProgram;
  readonly publication?: NativeSectionPublication;
  readonly sourceLabel?: string;
  lastDomain?: NativeSectionDomainStats;
  lastProgram?: NativeSectionProgramStats;
}
const resourceRuns = new WeakMap<ResourceOptimizationRun, ResourceRunWallet>();
const resourceWorlds = new WeakMap<ResourceOptimizationWorld, ResourceWorldFrame>();
function emptyClosureStats(): MutableNumbers<ResourceClosureStats> {
  return { work: 0, bytes: 0, rounds: 0, instances: 0, roles: 0, outputs: 0, reached: 0, finalizeWork: 0 };
}
function emptySearchCounters(): MutableSearchCounters {
  return {
    compilation: { variables: 0, clauses: 0, literals: 0, bytes: 0 },
    compilationWork: 0,
    decodingWork: 0,
    decodingBytes: 0,
    finalizeWork: 0,
    runtimeSlices: 0,
    proofBytes: 0,
    modelBytes: 0,
    wasmBytesPeak: 0,
    explicitJsBufferBytesPeak: 0,
  };
}
function ownedRun(run: ResourceOptimizationRun): ResourceRunWallet {
  const wallet = resourceRuns.get(run);
  if (!wallet) throw Error('Foreign resource optimization run');
  return wallet;
}
/** Starts once before acquisition; subsequent world jobs consume this same wallet. */
function createSectionExecutionRun(
  request: ResourceExecutionHeader,
): { readonly status: 'ready'; readonly run: ResourceOptimizationRun } | { readonly status: 'unsupported'; readonly reason: string } {
  const started = createResourceOptimizationContext(request);
  if (started.status !== 'ready') return started;
  try {
    const fields = [
      'binding',
      'profile',
      'goalContract',
      'wallMilliseconds',
      'deadlineAt',
      'signal',
      'limits',
      ...(request.goalContract === 'qualified-section-area' ? ['sourceStages'] : []),
    ];
    if (Reflect.ownKeys(request).some((key) => typeof key !== 'string' || !fields.includes(key)))
      executionFailure('unsupported-constraints', 'Unqualified run headers cannot carry extra commitments');
    if (
      request.profile !== NATIVE_BOX_PROGRAM_PROFILE ||
      !['unqualified-section-area', 'qualified-section-area'].includes(request.goalContract)
    )
      executionFailure('unsupported-constraints', 'An explicit current-input section contract is required');
    const limits = executionLimits(
      request.limits,
      request.goalContract === 'qualified-section-area',
      request.goalContract === 'qualified-section-area' ? (request.sourceStages === undefined ? 1 : request.sourceStages) : 1,
    );
    const acquisition = createResourceOptimizationAcquisitionLedger(request.limits?.acquisition);
    const run = Object.freeze({}) as ResourceOptimizationRun;
    resourceRuns.set(run, {
      request: Object.freeze({ ...request, binding: resourceOptimizationContextView(started.context).binding }),
      context: started.context,
      acquisition,
      limits,
      source: emptySourceStats(),
      domain: { work: 0, bytes: 0, nativeApplications: 0, nativeOutputs: 0 },
      admission: emptyClosureStats(),
      native: emptyNativeStats(),
      publication: zeroPublicationStats(),
      materialization: { work: 0, bytes: 0 },
      search: emptySearchCounters(),
      programStats: new WeakMap(),
      decisions: [],
      queryBinding: { work: 0, bytes: 0 },
      inputKeys: new WeakMap(),
      qualification: Object.fromEntries(
        Object.keys(QUALIFICATION_LIMITS).map((key) => [key, { work: 0, bytes: 0 }]),
      ) as QualificationCounters,
      qualificationAttempts: { compilations: 0, continuations: 0 },
      qualifiedSources: new WeakMap(),
      sourceStats: new WeakMap(),
      qualifiedResources: new WeakMap(),
      selectionWork: 0,
      searchStarted: false,
      busy: false,
    });
    return Object.freeze({ status: 'ready', run });
  } catch (error) {
    return Object.freeze({ status: 'unsupported', reason: error instanceof Error ? error.message : String(error) });
  }
}
export function createNativeSectionOptimizationRun(request: NativeSectionOptimizationRunRequest) {
  if (request.goalContract !== 'unqualified-section-area')
    return { status: 'unsupported' as const, reason: 'Only the unqualified current-input section contract is admitted here' };
  return createSectionExecutionRun(request);
}
/** The budget header grants no source, prefix, method or proof authority. */
export function createQualifiedNativeSectionExecutionRun(request: QualifiedNativeSectionExecutionRunRequest) {
  const allowed = ['binding', 'wallMilliseconds', 'deadlineAt', 'signal', 'limits', 'sourceStages'];
  if (Reflect.ownKeys(request).some((key) => typeof key !== 'string' || !allowed.includes(key)))
    return { status: 'unsupported' as const, reason: 'Unknown qualified execution header' };
  return createSectionExecutionRun({ ...request, profile: NATIVE_BOX_PROGRAM_PROFILE, goalContract: 'qualified-section-area' });
}
export function resourceOptimizationRunContext(run: ResourceOptimizationRun): ResourceOptimizationContext {
  return ownedRun(run).context;
}
export function resourceOptimizationRunCheckpoint(run: ResourceOptimizationRun): boolean {
  const wallet = ownedRun(run);
  return !wallet.halted && resourceOptimizationCheckpoint(wallet.context);
}
/** Binds the common original task only; no world, recipe or descriptor sharing follows from this key. */
function bindRunInput(run: ResourceOptimizationRun, input: NativeSectionOptimizationRequest['input']): void {
  const wallet = ownedRun(run);
  let key = wallet.inputKeys.get(input);
  if (key === undefined) {
    const take = (kind: 'work' | 'bytes', amount = 1) => {
      const maximum = kind === 'work' ? FINITE_CATALOGUE_LIMITS.guardWork : FINITE_CATALOGUE_LIMITS.borrowedBytes;
      if (!natural(amount) || amount > maximum - wallet.queryBinding[kind])
        executionFailure('source-budget', 'Shared query binding allowance');
      wallet.queryBinding[kind] += amount;
      if (!resourceOptimizationRunCheckpoint(run)) {
        if (wallet.halted) executionFailure(wallet.halted.code, wallet.halted.diagnostic);
        throw new ResourceOptimizationInterruption(resourceOptimizationContextView(wallet.context).status as ResourceOptimizationStop);
      }
    };
    key = nativeProgramRawKey(input, () => take('work'), {
      allowNativeBigInt: true,
      reserve: (bytes) => take('bytes', bytes),
      maxArray: FINITE_CATALOGUE_LIMITS.fields,
      maxFields: FINITE_CATALOGUE_LIMITS.fields,
      maxString: FINITE_CATALOGUE_LIMITS.string,
    });
    take('bytes', 2 * key.length);
    wallet.inputKeys.set(input, key);
  }
  if (wallet.sourceInput !== undefined && wallet.sourceInput !== key) {
    invalidateResourceOptimizationContext(wallet.context);
    executionFailure('binding-changed', 'Worlds from different original inputs cannot share one optimization run');
  }
  wallet.sourceInput = key;
}
function searchAllowance(wallet: ResourceRunWallet, decisionAllowance?: number): ResourceSearchLimits {
  const cap = wallet.limits.search,
    spent = wallet.search;
  const decisions = Math.max(0, cap.decisions - wallet.decisions.length);
  if (decisionAllowance !== undefined && (!natural(decisionAllowance) || decisionAllowance > decisions))
    executionFailure('unsupported-request', 'A world decision allowance may only tighten the shared remaining allowance');
  return {
    ...cap,
    decisions: decisionAllowance ?? decisions,
    compilation: {
      variables: Math.max(0, cap.compilation.variables - spent.compilation.variables),
      clauses: Math.max(0, cap.compilation.clauses - spent.compilation.clauses),
      literals: Math.max(0, cap.compilation.literals - spent.compilation.literals),
      bytes: Math.max(0, cap.compilation.bytes - spent.compilation.bytes),
    },
    compilationWork: Math.max(0, cap.compilationWork - spent.compilationWork),
    decodingWork: Math.max(0, cap.decodingWork - spent.decodingWork),
    decodingBytes: Math.max(0, cap.decodingBytes - spent.decodingBytes),
    finalizeWork: Math.max(0, cap.finalizeWork - spent.finalizeWork),
    runtimeSlices: Math.max(0, cap.runtimeSlices - spent.runtimeSlices),
    proofBytes: Math.max(0, cap.proofBytes - spent.proofBytes),
  };
}
let nextOptimizationDomain = 0;

/** Actual opt-in current-input pipeline. Every authority remains in its original private issuer. */
async function executeResourceOptimizationPipeline(
  request: NativeSectionOptimizationRequest,
  onProgress: ((view: ResourceOptimizationView) => void) | undefined,
  run: ResourceOptimizationRun,
  provided?: NativeSectionOptimizationWorldRequest,
  retain?: (frame: ResourceWorldFrame) => void,
): Promise<ResourceOptimizationView> {
  const wallet = ownedRun(run);
  const initialAcquisition: ResourceOptimizationAcquisition = Object.freeze({
    provider: provided ? 'provided-section-plan' : 'legacy-section-prefix',
    coverage: provided ? 'unknown' : 'prefix',
    generation: Object.freeze([]),
    availablePlans: 0,
    attemptedPlans: 0,
    skippedPlans: 0,
    unattemptedPlans: 0,
  });
  const context = wallet.context;
  const limits = wallet.limits;
  let acquisition = initialAcquisition;
  let inputAccounting: ResourceOptimizationAccounting['input'];
  const sourceStats = wallet.source,
    nativeStats = wallet.native,
    publicationStats = wallet.publication;
  const domainStats = wallet.domain;
  let lastSource: NativeBoxProgramSourceStats | undefined;
  let lastDomain: NativeSectionDomainStats | undefined;
  let admissionStats: ResourceClosureStats | undefined =
    wallet.admission.work || wallet.admission.bytes ? Object.freeze({ ...wallet.admission }) : undefined;
  let lastAdmission: ResourceClosureStats | undefined;
  let domain: NativeSectionDomain | undefined;
  let sourceTask: PreparedSectionTask | undefined = provided?.task;
  let domainView: NativeSectionDomainView | undefined;
  let scope: ResourceOptimizationScope | undefined;
  let mathematics: ResourceOptimizationMathematicalView | undefined;
  let search: ResourceSearchView | undefined;
  let failure: ResourceOptimizationFailure | undefined;
  let status: ResourceOptimizationView['status'] = 'acquiring';
  let sourceObservation: ResourceOptimizationView['sourceObservation'] = 'not-admitted';
  const attempts: ResourceOptimizationNativeAttempt[] = [];
  const programStats = wallet.programStats;
  const decisionBase = wallet.decisions.length;
  let previousSearch: ResourceSearchCounters | undefined;
  let selectedWitness: ResourceClosureWitness | undefined;
  let activeNativeBase: MutableNumbers<NativeSectionProgramStats> | undefined;
  let best:
    | {
        readonly receipt: NativeSectionPublication;
        readonly program: CheckedSectionProgram;
        readonly witness: ResourceClosureWitness;
        readonly view: Omit<ResourceOptimizationPublishedView, 'optimality'>;
      }
    | undefined;
  function recordFailure(code: ResourceOptimizationFailure['code'], diagnostic?: string): never {
    if (code === 'binding-changed') invalidateResourceOptimizationContext(context);
    failure = Object.freeze({ code, ...(diagnostic ? { diagnostic } : {}) });
    throw issuedResourceExecutionFailure(failure);
  }
  const withinNative = () =>
    nativeStats.work <= limits.native.work &&
    nativeStats.metadataFields <= limits.native.metadataFields &&
    nativeStats.metadataBytes <= limits.native.metadataBytes &&
    nativeStats.replayOperations <= limits.native.replayOperations;
  const checkpoint = () => resourceOptimizationRunCheckpoint(run);
  const chargeSource = (stats: NativeBoxProgramSourceStats, factory = false) => {
    addNumbers(sourceStats, stats, factory ? undefined : lastSource);
    lastSource = stats;
  };
  const chargeDomain = (stats: NativeSectionDomainStats) => {
    addNumbers(
      domainStats,
      { work: stats.work, bytes: stats.bytes, nativeApplications: stats.nativeApplications, nativeOutputs: stats.nativeOutputs },
      lastDomain && {
        work: lastDomain.work,
        bytes: lastDomain.bytes,
        nativeApplications: lastDomain.nativeApplications,
        nativeOutputs: lastDomain.nativeOutputs,
      },
    );
    lastDomain = stats;
    if (stats.source) chargeSource(stats.source);
    if (stats.closure) {
      addNumbers(wallet.admission, stats.closure, lastAdmission);
      lastAdmission = stats.closure;
      admissionStats = Object.freeze({ ...wallet.admission });
    }
    if (activeNativeBase && stats.native) {
      for (const key of Object.keys(nativeStats) as (keyof NativeSectionProgramStats)[])
        nativeStats[key] = activeNativeBase[key] + stats.native[key];
    }
  };
  const domainCheckpoint = (stats: NativeSectionDomainStats) => {
    chargeDomain(stats);
    return (
      checkpoint() &&
      sourceStats.work <= limits.source.work &&
      sourceStats.bytes <= limits.source.bytes &&
      domainStats.work <= limits.domain.work &&
      domainStats.bytes <= limits.domain.bytes &&
      withinNative()
    );
  };
  const domainOptions = (): NativeSectionDomainOptions => ({
    checkpoint: domainCheckpoint,
    limits: remainingPair(limits.domain, domainStats),
    sourceLimits: boundedRemainingPair(NATIVE_BOX_PROGRAM_SOURCE_LIMITS, limits.source, sourceStats),
    closureLimits: { ...limits.admission, ...remainingPair(limits.admission, wallet.admission) },
  });
  const chargeProgram = (program: CheckedSectionProgram) => {
    const next = nativeSectionProgramStats(program);
    addNumbers(nativeStats, next, programStats.get(program));
    programStats.set(program, next);
  };
  const assertCurrent = () => {
    if (!domain) {
      const state = resourceOptimizationContextView(context);
      if (state.status !== 'active') throw new ResourceOptimizationInterruption(state.status);
      return;
    }
    sourceObservation = 'historical';
    const read = nativeSectionDomainView(domain, domainOptions());
    chargeDomain(read.stats);
    if (read.status !== 'ready') {
      if (read.status === 'unsupported') {
        invalidateResourceOptimizationContext(context);
        recordFailure('binding-changed', read.reason);
      }
      if (!withinNative()) recordFailure('native-budget', read.reason);
      if (sourceStats.work > limits.source.work || sourceStats.bytes > limits.source.bytes) recordFailure('source-budget', read.reason);
      recordFailure('domain-budget', read.reason);
    }
    if (read.view !== domainView) {
      invalidateResourceOptimizationContext(context);
      recordFailure('binding-changed', 'The owned native domain changed');
    }
    const state = resourceOptimizationContextView(context);
    if (state.status !== 'active') throw new ResourceOptimizationInterruption(state.status);
    sourceObservation = 'current';
  };
  const decisionViews = (): readonly ResourceOptimizationDecisionView[] =>
    (search?.decisions ?? []).map((item) =>
      Object.freeze({
        ...(scope ? { domain: scope.domain } : {}),
        maximumCost: item.maximumCost,
        status: item.status,
        ...(item.checkedCost === undefined ? {} : { checkedCost: item.checkedCost }),
        ...(item.reason ? { failure: searchFailure(item.reason) } : {}),
        ...(item.compilation ? { compilation: item.compilation } : {}),
        ...(item.runtime ? { runtime: item.runtime } : {}),
        ...(item.decode ? { decode: item.decode } : {}),
      }),
    );
  const chargeSearch = (view: ResourceSearchView) => {
    addNumbers(wallet.search.compilation, view.counters.compilation, previousSearch?.compilation);
    const summed = [
      'compilationWork',
      'decodingWork',
      'decodingBytes',
      'finalizeWork',
      'runtimeSlices',
      'proofBytes',
      'modelBytes',
    ] as const;
    for (const key of summed) {
      const delta = view.counters[key] - (previousSearch?.[key] ?? 0);
      if (!natural(delta)) recordFailure('callback-failure', 'Nonmonotonic exact-search accounting');
      wallet.search[key] += delta;
    }
    wallet.search.wasmBytesPeak = Math.max(wallet.search.wasmBytesPeak, view.counters.wasmBytesPeak);
    wallet.search.explicitJsBufferBytesPeak = Math.max(wallet.search.explicitJsBufferBytesPeak, view.counters.explicitJsBufferBytesPeak);
    previousSearch = view.counters;
    search = view;
    mathematics = searchMathematics(view);
    wallet.decisions.splice(decisionBase, wallet.decisions.length - decisionBase, ...decisionViews());
  };
  const snapshot = (): ResourceOptimizationView => {
    const lifetime = resourceOptimizationContextView(context),
      invalidated = lifetime.status === 'binding-changed';
    const terminalStatus = invalidated
      ? 'binding-changed'
      : lifetime.status === 'cancelled'
        ? 'cancelled'
        : lifetime.status === 'deadline'
          ? 'inconclusive'
          : status;
    const currentFailure =
      invalidated || lifetime.status === 'cancelled' || lifetime.status === 'deadline'
        ? { code: lifetime.status as ResourceOptimizationStop, ...(failure?.diagnostic ? { diagnostic: failure.diagnostic } : {}) }
        : failure;
    return immutable({
      binding: lifetime.binding,
      status: terminalStatus,
      sourceObservation: invalidated
        ? 'invalidated'
        : domain && (lifetime.status === 'deadline' || lifetime.status === 'cancelled')
          ? 'historical'
          : sourceObservation,
      acquisition,
      ...(!invalidated && scope ? { scope } : {}),
      ...(!invalidated && mathematics ? { mathematical: mathematics } : {}),
      ...(!invalidated && best
        ? {
            publication: {
              ...best.view,
              optimality: mathematics?.lowerBound === best.view.cost ? ('same-finite-domain-minimum' as const) : ('not-certified' as const),
            },
          }
        : {}),
      delivery: { attempts, alternatives: 'not-exhausted' as const },
      accounting: {
        context: lifetime,
        acquisition: resourceOptimizationAcquisitionLedgerView(wallet.acquisition),
        queryBinding: { ...wallet.queryBinding },
        ...(inputAccounting ? { input: inputAccounting } : {}),
        source: { ...sourceStats },
        domain: { ...domainStats },
        ...(admissionStats ? { admission: admissionStats } : {}),
        ...(wallet.searchStarted ? { search: wallet.search } : {}),
        native: { ...nativeStats },
        publication: { ...publicationStats },
        materialization: { ...wallet.materialization },
        decisions: wallet.decisions,
      },
      ...(currentFailure ? { stop: currentFailure } : {}),
    });
  };
  const emit = async () => {
    if (!onProgress) return;
    assertCurrent();
    if (domain) sourceObservation = 'historical';
    await runResourceOptimizationPhase(context, 'delivery', () => onProgress(snapshot()));
    assertCurrent();
    if (best) {
      sourceObservation = 'historical';
      try {
        const current = nativeSectionPublicationView(best.receipt, {
          checkpoint: () => {
            chargeProgram(best!.program);
            return checkpoint() && withinNative();
          },
        });
        chargeProgram(best.program);
        if (!withinNative()) recordFailure('native-budget', 'Publication observation exhausted the shared native allowance');
        if (current.program !== best.program || current.locale !== ownedContext(context).binding.locale)
          throw Error('Changed publication binding');
      } catch (error) {
        if (!withinNative()) recordFailure('native-budget', 'Publication observation exhausted the shared native allowance');
        if (checkpoint()) invalidateResourceOptimizationContext(context);
        throw error;
      }
    }
    if (domain) sourceObservation = 'current';
  };
  try {
    const fields = ['binding', 'profile', 'kind', 'input', 'goalContract', 'wallMilliseconds', 'deadlineAt', 'signal', 'limits'];
    if (Reflect.ownKeys(request).some((key) => typeof key !== 'string' || !fields.includes(key)))
      recordFailure('unsupported-constraints', 'Unqualified requests cannot carry extra commitments');
    if (request.kind !== 'section') recordFailure('unsupported-task');
    if (request.profile !== NATIVE_BOX_PROGRAM_PROFILE) recordFailure('unsupported-profile');
    if (request.goalContract !== 'unqualified-section-area') recordFailure('unsupported-constraints');
    if (!checkpoint()) recordFailure(wallet.halted?.code ?? 'deadline', wallet.halted?.diagnostic);
    let prepared: ReturnType<typeof prepareSection> | undefined =
      provided?.task ??
      (await runResourceOptimizationPhase(context, 'acquisition', () => {
        inputAccounting = finiteMetadataEnvelope(request.input);
        if (request.input.route !== undefined || (request.input.method !== undefined && request.input.method !== 'synthetic'))
          recordFailure('unsupported-constraints', 'This entry admits an unqualified synthetic proof only');
        const input = immutable({ ...request.input, method: 'synthetic' as const });
        bindRunInput(run, input);
        return prepareSection(input, 'section', SECTION_AREA_PLANNERS);
      }));
    if (provided) {
      inputAccounting = finiteMetadataEnvelope(provided.task);
      if (provided.task.plans.length !== 1 || provided.task.question.kind !== 'section' || !provided.task.input)
        recordFailure('unsupported-request', 'A world job requires one intact prepared section plan and its original input');
      bindRunInput(run, provided.task.input!);
    }
    acquisition = immutable({
      ...acquisition,
      generation: 'generation' in prepared ? (prepared.generation ?? []) : [],
      availablePlans: prepared.status === 'ready' ? prepared.plans.length : 0,
      unattemptedPlans: prepared.status === 'ready' ? prepared.plans.length : 0,
    });
    if (prepared.status !== 'ready') recordFailure('unsupported-profile', prepared.reason);
    await emit();
    let source: NativeBoxProgramSource | undefined;
    for (const plan of prepared.plans) {
      assertCurrent();
      acquisition = immutable({
        ...acquisition,
        attemptedPlans: acquisition.attemptedPlans + 1,
        unattemptedPlans: acquisition.unattemptedPlans - 1,
      });
      const selected: PreparedSectionTask = provided?.task ?? immutable({ ...prepared, plans: [plan] });
      const captured = await runResourceOptimizationPhase(context, 'source', () => {
        const result = createNativeBoxProgramSource({
          task: selected,
          profile: NATIVE_BOX_PROGRAM_PROFILE,
          checkpoint,
          limits: { ...limits.source, ...remainingPair(limits.source, sourceStats) },
        });
        chargeSource(result.stats, true);
        return result;
      });
      if (captured.status === 'ready') {
        source = captured.source;
        sourceTask = selected;
        break;
      }
      if (captured.reasonCode === 'profile-outside' || captured.reasonCode === 'no-checked-root') {
        acquisition = immutable({ ...acquisition, skippedPlans: acquisition.skippedPlans + 1 });
        await emit();
        continue;
      }
      if (captured.reasonCode === 'binding-changed' || captured.reasonCode === 'invalid-source') {
        invalidateResourceOptimizationContext(context);
        recordFailure('binding-changed', captured.reason);
      }
      recordFailure('source-budget', captured.reason);
    }
    prepared = undefined;
    if (!source) recordFailure('source-unavailable', 'No exact current-input source is admitted in the acquired prefix');
    const issued = await runResourceOptimizationPhase(context, 'domain', () => {
      const result = createNativeSectionDomain(source!, domainOptions());
      chargeDomain(result.stats);
      return result;
    });
    if (issued.status !== 'ready')
      recordFailure(
        issued.reasonCode === 'source-changed'
          ? 'binding-changed'
          : issued.status === 'inconclusive'
            ? 'domain-budget'
            : 'unsupported-profile',
        issued.reason,
      );
    domain = issued.domain;
    const read = nativeSectionDomainView(domain, domainOptions());
    chargeDomain(read.stats);
    if (read.status !== 'ready') recordFailure(read.status === 'inconclusive' ? 'domain-budget' : 'binding-changed', read.reason);
    domainView = read.view;
    sourceObservation = 'current';
    if (!Number.isSafeInteger(nextOptimizationDomain + 1)) recordFailure('unsupported-request', 'Domain observation identity exhausted');
    scope = immutable({
      domain: 'resource-domain:' + ++nextOptimizationDomain,
      profile: domainView.scope,
      language: 'acyclic-program-v1' as const,
      metric: RESOURCE_CLOSURE_METRIC,
      originalDepth: domainView.depth,
      goal: 'one-exact-literal-section-area-output' as const,
      declarations: 'checked-current-native-face-notation-free' as const,
      constructors: 'zero-only' as const,
      scale: 'plain' as const,
      coverage: domainView.coverage,
      globalOptimality: 'not-claimed' as const,
    });
    status = 'searching';
    wallet.searchStarted = true;
    const result = await searchResourceProblem({
      context,
      problem: domainView.problem,
      limits: searchAllowance(wallet, provided?.decisionAllowance),
      assertCurrent,
      progress: async (view) => {
        chargeSearch(view);
        await emit();
      },
      candidate: async (witness) => {
        selectedWitness = witness;
        assertCurrent();
        mathematics = {
          metric: RESOURCE_CLOSURE_METRIC,
          lowerBound: mathematics?.lowerBound ?? 0,
          lowerEvidence: mathematics?.lowerEvidence ?? 'nonnegative-unit-prices',
          upperBound: witness.cost,
          upperEvidence: 'independently-checked-raw-witness',
          completion: mathematics?.lowerBound === witness.cost ? 'optimum' : 'open',
        };
        activeNativeBase = { ...nativeStats };
        const materializationStart = { work: sourceStats.work, bytes: sourceStats.bytes };
        const materializationRemaining = remainingPair(limits.materialization, wallet.materialization);
        let checked: ReturnType<typeof checkNativeSectionDomainWitness>;
        try {
          checked = await runResourceOptimizationPhase(context, 'native', () => {
            const value = checkNativeSectionDomainWitness({
              domain: domain!,
              witness,
              ...domainOptions(),
              sourceLimits: {
                work: Math.min(Math.max(0, limits.source.work - sourceStats.work), materializationRemaining.work),
                bytes: Math.min(Math.max(0, limits.source.bytes - sourceStats.bytes), materializationRemaining.bytes),
              },
              materializationLimits: { ...limits.materialization, ...materializationRemaining },
              replayLimits: { replayOperations: Math.max(0, limits.native.replayOperations - nativeStats.replayOperations) },
            });
            chargeDomain(value.stats);
            return value;
          });
        } finally {
          wallet.materialization.work += sourceStats.work - materializationStart.work;
          wallet.materialization.bytes += sourceStats.bytes - materializationStart.bytes;
          activeNativeBase = undefined;
        }
        if (checked.status !== 'checked') {
          const changed = checked.reasonCode === 'source-changed' || checked.reasonCode === 'foreign-domain';
          if (changed) {
            invalidateResourceOptimizationContext(context);
            recordFailure('binding-changed', checked.reason);
          }
          attempts.push(
            immutable({
              metric: RESOURCE_CLOSURE_METRIC,
              cost: witness.cost,
              outcome: checked.status === 'inconclusive' ? 'incomplete' : 'native-refused',
              failure: { code: checked.status === 'inconclusive' ? 'native-budget' : 'native-refused', diagnostic: checked.reason },
            }),
          );
          if (checked.status === 'inconclusive') recordFailure('native-budget', checked.reason);
          assertCurrent();
          return;
        }
        if (checked.cost !== witness.cost) recordFailure('inconsistent-certificates', 'Native and raw witness prices differ');
        programStats.set(checked.program, nativeSectionProgramStats(checked.program));
        assertCurrent();
        const publication = await runResourceOptimizationPhase(context, 'publication', () => {
          const value = publishNativeSectionProgram(checked.program, {
            checkpoint: () => {
              chargeProgram(checked.program);
              return checkpoint() && withinNative();
            },
            limits: Object.fromEntries(
              (Object.keys(publicationStats) as (keyof NativeSectionPublicationStats)[]).map((key) => [
                key,
                Math.max(0, limits.publication[key] - publicationStats[key]),
              ]),
            ),
          });
          addNumbers(publicationStats, value.stats);
          chargeProgram(checked.program);
          return value;
        });
        assertCurrent();
        if (publication.status !== 'published') {
          attempts.push(
            immutable({
              metric: RESOURCE_CLOSURE_METRIC,
              cost: witness.cost,
              outcome: publication.status === 'incomplete' ? 'incomplete' : 'publication-refused',
              failure: {
                code: publication.status === 'incomplete' ? 'publication-budget' : 'publication-refused',
                diagnostic: publication.reason,
              },
            }),
          );
          if (publication.status === 'incomplete') recordFailure('publication-budget', publication.reason);
          return;
        }
        const published = nativeSectionPublicationView(publication.publication, {
          checkpoint: () => {
            chargeProgram(checked.program);
            return checkpoint() && withinNative();
          },
        });
        chargeProgram(checked.program);
        assertCurrent();
        if (
          published.program !== checked.program ||
          published.locale !== ownedContext(context).binding.locale ||
          published.language !== 'acyclic-program-v1'
        ) {
          invalidateResourceOptimizationContext(context);
          recordFailure('binding-changed', 'Publication receipt is foreign to the current program or locale');
        }
        attempts.push(immutable({ metric: RESOURCE_CLOSURE_METRIC, cost: checked.cost, outcome: 'published' as const }));
        if (!best || checked.cost < best.view.cost)
          best = {
            receipt: publication.publication,
            program: checked.program,
            witness,
            view: immutable({
              metric: RESOURCE_CLOSURE_METRIC,
              cost: checked.cost,
              locale: published.locale,
              language: published.language,
              solution: published.solution,
              evidence: published.evidence,
              authority: 'checked-request-snapshot' as const,
            }),
          };
      },
    });
    chargeSearch(result.view);
    selectedWitness = result.witness;
    if (checkpoint()) assertCurrent();
    failure ??= result.view.failure ?? searchFailure(result.view.stop);
    status = mathematics?.completion === 'optimum' || mathematics?.completion === 'infeasible' ? 'finished' : 'inconclusive';
    if (failure) status = 'inconclusive';
    if (checkpoint()) await emit();
  } catch (error) {
    if (error instanceof ResourceExecutionFailure) failure = error.failure;
    else
      failure ??= {
        code: 'callback-failure',
        diagnostic: error instanceof Error ? error.message : 'Unexpected finite optimization failure',
      };
    status = failure.code.startsWith('unsupported-') ? 'unsupported' : 'inconclusive';
  }
  const view = snapshot();
  // A stop that only reports the search's own outcome leaves the checked world observable by the same run.
  if (
    view.stop &&
    ![
      'decision-budget',
      'runtime-inconclusive',
      'unsupported-request',
      'unsupported-task',
      'unsupported-profile',
      'unsupported-constraints',
      'source-unavailable',
      'native-refused',
      'publication-refused',
    ].includes(view.stop.code)
  )
    wallet.halted ??= view.stop;
  retain?.({
    run,
    view,
    ...(sourceTask ? { task: sourceTask } : {}),
    ...(domain ? { domain } : {}),
    ...(selectedWitness ? { mathematicalWitness: selectedWitness } : {}),
    ...(best ? { witness: best.witness, program: best.program, publication: best.receipt } : {}),
    ...(provided?.sourceLabel ? { sourceLabel: provided.sourceLabel } : {}),
    lastDomain,
    ...(best ? { lastProgram: nativeSectionProgramStats(best.program) } : {}),
  });
  return view;
}

function unsupportedExecution(binding: ResourceOptimizationBinding, reason: string): ResourceOptimizationView {
  return immutable({
    binding,
    status: 'unsupported' as const,
    sourceObservation: 'not-admitted' as const,
    acquisition: {
      provider: 'legacy-section-prefix' as const,
      coverage: 'prefix' as const,
      generation: [],
      availablePlans: 0,
      attemptedPlans: 0,
      skippedPlans: 0,
      unattemptedPlans: 0,
    },
    delivery: { attempts: [], alternatives: 'not-exhausted' as const },
    accounting: { decisions: [] },
    stop: { code: 'unsupported-request' as const, diagnostic: reason },
  });
}

/** Worker-local job keeps the original continuation receipts; only job.view is transported. */
export async function executeNativeSectionOptimizationJob(
  request: NativeSectionOptimizationRequest,
  onProgress?: (view: ResourceOptimizationView) => void,
): Promise<NativeSectionOptimizationJob> {
  const started = createNativeSectionOptimizationRun({
    binding: request.binding,
    profile: request.profile,
    goalContract: request.goalContract,
    wallMilliseconds: request.wallMilliseconds,
    deadlineAt: request.deadlineAt,
    signal: request.signal,
    limits: request.limits,
  });
  if (started.status !== 'ready') throw new Error(started.reason);
  const wallet = ownedRun(started.run);
  const world = Object.freeze({}) as ResourceOptimizationWorld;
  wallet.busy = true;
  try {
    const view = await executeResourceOptimizationPipeline(request, onProgress, started.run, undefined, (frame) =>
      resourceWorlds.set(world, frame),
    );
    return Object.freeze({ run: started.run, world, view });
  } finally {
    wallet.busy = false;
  }
}

/** Existing outer competition owns acquisition and scheduling; this runs exactly one intact plan. */
export async function runNativeSectionOptimizationWorld(
  run: ResourceOptimizationRun,
  request: NativeSectionOptimizationWorldRequest,
  onProgress?: (view: ResourceOptimizationView) => void,
): Promise<ResourceOptimizationWorldExecution> {
  const wallet = ownedRun(run);
  if (wallet.request.goalContract !== 'unqualified-section-area') throw Error('A qualified execution run cannot enter the raw optimizer');
  if (wallet.busy) throw Error('A resource optimization run already owns an active world');
  const fields = ['task', 'sourceLabel', 'decisionAllowance'];
  if (Reflect.ownKeys(request).some((key) => typeof key !== 'string' || !fields.includes(key)))
    throw Error('Unqualified world requests cannot carry extra commitments');
  if (request.sourceLabel !== undefined && (typeof request.sourceLabel !== 'string' || request.sourceLabel.length > 4096))
    throw Error('Invalid observational source label');
  if (!request.task?.input) throw Error('A world requires its original prepared input');
  const supplied = Object.freeze({ task: request.task, sourceLabel: request.sourceLabel, decisionAllowance: request.decisionAllowance });
  const world = Object.freeze({}) as ResourceOptimizationWorld;
  wallet.busy = true;
  try {
    const view = await executeResourceOptimizationPipeline(
      { ...wallet.request, kind: 'section', input: supplied.task.input! },
      onProgress,
      run,
      supplied,
      (frame) => resourceWorlds.set(world, frame),
    );
    return Object.freeze({ world, view });
  } finally {
    wallet.busy = false;
  }
}

/** Cumulative data only; false retains the last observed context without checking time or authority. */
/** A historical error description only: neither a foreign exception nor a stop alone issues this run's failure. */
export function resourceOptimizationRunFailure(run: ResourceOptimizationRun, error: unknown): ResourceOptimizationFailure | undefined {
  const wallet = resourceRuns.get(run);
  if (!wallet || !error || typeof error !== 'object') return undefined;
  const failure = issuedExecutionFailures.get(error);
  return failure && failure === wallet.halted ? immutable(failure) : undefined;
}

export function resourceOptimizationRunAccounting(run: ResourceOptimizationRun, observeTime = true): ResourceOptimizationAccounting {
  const wallet = ownedRun(run);
  return immutable({
    ...(wallet.halted ? { stop: wallet.halted } : {}),
    context: observeTime ? resourceOptimizationContextView(wallet.context) : snapshotContext(ownedContext(wallet.context)),
    acquisition: resourceOptimizationAcquisitionLedgerView(wallet.acquisition),
    queryBinding: { ...wallet.queryBinding },
    source: { ...wallet.source },
    domain: { ...wallet.domain },
    admission: { ...wallet.admission },
    ...(wallet.searchStarted ? { search: wallet.search } : {}),
    native: { ...wallet.native },
    publication: { ...wallet.publication },
    materialization: { ...wallet.materialization },
    ...(wallet.request.goalContract === 'qualified-section-area'
      ? {
          qualification: wallet.qualification,
          qualificationAttempts: { ...wallet.qualificationAttempts, limits: wallet.limits.qualificationAttempts },
        }
      : {}),
    decisions: wallet.decisions,
  });
}

/** Observe actual spent producer/retention deltas before checking the common deadline; no child can be replaced. */
export function chargeResourceOptimizationAcquisition(
  run: ResourceOptimizationRun,
  handles: ResourceOptimizationAcquisitionCharge,
): ResourceOptimizationAcquisitionChargeResult {
  const wallet = ownedRun(run);
  const charged = chargeResourceOptimizationAcquisitionLedger(wallet.acquisition, handles, {
    checkpoint: () => resourceOptimizationRunCheckpoint(run),
  });
  if (charged.status !== 'charged') {
    const contextStatus = resourceOptimizationContextView(wallet.context).status;
    wallet.halted ??= Object.freeze({
      code:
        charged.code === 'checkpoint'
          ? contextStatus === 'active'
            ? 'callback-failure'
            : contextStatus
          : charged.code === 'capacity'
            ? 'acquisition-budget'
            : charged.code === 'acquisition-not-current'
              ? 'source-invalid'
              : 'unsupported-request',
      diagnostic: `Acquisition ${charged.code}: ${charged.reason}`,
    });
  }
  return charged;
}

/** This wrapper is allocation/accounting only. Producer progress never becomes source/exhaustion authority here. */
export async function runResourceOptimizationAcquisition<T>(run: ResourceOptimizationRun, operation: () => T | Promise<T>): Promise<T> {
  const wallet = ownedRun(run);
  if (!resourceOptimizationRunCheckpoint(run)) {
    if (wallet.halted) throw issuedResourceExecutionFailure(wallet.halted);
    throw new ResourceOptimizationInterruption(resourceOptimizationContextView(wallet.context).status as ResourceOptimizationStop);
  }
  return runResourceOptimizationPhase(wallet.context, 'acquisition', async () => {
    const value = await operation();
    if (!resourceOptimizationRunCheckpoint(run)) {
      if (wallet.halted) throw issuedResourceExecutionFailure(wallet.halted);
      throw new ResourceOptimizationInterruption(resourceOptimizationContextView(wallet.context).status as ResourceOptimizationStop);
    }
    return value;
  });
}

/** Fresh active observation budget, durable source links, and the original request binding stay separate. */
export function resourceOptimizationWorldView(
  world: ResourceOptimizationWorld,
  observationRun: ResourceOptimizationRun,
): ResourceOptimizationWorldObservation {
  const frame = resourceWorlds.get(world),
    wallet = resourceRuns.get(observationRun);
  if (!frame || !wallet) return { status: 'unsupported', reason: 'Foreign resource world or observation run' };
  if (!frame.task) return { status: 'unsupported', reason: 'The world has no captured intact task', view: frame.view };
  const original = ownedRun(frame.run);
  if (resourceOptimizationContextView(original.context).status === 'binding-changed')
    return { status: 'unsupported', reason: 'The original world binding was invalidated', view: frame.view };
  if (
    wallet.request.binding.requestKey !== original.request.binding.requestKey ||
    wallet.request.binding.locale !== original.request.binding.locale ||
    wallet.request.profile !== original.request.profile ||
    wallet.request.goalContract !== original.request.goalContract
  )
    return { status: 'unsupported', reason: 'Observation run belongs to another source or query', view: frame.view };
  if (wallet.sourceInput !== undefined && original.sourceInput !== undefined && wallet.sourceInput !== original.sourceInput) {
    invalidateResourceOptimizationContext(wallet.context);
    return { status: 'unsupported', reason: 'Observation run binds a different original input', view: frame.view };
  }
  const observationCheckpoint = () => resourceOptimizationRunCheckpoint(observationRun);
  let observationBudgetStopped = false;
  let programView: NativeSectionProgramView | undefined;
  let publicationView: NativeSectionPublicationView | undefined;
  if (!observationCheckpoint())
    return { status: 'inconclusive', reason: wallet.halted?.diagnostic ?? 'Observation budget stopped', view: frame.view };
  const charge = (stats: NativeSectionDomainStats) => {
    const before = frame.lastDomain;
    addNumbers(
      wallet.domain,
      { work: stats.work, bytes: stats.bytes, nativeApplications: stats.nativeApplications, nativeOutputs: stats.nativeOutputs },
      before && {
        work: before.work,
        bytes: before.bytes,
        nativeApplications: before.nativeApplications,
        nativeOutputs: before.nativeOutputs,
      },
    );
    if (stats.source) addNumbers(wallet.source, stats.source, before?.source);
    frame.lastDomain = stats;
    const allowed =
      observationCheckpoint() &&
      wallet.source.work <= wallet.limits.source.work &&
      wallet.source.bytes <= wallet.limits.source.bytes &&
      wallet.domain.work <= wallet.limits.domain.work &&
      wallet.domain.bytes <= wallet.limits.domain.bytes;
    observationBudgetStopped ||= !allowed;
    return allowed;
  };
  const chargeProgram = () => {
    if (!frame.program) return observationCheckpoint();
    const next = nativeSectionProgramStats(frame.program);
    addNumbers(wallet.native, next, frame.lastProgram);
    frame.lastProgram = next;
    wallet.programStats.set(frame.program, next);
    const allowed =
      observationCheckpoint() &&
      wallet.native.work <= wallet.limits.native.work &&
      wallet.native.metadataFields <= wallet.limits.native.metadataFields &&
      wallet.native.metadataBytes <= wallet.limits.native.metadataBytes &&
      wallet.native.replayOperations <= wallet.limits.native.replayOperations;
    observationBudgetStopped ||= !allowed;
    return allowed;
  };
  try {
    if (frame.domain) {
      const current = nativeSectionDomainView(frame.domain, {
        checkpoint: charge,
        limits: remainingPair(wallet.limits.domain, wallet.domain),
        sourceLimits: boundedRemainingPair(NATIVE_BOX_PROGRAM_SOURCE_LIMITS, wallet.limits.source, wallet.source),
      });
      charge(current.stats);
      if (current.status !== 'ready') {
        if (current.status === 'unsupported') {
          invalidateResourceOptimizationContext(wallet.context);
          invalidateResourceOptimizationContext(original.context);
        }
        return { status: current.status, reason: current.reason, view: frame.view };
      }
      if (frame.witness) resourceClosureWitnessView(current.view.problem, frame.witness);
      if (frame.mathematicalWitness) resourceClosureWitnessView(current.view.problem, frame.mathematicalWitness);
    }
    if (frame.program) {
      programView = nativeSectionProgramView(frame.program, {
        checkpoint: () => {
          if (!chargeProgram()) throw new NativeSectionProgramInterruption('The shared native observation allowance stopped');
        },
      });
      if (!chargeProgram()) throw new NativeSectionProgramInterruption('The shared native observation allowance stopped');
      if (programView.task !== frame.task) throw Error('World program belongs to another intact source task');
    }
    if (frame.publication) {
      if (!frame.program || !frame.witness || frame.view.publication?.cost !== frame.witness.cost)
        throw Error('Published resource price is not bound to its checked witness');
      const current = nativeSectionPublicationView(frame.publication, { checkpoint: chargeProgram });
      publicationView = current;
      chargeProgram();
      if (current.program !== frame.program || current.locale !== original.request.binding.locale) {
        invalidateResourceOptimizationContext(wallet.context);
        invalidateResourceOptimizationContext(original.context);
        return { status: 'unsupported', reason: 'World publication binding changed', view: frame.view };
      }
    }
    if (observationBudgetStopped || !observationCheckpoint())
      return { status: 'inconclusive', reason: 'Observation budget stopped', view: frame.view };
    if (frame.domain) wallet.sourceInput ??= original.sourceInput;
    return Object.freeze({
      status: 'current',
      view: frame.view,
      task: frame.task,
      ...(frame.domain ? { domain: frame.domain } : {}),
      ...(frame.witness ? { witness: frame.witness } : {}),
      ...(frame.mathematicalWitness ? { mathematicalWitness: frame.mathematicalWitness } : {}),
      ...(frame.program ? { program: frame.program } : {}),
      ...(frame.publication ? { publication: frame.publication } : {}),
      ...(programView ? { programView } : {}),
      ...(publicationView ? { publicationView } : {}),
      ...(frame.sourceLabel ? { sourceLabel: frame.sourceLabel } : {}),
      ...(frame.program && frame.witness && frame.publication
        ? {
            checkedPrice: Object.freeze({
              metric: RESOURCE_CLOSURE_METRIC,
              cost: frame.witness.cost,
              language: 'acyclic-program-v1' as const,
              basis: 'checked-used-resource-union' as const,
            }),
          }
        : {}),
      currentTeachingCost: 'not-certified',
    });
  } catch (error) {
    const stopped = observationBudgetStopped || !observationCheckpoint();
    if (!stopped) {
      invalidateResourceOptimizationContext(wallet.context);
      invalidateResourceOptimizationContext(original.context);
    }
    return {
      status: stopped ? 'inconclusive' : 'unsupported',
      reason: error instanceof Error ? error.message : String(error),
      view: frame.view,
    };
  }
}

/** The final worker boundary maps fresh authentication and its charged work into an honest plain snapshot. */
export function resourceOptimizationWorldDelivery(
  world: ResourceOptimizationWorld,
  run: ResourceOptimizationRun,
): ResourceOptimizationWorldDelivery {
  const wallet = ownedRun(run),
    frame = resourceWorlds.get(world);
  let observation = resourceOptimizationWorldView(world, run);
  const charged = resourceOptimizationRunAccounting(run),
    lifetime = charged.context!;
  if (observation.status === 'current' && lifetime.status !== 'active')
    observation = Object.freeze({
      status: lifetime.status === 'binding-changed' ? 'unsupported' : 'inconclusive',
      reason: `The delivery observation stopped: ${lifetime.status}`,
      view: observation.view,
    });
  const original = observation.view ?? frame?.view ?? unsupportedExecution(lifetime.binding, 'No owned resource world is available');
  const accounting = frame?.run === run ? immutable({ ...original.accounting, ...charged }) : original.accounting;
  let view: ResourceOptimizationView;
  if (original.sourceObservation === 'not-admitted' && !original.scope && !original.mathematical && !original.publication) {
    // Admission can stop before a task or domain exists. There is no checked evidence to invalidate.
    view = immutable({ ...original, sourceObservation: 'not-admitted' as const, accounting });
  } else if (observation.status === 'unsupported' || lifetime.status === 'binding-changed') {
    const { scope: _scope, mathematical: _mathematical, publication: _publication, ...earlier } = original;
    view = immutable({
      ...earlier,
      status: 'binding-changed' as const,
      sourceObservation: 'invalidated' as const,
      accounting,
      stop: {
        code: 'binding-changed' as const,
        diagnostic: observation.status === 'current' ? 'Delivery binding changed' : observation.reason,
      },
    });
  } else if (observation.status === 'current') {
    view = immutable({ ...original, sourceObservation: 'current' as const, accounting });
  } else {
    const nativeExceeded = (Object.keys(wallet.limits.native) as (keyof ResourceExecutionLimits['native'])[]).some(
      (key) => wallet.native[key] > wallet.limits.native[key],
    );
    const code: ResourceOptimizationFailure['code'] =
      lifetime.status === 'deadline' || lifetime.status === 'cancelled'
        ? lifetime.status
        : nativeExceeded
          ? 'native-budget'
          : wallet.source.work >= wallet.limits.source.work || wallet.source.bytes >= wallet.limits.source.bytes
            ? 'source-budget'
            : (wallet.halted?.code ?? 'domain-budget');
    view = immutable({
      ...original,
      status: lifetime.status === 'cancelled' ? ('cancelled' as const) : ('inconclusive' as const),
      sourceObservation: 'historical' as const,
      accounting,
      stop: { code, diagnostic: observation.reason },
    });
  }
  return Object.freeze({ observation, view });
}

interface QualifiedProgramBinding {
  readonly source: NativeBoxProgramSource;
  readonly domain: QualifiedNativeSectionDomain;
}
interface NativeExecutionBinding {
  readonly source: NativeBoxProgramSource;
  mode: 'qualified-ledger' | 'direct';
}
const qualifiedExecutionPrograms = new WeakMap<CheckedQualifiedNativeSectionProgram, QualifiedProgramBinding>();
const nativeExecutionPrograms = new WeakMap<CheckedSectionProgram, NativeExecutionBinding>();
const nativeExecutionTasks = new WeakMap<PreparedSectionTask, NativeBoxProgramSource>();
const qualifiedExecutionPublications = new WeakMap<NativeSectionPublication, CheckedSectionProgram>();
const qualifiedExecutionActions = new WeakMap<AuditedNativeSectionRuleAction, CheckedSectionProgram>();

/** Synchronous closed issuers use the same clock and inclusive phase ledger as asynchronous work. */
function runResourceOptimizationSyncPhase<T>(
  context: ResourceOptimizationContext,
  phase: ResourceOptimizationPhase,
  operation: () => T,
): T {
  const owned = ownedContext(context),
    started = observeContext(owned);
  if (owned.stop) throw new ResourceOptimizationInterruption(owned.stop);
  const ledger = owned.phases[phase];
  if (!ledger) throw Error('Unknown finite optimization phase');
  ledger.calls++;
  try {
    const result = operation();
    if (result instanceof Promise) throw Error('A synchronous resource phase returned a promise');
    observeContext(owned);
    if (owned.stop) throw new ResourceOptimizationInterruption(owned.stop);
    ledger.completed++;
    return result;
  } catch (error) {
    observeContext(owned);
    if (owned.stop) {
      ledger.interrupted++;
      throw new ResourceOptimizationInterruption(owned.stop);
    }
    ledger.failed++;
    throw error;
  } finally {
    ledger.wallMilliseconds += Math.max(0, observeContext(owned) - started);
  }
}
function qualifiedWallet(run: ResourceOptimizationRun): ResourceRunWallet {
  const wallet = ownedRun(run);
  if (wallet.request.goalContract !== 'qualified-section-area')
    executionFailure('unsupported-constraints', 'A consumed-method operation requires its qualified execution run');
  const state = resourceOptimizationContextView(wallet.context);
  if (state.status !== 'active') throw new ResourceOptimizationInterruption(state.status);
  if (wallet.halted) throw issuedResourceExecutionFailure(wallet.halted);
  return wallet;
}
function chargeQualifiedAttempt(wallet: ResourceRunWallet, kind: keyof QualifiedNativeSectionAttemptLimits): void {
  if (wallet.qualificationAttempts[kind] >= wallet.limits.qualificationAttempts[kind])
    stopQualified(wallet, 'domain-budget', `The command ${kind} attempt allowance stopped`);
  wallet.qualificationAttempts[kind]++;
}
function stopQualified(wallet: ResourceRunWallet, code: ResourceOptimizationFailure['code'], diagnostic: string): never {
  if (code === 'binding-changed') invalidateResourceOptimizationContext(wallet.context);
  wallet.halted ??= Object.freeze({ code, diagnostic });
  throw issuedResourceExecutionFailure(wallet.halted);
}
function addWorkPair(target: { work: number; bytes: number }, after: WorkPair, before: WorkPair = { work: 0, bytes: 0 }): void {
  addNumbers(target, after, before);
}
function nativeWithin(wallet: ResourceRunWallet): boolean {
  return (Object.keys(wallet.limits.native) as (keyof ResourceExecutionLimits['native'])[]).every(
    (key) => wallet.native[key] <= wallet.limits.native[key],
  );
}
function qualifiedCheckpoint(wallet: ResourceRunWallet): boolean {
  // Observe replacement even after a previous operational stop.
  const active = resourceOptimizationCheckpoint(wallet.context);
  if (!active || wallet.halted) return false;
  let failure: ResourceOptimizationFailure | undefined;
  if (wallet.source.work > wallet.limits.source.work || wallet.source.bytes > wallet.limits.source.bytes)
    failure = { code: 'source-budget', diagnostic: 'The shared source allowance stopped' };
  else if (wallet.admission.work > wallet.limits.admission.work || wallet.admission.bytes > wallet.limits.admission.bytes)
    failure = { code: 'domain-budget', diagnostic: 'The shared backend admission allowance stopped' };
  else if (!nativeWithin(wallet)) failure = { code: 'native-budget', diagnostic: 'The shared native allowance stopped' };
  else {
    const exhausted = (Object.keys(QUALIFICATION_LIMITS) as (keyof typeof QUALIFICATION_LIMITS)[]).find(
      (key) =>
        wallet.qualification[key].work > wallet.limits.qualification[key].work ||
        wallet.qualification[key].bytes > wallet.limits.qualification[key].bytes,
    );
    if (exhausted) {
      const used = wallet.qualification[exhausted],
        limit = wallet.limits.qualification[exhausted];
      failure = {
        code: 'domain-budget',
        diagnostic: `The shared qualification ${exhausted} allowance stopped (work ${used.work}/${limit.work}; bytes ${used.bytes}/${limit.bytes})`,
      };
    }
  }
  if (
    !failure &&
    (wallet.materialization.work > wallet.limits.materialization.work || wallet.materialization.bytes > wallet.limits.materialization.bytes)
  )
    failure = { code: 'native-budget', diagnostic: 'The shared materialization allowance stopped' };
  else if (
    !failure &&
    (Object.keys(wallet.publication) as (keyof NativeSectionPublicationStats)[]).some(
      (key) => wallet.publication[key] > wallet.limits.publication[key],
    )
  )
    failure = { code: 'publication-budget', diagnostic: 'The shared publication allowance stopped' };
  if (failure) wallet.halted = Object.freeze(failure);
  return !wallet.halted;
}
function assertQualifiedActive(wallet: ResourceRunWallet): void {
  if (qualifiedCheckpoint(wallet)) return;
  const state = resourceOptimizationContextView(wallet.context);
  if (state.status !== 'active') throw new ResourceOptimizationInterruption(state.status);
  throw issuedResourceExecutionFailure(wallet.halted!);
}
function attachQualifiedSource(wallet: ResourceRunWallet, source: NativeBoxProgramSource): void {
  const current = nativeBoxProgramSourceStats(source);
  if (wallet.qualifiedSource && wallet.qualifiedSource !== source)
    executionFailure('unsupported-constraints', 'A qualified command retains one exact source and declared language');
  wallet.qualifiedSource = source;
  if (!wallet.sourceStats.has(source)) wallet.sourceStats.set(source, current);
  if (!wallet.qualifiedSources.has(source)) wallet.qualifiedSources.set(source, qualifiedNativeSectionSourceStatistics(source));
}
function chargeQualifiedSource(wallet: ResourceRunWallet, source: NativeBoxProgramSource): void {
  const actual = nativeBoxProgramSourceStats(source),
    before = wallet.sourceStats.get(source);
  if (!before) throw Error('The qualified source has no execution baseline');
  addNumbers(wallet.source, actual, before);
  wallet.sourceStats.set(source, actual);
  const next = qualifiedNativeSectionSourceStatistics(source),
    old = wallet.qualifiedSources.get(source)!;
  addWorkPair(
    wallet.qualification.capture,
    { work: next.captureWork + next.bridgeWork, bytes: next.captureBytes + next.bridgeBytes },
    { work: old.captureWork + old.bridgeWork, bytes: old.captureBytes + old.bridgeBytes },
  );
  addWorkPair(
    wallet.qualification.compiler,
    { work: next.compilerWork, bytes: next.compilerBytes },
    { work: old.compilerWork, bytes: old.compilerBytes },
  );
  addWorkPair(
    wallet.qualification.erasure,
    { work: next.erasureWork, bytes: next.erasureBytes },
    { work: old.erasureWork, bytes: old.erasureBytes },
  );
  addWorkPair(
    wallet.qualification.monitor,
    { work: next.monitorWork, bytes: next.monitorBytes },
    { work: old.monitorWork, bytes: old.monitorBytes },
  );
  addNumbers(wallet.native, next.native, old.native);
  wallet.qualifiedSources.set(source, next);
}
function qualifiedObservationOptions(wallet: ResourceRunWallet, source: NativeBoxProgramSource): QualifiedNativeSectionOptions {
  const erasure = remainingPair(wallet.limits.qualification.erasure, wallet.qualification.erasure),
    monitor = remainingPair(wallet.limits.qualification.monitor, wallet.qualification.monitor);
  return {
    limits: boundedRemainingPair(NATIVE_BOX_PROGRAM_SOURCE_LIMITS, wallet.limits.source, wallet.source),
    compiler: {
      limits: {
        ...QUALIFIED_DEMAND_LIMITS,
        ...boundedRemainingPair(QUALIFIED_DEMAND_LIMITS, wallet.limits.qualification.compiler, wallet.qualification.compiler),
      },
    },
    witness: {
      limits: {
        ...QUALIFIED_WITNESS_LIMITS,
        work: Math.min(QUALIFIED_WITNESS_LIMITS.work, erasure.work, monitor.work),
        bytes: Math.min(QUALIFIED_WITNESS_LIMITS.bytes, erasure.bytes, monitor.bytes),
      },
    },
    materializationLimits: {
      ...wallet.limits.materialization,
      ...boundedRemainingPair(NATIVE_PROGRAM_MATERIALIZE_LIMITS, wallet.limits.materialization, wallet.materialization),
    },
    replayLimits: { replayOperations: Math.max(0, wallet.limits.native.replayOperations - wallet.native.replayOperations) },
    checkpoint: () => {
      chargeQualifiedSource(wallet, source);
      return qualifiedCheckpoint(wallet);
    },
  };
}
function withQualifiedSource<T>(
  run: ResourceOptimizationRun,
  phase: ResourceOptimizationPhase,
  source: NativeBoxProgramSource,
  operation: (wallet: ResourceRunWallet, options: QualifiedNativeSectionOptions) => T,
): T {
  const wallet = qualifiedWallet(run);
  attachQualifiedSource(wallet, source);
  return runResourceOptimizationSyncPhase(wallet.context, phase, () => {
    try {
      const result = operation(wallet, qualifiedObservationOptions(wallet, source));
      chargeQualifiedSource(wallet, source);
      assertQualifiedActive(wallet);
      return result;
    } finally {
      chargeQualifiedSource(wallet, source);
      qualifiedCheckpoint(wallet);
    }
  });
}
export function resourceOptimizationNativeBoxProgramSourceDescriptorView(run: ResourceOptimizationRun, source: NativeBoxProgramSource) {
  return withQualifiedSource(run, 'source', source, (wallet, options) => {
    const result = nativeBoxProgramSourceDescriptorView(source, {
      limits: options.limits,
      checkpoint: options.checkpoint as () => boolean,
    });
    if (result.status === 'ready') {
      const input = result.view.task.input;
      if (!input || (input.scale != null && input.scale.kind !== 'plain'))
        executionFailure('unsupported-profile', 'This native exploration profile requires the plain scale');
      bindRunInput(run, input);
      nativeExecutionTasks.set(result.view.task, source);
    } else if (result.reasonCode === 'binding-changed' || result.reasonCode === 'invalid-source') {
      stopQualified(wallet, 'binding-changed', result.reason);
    }
    return result;
  });
}
export async function acquireResourceOptimizationNativeSectionExplorationSource(
  run: ResourceOptimizationRun,
  input: NativeSectionOptimizationRequest['input'],
) {
  const wallet = qualifiedWallet(run);
  if (input.scale != null && input.scale.kind !== 'plain')
    return { status: 'unsupported' as const, reason: 'This native exploration profile requires the plain scale', selectionWork: 0 };
  return runResourceOptimizationPhase(wallet.context, 'acquisition', () => {
    let acquisition: SectionPlanAcquisition | undefined,
      closed = false;
    const charge = () => {
      if (!acquisition || closed) return qualifiedCheckpoint(wallet);
      const charged = chargeResourceOptimizationAcquisition(run, { acquisition });
      if (charged.status !== 'charged' && charged.code === 'acquisition-not-current') invalidateResourceOptimizationContext(wallet.context);
      return charged.status === 'charged' && qualifiedCheckpoint(wallet);
    };
    const acquisitionView = resourceOptimizationAcquisitionLedgerView(wallet.acquisition);
    if (!acquisitionView) executionFailure('callback-failure', 'The owned acquisition ledger is unavailable');
    const remaining = acquisitionView.remaining;
    try {
      const result = prepareNativeSectionExplorationSource(input, {
        sourceLimits: {
          ...wallet.limits.source,
          ...boundedRemainingPair(NATIVE_BOX_PROGRAM_SOURCE_LIMITS, wallet.limits.source, wallet.source),
        },
        selectionWork: Math.max(0, NATIVE_SECTION_EXPLORATION_SELECTION_WORK - wallet.selectionWork),
        acquisitionLimits: {
          inspections: Math.min(NATIVE_SECTION_EXPLORATION_ACQUISITION_LIMITS.inspections, remaining.proposalUnits),
          states: Math.min(NATIVE_SECTION_EXPLORATION_ACQUISITION_LIMITS.states, remaining.states),
          constructionsPerFamily: Math.min(NATIVE_SECTION_EXPLORATION_ACQUISITION_LIMITS.constructionsPerFamily, remaining.constructions),
          compositions: Math.min(NATIVE_SECTION_EXPLORATION_ACQUISITION_LIMITS.compositions, remaining.factorCompositions),
        },
        observeAcquisition: (actual, phase) => {
          acquisition = actual;
          if (phase === 'closing') {
            // Observe the final authentic prefix before preparation deliberately cancels its private producer.
            try {
              charge();
            } finally {
              closed = true;
            }
          }
        },
        checkpoint: charge,
      });
      wallet.selectionWork += result.selectionWork;
      if (result.stats) addNumbers(wallet.source, result.stats);
      if (result.status === 'ready') {
        wallet.sourceStats.set(result.source, nativeBoxProgramSourceStats(result.source));
        attachQualifiedSource(wallet, result.source);
        if (!result.task.input) executionFailure('unsupported-profile', 'The acquired native source has no original input');
        bindRunInput(run, result.task.input);
        nativeExecutionTasks.set(result.task, result.source);
      }
      charge();
      assertQualifiedActive(wallet);
      return result;
    } finally {
      charge();
    }
  });
}
export function createResourceOptimizationQualifiedNativeSectionQuery(
  run: ResourceOptimizationRun,
  request: Parameters<typeof createQualifiedNativeSectionQuery>[0],
) {
  return withQualifiedSource(run, 'domain', request.source, (wallet, options) => {
    chargeQualifiedAttempt(wallet, 'compilations');
    return createQualifiedNativeSectionQuery(request, options);
  });
}
export function resourceOptimizationQualifiedNativeSectionCapabilities(run: ResourceOptimizationRun, source: NativeBoxProgramSource) {
  return withQualifiedSource(run, 'domain', source, (_wallet, options) =>
    qualifiedNativeSectionCapabilities(source, { limits: options.limits, checkpoint: options.checkpoint }),
  );
}
/** A direct receipt transfers accounting to the source ledger only after its bridge adoption. */
function withQualifiedProgramTransfer<T extends { readonly status: string }>(
  run: ResourceOptimizationRun,
  source: NativeBoxProgramSource,
  program: CheckedSectionProgram,
  operation: (options: QualifiedNativeSectionOptions) => T,
): T {
  return withQualifiedSource(run, 'domain', source, (wallet, options) => {
    const known = nativeExecutionPrograms.get(program);
    if (!known) executionFailure('unsupported-profile', 'Sealing requires a native receipt issued by this execution adapter');
    if (known.source !== source) executionFailure('unsupported-constraints', 'A native receipt cannot move to another exact source');
    chargeNativeProgram(wallet, program);
    let sealed = false;
    try {
      const result = operation(options);
      sealed = result.status === 'sealed';
      return result;
    } finally {
      // The bridge owns the current observation delta even when sealing refuses.
      wallet.programStats.set(program, nativeSectionProgramStats(program));
      if (known || sealed)
        nativeExecutionPrograms.set(program, {
          source,
          mode: qualifiedNativeSectionSourceTracksProgram(source, program) ? 'qualified-ledger' : 'direct',
        });
    }
  });
}
export function sealResourceOptimizationQualifiedNativeSectionPrefix(
  run: ResourceOptimizationRun,
  request: Parameters<typeof sealQualifiedNativeSectionPrefix>[0],
) {
  return withQualifiedProgramTransfer(run, request.source, request.program, (options) =>
    sealQualifiedNativeSectionPrefix(request, { limits: options.limits, checkpoint: options.checkpoint }),
  );
}
export function sealResourceOptimizationQualifiedNativeSectionCommitment(
  run: ResourceOptimizationRun,
  request: Parameters<typeof sealQualifiedNativeSectionCommitment>[0],
) {
  return withQualifiedProgramTransfer(run, request.source, request.program, (options) =>
    sealQualifiedNativeSectionCommitment(request, { limits: options.limits, checkpoint: options.checkpoint }),
  );
}

function qualifiedProgramBinding(program: CheckedQualifiedNativeSectionProgram): QualifiedProgramBinding {
  const binding = qualifiedExecutionPrograms.get(program);
  if (!binding) executionFailure('unsupported-profile', 'The qualified continuation was not issued by this execution adapter');
  return binding;
}
export function resourceOptimizationQualifiedNativeSectionProgramView(
  run: ResourceOptimizationRun,
  program: CheckedQualifiedNativeSectionProgram,
) {
  const binding = qualifiedProgramBinding(program);
  return withQualifiedSource(run, 'native', binding.source, (_wallet, options) => {
    const view = qualifiedNativeSectionProgramView(program, { limits: options.limits, checkpoint: options.checkpoint });
    nativeExecutionPrograms.set(view.finalProgram, { source: binding.source, mode: 'qualified-ledger' });
    nativeExecutionTasks.set(view.domain.source.task, binding.source);
    return view;
  });
}
function nativeProgramBinding(wallet: ResourceRunWallet, program: CheckedSectionProgram): NativeExecutionBinding {
  const binding = nativeExecutionPrograms.get(program);
  if (!binding) executionFailure('unsupported-profile', 'The native program has no source binding in this execution adapter');
  attachQualifiedSource(wallet, binding.source);
  if (binding.mode === 'direct' && !wallet.programStats.has(program)) wallet.programStats.set(program, nativeSectionProgramStats(program));
  return binding;
}
function chargeNativeProgram(wallet: ResourceRunWallet, program: CheckedSectionProgram): void {
  const binding = nativeProgramBinding(wallet, program);
  if (binding.mode === 'qualified-ledger') chargeQualifiedSource(wallet, binding.source);
  else {
    const next = nativeSectionProgramStats(program);
    addNumbers(wallet.native, next, wallet.programStats.get(program));
    wallet.programStats.set(program, next);
  }
}
function nativeProgramCheckpoint(wallet: ResourceRunWallet, program: CheckedSectionProgram): boolean {
  chargeNativeProgram(wallet, program);
  return qualifiedCheckpoint(wallet);
}
export function resourceOptimizationNativeSectionProgramView(run: ResourceOptimizationRun, program: CheckedSectionProgram) {
  const wallet = qualifiedWallet(run),
    binding = nativeProgramBinding(wallet, program);
  return runResourceOptimizationSyncPhase(wallet.context, 'native', () => {
    try {
      const view = nativeSectionProgramView(program, {
        checkpoint: () => {
          if (!nativeProgramCheckpoint(wallet, program))
            throw new NativeSectionProgramInterruption('The shared native observation allowance stopped');
        },
      });
      if (nativeExecutionTasks.get(view.task) !== binding.source)
        stopQualified(wallet, 'binding-changed', 'The native program no longer has its exact source task');
      chargeNativeProgram(wallet, program);
      assertQualifiedActive(wallet);
      return view;
    } finally {
      chargeNativeProgram(wallet, program);
      qualifiedCheckpoint(wallet);
    }
  });
}
export function checkResourceOptimizationNativeSectionProgram(
  run: ResourceOptimizationRun,
  request: Omit<NativeSectionProgramRequest, 'checkpoint'>,
) {
  const wallet = qualifiedWallet(run),
    source = nativeExecutionTasks.get(request.task);
  if (!source) executionFailure('unsupported-profile', 'Fresh native checking requires an acquired source task');
  attachQualifiedSource(wallet, source);
  let previous = emptyNativeStats();
  const charge = (stats: NativeSectionProgramStats) => {
    addNumbers(wallet.native, stats, previous);
    previous = { ...stats };
  };
  return runResourceOptimizationSyncPhase(wallet.context, 'native', () => {
    const remainingReplay = Math.max(0, wallet.limits.native.replayOperations - wallet.native.replayOperations);
    const result = checkNativeSectionProgram({
      ...request,
      replayLimits: {
        ...request.replayLimits,
        replayOperations: Math.min(request.replayLimits?.replayOperations ?? remainingReplay, remainingReplay),
      },
      checkpoint: (_phase, stats) => {
        charge(stats);
        if (!qualifiedCheckpoint(wallet)) throw new NativeSectionProgramInterruption('The shared native checking allowance stopped');
      },
    });
    charge(result.stats);
    if (result.status === 'checked') {
      nativeExecutionPrograms.set(result.program, { source, mode: 'direct' });
      wallet.programStats.set(result.program, nativeSectionProgramStats(result.program));
    } else if (result.reasonCode === 'binding-changed') {
      stopQualified(wallet, 'binding-changed', result.reason);
    }
    assertQualifiedActive(wallet);
    return result;
  });
}
function publicationObserver(wallet: ResourceRunWallet): (stats: NativeSectionPublicationStats) => void {
  let previous = zeroPublicationStats();
  return (stats) => {
    addNumbers(wallet.publication, stats, previous);
    previous = { ...stats };
    assertQualifiedActive(wallet);
  };
}
function remainingPublication(wallet: ResourceRunWallet): NativeSectionPublicationLimits {
  return Object.fromEntries(
    (Object.keys(wallet.publication) as (keyof NativeSectionPublicationStats)[]).map((key) => [
      key,
      Math.max(0, wallet.limits.publication[key] - wallet.publication[key]),
    ]),
  ) as unknown as NativeSectionPublicationLimits;
}
export function publishResourceOptimizationSectionProgram(run: ResourceOptimizationRun, program: CheckedSectionProgram) {
  const wallet = qualifiedWallet(run);
  nativeProgramBinding(wallet, program);
  return runResourceOptimizationSyncPhase(wallet.context, 'publication', () => {
    try {
      const result = publishNativeSectionProgram(program, {
        limits: remainingPublication(wallet),
        observe: publicationObserver(wallet),
        checkpoint: () => nativeProgramCheckpoint(wallet, program),
      });
      chargeNativeProgram(wallet, program);
      if (result.status === 'published') qualifiedExecutionPublications.set(result.publication, program);
      assertQualifiedActive(wallet);
      return result;
    } finally {
      chargeNativeProgram(wallet, program);
      qualifiedCheckpoint(wallet);
    }
  });
}
export function resourceOptimizationSectionPublicationView(run: ResourceOptimizationRun, publication: NativeSectionPublication) {
  const wallet = qualifiedWallet(run),
    program = qualifiedExecutionPublications.get(publication);
  if (!program) executionFailure('unsupported-profile', 'The publication was not issued by this execution adapter');
  nativeProgramBinding(wallet, program);
  return runResourceOptimizationSyncPhase(wallet.context, 'publication', () => {
    try {
      const view = nativeSectionPublicationView(publication, { checkpoint: () => nativeProgramCheckpoint(wallet, program) });
      if (view.program !== program || view.locale !== wallet.request.binding.locale)
        stopQualified(wallet, 'binding-changed', 'The current publication has a different program or locale');
      chargeNativeProgram(wallet, program);
      assertQualifiedActive(wallet);
      return view;
    } finally {
      chargeNativeProgram(wallet, program);
      qualifiedCheckpoint(wallet);
    }
  });
}

/** Requirements and rendering consume the same command publication allowance, including refusals. */
export function resourceOptimizationNativeSectionRuleActionRequirements(
  run: ResourceOptimizationRun,
  selection: Omit<Parameters<typeof nativeSectionRuleActionRequirements>[0], 'program'> & { readonly program: CheckedSectionProgram },
) {
  const wallet = qualifiedWallet(run);
  nativeProgramBinding(wallet, selection.program);
  return runResourceOptimizationSyncPhase(wallet.context, 'publication', () => {
    try {
      const result = nativeSectionRuleActionRequirements(selection, {
        limits: remainingPublication(wallet),
        observe: publicationObserver(wallet),
        checkpoint: () => nativeProgramCheckpoint(wallet, selection.program),
      });
      chargeNativeProgram(wallet, selection.program);
      assertQualifiedActive(wallet);
      return result;
    } finally {
      chargeNativeProgram(wallet, selection.program);
      qualifiedCheckpoint(wallet);
    }
  });
}
export function presentResourceOptimizationNativeSectionRuleAction(
  run: ResourceOptimizationRun,
  request: Omit<Parameters<typeof presentNativeSectionRuleAction>[0], 'program'> & { readonly program: CheckedSectionProgram },
) {
  const wallet = qualifiedWallet(run);
  nativeProgramBinding(wallet, request.program);
  return runResourceOptimizationSyncPhase(wallet.context, 'publication', () => {
    try {
      const result = presentNativeSectionRuleAction(request, {
        limits: remainingPublication(wallet),
        observe: publicationObserver(wallet),
        checkpoint: () => nativeProgramCheckpoint(wallet, request.program),
      });
      chargeNativeProgram(wallet, request.program);
      assertQualifiedActive(wallet);
      if (result.status === 'audited') qualifiedExecutionActions.set(result.action, request.program);
      return result;
    } finally {
      chargeNativeProgram(wallet, request.program);
      qualifiedCheckpoint(wallet);
    }
  });
}
export function resourceOptimizationNativeSectionRuleActionView(run: ResourceOptimizationRun, action: AuditedNativeSectionRuleAction) {
  const wallet = qualifiedWallet(run),
    program = qualifiedExecutionActions.get(action);
  if (!program) executionFailure('unsupported-profile', 'The action was not issued by this execution adapter');
  nativeProgramBinding(wallet, program);
  return runResourceOptimizationSyncPhase(wallet.context, 'publication', () => {
    try {
      const view = nativeSectionRuleActionView(action, { checkpoint: () => nativeProgramCheckpoint(wallet, program) });
      if (view.program !== program || view.locale !== wallet.request.binding.locale)
        stopQualified(wallet, 'binding-changed', 'The current action has a different program or locale');
      chargeNativeProgram(wallet, program);
      assertQualifiedActive(wallet);
      return view;
    } finally {
      chargeNativeProgram(wallet, program);
      qualifiedCheckpoint(wallet);
    }
  });
}

/** Conversion, backend admission and adapter capture/mapping retain independent cumulative stage caps. */
function chargeQualifiedAdmission(
  wallet: ResourceRunWallet,
  statistics: QualifiedNativeSectionResourceStatistics,
  before?: QualifiedNativeSectionResourceStatistics,
): void {
  addNumbers(
    wallet.admission,
    { ...emptyClosureStats(), work: statistics.admissionWork, bytes: statistics.admissionBytes },
    { ...emptyClosureStats(), work: before?.admissionWork ?? 0, bytes: before?.admissionBytes ?? 0 },
  );
}

function chargeQualifiedResourceStatistics(
  wallet: ResourceRunWallet,
  statistics: QualifiedNativeSectionResourceStatistics,
  before?: QualifiedNativeSectionResourceStatistics,
): void {
  addWorkPair(
    wallet.qualification.conversion,
    { work: statistics.conversionWork, bytes: statistics.conversionBytes },
    { work: before?.conversionWork ?? 0, bytes: before?.conversionBytes ?? 0 },
  );
  addWorkPair(
    wallet.qualification.adapter,
    { work: statistics.captureWork + statistics.mappingWork, bytes: statistics.captureBytes + statistics.mappingBytes },
    { work: (before?.captureWork ?? 0) + (before?.mappingWork ?? 0), bytes: (before?.captureBytes ?? 0) + (before?.mappingBytes ?? 0) },
  );
  chargeQualifiedAdmission(wallet, statistics, before);
}
function chargeQualifiedResource(
  wallet: ResourceRunWallet,
  resource: QualifiedNativeSectionResourceDomain,
  statistics = qualifiedNativeSectionResourceDomainStatistics(resource),
): void {
  chargeQualifiedResourceStatistics(wallet, statistics, wallet.qualifiedResources.get(resource));
  wallet.qualifiedResources.set(resource, statistics);
}
/** Construct one checked conditional continuation. This does not optimize or claim generation closure. */
export async function runQualifiedNativeSectionContinuation(run: ResourceOptimizationRun, domain: QualifiedNativeSectionDomain) {
  const wallet = qualifiedWallet(run);
  if (wallet.busy) executionFailure('unsupported-request', 'A qualified command already has an active continuation');
  chargeQualifiedAttempt(wallet, 'continuations');
  wallet.busy = true;
  try {
    const source = qualifiedNativeSectionDomainBinding(domain).source;
    attachQualifiedSource(wallet, source);
    const qualified = withQualifiedSource(run, 'domain', source, (_wallet, options) =>
      qualifiedNativeSectionDomainView(domain, { limits: options.limits, checkpoint: options.checkpoint }),
    );
    if (!['area-rectangle', 'area-fan', 'area-partition'].includes(qualified.qualification))
      executionFailure('unsupported-constraints', 'A continuation needs one registered consumed area method');
    if (!qualified.source.task.input) executionFailure('unsupported-profile', 'The qualified source has no original input');
    bindRunInput(run, qualified.source.task.input);
    nativeExecutionTasks.set(qualified.source.task, source);
    const resourceOptions = () => ({
      checkpoint: () => {
        chargeQualifiedSource(wallet, source);
        return qualifiedCheckpoint(wallet);
      },
      sourceLimits: boundedRemainingPair(NATIVE_BOX_PROGRAM_SOURCE_LIMITS, wallet.limits.source, wallet.source),
      conversionLimits: {
        ...QUALIFIED_DEMAND_LIMITS,
        ...boundedRemainingPair(QUALIFIED_DEMAND_LIMITS, wallet.limits.qualification.conversion, wallet.qualification.conversion),
      },
      problemLimits: {
        ...wallet.limits.admission,
        ...boundedRemainingPair(RESOURCE_CLOSURE_LIMITS, wallet.limits.admission, wallet.admission),
      },
      mappingLimits: boundedRemainingPair(RESOURCE_CLOSURE_LIMITS, wallet.limits.qualification.adapter, wallet.qualification.adapter),
      nativeLimits: (() => {
        const options = qualifiedObservationOptions(wallet, source);
        return { witness: options.witness, materializationLimits: options.materializationLimits, replayLimits: options.replayLimits };
      })(),
    });
    const admitted = withQualifiedSource(run, 'domain', source, () => {
      const result = createQualifiedNativeSectionResourceDomain(domain, resourceOptions());
      chargeQualifiedResourceStatistics(wallet, result.statistics);
      if (result.status === 'ready') wallet.qualifiedResources.set(result.domain, result.statistics);
      return result;
    });
    if (admitted.status !== 'ready') return admitted;
    const resource = admitted.domain;
    const observeResource = () =>
      withQualifiedSource(run, 'domain', source, () => {
        try {
          return qualifiedNativeSectionResourceDomainView(resource, resourceOptions());
        } finally {
          chargeQualifiedResource(wallet, resource);
        }
      });
    const view = observeResource();
    const problem = resourceClosureProblemView(view.problem);
    if (
      view.profile !== 'shared-unit-full-depth-v1' ||
      view.metric !== 'shared-unit-work-v1' ||
      problem.profile !== view.profile ||
      problem.metric !== view.metric ||
      problem.depth !== qualified.compilation.grammar.depth
    )
      stopQualified(wallet, 'binding-changed', 'The closed conditional resource domain changed its profile or depth');
    wallet.searchStarted = true;
    let last: ResourceClosureStats | undefined;
    const chargeClosure = (stats: ResourceClosureStats) => {
      const old = last;
      wallet.search.decodingWork += stats.work - (old?.work ?? 0);
      wallet.search.decodingBytes += stats.bytes - (old?.bytes ?? 0);
      wallet.search.finalizeWork += stats.finalizeWork - (old?.finalizeWork ?? 0);
      last = stats;
    };
    const allowance = searchAllowance(wallet, 0);
    const closureLimits = {
      ...allowance.closureLimits,
      work: Math.min(RESOURCE_CLOSURE_LIMITS.work, allowance.closureLimits?.work ?? allowance.decodingWork, allowance.decodingWork),
      bytes: Math.min(RESOURCE_CLOSURE_LIMITS.bytes, allowance.closureLimits?.bytes ?? allowance.decodingBytes, allowance.decodingBytes),
    };
    const result = await runResourceOptimizationPhase(wallet.context, 'initial-witness', async () => {
      const created = createResourceClosureOracle(view.problem, problem.resources, {
        limits: closureLimits,
        finalizeWork: Math.min(RESOURCE_CLOSURE_FINALIZE_WORK, allowance.finalizeWork),
        checkpoint: () => qualifiedCheckpoint(wallet),
      });
      chargeClosure(created.stats);
      if (created.status !== 'running') return created;
      let current = created.oracle.advance(2048);
      chargeClosure(current.stats);
      while (current.status === 'running') {
        assertQualifiedActive(wallet);
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
        assertQualifiedActive(wallet);
        current = created.oracle.advance(2048);
        chargeClosure(current.stats);
      }
      return current;
    });
    if (result.status !== 'feasible')
      return {
        status: 'inconclusive' as const,
        reason: result.status === 'infeasible' ? 'No continuation was found in this closed finite query' : result.reason,
        statistics: qualifiedNativeSectionResourceDomainStatistics(resource),
      };
    const current = observeResource();
    if (current.problem !== view.problem) stopQualified(wallet, 'binding-changed', 'The conditional query changed during closure');
    const witness = resourceClosureWitnessView(view.problem, result.witness);
    const materializationStart = { work: wallet.source.work, bytes: wallet.source.bytes };
    let checked: ReturnType<typeof checkQualifiedNativeSectionResourceWitness>;
    try {
      checked = withQualifiedSource(run, 'native', source, () => {
        try {
          return checkQualifiedNativeSectionResourceWitness({ domain: resource, witness }, resourceOptions());
        } finally {
          chargeQualifiedResource(wallet, resource);
        }
      });
    } finally {
      wallet.materialization.work += wallet.source.work - materializationStart.work;
      wallet.materialization.bytes += wallet.source.bytes - materializationStart.bytes;
      qualifiedCheckpoint(wallet);
    }
    assertQualifiedActive(wallet);
    if (checked.status !== 'checked') return checked;
    if (checked.analysis.total.cost !== witness.cost || checked.analysis.total.depth > problem.depth)
      stopQualified(wallet, 'inconsistent-certificates', 'The checked conditional work or original depth differs');
    qualifiedExecutionPrograms.set(checked.program, { source, domain });
    resourceOptimizationQualifiedNativeSectionProgramView(run, checked.program);
    return Object.freeze({ ...checked, witness, cost: witness.cost, optimality: 'not-claimed' as const });
  } finally {
    wallet.busy = false;
    qualifiedCheckpoint(wallet);
  }
}
