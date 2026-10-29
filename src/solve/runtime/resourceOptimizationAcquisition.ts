/** Cumulative producer/retention accounting under one owning runtime wallet; no clock or proof authority. */
import {
  FINITE_CANDIDATE_RETENTION_LIMITS,
  finiteCandidateRetentionLedgerView,
  type FiniteCandidateRetentionLedger,
} from '../claim/finiteCompetition';
import { FINITE_CATALOGUE_LIMITS } from '../claim/finitePlanCatalogue';
import { immutable, isImmutableData } from '../claim/identity';
import { AREA_ACQUISITION_LIMITS } from '../sections/areaProposalCursor';
import {
  sectionPlanAcquisitionSourceFrame,
  sectionPlanAcquisitionAccounting,
  type SectionAcquisitionSourceFrame,
  type SectionPlanAcquisition,
  type SectionPlanAcquisitionProgress,
} from '../sections/planAcquisition';
import { SECTION_RETAINED_WORLD_BYTES } from '../sections/prepare';
import {
  nativeSectionSourceAcquisitionAccounting,
  nativeSectionSourceAcquisitionFrame,
  type NativeSectionSourceAcquisition,
  type NativeSectionSourceAcquisitionProgress,
} from '../sections/nativeSectionSourceAcquisition';
type Acquisition = SectionPlanAcquisition | NativeSectionSourceAcquisition;

export const RESOURCE_OPTIMIZATION_ACQUISITION_LIMITS = Object.freeze({
  acquisitionHandles: AREA_ACQUISITION_LIMITS.worlds,
  retentionHandles: FINITE_CANDIDATE_RETENTION_LIMITS.retained,
  /** The producer's existing inspection + staging + materialization unit, not a source/native work sum. */
  proposalUnits: AREA_ACQUISITION_LIMITS.inspections,
  /** Cumulative producer allocation upper bounds; this is not a heap-object measurement. */
  states: AREA_ACQUISITION_LIMITS.states,
  constructions: AREA_ACQUISITION_LIMITS.inspections,
  factorWorlds: AREA_ACQUISITION_LIMITS.worlds,
  factorBlocks: AREA_ACQUISITION_LIMITS.blocks,
  factorPrefixes: AREA_ACQUISITION_LIMITS.prefixes,
  factorHeaders: AREA_ACQUISITION_LIMITS.headers,
  factorCompositions: AREA_ACQUISITION_LIMITS.compositions,
  factorBytes: AREA_ACQUISITION_LIMITS.encodedBytes,
  constructorRequests: AREA_ACQUISITION_LIMITS.inspections,
  constructorEnumerations: AREA_ACQUISITION_LIMITS.inspections,
  snapshotWorlds: AREA_ACQUISITION_LIMITS.worlds,
  constructorWorlds: AREA_ACQUISITION_LIMITS.worlds,
  worldCacheBytes: SECTION_RETAINED_WORLD_BYTES,
  producerGuardWork: FINITE_CATALOGUE_LIMITS.guardWork,
  producerGuardBytes: FINITE_CATALOGUE_LIMITS.guardBytes,
  retainedCandidates: FINITE_CANDIDATE_RETENTION_LIMITS.retained,
  retainedCandidateBytes: FINITE_CANDIDATE_RETENTION_LIMITS.encodedBytes,
});
export type ResourceOptimizationAcquisitionLimits = Readonly<{
  [Key in keyof typeof RESOURCE_OPTIMIZATION_ACQUISITION_LIMITS]: number;
}>;
type Counters = { -readonly [Key in keyof ResourceOptimizationAcquisitionLimits]: number };
interface ResourceOptimizationAcquisitionComponents {
  readonly inspections: number;
  readonly staging: number;
  readonly materialization: number;
  readonly constructorReuses: number;
  readonly snapshotBytesPeakEstimate: number;
  readonly auditBytesPeakEstimate: number;
  readonly producerWorkingBytesPeakEstimate: number;
}
type Components = { -readonly [Key in keyof ResourceOptimizationAcquisitionComponents]: number };
export interface ResourceOptimizationAcquisitionLedgerView {
  readonly profile: 'resource-optimization-acquisition-v1';
  readonly status: 'active' | 'inconclusive' | 'unsupported';
  readonly limits: ResourceOptimizationAcquisitionLimits;
  readonly totals: ResourceOptimizationAcquisitionLimits;
  readonly remaining: ResourceOptimizationAcquisitionLimits;
  readonly components: ResourceOptimizationAcquisitionComponents;
  readonly stop?: { readonly code: ResourceOptimizationAcquisitionFailure; readonly reason: string; readonly limit?: keyof Counters };
  readonly bytes: 'logical-input-and-wire-estimates-not-VM-heap';
  readonly unmeasured: readonly ['source-and-seed-admission-work', 'outer-original-guard-work', 'display-snapshot-copy-work-and-bytes'];
}
type ResourceOptimizationAcquisitionFailure =
  | 'foreign-ledger'
  | 'invalid-charge'
  | 'checkpoint'
  | 'acquisition-not-current'
  | 'retention-not-owned'
  | 'invalid-accounting'
  | 'capacity';
