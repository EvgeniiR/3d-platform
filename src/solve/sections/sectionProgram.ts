/** Closed native source profiles share original theorem checks and private receipt lifetime; no caller supplies an authority callback. */
import { immutable } from '../claim/identity';
import { FINITE_CATALOGUE_LIMITS, finiteMetadataEnvelope } from '../claim/finitePlanCatalogue';
import { replayAcyclicProgram, replayAncestorProgram, searchLimits } from '../claim/replay';
import { holds } from '../claim/truth';
import type {
  ApplicationStore,
  Candidate,
  ObjectivePlan,
  ProofContext,
  ProofSnapshot,
  ReplayedProof,
  RuleRegistry,
  SearchLimits,
} from '../claim/types';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import type { SolveInput } from '../types';
import { sectionGoalPolicy } from './goalPolicy';
import { checkNativeBoxProgramSourceDeclarations, checkNativeBoxProgramTaskFrame } from './nativeBoxProgramFrame';
import { prepareSectionSource, type PreparedSectionTask } from './prepare';
import { readNativeProgramQuantity, type NativeProgramQuantity } from './nativeProgramQuantity';
import { SECTION_RULES } from './registry';
import { checkNativeMidpointSectionTaskSource, NATIVE_MIDPOINT_SECTION_SOURCE_PROFILE } from './nativeMidpointSectionFrame';
import type { SectionPlanRecipe } from './types';

declare const programBrand: unique symbol;
export interface CheckedSectionProgram {
  readonly [programBrand]: true;
  readonly profile: 'checked-native-section-program-v1';
}
export interface NativeSectionProgramView {
  readonly language: 'acyclic-program-v1';
  readonly quantity: NativeProgramQuantity;
  readonly task: PreparedSectionTask;
  readonly plan: ObjectivePlan;
  readonly input: Readonly<SolveInput>;
  /** Inert legacy finite-language data; current native sources carry no metric recipe. */
  readonly recipe?: SectionPlanRecipe;
  readonly snapshot: ProofSnapshot;
  readonly context: ProofContext;
  readonly registry: RuleRegistry;
  readonly proof: ReplayedProof;
  /** Original immutable wire records; reading them grants no new replay or finite-domain authority. */
  readonly candidate: Candidate;
  readonly store: ApplicationStore;
  readonly validationLimits: Readonly<SearchLimits>;
  readonly finiteDomainMembership: 'not-certified-by-native-replay';
  readonly optimization: 'not-authorized-by-native-replay';
}
declare const constructedProgramBrand: unique symbol;
export interface CheckedConstructedSectionProgram {
  readonly [constructedProgramBrand]: true;
  readonly profile: 'checked-constructed-section-program-v1';
}
export interface ConstructedSectionProgramView extends Omit<NativeSectionProgramView, 'language'> {
  readonly sourceProfile: typeof NATIVE_MIDPOINT_SECTION_SOURCE_PROFILE;
  readonly language: 'full-cooutput-ancestor-v1';
}
export interface NativeSectionProgramStats {
  /** Logical units: metadata fields, stock descriptor fields, replay ticks and explicit source/frame calls. */
  readonly work: number;
  /** Refused metadata preflights are conservatively charged at the full bounded envelope. */
  readonly metadataFields: number;
  readonly metadataBytes: number;
  readonly stockFrameChecks: number;
  readonly stockFields: number;
  readonly sourceRevalidations: number;
  readonly taskFrameChecks: number;
  readonly replayOperations: number;
  readonly applications: number;
  readonly orderedRoles: number;
  readonly fullOutputs: number;
}
type ProgramStats = { -readonly [K in Exclude<keyof NativeSectionProgramStats, 'work'>]: number };
const emptyStats = (): ProgramStats => ({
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
});
const observedStats = (stats: ProgramStats): NativeSectionProgramStats =>
  Object.freeze({
    ...stats,
    work: stats.metadataFields + stats.stockFields + stats.sourceRevalidations + stats.taskFrameChecks + stats.replayOperations,
  });