declare const acquisitionLedgerBrand: unique symbol;
export interface ResourceOptimizationAcquisitionLedger {
  readonly [acquisitionLedgerBrand]: true;
}
export interface ResourceOptimizationAcquisitionCharge {
  readonly acquisition?: Acquisition;
  readonly retention?: FiniteCandidateRetentionLedger;
}
export type ResourceOptimizationAcquisitionChargeResult =
  | {
      readonly status: 'charged';
      readonly view: ResourceOptimizationAcquisitionLedgerView;
      readonly sourceFrame?: SectionAcquisitionSourceFrame;
    }
  | {
      readonly status: 'inconclusive' | 'unsupported';
      readonly code: ResourceOptimizationAcquisitionFailure;
      readonly reason: string;
      /** A foreign ledger has no authenticated view. Genuine ledgers retain the actual current snapshot. */
      readonly view?: ResourceOptimizationAcquisitionLedgerView;
      /** Actual issuer-owned references, not labels; the parent alone binds them to its original request. */
      readonly sourceFrame?: SectionAcquisitionSourceFrame;
    };
interface Snapshot {
  readonly counters: Counters;
  readonly components: Components;
}
interface Record {
  readonly limits: ResourceOptimizationAcquisitionLimits;
  readonly counters: Counters;
  readonly components: Components;
  readonly acquisitions: WeakMap<Acquisition, Snapshot>;
  readonly retentions: WeakMap<FiniteCandidateRetentionLedger, Snapshot>;
  stop?: NonNullable<ResourceOptimizationAcquisitionLedgerView['stop']> & { readonly status: 'inconclusive' | 'unsupported' };
}
const ledgers = new WeakMap<ResourceOptimizationAcquisitionLedger, Record>();
const keys = Object.keys(RESOURCE_OPTIMIZATION_ACQUISITION_LIMITS) as (keyof Counters)[];
const componentKeys: (keyof Components)[] = [
  'inspections',
  'staging',
  'materialization',
  'constructorReuses',
  'snapshotBytesPeakEstimate',
  'auditBytesPeakEstimate',
  'producerWorkingBytesPeakEstimate',
];
const peaks = new Set<keyof Counters>([
  'factorWorlds',
  'factorBlocks',
  'factorPrefixes',
  'factorHeaders',
  'factorCompositions',
  'factorBytes',
  'snapshotWorlds',
  'constructorWorlds',
  'worldCacheBytes',
]);
const componentPeaks = new Set<keyof Components>([
  'snapshotBytesPeakEstimate',
  'auditBytesPeakEstimate',
  'producerWorkingBytesPeakEstimate',
]);
const zero = (): Counters => Object.fromEntries(keys.map((key) => [key, 0])) as Counters;
const zeroComponents = (): Components => Object.fromEntries(componentKeys.map((key) => [key, 0])) as Components;
const natural = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const diagnostic = (error: unknown) => String(error).slice(0, 1024);