export type NativeSectionProgramResult = (
  | { readonly status: 'checked'; readonly program: CheckedSectionProgram }
  | {
      readonly status: 'unsupported' | 'inconclusive';
      readonly reasonCode: 'binding-changed' | 'budget' | 'not-admitted';
      readonly reason: string;
    }
) & { readonly stats: NativeSectionProgramStats };
export type ConstructedSectionProgramResult = (
  | { readonly status: 'checked'; readonly program: CheckedConstructedSectionProgram }
  | {
      readonly status: 'unsupported' | 'inconclusive';
      readonly reasonCode: 'binding-changed' | 'budget' | 'not-admitted';
      readonly reason: string;
    }
) & { readonly stats: NativeSectionProgramStats };
export interface NativeSectionProgramRequest {
  readonly task: PreparedSectionTask;
  readonly candidate: Candidate;
  readonly store: ApplicationStore;
  /** Operational limits may only tighten the existing replay baseline; they do not define a theorem language. */
  readonly replayLimits?: Partial<SearchLimits>;
  /** Observational shared-job checkpoint. Throwing stops this operation; the callback grants no authority. */
  readonly checkpoint?: (
    phase: 'before-source' | 'before-replay' | 'replay-progress' | 'after-replay' | 'before-authentication' | 'after-authentication',
    stats: NativeSectionProgramStats,
  ) => void;
}
export class NativeSectionProgramInterruption extends Error {}
class NativeSectionFrameChanged extends Error {}

/** Capture data descriptors without invoking metadata accessors; nested producer metadata is included. */
function captureStockFrame() {
  const seen = new Set<object>();
  const frames: { object: object; prototype: object | null; descriptors: PropertyDescriptorMap }[] = [];
  let fields = 0;
  const visit = (value: unknown, depth = 0): void => {
    if (!value || typeof value !== 'object' || seen.has(value)) return;
    if (depth > 64) throw Error('Native section registry metadata depth');
    seen.add(value);
    const descriptors = Object.getOwnPropertyDescriptors(value);
    fields += Reflect.ownKeys(descriptors).length;
    if (fields > 65_536) throw Error('Native section registry metadata envelope');
    frames.push({ object: value, prototype: Object.getPrototypeOf(value), descriptors });
    for (const descriptor of Object.values(descriptors)) {
      if (!('value' in descriptor)) throw Error('Native section registry metadata accessor');
      visit(descriptor.value, depth + 1);
    }
  };
  visit(SECTION_RULES);
  visit(SECTION_AUTHORITY);
  return (stats?: ProgramStats) => {
    if (stats) stats.stockFrameChecks++;
    return frames.every(({ object, prototype, descriptors }) => {
      if (Object.getPrototypeOf(object) !== prototype) return false;
      const current = Object.getOwnPropertyDescriptors(object);
      const keys = Reflect.ownKeys(descriptors);
      return (
        keys.length === Reflect.ownKeys(current).length &&
        keys.every((key) => {
          if (stats) stats.stockFields++;
          const before = Reflect.get(descriptors, key) as PropertyDescriptor;
          const after = Reflect.get(current, key) as PropertyDescriptor | undefined;
          return (
            after &&
            ['value', 'get', 'set', 'writable', 'enumerable', 'configurable'].every(
              (field) => Reflect.get(before, field) === Reflect.get(after, field),
            )
          );
        })
      );
    });
  };
}
const stockFrameCurrent = captureStockFrame();
// Kernel calls use captured original functions; caller checkpoints cannot replace a live callback.
const stockRegistry: RuleRegistry = Object.freeze(SECTION_RULES.map((rule) => Object.freeze({ ...rule })));
const stockAuthority = Object.freeze({ ...SECTION_AUTHORITY });
type SourceProfile = 'native' | 'constructed';
const callbacks = (profile: SourceProfile) => [
  searchLimits,
  holds,
  sectionGoalPolicy,
  prepareSectionSource,
  finiteMetadataEnvelope,
  readNativeProgramQuantity,
  ...(profile === 'native'
    ? [replayAcyclicProgram, checkNativeBoxProgramSourceDeclarations, checkNativeBoxProgramTaskFrame]
    : [replayAncestorProgram, checkNativeMidpointSectionTaskSource]),
];
const stockCallbacks = { native: callbacks('native'), constructed: callbacks('constructed') };
function assertStock(stats: ProgramStats | undefined, profile: SourceProfile): void {
  if (!stockFrameCurrent(stats) || callbacks(profile).some((value, index) => value !== stockCallbacks[profile][index]))
    throw new NativeSectionFrameChanged('Native section checker or source frame changed');
}
type ProgramCheckpoint = NonNullable<NativeSectionProgramRequest['checkpoint']>;
const owned = new WeakMap<
  CheckedSectionProgram,
  { readonly view: NativeSectionProgramView; readonly current: (checkpoint?: ProgramCheckpoint) => void; readonly stats: ProgramStats }