function plainData(value: unknown, allowed: readonly string[]): PropertyDescriptorMap {
  if (!value || typeof value !== 'object' || Array.isArray(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value)))
    throw Error('Expected plain accounting data');
  const descriptors = Object.getOwnPropertyDescriptors(value),
    own = Reflect.ownKeys(descriptors);
  if (own.length > allowed.length) throw Error('Unknown accounting field');
  for (let index = 0; index < own.length; index++) {
    const key = own[index];
    if (typeof key !== 'string' || !allowed.includes(key) || !('value' in Reflect.get(descriptors, key)))
      throw Error('Accounting fields cannot be unknown or accessors');
  }
  return descriptors;
}
export function createResourceOptimizationAcquisitionLedger(
  overrides: Partial<ResourceOptimizationAcquisitionLimits> = {},
): ResourceOptimizationAcquisitionLedger {
  const descriptors = plainData(overrides, keys),
    limits: Counters = { ...RESOURCE_OPTIMIZATION_ACQUISITION_LIMITS };
  for (const key of keys) {
    const descriptor = descriptors[key];
    if (!descriptor) continue;
    const value: unknown = descriptor.value;
    if (!natural(value) || value > limits[key]) throw Error(`Invalid acquisition ${key} limit`);
    limits[key] = value;
  }
  const ledger = Object.freeze({}) as ResourceOptimizationAcquisitionLedger;
  ledgers.set(ledger, {
    limits: Object.freeze(limits),
    counters: zero(),
    components: zeroComponents(),
    acquisitions: new WeakMap(),
    retentions: new WeakMap(),
  });
  return ledger;
}
function snapshot(record: Record): ResourceOptimizationAcquisitionLedgerView {
  const remaining = zero();
  for (const key of keys) remaining[key] = Math.max(0, record.limits[key] - record.counters[key]);
  return Object.freeze({
    profile: 'resource-optimization-acquisition-v1',
    status: record.stop?.status ?? 'active',
    limits: record.limits,
    totals: Object.freeze({ ...record.counters }),
    remaining: Object.freeze(remaining),
    components: Object.freeze({ ...record.components }),
    ...(record.stop
      ? {
          stop: Object.freeze({
            code: record.stop.code,
            reason: record.stop.reason,
            ...(record.stop.limit ? { limit: record.stop.limit } : {}),
          }),
        }
      : {}),
    bytes: 'logical-input-and-wire-estimates-not-VM-heap',
    unmeasured: Object.freeze([
      'source-and-seed-admission-work',
      'outer-original-guard-work',
      'display-snapshot-copy-work-and-bytes',
    ] as const),
  });
}
/** Authentic private counters only; a proxy/copy cannot cause a property read or a callback. */
export function resourceOptimizationAcquisitionLedgerView(
  ledger: ResourceOptimizationAcquisitionLedger,
): ResourceOptimizationAcquisitionLedgerView | undefined {
  const record = ledgers.get(ledger);
  return record && snapshot(record);
}
function number(value: unknown): number {
  if (!natural(value)) throw Error('Nonintegral or negative producer accounting');
  return value;
}
function add(first: number, second: number): number {
  const result = first + second;
  if (!natural(result)) throw Error('Accounting total exceeds the safe integer envelope');
  return result;
}
function producerSnapshot(progress: SectionPlanAcquisitionProgress): Snapshot {
  if (
    !isImmutableData(progress) ||
    progress.area.profile !== 'section-area-cooperative-factors-v1' ||
    progress.guard.scope !== 'per-comparison'
  )
    throw Error('Unowned or foreign producer accounting profile');
  const counters = zero(),
    components = zeroComponents(),
    paid = progress.area.paid,
    memory = progress.constructors;
  components.inspections = number(paid.inspections);
  components.staging = number(paid.staging);
  components.materialization = number(paid.materialization);
  counters.proposalUnits = add(add(components.inspections, components.staging), components.materialization);
  counters.states = number(paid.statesAllocatedUpperBound);
  // Index the issuer's immutable numeric rows without caller-owned iterators or reducers.
  const rows = paid.constructions;
  if (!Array.isArray(rows) || Object.getPrototypeOf(rows) !== Array.prototype || rows.length > FINITE_CATALOGUE_LIMITS.plans)
    throw Error('Invalid construction counter rows');
  let cells = 0;
  for (let row = 0; row < rows.length; row++) {
    if (!Object.hasOwn(rows, row)) throw Error('Sparse construction counter rows');
    const values = rows[row];
    if (!Array.isArray(values) || Object.getPrototypeOf(values) !== Array.prototype) throw Error('Invalid construction counter row');
    cells = add(cells, values.length);
    if (cells > FINITE_CATALOGUE_LIMITS.fields) throw Error('Construction counter field envelope');
    for (let column = 0; column < values.length; column++) {
      if (!Object.hasOwn(values, column)) throw Error('Sparse construction counters');
      counters.constructions = add(counters.constructions, number(values[column]));
    }
  }
  const factors = progress.area.retention;
  counters.factorWorlds = number(factors.worlds);
  counters.factorBlocks = number(factors.blocks);
  counters.factorPrefixes = number(factors.prefixes);
  counters.factorHeaders = number(factors.headers);
  counters.factorCompositions = number(factors.compositions);
  counters.factorBytes = number(factors.encodedBytes);
  counters.constructorRequests = number(memory.requests);
  counters.constructorEnumerations = number(memory.examined);
  counters.snapshotWorlds = number(memory.worlds);
  counters.constructorWorlds = number(memory.constructorWorlds);
  counters.worldCacheBytes = number(memory.retainedPeakBytes);
  counters.producerGuardWork = number(progress.guard.work);
  counters.producerGuardBytes = number(progress.guard.bytes);
  components.constructorReuses = number(memory.reused);
  components.snapshotBytesPeakEstimate = number(memory.snapshotPeakBytesEstimate);
  components.auditBytesPeakEstimate = number(memory.auditPeakBytesEstimate);
  components.producerWorkingBytesPeakEstimate = number(progress.area.workingState.retainedPeakBytes);
  return { counters, components };
}
function nativeSourceSnapshot(progress: NativeSectionSourceAcquisitionProgress): Snapshot {
  if (!isImmutableData(progress) || progress.contract !== 'native-source-acquisition-v1')
    throw Error('Unowned native source acquisition accounting');
  const counters = zero(),
    components = zeroComponents();
  components.inspections = number(progress.inspections);
  components.materialization = number(progress.materializations);
  components.snapshotBytesPeakEstimate = number(progress.snapshotBytes);
  components.producerWorkingBytesPeakEstimate = add(number(progress.inputBytes), number(progress.snapshotBytes));
  counters.proposalUnits = add(components.inspections, components.materialization);
  counters.states = number(progress.states);
  counters.snapshotWorlds = number(progress.snapshotWorlds);
  counters.worldCacheBytes = number(progress.snapshotBytes);
  return { counters, components };
}
function delta(next: Snapshot, previous: Snapshot | undefined): Snapshot {
  const counters = zero(),
    components = zeroComponents();
  for (const key of keys) {
    const before = previous?.counters[key] ?? 0,
      observed = next.counters[key];
    if (!natural(observed) || (!peaks.has(key) && observed < before)) throw Error(`Nonmonotone ${key} accounting`);
    next.counters[key] = peaks.has(key) ? Math.max(before, observed) : observed;
    counters[key] = next.counters[key] - before;
  }
  for (const key of componentKeys) {
    const before = previous?.components[key] ?? 0,
      observed = next.components[key];
    if (!natural(observed) || (!componentPeaks.has(key) && observed < before)) throw Error(`Nonmonotone ${key} component`);
    next.components[key] = componentPeaks.has(key) ? Math.max(before, observed) : observed;
    components[key] = next.components[key] - before;
  }
  return { counters, components };
}

/**
 * Debit actual observed deltas, including unsuccessful work. An over-cap completed step is retained honestly and stops
 * this ledger permanently; the parent owns preallocation, its single deadline, original-query binding and all later work.
 */
export function chargeResourceOptimizationAcquisitionLedger(
  ledger: ResourceOptimizationAcquisitionLedger,
  handles: ResourceOptimizationAcquisitionCharge,
  options: { readonly checkpoint?: () => boolean } = {},
): ResourceOptimizationAcquisitionChargeResult {
  const record = ledgers.get(ledger);
  if (!record) return Object.freeze({ status: 'unsupported', code: 'foreign-ledger', reason: 'Foreign acquisition ledger' });
  const result = (sourceFrame?: SectionAcquisitionSourceFrame): ResourceOptimizationAcquisitionChargeResult =>
    Object.freeze({
      ...(record.stop
        ? { status: record.stop.status, code: record.stop.code, reason: record.stop.reason }
        : { status: 'charged' as const }),
      view: snapshot(record),
      ...(sourceFrame ? { sourceFrame } : {}),
    });
  if (record.stop) return result();
  const fail = (status: 'inconclusive' | 'unsupported', code: ResourceOptimizationAcquisitionFailure, reason: string) => {
    record.stop = Object.freeze({ status, code, reason });
    return result();
  };
  let acquisition: Acquisition | undefined, retention: FiniteCandidateRetentionLedger | undefined, checkpoint: (() => boolean) | undefined;
  try {
    const fields = plainData(handles, ['acquisition', 'retention']),
      configuration = plainData(options, ['checkpoint']);
    acquisition = fields.acquisition?.value;
    retention = fields.retention?.value;
    checkpoint = configuration.checkpoint?.value;
    if (checkpoint !== undefined && typeof checkpoint !== 'function') throw Error('Expected checkpoint callback');
  } catch (error) {
    return fail('unsupported', 'invalid-charge', diagnostic(error));
  }
  let checkpointStop: string | undefined;
  try {
    if (checkpoint && checkpoint() !== true) checkpointStop = 'The owning checkpoint stopped acquisition accounting';
  } catch (error) {
    checkpointStop = diagnostic(error);
  }
  let sourceFrame: SectionAcquisitionSourceFrame | undefined, producer: Snapshot | undefined, retained: Snapshot | undefined;
  let refusal: { readonly code: ResourceOptimizationAcquisitionFailure; readonly reason: string } | undefined;
  if (retention !== undefined) {
    const current = finiteCandidateRetentionLedgerView(retention);
    if (!current) refusal = { code: 'retention-not-owned', reason: 'Foreign or copied finite retention ledger' };
    else {
      retained = { counters: zero(), components: zeroComponents() };
      retained.counters.retainedCandidates = current.retained;
      retained.counters.retainedCandidateBytes = current.encodedBytes;
    }
  }
  if (acquisition !== undefined) {
    const native = nativeSectionSourceAcquisitionAccounting(acquisition as NativeSectionSourceAcquisition);
    const legacy = native ? undefined : sectionPlanAcquisitionAccounting(acquisition as SectionPlanAcquisition);
    const observed = native ?? legacy;
    if (!observed) refusal ??= { code: 'acquisition-not-current', reason: 'Foreign or copied section acquisition' };
    else {
      if (!refusal && checkpointStop === undefined) {
        try {
          if (native) {
            const frame = nativeSectionSourceAcquisitionFrame(acquisition as NativeSectionSourceAcquisition);
            if (frame.base && frame.question && frame.context)
              sourceFrame = immutable({ input: frame.input, base: frame.base, question: frame.question, context: frame.context });
          } else sourceFrame = sectionPlanAcquisitionSourceFrame(acquisition as SectionPlanAcquisition);
          if (sourceFrame && !isImmutableData(sourceFrame)) throw Error('Unowned source-frame accounting reference');
        } catch (error) {
          refusal = { code: 'acquisition-not-current', reason: diagnostic(error) };
        }
      }
      try {
        producer = native
          ? nativeSourceSnapshot(nativeSectionSourceAcquisitionAccounting(acquisition as NativeSectionSourceAcquisition) ?? native)
          : producerSnapshot(sectionPlanAcquisitionAccounting(acquisition as SectionPlanAcquisition) ?? legacy!);
      } catch (error) {
        return fail('unsupported', 'invalid-accounting', diagnostic(error));
      }
    }
  }
  try {
    const next = zero(),
      components = zeroComponents();
    const accumulate = (change: Snapshot) => {
      for (const key of keys) next[key] = add(next[key], change.counters[key]);
      for (const key of componentKeys) components[key] = add(components[key], change.components[key]);
    };
    if (producer && acquisition) {
      const before = record.acquisitions.get(acquisition);
      accumulate(delta(producer, before));
      if (!before) next.acquisitionHandles++;
    }
    if (retained && retention) {
      const before = record.retentions.get(retention);
      accumulate(delta(retained, before));
      if (!before) next.retentionHandles++;
    }
    const totals = zero(),
      allComponents = zeroComponents();
    for (const key of keys) totals[key] = add(record.counters[key], next[key]);
    for (const key of componentKeys) allComponents[key] = add(record.components[key], components[key]);
    // Commit complete observations together; neither a failed cap nor a later cancellation refunds spent resources.
    Object.assign(record.counters, totals);
    Object.assign(record.components, allComponents);
    if (producer && acquisition) record.acquisitions.set(acquisition, producer);
    if (retained && retention) record.retentions.set(retention, retained);
    const exceeded = keys.find((key) => record.counters[key] > record.limits[key]);
    if (checkpointStop !== undefined) record.stop = Object.freeze({ status: 'inconclusive', code: 'checkpoint', reason: checkpointStop });
    else if (refusal) record.stop = Object.freeze({ status: 'unsupported', code: refusal.code, reason: refusal.reason });
    else if (exceeded)
      record.stop = Object.freeze({
        status: 'inconclusive',
        code: 'capacity',
        reason: `Shared acquisition ${exceeded} capacity`,
        limit: exceeded,
      });
    return result(refusal || checkpointStop !== undefined ? undefined : sourceFrame);
  } catch (error) {
    return fail('unsupported', 'invalid-accounting', diagnostic(error));
  }
}