>();
const constructed = new WeakMap<
  CheckedConstructedSectionProgram,
  { readonly view: ConstructedSectionProgramView; readonly current: (checkpoint?: ProgramCheckpoint) => void; readonly stats: ProgramStats }
>();
const requireProgram: (condition: unknown, message: string) => asserts condition = (condition, message) => {
  if (!condition) throw Error(message);
};
function readCheckpoint(options: { readonly checkpoint?: ProgramCheckpoint }): ProgramCheckpoint | undefined {
  const descriptor = Object.getOwnPropertyDescriptor(options, 'checkpoint');
  requireProgram(
    !descriptor || ('value' in descriptor && (descriptor.value === undefined || typeof descriptor.value === 'function')),
    'Native checkpoint must be a data callback',
  );
  return descriptor?.value as ProgramCheckpoint | undefined;
}
function guardedCheckpoint(
  callback: ProgramCheckpoint | undefined,
  stats: ProgramStats | undefined,
  profile: SourceProfile,
): (phase: Parameters<ProgramCheckpoint>[0]) => void {
  return (phase) => {
    assertStock(stats, profile);
    try {
      callback?.(phase, observedStats(stats ?? emptyStats()));
    } catch (error) {
      throw new NativeSectionProgramInterruption(error instanceof Error ? error.message : 'Native program checkpoint interrupted');
    }
    assertStock(stats, profile);
  };
}

/** Freshly validate one root-connected native program; copied proofs and task records confer no authority. */
export function checkNativeSectionProgram(request: NativeSectionProgramRequest): NativeSectionProgramResult {
  return checkSectionProgram(request, 'native');
}

export function checkConstructedSectionProgram(request: NativeSectionProgramRequest): ConstructedSectionProgramResult {
  return checkSectionProgram(request, 'constructed');
}

function checkSectionProgram(request: NativeSectionProgramRequest, profile: 'native'): NativeSectionProgramResult;
function checkSectionProgram(request: NativeSectionProgramRequest, profile: 'constructed'): ConstructedSectionProgramResult;
function checkSectionProgram(
  request: NativeSectionProgramRequest,
  profile: SourceProfile,
): NativeSectionProgramResult | ConstructedSectionProgramResult {
  const stats = emptyStats();
  try {
    const onCheckpoint = readCheckpoint(request);
    const checkpoint = guardedCheckpoint(onCheckpoint, stats, profile);
    checkpoint('before-source');
    assertStock(stats, profile);
    stats.metadataFields = FINITE_CATALOGUE_LIMITS.fields;
    stats.metadataBytes = FINITE_CATALOGUE_LIMITS.borrowedBytes;
    const metadata = finiteMetadataEnvelope(request);
    stats.metadataFields = metadata.fields;
    stats.metadataBytes = metadata.metadataBytes + metadata.borrowedBytes;
    const task = immutable(request.task),
      candidate = immutable(request.candidate),
      store = immutable(request.store);
    const sourceOnly = profile === 'native' && !!task.ordinary && task.plans.length === 0;
    requireProgram(
      task.status === 'ready' && (sourceOnly || task.plans.length === 1) && task.input,
      'One original native section task is required',
    );
    const selected = task.plans[0],
      snapshot = sourceOnly ? task.ordinary!.source : selected.snapshot,
      context = task.context;
    requireProgram(task.question.kind === 'section' && snapshot.section?.kind === 'section', 'Native area section required');
    requireProgram(task.input.method === 'synthetic', 'Synthetic source required');
    const quantityResult = readNativeProgramQuantity(task.input.scale);
    requireProgram(quantityResult.status === 'ready', 'Unsupported native program quantity');
    const { status: _quantityStatus, ...quantityData } = quantityResult;
    const quantity = Object.freeze(quantityData);
    requireProgram(
      task.input.route === undefined && (sourceOnly || selected.recipe.route === undefined),
      'Qualified section route requires a consumed-method contract',
    );
    if (profile === 'native') {
      checkNativeBoxProgramSourceDeclarations({
        snapshot,
        context,
        plane: task.question.plane,
        quantityKind: task.input.scale?.kind ?? 'plain',
        quantity: task.input.scale,
      });
    } else {
      stats.taskFrameChecks++;
      checkNativeMidpointSectionTaskSource(task);
    }
    const baseline = searchLimits({ depth: 32, auxiliaries: profile === 'native' ? 0 : 1, goalCorners: profile === 'native' ? 0 : 3 });
    const supplied = request.replayLimits ?? {};
    for (const key of Object.keys(supplied) as (keyof SearchLimits)[])
      requireProgram(
        Object.hasOwn(baseline, key) && Number.isSafeInteger(supplied[key]) && supplied[key]! >= 0 && supplied[key]! <= baseline[key],
        'Native replay limits may only tighten the baseline',
      );
    const limits = Object.freeze(searchLimits({ ...baseline, ...supplied }));
    const goalPolicy = sectionGoalPolicy(snapshot, context),
      plan = Object.freeze({ id: sourceOnly ? task.ordinary!.owner : selected.recipe.id, snapshot });
    checkpoint('before-replay');
    assertStock(stats, profile);
    const runReplay = profile === 'native' ? replayAcyclicProgram : replayAncestorProgram;
    const checked = runReplay(
      snapshot,
      candidate,
      store,
      stockRegistry,
      limits,
      stockAuthority,
      { context, goalPolicy },
      onCheckpoint
        ? (progress) => {
            stats.replayOperations = progress.operations;
            stats.applications = progress.applications;
            stats.orderedRoles = progress.orderedRoles;
            stats.fullOutputs = progress.fullOutputs;
            checkpoint('replay-progress');
          }
        : undefined,
    );
    stats.replayOperations = checked.stats.operations;
    stats.applications = checked.stats.applications;
    stats.orderedRoles = checked.stats.orderedRoles;
    stats.fullOutputs = checked.stats.fullOutputs;
    checkpoint('after-replay');
    if (!checked.ok) {
      assertStock(stats, profile);
      return {
        status: checked.kind === 'inconclusive' ? 'inconclusive' : 'unsupported',
        reasonCode: checked.kind === 'inconclusive' ? 'budget' : 'not-admitted',
        reason: checked.error,
        stats: observedStats(stats),
      };
    }
    const proof = checked.proof;
    requireProgram(
      profile !== 'native' || proof.applications.every((app) => app.introduces.length === 0),
      'Native program cannot introduce a point',
    );
    const current = (observationCheckpoint?: ProgramCheckpoint) => {
      const authenticateCheckpoint = guardedCheckpoint(observationCheckpoint, stats, profile);
      authenticateCheckpoint('before-authentication');
      assertStock(stats, profile);
      stats.sourceRevalidations++;
      requireProgram(SECTION_AUTHORITY.validate(snapshot), 'Native section source is no longer admitted');
      if (profile === 'native') {
        checkNativeBoxProgramSourceDeclarations({
          snapshot,
          context,
          plane: task.question.plane,
          quantityKind: task.input!.scale?.kind ?? 'plain',
          quantity: task.input!.scale,
        });
        stats.taskFrameChecks++;
        checkNativeBoxProgramTaskFrame(task, plan, proof);
      } else {
        stats.taskFrameChecks++;
        checkNativeMidpointSectionTaskSource(task);
      }
      authenticateCheckpoint('after-authentication');
      // Source callbacks are allowed to fail; they cannot change the frame and issue a stale receipt.
      assertStock(stats, profile);
    };
    current(onCheckpoint);
    const common = {
      quantity,
      task,
      plan,
      input: task.input,
      ...(!sourceOnly ? { recipe: selected.recipe } : {}),
      snapshot,
      context,
      registry: SECTION_RULES,
      proof,
      candidate,
      store,
      validationLimits: limits,
      finiteDomainMembership: 'not-certified-by-native-replay' as const,
      optimization: 'not-authorized-by-native-replay' as const,
    };
    if (profile === 'native') {
      const view: NativeSectionProgramView = Object.freeze({ language: 'acyclic-program-v1', ...common });
      const program = Object.freeze({ profile: 'checked-native-section-program-v1' }) as CheckedSectionProgram;
      owned.set(program, { view, current, stats });
      return { status: 'checked', program, stats: observedStats(stats) };
    }
    const view: ConstructedSectionProgramView = Object.freeze({
      language: 'full-cooutput-ancestor-v1',
      sourceProfile: NATIVE_MIDPOINT_SECTION_SOURCE_PROFILE,
      ...common,
    });
    const program = Object.freeze({ profile: 'checked-constructed-section-program-v1' }) as CheckedConstructedSectionProgram;
    constructed.set(program, { view, current, stats });
    return { status: 'checked', program, stats: observedStats(stats) };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    const budget =
      error instanceof NativeSectionProgramInterruption ||
      /^Outside finite metadata (depth|string|vector|field|byte) envelope$/.test(reason);
    return {
      status: budget ? 'inconclusive' : 'unsupported',
      reasonCode: error instanceof NativeSectionFrameChanged ? 'binding-changed' : budget ? 'budget' : 'not-admitted',
      reason,
      stats: observedStats(stats),
    };
  }
}

/** A current view is available only for the original issued handle; transport and object copies are untrusted. */
export function nativeSectionProgramView(
  program: CheckedSectionProgram,
  options: { readonly checkpoint?: ProgramCheckpoint } = {},
): NativeSectionProgramView {
  const entry = owned.get(program);
  if (!entry) throw Error('Unknown checked native section program');
  entry.current(readCheckpoint(options));
  return entry.view;
}

/** Observational cumulative counters only; this read does not authenticate a proof or grant a capability. */
export function nativeSectionProgramStats(program: CheckedSectionProgram): NativeSectionProgramStats {
  const entry = owned.get(program);
  if (!entry) throw Error('Unknown checked native section program');
  return observedStats(entry.stats);
}

/** The constructed profile is a separate private capability; native or copied handles do not convert. */
export function constructedSectionProgramView(
  program: CheckedConstructedSectionProgram,
  options: { readonly checkpoint?: ProgramCheckpoint } = {},
): ConstructedSectionProgramView {
  const entry = constructed.get(program);
  if (!entry) throw Error('Unknown checked constructed section program');
  entry.current(readCheckpoint(options));
  return entry.view;
}
export function constructedSectionProgramStats(program: CheckedConstructedSectionProgram): NativeSectionProgramStats {
  const entry = constructed.get(program);
  if (!entry) throw Error('Unknown checked constructed section program');
  return observedStats(entry.stats);
}
