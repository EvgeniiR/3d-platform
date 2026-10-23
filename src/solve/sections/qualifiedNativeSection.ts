/** Source-bound consumed-method qualification. The native checker and publisher keep their own authority. */
import { consumedSlots } from '../claim/replay';
import { factKey, immutable, isImmutableData } from '../claim/identity';
import {
  compileQualifiedDemand,
  QUALIFIED_DEMAND_METRIC,
  QUALIFIED_DEMAND_LIMITS,
  type QualifiedDemand,
  type QualifiedDemandCompilation,
  type QualifiedDemandContext,
  type QualifiedDemandInput,
  type QualifiedDemandOptions,
  type QualifiedPrefixOccurrence,
  type QualifiedPrefixPort,
  type QualifiedRawPort,
} from '../claim/qualifiedDemand';
import {
  eraseQualifiedDemandWitness,
  monitorQualifiedDemandWitness,
  type QualifiedConcretePort,
  type QualifiedConcreteWitness,
  type QualifiedTypedWitness,
  type QualifiedWitnessAnalysis,
  type QualifiedWitnessOptions,
  type QualifiedWitnessWork,
} from '../claim/qualifiedDemandWitness';
import type { Application, Claim, EvidenceRef, SearchLimits } from '../claim/types';
import {
  materializeNativeBoxProgramOccurrenceWitness,
  nativeBoxProgramSourceDescriptorView,
  type NativeBoxProgramObservation,
  type NativeBoxProgramSource,
  type NativeBoxProgramSourceView,
  nativeBoxProgramSourceStats,
  NATIVE_BOX_PROGRAM_SOURCE_LIMITS,
} from './nativeBoxProgramSource';
import {
  nativeProgramRawKey,
  NATIVE_PROGRAM_RULE_COUNT,
  type NativeProgramDescriptor,
  type NativeProgramMaterializationLimits,
  type NativeProgramWire,
} from './nativeProgramCatalogue';
import {
  checkNativeSectionProgram,
  nativeSectionProgramView,
  nativeSectionProgramStats,
  NativeSectionProgramInterruption,
  type CheckedSectionProgram,
  type NativeSectionProgramStats,
  type NativeSectionProgramView,
} from './nativeSectionProgram';

import {
  parseNativeSectionAreaIntent,
  nativeSectionGoal,
  type NativeSectionAreaIntent,
  type NativeSectionGoal,
} from './nativeSectionExplorationVocabulary';
export type { NativeSectionAreaIntent } from './nativeSectionExplorationVocabulary';
import { nativeSectionDemandProfile, NATIVE_SECTION_ROOT_DEMAND, type NativeSectionQualification } from './nativeSectionDemandProfile';
export type { NativeSectionQualification } from './nativeSectionDemandProfile';
export interface QualifiedNativeSectionRequest {
  readonly source: NativeBoxProgramSource;
  readonly qualification: NativeSectionQualification;
  readonly prefix?: QualifiedNativeSectionPrefix;
  readonly depth?: number;
  readonly commitments?: readonly QualifiedNativeSectionCommitment[];
  readonly knownCompatibility?: 'exact-known-witness-v1';
}
const KNOWN = 'native-section:exact-known',
  ROOT = NATIVE_SECTION_ROOT_DEMAND;
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const key = nativeProgramRawKey;
const helperFrame = () => [
  consumedSlots,
  factKey,
  immutable,
  isImmutableData,
  compileQualifiedDemand,
  eraseQualifiedDemandWitness,
  monitorQualifiedDemandWitness,
  materializeNativeBoxProgramOccurrenceWitness,
  nativeBoxProgramSourceDescriptorView,
  nativeBoxProgramSourceStats,
  nativeSectionProgramStats,
  NativeSectionProgramInterruption,
  nativeSectionGoal,
  nativeProgramRawKey,
  checkNativeSectionProgram,
  nativeSectionProgramView,
  parseNativeSectionAreaIntent,
  nativeSectionDemandProfile,
];
const originalHelpers = helperFrame();
function assertOriginalHelpers(): void {
  if (helperFrame().some((callback, index) => callback !== originalHelpers[index]))
    throw new BridgeStop('unsupported', 'Original qualified native helper changed');
}
const portKey = (port: QualifiedConcretePort) => JSON.stringify([port.occurrence, port.output]);
class BridgeStop extends Error {
  constructor(
    readonly status: 'unsupported' | 'inconclusive' | 'rejected',
    message: string,
  ) {
    super(message);
  }
}
/** Typed refusal transport only; constructing this error grants no source or proof authority. */
export { BridgeStop as QualifiedNativeSectionFailure };
function requireBridge(condition: unknown, reason: string): asserts condition {
  if (!condition) throw new BridgeStop('unsupported', reason);
}
type Refusal = {
  readonly status: 'unsupported' | 'inconclusive' | 'rejected';
  readonly reason: string;
  readonly statistics?: QualifiedNativeSectionStatistics;
};
const refusal = (error: unknown, source?: NativeBoxProgramSource): Refusal => {
  let statistics: QualifiedNativeSectionStatistics | undefined;
  if (source) {
    try {
      statistics = qualifiedNativeSectionSourceStatistics(source);
    } catch {
      /* Invalid or changed handles carry no statistics. */
    }
  }
  return Object.freeze({
    status: error instanceof BridgeStop && (error.status === 'inconclusive' || error.status === 'rejected') ? error.status : 'unsupported',
    reason: error instanceof Error ? error.message : String(error),
    ...(statistics ? { statistics } : {}),
  });
};

/** Capture action metadata before any observational callback can change its meaning. */
function fields<T extends object>(value: T, required: readonly string[], optional: readonly string[] = []): T {
  requireBridge(
    value && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype,
    'Expected a plain qualified request',
  );
  const keys = Reflect.ownKeys(value);
  requireBridge(
    keys.length <= required.length + optional.length &&
      keys.every((field) => typeof field === 'string' && (required.includes(field) || optional.includes(field))) &&
      required.every((field) => keys.includes(field)),
    'Unknown or missing qualified request field',
  );
  const result: Record<string, unknown> = {};
  for (const field of keys) {
    const descriptor = Object.getOwnPropertyDescriptor(value, field)!;
    requireBridge(typeof field === 'string' && 'value' in descriptor, 'Qualified request accessors are unsupported');
    Object.defineProperty(result, field, {
      value: descriptor.value,
      enumerable: true,
    });
  }
  return Object.freeze(result) as T;
}
function captureData<T>(value: T, source?: NativeBoxProgramSource): T {
  let work = 0,
    bytes = 0;
  key(
    value,
    () => {
      if (source) execution(source).captureWork++;
      if (++work > 2_000_000) throw new BridgeStop('inconclusive', 'Qualified input work limit');
    },
    {
      reserve: (amount) => {
        bytes += amount;
        if (source) execution(source).captureBytes += amount;
        if (bytes > 32 * 1024 * 1024) throw new BridgeStop('inconclusive', 'Qualified input byte limit');
      },
      maxArray: 65536,
      maxFields: 128,
      maxString: 4 * 1024 * 1024,
    },
  );
  return immutable(value);
}
function captureOptions(value: QualifiedNativeSectionOptions, source?: NativeBoxProgramSource): QualifiedNativeSectionOptions {
  assertOriginalHelpers();
  const copied = fields(value, [], ['checkpoint', 'limits', 'compiler', 'witness', 'materializationLimits', 'replayLimits']);
  requireBridge(copied.checkpoint === undefined || typeof copied.checkpoint === 'function', 'Invalid qualified checkpoint');
  return Object.freeze({
    ...(copied.checkpoint === undefined
      ? {}
      : {
          checkpoint: () => {
            assertOriginalHelpers();
            const result = copied.checkpoint!();
            assertOriginalHelpers();
            return result;
          },
        }),
    ...Object.fromEntries(
      Object.entries(copied)
        .filter(([field, data]) => field !== 'checkpoint' && data !== undefined)
        .map(([field, data]) => [field, captureData(data, source)]),
    ),
  });
}

export interface QualifiedNativeSectionObservation extends NativeBoxProgramObservation {}
export interface QualifiedNativeSectionOptions extends QualifiedNativeSectionObservation {
  readonly compiler?: Omit<QualifiedDemandOptions, 'checkpoint'>;
  readonly witness?: Omit<QualifiedWitnessOptions, 'checkpoint' | 'checks'>;
  readonly materializationLimits?: Partial<NativeProgramMaterializationLimits>;
  readonly replayLimits?: Partial<SearchLimits>;
}
declare const domainBrand: unique symbol;
export interface QualifiedNativeSectionDomain {
  readonly [domainBrand]: true;
}
declare const prefixBrand: unique symbol;
export interface QualifiedNativeSectionPrefix {
  readonly [prefixBrand]: true;
}
declare const programBrand: unique symbol;
export interface CheckedQualifiedNativeSectionProgram {
  readonly [programBrand]: true;
}
export interface QualifiedNativeSectionDomainView {
  readonly profile: 'qualified-native-section-math-v1';
  readonly objectiveScope: 'performed-prefix-union-completion';
  readonly metric: typeof NATIVE_PROGRAM_RULE_COUNT;
  readonly compiledMetric: typeof QUALIFIED_DEMAND_METRIC;
  readonly qualification: NativeSectionQualification;
  readonly knownCompatibility: 'none' | 'exact-known-witness-v1';
  readonly compilation: QualifiedDemandCompilation;
  readonly source: NativeBoxProgramSourceView;
  readonly prefixRevision: number;
  readonly constructors: 'zero-only';
  readonly commitmentCount: number;
  readonly publication: 'requires-independent-final-program-publication';
}
export interface QualifiedNativeSectionProgramView {
  readonly domain: QualifiedNativeSectionDomainView;
  readonly finalProgram: CheckedSectionProgram;
  /** Explicitly committed full-bundle outputs on their actual final native producers, including inactive slots. */
  readonly requestedOutputs: readonly EvidenceRef[];
  readonly witness: QualifiedConcreteWitness;
  readonly analysis: QualifiedWitnessAnalysis;
}
type SourceRead = {
  readonly source: NativeBoxProgramSource;
  readonly view: NativeBoxProgramSourceView;
  readonly descriptors: readonly NativeProgramDescriptor[];
};
type PrefixFrame = {
  readonly source: NativeBoxProgramSource;
  readonly programs: readonly CheckedSectionProgram[];
  readonly occurrences: readonly QualifiedPrefixOccurrence[];
  readonly performed: readonly QualifiedPrefixPort[];
  readonly revision: number;
  readonly evidence: readonly { readonly ref: EvidenceRef; readonly port: QualifiedPrefixPort; readonly claim: Claim }[];
};
type DomainFrame = {
  readonly source: NativeBoxProgramSource;
  readonly read: SourceRead;
  readonly view: QualifiedNativeSectionDomainView;
  readonly input: QualifiedDemandInput;
  readonly prefix?: QualifiedNativeSectionPrefix;
  readonly commitments: readonly QualifiedNativeSectionCommitment[];
};
const domains = new WeakMap<QualifiedNativeSectionDomain, DomainFrame>();
const prefixes = new WeakMap<QualifiedNativeSectionPrefix, PrefixFrame>();
const programs = new WeakMap<
  CheckedQualifiedNativeSectionProgram,
  {
    readonly domain: QualifiedNativeSectionDomain;
    readonly view: QualifiedNativeSectionProgramView;
  }
>();
const sourceIds = new WeakMap<NativeBoxProgramSource, number>();
let sourceRevision = 0,
  prefixRevision = 0;
export interface QualifiedNativeSectionStatistics {
  readonly work: number;
  readonly bytes: number;
  readonly captureWork: number;
  readonly captureBytes: number;
  readonly bridgeWork: number;
  readonly bridgeBytes: number;
  readonly native: NativeSectionProgramStats;
  readonly retainedPrograms: number;
  readonly activeNativePrograms: number;
  readonly sourceWork: number;
  readonly sourceBytes: number;
  readonly compilerWork: number;
  readonly compilerBytes: number;
  readonly erasureWork: number;
  readonly erasureBytes: number;
  readonly monitorWork: number;
  readonly monitorBytes: number;
  readonly nativeWork: number;
  readonly nativeBytes: number;
}
type ProgramComparison = Pick<NativeSectionProgramView, 'task' | 'snapshot' | 'context' | 'proof'> & {
  readonly sourceView: NativeBoxProgramSourceView;
};
type DescriptorCertificate = {
  readonly view: NativeBoxProgramSourceView;
  readonly descriptors: SourceRead['descriptors'];
  readonly catalogue: NativeBoxProgramSourceView['rawCatalogue'];
  readonly index: ReadonlyMap<string, NativeProgramDescriptor>;
};
type SourceExecution = {
  captureWork: number;
  captureBytes: number;
  bridgeWork: number;
  bridgeBytes: number;
  compilerWork: number;
  compilerBytes: number;
  erasureWork: number;
  erasureBytes: number;
  monitorWork: number;
  monitorBytes: number;
  settledNative: Partial<NativeSectionProgramStats>;
  pendingNative: Map<object, NativeSectionProgramStats | undefined>;
  programs: Map<CheckedSectionProgram, NativeSectionProgramStats>;
  readonly comparisons: WeakMap<CheckedSectionProgram, ProgramComparison>;
  descriptorCertificate?: DescriptorCertificate;
};
/** A source job retains at most this many authenticated receipts for cumulative external-read accounting. */
const QUALIFIED_NATIVE_SECTION_RETAINED_PROGRAMS = 128;
const MAX_ACTIVE_NATIVE_CHECKS = 16;
const executions = new WeakMap<NativeBoxProgramSource, SourceExecution>();
function execution(source: NativeBoxProgramSource): SourceExecution {
  let state = executions.get(source);
  if (!state) {
    state = {
      captureWork: 0,
      captureBytes: 0,
      bridgeWork: 0,
      bridgeBytes: 0,
      compilerWork: 0,
      compilerBytes: 0,
      erasureWork: 0,
      erasureBytes: 0,
      monitorWork: 0,
      monitorBytes: 0,
      settledNative: {},
      pendingNative: new Map(),
      programs: new Map(),
      comparisons: new WeakMap(),
    };
    executions.set(source, state);
  }
  return state;
}
/** Synchronous bounded intrinsic: no observational callback can mutate data during its exact encoding. */
function bridgeKey(source: NativeBoxProgramSource) {
  const ledger = execution(source);
  return (value: unknown) => {
    let work = 0,
      bytes = 0;
    return key(
      value,
      () => {
        ledger.bridgeWork++;
        if (++work > 2_000_000) throw new BridgeStop('inconclusive', 'Qualified bridge key work limit');
      },
      {
        reserve: (amount) => {
          ledger.bridgeBytes += amount;
          bytes += amount;
          if (bytes > 32 * 1024 * 1024) throw new BridgeStop('inconclusive', 'Qualified bridge key byte limit');
        },
        maxArray: 65536,
        maxFields: 128,
        maxString: 4 * 1024 * 1024,
        allowNativeBigInt: true,
      },
    );
  };
}
function nativeDelta(ledger: SourceExecution, after: NativeSectionProgramStats, before?: NativeSectionProgramStats): void {
  for (const field of Object.keys(after) as (keyof NativeSectionProgramStats)[]) {
    (ledger.settledNative as Record<keyof NativeSectionProgramStats, number>)[field] =
      (ledger.settledNative[field] ?? 0) + after[field] - (before?.[field] ?? 0);
  }
}
const observations = new WeakMap<object, Map<NativeBoxProgramSource, { work: number; bytes: number; capWork: number; capBytes: number }>>();
function sourceObservation(source: NativeBoxProgramSource, options: QualifiedNativeSectionObservation): QualifiedNativeSectionObservation {
  assertOriginalHelpers();
  let sources = observations.get(options);
  if (!sources) {
    sources = new Map();
    observations.set(options, sources);
  }
  let account = sources.get(source);
  const current = nativeBoxProgramSourceStats(source);
  if (!account) {
    const limits = options.limits ?? {};
    for (const field of Reflect.ownKeys(limits)) {
      requireBridge(
        (field === 'work' || field === 'bytes') &&
          Number.isSafeInteger(limits[field]) &&
          limits[field]! >= 0 &&
          limits[field]! <= NATIVE_BOX_PROGRAM_SOURCE_LIMITS[field],
        'Invalid qualified source limit',
      );
    }
    account = {
      work: current.work,
      bytes: current.bytes,
      capWork: limits.work ?? NATIVE_BOX_PROGRAM_SOURCE_LIMITS.work,
      capBytes: limits.bytes ?? NATIVE_BOX_PROGRAM_SOURCE_LIMITS.bytes,
    };
    sources.set(source, account);
  }
  const work = account.capWork - (current.work - account.work),
    bytes = account.capBytes - (current.bytes - account.bytes);
  if (work < 0 || bytes < 0) throw new BridgeStop('inconclusive', 'Qualified cumulative source allowance exhausted');
  return { checkpoint: options.checkpoint, limits: { work, bytes } };
}
function readSource(source: NativeBoxProgramSource, options: QualifiedNativeSectionObservation): SourceRead {
  assertOriginalHelpers();
  const read = nativeBoxProgramSourceDescriptorView(source, sourceObservation(source, options));
  assertOriginalHelpers();
  if (read.status !== 'ready') throw new BridgeStop(read.status, read.reason);
  requireBridge(
    read.view.task.input?.route === undefined && read.view.task.plans[0]?.recipe.route === undefined,
    'Routed source requires a separately admitted consumed-route entry',
  );
  requireBridge(
    read.view.coverage.constructors === 'zero-only' && read.view.snapshot.section?.goalCorners.length === 0,
    'Qualified mathematical source requires zero introductions and goal corners',
  );
  return Object.freeze({ ...read, source });
}
function sourceContext(source: NativeBoxProgramSource, read: SourceRead): QualifiedDemandContext {
  const key = bridgeKey(source);
  let id = sourceIds.get(source);
  if (id === undefined) sourceIds.set(source, (id = ++sourceRevision));
  return Object.freeze({
    source: `qualified-native-source:${id}`,
    world: key([read.view.scope, read.view.snapshot, read.view.rawCatalogue.metadata]),
    proof: key(read.view.context),
    declarations: key(read.view.rawCatalogue.metadata.declarations),
  });
}
function sameSource(before: SourceRead, after: SourceRead): void {
  requireBridge(before.view === after.view && before.descriptors === after.descriptors, 'Qualified source frame changed');
}
function originalProgram(read: SourceRead, program: CheckedSectionProgram, options: QualifiedNativeSectionObservation) {
  assertOriginalHelpers();
  const key = bridgeKey(read.source),
    ledger = execution(read.source),
    tracked = ledger.programs.has(program),
    before = nativeSectionProgramStats(program);
  try {
    if (!tracked && ledger.programs.size >= QUALIFIED_NATIVE_SECTION_RETAINED_PROGRAMS)
      throw new BridgeStop('inconclusive', 'Qualified native receipt retention limit');
    const view = nativeSectionProgramView(program, {
      checkpoint: () => {
        if (options.checkpoint?.() === false) throw new BridgeStop('inconclusive', 'Qualified native observation interrupted');
      },
    });
    assertOriginalHelpers();
    // The genuine getter above always reauthenticates current source/stock state. Only an immutable comparison is reused.
    ledger.bridgeWork += 8;
    const previous = ledger.comparisons.get(program),
      sameFrame =
        previous &&
        previous.sourceView === read.view &&
        previous.task === view.task &&
        previous.snapshot === view.snapshot &&
        previous.context === view.context &&
        previous.proof === view.proof;
    if (!sameFrame) {
      requireBridge(
        key(view.task) === key(read.view.task) &&
          key(view.snapshot) === key(read.view.snapshot) &&
          key(view.context) === key(read.view.context),
        'Checked history belongs to another exact source frame',
      );
      requireBridge(
        view.proof.applications.every((app) => app.introduces.length === 0),
        'Constructor history requires the fixed-owner profile',
      );
    }
    if (!tracked) {
      if (ledger.programs.size >= QUALIFIED_NATIVE_SECTION_RETAINED_PROGRAMS)
        throw new BridgeStop('inconclusive', 'Qualified native receipt retention limit');
      ledger.programs.set(program, before);
    }
    if (
      !sameFrame &&
      [view.task, view.snapshot, view.context, view.proof, read.view.task, read.view.snapshot, read.view.context].every(isImmutableData)
    ) {
      // At most the existing retained-program slots can own these small records; no encoded key payload is retained.
      ledger.bridgeWork += 8;
      ledger.bridgeBytes += 96;
      ledger.comparisons.set(program, {
        sourceView: read.view,
        task: view.task,
        snapshot: view.snapshot,
        context: view.context,
        proof: view.proof,
      });
    }
    return view;
  } catch (error) {
    if (!tracked) {
      const after = nativeSectionProgramStats(program);
      nativeDelta(ledger, after, before);
    }
    if (error instanceof NativeSectionProgramInterruption) throw new BridgeStop('inconclusive', error.message);
    throw error;
  }
}

function descriptorKey(
  source: NativeBoxProgramSource,
  rule: string,
  revision: number,
  binding: unknown,
  inputs: readonly Claim[],
  outputs: readonly Claim[],
): string {
  return bridgeKey(source)({ rule, revision, binding, inputs, outputs, introduces: [] });
}
function descriptorIndex(read: SourceRead): ReadonlyMap<string, NativeProgramDescriptor> {
  const key = bridgeKey(read.source),
    ledger = execution(read.source),
    previous = ledger.descriptorCertificate;
  ledger.bridgeWork += 4;
  if (previous && previous.view === read.view && previous.descriptors === read.descriptors && previous.catalogue === read.view.rawCatalogue)
    return previous.index;
  if (read.descriptors.length > QUALIFIED_DEMAND_LIMITS.rawRules) throw new BridgeStop('inconclusive', 'Qualified source raw-rule limit');
  // This is one fixed source inventory, independent of earlier commands or performed history.
  ledger.bridgeWork += read.descriptors.length;
  ledger.bridgeBytes += 64 * read.descriptors.length;
  let retainedBytes = 96;
  const result = new Map<string, NativeProgramDescriptor>();
  for (const descriptor of read.descriptors) {
    const raw = descriptor.instance;
    requireBridge(
      raw.binding === key(descriptor.binding) &&
        raw.metadata.rule === descriptor.binding.kind &&
        key(raw.hypotheses) === key(descriptor.inputs.map((claim) => key(claim))) &&
        key(raw.outputs) === key(descriptor.outputs.map((claim) => key(claim))),
      'Source descriptor does not match its full original payload',
    );
    const identity = descriptorKey(read.source, raw.metadata.rule, raw.revision, descriptor.binding, descriptor.inputs, descriptor.outputs);
    requireBridge(!result.has(identity), 'Ambiguous native raw descriptor');
    result.set(identity, descriptor);
    retainedBytes += 64 + 2 * identity.length;
  }
  ledger.bridgeWork += read.view.rawCatalogue.instances.length;
  ledger.bridgeBytes += 32 * read.view.rawCatalogue.instances.length;
  const instances = new Set(read.view.rawCatalogue.instances);
  requireBridge(
    result.size === instances.size && read.descriptors.every((entry) => instances.has(entry.instance)),
    'Incomplete exact source descriptor inventory',
  );
  ledger.bridgeWork += 2;
  if (
    !previous &&
    retainedBytes <= NATIVE_BOX_PROGRAM_SOURCE_LIMITS.bytes &&
    isImmutableData(read.descriptors) &&
    isImmutableData(read.view.rawCatalogue)
  ) {
    // Oversized fixed inventories simply keep the original uncached path; there is no history-dependent saturation.
    ledger.bridgeWork++;
    ledger.bridgeBytes += 96;
    ledger.descriptorCertificate = { view: read.view, descriptors: read.descriptors, catalogue: read.view.rawCatalogue, index: result };
  }
  return result;
}
function checkedPrefix(
  source: NativeBoxProgramSource,
  prefix: QualifiedNativeSectionPrefix | undefined,
  read: SourceRead,
  options: QualifiedNativeSectionObservation,
): PrefixFrame | undefined {
  if (prefix === undefined) return undefined;
  const frame = prefixes.get(prefix);
  requireBridge(frame && frame.source === source, 'Foreign qualified performed prefix');
  for (const program of frame.programs) originalProgram(read, program, options);
  return frame;
}

/** Explicitly select checked full-bundle ports as new history roots; internal supports do not become Known. */
export function sealQualifiedNativeSectionPrefix(
  request: {
    readonly source: NativeBoxProgramSource;
    readonly program: CheckedSectionProgram;
    readonly performed: readonly EvidenceRef[];
    readonly previous?: QualifiedNativeSectionPrefix;
  },
  options: QualifiedNativeSectionObservation = {},
): { readonly status: 'sealed'; readonly prefix: QualifiedNativeSectionPrefix } | Refusal {
  let source: NativeBoxProgramSource | undefined;
  try {
    request = fields(request, ['source', 'program', 'performed'], ['previous']);
    source = request.source;
    const key = bridgeKey(source);
    options = captureOptions(options, source);
    request = Object.freeze({
      ...request,
      performed: captureData(request.performed, source),
    });
    const read = readSource(request.source, options),
      old = checkedPrefix(request.source, request.previous, read, options),
      view = originalProgram(read, request.program, options),
      byDescriptor = descriptorIndex(read);
    requireBridge(Array.isArray(request.performed) && request.performed.length <= 4096, 'Invalid performed-port inventory');
    const apps = new Map(view.proof.applications.map((app) => [app.id, app])),
      active = consumedSlots(view.proof),
      captured = new Map((old?.occurrences ?? []).map((node) => [node.id, node]));
    const prefixId = (id: string) => `native-history:${id}`;
    const validRef = (ref: EvidenceRef, explicit = false): Application => {
      ref = fields(ref, ['app', 'output', 'fact']);
      const app = apps.get(ref.app),
        output = app?.outputs[ref.output];
      requireBridge(
        app &&
          output &&
          Number.isSafeInteger(ref.output) &&
          ref.output >= 0 &&
          ref.output < app.outputs.length &&
          factKey(output) === ref.fact &&
          (explicit || active.get(ref.app)?.has(ref.output)),
        'Performed evidence is not an exact checked output',
      );
      return app;
    };
    function retain(app: Application): void {
      const inputs = app.premises.map((ref) => validRef(ref).outputs[ref.output]);
      const descriptor = byDescriptor.get(descriptorKey(read.source, app.rule, app.revision, app.binding, inputs, app.outputs));
      requireBridge(
        descriptor && app.snapshot === read.view.snapshot.id && app.introduces.length === 0,
        'Checked history is outside the exact captured source catalogue',
      );
      for (const ref of app.premises) retainOnce(validRef(ref));
      const node: QualifiedPrefixOccurrence = immutable({
        id: prefixId(app.id),
        instance: descriptor.instance.id,
        fullOutputs: descriptor.instance.outputs,
        dependencies: app.premises.map((ref, role) => ({
          kind: 'math' as const,
          role,
          port: { occurrence: prefixId(ref.app), output: ref.output },
        })),
      });
      const previous = captured.get(node.id);
      requireBridge(!previous || key(previous) === key(node), 'Changed wiring under one performed occurrence identity');
      captured.set(node.id, node);
    }
    const retained = new Set<string>();
    function retainOnce(app: Application): void {
      if (!retained.has(app.id)) {
        retained.add(app.id);
        retain(app);
      }
    }
    const performed = new Map((old?.performed ?? []).map((port) => [portKey(port), port]));
    for (const ref of request.performed) {
      retainOnce(validRef(ref, true));
      const port = Object.freeze({
        occurrence: prefixId(ref.app),
        output: ref.output,
      });
      performed.set(portKey(port), port);
    }
    sameSource(read, readSource(request.source, options));
    originalProgram(read, request.program, options);
    const prefix = Object.freeze({}) as QualifiedNativeSectionPrefix;
    prefixes.set(
      prefix,
      Object.freeze({
        source: request.source,
        programs: Object.freeze([...new Set([...(old?.programs ?? []), request.program])]),
        occurrences: Object.freeze([...captured.values()].sort((a, b) => compare(a.id, b.id))),
        performed: Object.freeze([...performed.values()].sort((a, b) => compare(portKey(a), portKey(b)))),
        revision: ++prefixRevision,
        evidence: immutable([
          ...new Map(
            [
              ...(old?.evidence ?? []),
              ...request.performed.map((ref) => ({
                ref,
                port: { occurrence: prefixId(ref.app), output: ref.output },
                claim: apps.get(ref.app)!.outputs[ref.output],
              })),
            ].map((entry) => [portKey(entry.port), entry]),
          ).values(),
        ]),
      }),
    );
    return Object.freeze({ status: 'sealed', prefix });
  } catch (error) {
    return refusal(error, source);
  }
}

/** A local choice fixes a source producer; it never fixes the old future premise witnesses. */
declare const commitmentBrand: unique symbol;
export interface QualifiedNativeSectionCommitment {
  readonly [commitmentBrand]: true;
}
export interface QualifiedNativeSectionCommitmentView {
  readonly source: NativeBoxProgramSource;
  readonly program: CheckedSectionProgram;
  readonly selectedOutput: EvidenceRef;
  readonly applications: readonly string[];
  readonly goal: NativeSectionGoal;
  /** Exact private producer comparison only; this serialization is not authority or durable intent. */
  readonly signature: string;
}
type CommitmentConstraint = {
  readonly semantic: string;
  readonly fact: string;
  readonly producer: QualifiedRawPort;
  readonly bundle: readonly QualifiedRawPort[];
};
type CommitmentFrame = {
  readonly read: SourceRead;
  readonly view: QualifiedNativeSectionCommitmentView;
  readonly constraints: readonly CommitmentConstraint[];
};
const commitments = new WeakMap<QualifiedNativeSectionCommitment, CommitmentFrame>();
function captureCommitments(value: readonly QualifiedNativeSectionCommitment[] | undefined): readonly QualifiedNativeSectionCommitment[] {
  if (value === undefined) return Object.freeze([]);
  requireBridge(Array.isArray(value) && Object.getPrototypeOf(value) === Array.prototype, 'Expected a private commitment vector');
  requireBridge(value.length <= 128 && Reflect.ownKeys(value).length === value.length + 1, 'Commitment vector envelope');
  const captured: QualifiedNativeSectionCommitment[] = [];
  for (let index = 0; index < value.length; index++) {
    const field = Object.getOwnPropertyDescriptor(value, String(index));
    requireBridge(field && 'value' in field, 'Commitment vector accessors are unsupported');
    captured.push(field.value);
  }
  return Object.freeze(captured);
}
function checkedCommitments(
  source: NativeBoxProgramSource,
  tokens: readonly QualifiedNativeSectionCommitment[],
  read: SourceRead,
  options: QualifiedNativeSectionObservation,
): readonly CommitmentConstraint[] {
  const result = new Map<string, CommitmentConstraint>(),
    checked = new Set<CheckedSectionProgram>(),
    key = bridgeKey(source);
  for (const token of tokens) {
    const frame = commitments.get(token);
    requireBridge(frame && frame.view.source === source, 'Foreign source-bound producer commitment');
    sameSource(frame.read, read);
    if (!checked.has(frame.view.program)) {
      originalProgram(read, frame.view.program, options);
      checked.add(frame.view.program);
    }
    for (const constraint of frame.constraints) {
      const previous = result.get(constraint.semantic);
      requireBridge(!previous || key(previous.producer) === key(constraint.producer), 'Conflicting producers for one committed goal');
      result.set(constraint.semantic, constraint);
    }
  }
  return Object.freeze([...result].sort(([a], [b]) => compare(a, b)).map(([, constraint]) => constraint));
}
export function sealQualifiedNativeSectionCommitment(
  request: {
    readonly source: NativeBoxProgramSource;
    readonly program: CheckedSectionProgram;
    readonly selectedOutput: EvidenceRef;
    readonly applications: readonly string[];
  },
  options: QualifiedNativeSectionObservation = {},
): { readonly status: 'sealed'; readonly commitment: QualifiedNativeSectionCommitment } | Refusal {
  let source: NativeBoxProgramSource | undefined;
  try {
    assertOriginalHelpers();
    request = fields(request, ['source', 'program', 'selectedOutput', 'applications']);
    source = request.source;
    request = Object.freeze({
      ...request,
      selectedOutput: captureData(request.selectedOutput, source),
      applications: captureData(request.applications, source),
    });
    options = captureOptions(options, source);
    const read = readSource(source, options),
      native = originalProgram(read, request.program, options),
      byDescriptor = descriptorIndex(read),
      apps = new Map(native.proof.applications.map((app) => [app.id, app])),
      key = bridgeKey(source);
    requireBridge(
      Array.isArray(request.applications) &&
        request.applications.length >= 1 &&
        request.applications.length <= 2 &&
        request.applications.every((id) => typeof id === 'string'),
      'Only registered one-app or area-and-goal groups are admitted',
    );
    const selected = (raw: EvidenceRef) => {
      const ref = fields(raw, ['app', 'output', 'fact']);
      requireBridge(
        typeof ref.app === 'string' && typeof ref.fact === 'string' && Number.isSafeInteger(ref.output) && ref.output >= 0,
        'Invalid committed evidence port',
      );
      const app = apps.get(ref.app),
        claim = app?.outputs[ref.output];
      requireBridge(app && claim && factKey(claim) === ref.fact, 'Commitment selects no exact checked full-bundle output');
      const inputs = app.premises.map((premise) => apps.get(premise.app)!.outputs[premise.output]),
        descriptor = byDescriptor.get(descriptorKey(source!, app.rule, app.revision, app.binding, inputs, app.outputs));
      requireBridge(descriptor, 'Committed producer is outside the exact native source');
      const footprints = descriptor.instance.outputs.map((_, slot) =>
        [...new Set([...descriptor.instance.core, ...descriptor.instance.ports[slot]])].sort(compare),
      );
      requireBridge(
        footprints.every((footprint) => key(footprint) === key(footprints[0])),
        'Local full-bundle choices require equal cooutput resource footprints',
      );
      const constraint: CommitmentConstraint = immutable({
        semantic: factKey(claim),
        fact: descriptor.instance.outputs[ref.output],
        producer: { instance: descriptor.instance.id, output: ref.output },
        bundle: descriptor.outputs.map((_, output) => ({ instance: descriptor.instance.id, output })),
      });
      return { ref, app, claim, constraint };
    };
    const target = selected(request.selectedOutput),
      group: string[] = [target.app.id],
      constraints: CommitmentConstraint[] = [target.constraint];
    if (target.app.binding.kind === 'section.area-goal') {
      requireBridge(
        target.claim.kind === 'section-area-sq' && key(target.ref) === key(native.proof.root),
        'A section-area commitment requires the actual root macro',
      );
      const areaFact = factKey({ kind: 'polygon-area-sq', cycle: target.claim.cycle, value: target.claim.value }),
        areaRef = target.app.premises.find((ref) => factKey(apps.get(ref.app)!.outputs[ref.output]) === areaFact);
      requireBridge(areaRef, 'Section-area macro has no actual consumed polygon-area role');
      const area = selected(areaRef);
      requireBridge(
        ['section.area-rectangle', 'section.area-fan', 'section.area-partition'].includes(area.app.binding.kind),
        'Unregistered consumed area method',
      );
      group.unshift(area.app.id);
      constraints.push(area.constraint);
    }
    requireBridge(
      request.applications.length === group.length &&
        new Set(request.applications).size === group.length &&
        request.applications.every((id) => group.includes(id)),
      'Commitment changes the registered native macro group',
    );
    const goal = nativeSectionGoal(read.view.snapshot, target.claim);
    requireBridge(goal, 'Committed output has no supported mathematical goal description');
    sameSource(read, readSource(source, options));
    originalProgram(read, request.program, options);
    const commitment = Object.freeze({}) as QualifiedNativeSectionCommitment;
    commitments.set(commitment, {
      read,
      constraints: immutable(constraints),
      view: Object.freeze({
        source,
        program: request.program,
        selectedOutput: request.selectedOutput,
        applications: Object.freeze(group),
        goal,
        signature: key(
          constraints
            .map((constraint) => ({ semantic: constraint.semantic, producer: constraint.producer }))
            .sort((a, b) => compare(a.semantic, b.semantic)),
        ),
      }),
    });
    return Object.freeze({ status: 'sealed', commitment });
  } catch (error) {
    return refusal(error, source);
  }
}
/** Pure issued-token inspection. Query creation/observation authenticates its source and program again. */
export function qualifiedNativeSectionCommitmentView(commitment: QualifiedNativeSectionCommitment): QualifiedNativeSectionCommitmentView {
  assertOriginalHelpers();
  const frame = commitments.get(commitment);
  requireBridge(frame, 'Unknown source-bound producer commitment');
  return frame.view;
}

/** Derive finite selectors from exact source records; this plain table grants no native authority. */
function sourceInput(
  source: NativeBoxProgramSource,
  read: SourceRead,
  qualification: NativeSectionQualification,
  prefix: PrefixFrame | undefined,
  depth: number,
  knownCompatibility: boolean,
  selectedCommitments: readonly CommitmentConstraint[] = [],
): QualifiedDemandInput {
  const key = bridgeKey(source);
  descriptorIndex(read);
  const catalogue = read.view.rawCatalogue;
  requireBridge(catalogue.roots.length === 1, 'One original literal native area goal is required');
  requireBridge(Number.isSafeInteger(depth) && depth >= 1 && depth <= catalogue.depth_limit, 'Invalid qualified combined depth');
  const profile = nativeSectionDemandProfile({
    snapshot: read.view.snapshot,
    goal: catalogue.roots[0],
    qualification,
    descriptors: read.descriptors.map((entry) => ({
      id: entry.instance.id,
      binding: entry.binding,
      inputs: entry.inputs,
      outputs: entry.outputs,
      rawOutputs: entry.instance.outputs,
    })),
  });
  if (profile.status !== 'ready') throw new BridgeStop('unsupported', profile.reason);
  const rootFact = profile.goal,
    root = profile.root,
    demands: QualifiedDemand[] = [...profile.demands];
  const known = new Map<
    string,
    {
      readonly port: QualifiedPrefixPort;
      readonly fact: string;
      readonly demand: string;
    }
  >();
  let goalPin: QualifiedPrefixPort | undefined;
  if (knownCompatibility && prefix) {
    const fixed = new Map(prefix.occurrences.map((node) => [node.id, node])),
      descriptors = new Map(read.descriptors.map((entry) => [entry.instance.id, entry]));
    for (const port of prefix.performed) {
      const occurrence = fixed.get(port.occurrence)!,
        entry = descriptors.get(occurrence.instance)!,
        claim = entry.outputs[port.output],
        semantic = factKey(claim),
        previous = known.get(semantic);
      requireBridge(!previous || portKey(previous.port) === portKey(port), 'Ambiguous Known fact has different fixed evidence ports');
      known.set(semantic, {
        port,
        fact: entry.instance.outputs[port.output],
        demand: '',
      });
    }
    for (const [index, [semantic, value]] of [...known].sort(([a], [b]) => compare(a, b)).entries()) {
      const registered = {
        ...value,
        demand: `native-section:known-pin:${index}`,
      };
      known.set(semantic, registered);
      demands.push({
        id: registered.demand,
        kind: 'pin',
        port: registered.port,
      });
    }
    const knownRoot = known.get(factKey(root));
    if (knownRoot) {
      requireBridge(knownRoot.fact === rootFact, 'Known root has another exact raw representation');
      goalPin = knownRoot.port;
    }
  }
  const selectedChoices = new Map(
    selectedCommitments.map((constraint, index) => [
      constraint.semantic,
      {
        ...constraint,
        producerDemand: `native-section:choice-producer:${index}`,
        containsDemand: `native-section:choice-contains:${index}`,
      },
    ]),
  );
  for (const choice of selectedChoices.values()) {
    requireBridge(!known.has(choice.semantic), 'A performed Known target is not an open producer commitment');
    demands.push(
      { id: choice.producerDemand, kind: 'producer', ports: [choice.producer] },
      { id: choice.containsDemand, kind: 'contains', ports: choice.bundle, channels: ['math'] },
    );
  }
  const recursiveCompatibility = knownCompatibility || selectedChoices.size > 0;
  if (recursiveCompatibility) {
    const alternatives: Extract<QualifiedDemand, { kind: 'path' }>['alternatives'][number][] = [];
    for (const entry of read.descriptors)
      for (const [output, claim] of entry.outputs.entries()) {
        const semantic = factKey(claim),
          own = known.get(semantic),
          choice = selectedChoices.get(semantic);
        if (choice && (choice.producer.instance !== entry.instance.id || choice.producer.output !== output)) continue;
        if (own && own.fact !== entry.instance.outputs[output]) continue;
        if (own) {
          alternatives.push({
            port: { instance: entry.instance.id, output },
            roles: [],
          });
          continue;
        }
        if (
          entry.inputs.some((claim, role) => {
            const fixed = known.get(factKey(claim));
            return fixed && fixed.fact !== entry.instance.hypotheses[role];
          })
        )
          continue;
        alternatives.push({
          port: { instance: entry.instance.id, output },
          roles: entry.inputs.map((claim, role) => {
            const semantic = factKey(claim),
              fixed = known.get(semantic),
              chosen = selectedChoices.get(semantic);
            return { role, demands: [KNOWN, ...(fixed ? [fixed.demand] : []), ...(chosen ? [chosen.producerDemand] : [])] };
          }),
        });
      }
    demands.push({ id: KNOWN, kind: 'path', alternatives });
  }
  const context = sourceContext(source, read);
  return immutable({
    label: `qualified-native-section:${qualification}`,
    profile: 'math-only-v1',
    metric: QUALIFIED_DEMAND_METRIC,
    context,
    facts: [...new Set(catalogue.instances.flatMap((entry) => [...entry.hypotheses, ...entry.outputs]))].sort(compare),
    rules: catalogue.instances.map((entry) => ({
      id: entry.id,
      rule: entry.metadata.rule,
      revision: entry.revision,
      binding: entry.binding,
      metadata: key(entry.metadata),
      hypotheses: entry.hypotheses,
      outputs: entry.outputs.map((fact, output) => ({
        fact,
        resources: [...new Set([...entry.core, ...entry.ports[output]])].sort(compare),
      })),
      introduces: [],
    })),
    resources: Object.entries(catalogue.weights).map(([id, weight]) => ({
      id,
      weight,
    })),
    demands,
    explanations: [],
    prefix: {
      context,
      occurrences: prefix?.occurrences ?? [],
      performed: prefix?.performed ?? [],
    },
    goal: {
      fact: rootFact,
      demands: [
        ROOT,
        ...(recursiveCompatibility ? [KNOWN] : []),
        ...[...selectedChoices.values()].map((choice) => choice.containsDemand),
        ...(selectedChoices.has(factKey(root)) ? [selectedChoices.get(factKey(root))!.producerDemand] : []),
      ],
      ...(goalPin ? { pin: goalPin } : {}),
    },
    depth,
  });
}

export function createQualifiedNativeSectionDomain(
  request: QualifiedNativeSectionRequest,
  options: QualifiedNativeSectionOptions = {},
):
  | {
      readonly status: 'ready';
      readonly domain: QualifiedNativeSectionDomain;
      readonly view: QualifiedNativeSectionDomainView;
    }
  | Refusal {
  let source: NativeBoxProgramSource | undefined;
  try {
    request = fields(request, ['source', 'qualification'], ['prefix', 'depth', 'knownCompatibility', 'commitments']);
    request = Object.freeze({ ...request, commitments: captureCommitments(request.commitments) });
    requireBridge(
      request.knownCompatibility === undefined || request.knownCompatibility === 'exact-known-witness-v1',
      'Unregistered Known witness profile',
    );
    source = request.source;
    options = captureOptions(options, source);
    const read = readSource(request.source, options),
      prefix = checkedPrefix(request.source, request.prefix, read, options),
      input = sourceInput(
        request.source,
        read,
        request.qualification,
        prefix,
        request.depth ?? read.view.rawCatalogue.depth_limit,
        request.knownCompatibility === 'exact-known-witness-v1' || request.commitments!.length > 0,
        checkedCommitments(request.source, request.commitments!, read, options),
      );
    const compiled = compileQualifiedDemand(input, {
      ...options.compiler,
      checkpoint: options.checkpoint,
    });
    assertOriginalHelpers();
    execution(request.source).compilerWork += compiled.statistics.work;
    execution(request.source).compilerBytes += compiled.statistics.bytes;
    if (compiled.status !== 'complete')
      throw new BridgeStop(compiled.status === 'incomplete' ? 'inconclusive' : 'unsupported', compiled.reason);
    sameSource(read, readSource(request.source, options));
    checkedPrefix(request.source, request.prefix, read, options);
    checkedCommitments(request.source, request.commitments!, read, options);
    const view: QualifiedNativeSectionDomainView = Object.freeze({
      profile: 'qualified-native-section-math-v1',
      objectiveScope: 'performed-prefix-union-completion',
      metric: NATIVE_PROGRAM_RULE_COUNT,
      compiledMetric: QUALIFIED_DEMAND_METRIC,
      qualification: request.qualification,
      knownCompatibility: request.knownCompatibility ?? (request.commitments!.length ? 'exact-known-witness-v1' : 'none'),
      compilation: compiled.compilation,
      source: read.view,
      prefixRevision: prefix?.revision ?? 0,
      constructors: 'zero-only',
      commitmentCount: request.commitments!.length,
      publication: 'requires-independent-final-program-publication',
    });
    const domain = Object.freeze({}) as QualifiedNativeSectionDomain;
    domains.set(domain, {
      source: request.source,
      read,
      view,
      input,
      prefix: request.prefix,
      commitments: request.commitments!,
    });
    return Object.freeze({ status: 'ready', domain, view });
  } catch (error) {
    return refusal(error, source);
  }
}
/** Map value-free UI intent to its actual consumed area role; broad route labels have no implicit mapping. */
export function createQualifiedNativeSectionQuery(
  request: {
    readonly source: NativeBoxProgramSource;
    readonly intent: NativeSectionAreaIntent;
    readonly prefix?: QualifiedNativeSectionPrefix;
    readonly depth?: number;
    readonly commitments?: readonly QualifiedNativeSectionCommitment[];
  },
  options: QualifiedNativeSectionOptions = {},
): ReturnType<typeof createQualifiedNativeSectionDomain> {
  let source: NativeBoxProgramSource | undefined;
  try {
    request = fields(request, ['source', 'intent'], ['prefix', 'depth', 'commitments']);
    request = Object.freeze({ ...request, commitments: captureCommitments(request.commitments) });
    source = request.source;
    options = captureOptions(options, source);
    const intent = parseNativeSectionAreaIntent(captureData(request.intent, source));
    requireBridge(intent, 'Unregistered section-area method intent');
    return createQualifiedNativeSectionDomain(
      {
        source: request.source,
        qualification: `area-${intent.areaMethod}`,
        prefix: request.prefix,
        depth: request.depth,
        commitments: request.commitments,
        knownCompatibility: 'exact-known-witness-v1',
      },
      options,
    );
  } catch (error) {
    return refusal(error, source);
  }
}
/** Producer presence starts a method search; it is not a compatible continuation or an optimum. */
export function qualifiedNativeSectionCapabilities(source: NativeBoxProgramSource, options: QualifiedNativeSectionObservation = {}) {
  try {
    options = captureOptions(options, source);
    const key = bridgeKey(source);
    const read = readSource(source, options),
      input = sourceInput(source, read, 'grounded-boundary', undefined, read.view.rawCatalogue.depth_limit, false),
      root = read.descriptors.flatMap((entry) => entry.outputs).find((claim) => key(claim) === input.goal.fact);
    requireBridge(root?.kind === 'section-area-sq', 'Native section-area target required');
    const plane = read.view.snapshot.planes[root.plane];
    requireBridge(plane && 'triple' in plane, 'Native source plane needs its original points');
    const areaKey = factKey({
      kind: 'polygon-area-sq',
      cycle: root.cycle,
      value: root.value,
    });
    const methods = (['rectangle', 'fan', 'partition'] as const)
      .filter((method) =>
        read.descriptors.some(
          (entry) => entry.binding.kind === `section.area-${method}` && entry.outputs.some((claim) => factKey(claim) === areaKey),
        ),
      )
      .map((areaMethod) => ({
        areaMethod,
        continuation: 'search-required' as const,
      }));
    sameSource(read, readSource(source, options));
    return immutable({
      status: 'ready' as const,
      profile: 'native-section-area-methods-v1' as const,
      target: {
        kind: 'section-area' as const,
        plane: plane.triple,
        cycle: root.cycle,
      },
      methods,
      routeMapping: 'explicit-area-method-only' as const,
      knownCompatibility: 'exact-known-witness-v1' as const,
      construction: 'unsupported' as const,
    });
  } catch (error) {
    return refusal(error, source);
  }
}
function authenticateDomain(domain: QualifiedNativeSectionDomain, options: QualifiedNativeSectionObservation): DomainFrame {
  const frame = domains.get(domain);
  requireBridge(frame, 'Unknown qualified native domain');
  sameSource(frame.read, readSource(frame.source, options));
  checkedPrefix(frame.source, frame.prefix, frame.read, options);
  checkedCommitments(frame.source, frame.commitments, frame.read, options);
  return frame;
}
export function qualifiedNativeSectionDomainView(
  domain: QualifiedNativeSectionDomain,
  options: QualifiedNativeSectionObservation = {},
): QualifiedNativeSectionDomainView {
  return authenticateDomain(domain, captureOptions(options, domains.get(domain)?.source)).view;
}
function collectWork(frame: DomainFrame, witness: QualifiedConcreteWitness, roots: readonly QualifiedConcretePort[]): QualifiedWitnessWork {
  const nodes = new Map(witness.occurrences.map((node) => [node.id, node])),
    raw = new Map(frame.input.rules.map((entry) => [entry.id, entry])),
    active = new Set<string>(),
    resources = new Set<string>(),
    heights = new Map<string, number>();
  function height(id: string): number {
    const known = heights.get(id);
    if (known !== undefined) return known;
    const node = nodes.get(id)!;
    const value = 1 + Math.max(0, ...node.dependencies.map((child) => height(child.port.occurrence)));
    heights.set(id, value);
    return value;
  }
  const pending = [...roots];
  while (pending.length) {
    const port = pending.pop()!,
      identity = portKey(port);
    if (active.has(identity)) continue;
    active.add(identity);
    const node = nodes.get(port.occurrence)!,
      rule = raw.get(node.instance)!;
    rule.outputs[port.output].resources.forEach((id) => resources.add(id));
    pending.push(...node.dependencies.map((child) => child.port));
  }
  return Object.freeze({
    resources: Object.freeze([...resources].sort(compare)),
    cost: resources.size,
    depth: Math.max(0, ...roots.map((port) => height(port.occurrence))),
  });
}
function finalWire(witness: QualifiedConcreteWitness): NativeProgramWire {
  const nodes = new Map(witness.occurrences.map((node) => [node.id, node])),
    indices = new Map<string, number>(),
    rows: { instance: string; premises: { node: number; output: number }[] }[] = [];
  function visit(port: QualifiedConcretePort): {
    node: number;
    output: number;
  } {
    let index = indices.get(port.occurrence);
    if (index === undefined) {
      const node = nodes.get(port.occurrence)!;
      requireBridge(
        node.dependencies.every((child) => child.kind === 'math'),
        'Combined dependencies require the justified native profile',
      );
      const premises = node.dependencies.map((child) => visit(child.port));
      index = rows.length;
      rows.push({ instance: node.instance, premises });
      indices.set(port.occurrence, index);
    }
    return { node: index, output: port.output };
  }
  const root = visit(witness.root);
  return { nodes: rows, root };
}
/** Compare actual native wiring with every selected concrete port; payload interning preserves these wires. */
function reconcileNativeProjection(
  frame: DomainFrame,
  witness: QualifiedConcreteWitness,
  program: CheckedSectionProgram,
  options: QualifiedNativeSectionObservation,
): readonly EvidenceRef[] {
  const key = bridgeKey(frame.source),
    view = originalProgram(frame.read, program, options),
    apps = new Map(view.proof.applications.map((app) => [app.id, app])),
    nodes = new Map(witness.occurrences.map((node) => [node.id, node])),
    raw = new Map(frame.read.descriptors.map((entry) => [entry.instance.id, entry])),
    correspondence = new Map<string, string>(),
    reached = new Set<string>(),
    resources = new Set<string>(),
    visited = new Set<string>();
  function match(port: QualifiedConcretePort, ref: EvidenceRef): void {
    requireBridge(port.output === ref.output, 'Native projection changed a consumed original output slot');
    const node = nodes.get(port.occurrence)!,
      entry = raw.get(node.instance)!,
      app = apps.get(ref.app),
      known = correspondence.get(node.id);
    requireBridge(app && (!known || known === app.id), 'Native projection changed one concrete occurrence identity');
    requireBridge(
      app.snapshot === frame.read.view.snapshot.id &&
        app.rule === entry.instance.metadata.rule &&
        app.revision === entry.instance.revision &&
        key(app.binding) === entry.instance.binding &&
        app.introduces.length === 0 &&
        key(app.outputs.map((claim) => key(claim))) === key(entry.instance.outputs) &&
        app.premises.length === node.dependencies.length,
      'Native projection changed a full original payload',
    );
    correspondence.set(node.id, app.id);
    reached.add(app.id);
    entry.instance.core.forEach((id) => resources.add(id));
    entry.instance.ports[port.output].forEach((id) => resources.add(id));
    const active = portKey(port);
    if (visited.has(active)) return;
    visited.add(active);
    for (const [role, child] of node.dependencies.entries()) {
      requireBridge(child.kind === 'math' && child.role === role, 'Native projection changed ordered mathematical roles');
      match(child.port, app.premises[role]);
    }
  }
  match(witness.root, view.proof.root);
  requireBridge(
    reached.size === apps.size && key([...resources].sort(compare)) === key(collectWork(frame, witness, [witness.root]).resources),
    'Native projection changed exact raw resource membership',
  );
  const requested = new Map<string, EvidenceRef>();
  for (const token of frame.commitments) {
    const selected = commitments.get(token)!.constraints[0],
      matching = [...correspondence].filter(([id]) => nodes.get(id)!.instance === selected.producer.instance);
    requireBridge(matching.length > 0, 'Native projection lost an explicitly requested full-bundle producer');
    for (const [, id] of matching) {
      const app = apps.get(id)!,
        claim = app.outputs[selected.producer.output];
      requireBridge(claim && factKey(claim) === selected.semantic, 'Native projection changed an explicitly requested output');
      const ref = Object.freeze({ app: id, output: selected.producer.output, fact: selected.semantic });
      requested.set(key(ref), ref);
    }
  }
  return Object.freeze([...requested].sort(([a], [b]) => compare(a, b)).map(([, ref]) => ref));
}
function admitWitness(
  domain: QualifiedNativeSectionDomain,
  witness: QualifiedConcreteWitness,
  options: QualifiedNativeSectionOptions,
):
  | {
      readonly status: 'checked';
      readonly program: CheckedQualifiedNativeSectionProgram;
      readonly analysis: QualifiedWitnessAnalysis;
    }
  | Refusal {
  const frame = authenticateDomain(domain, options),
    key = bridgeKey(frame.source),
    checked = monitorQualifiedDemandWitness(frame.view.compilation.table, witness, { ...options.witness, checkpoint: options.checkpoint });
  assertOriginalHelpers();
  execution(frame.source).monitorWork += checked.statistics.work;
  execution(frame.source).monitorBytes += checked.statistics.bytes;
  if (checked.status !== 'accepted')
    throw new BridgeStop(checked.status === 'incomplete' ? 'inconclusive' : checked.status, checked.reason);
  const concrete = checked.witness,
    prefixNodes = new Map(concrete.occurrences.filter((node) => node.prefix !== undefined).map((node) => [node.prefix!, node.id])),
    history = frame.input.prefix.performed.map((port) => ({
      occurrence: prefixNodes.get(port.occurrence)!,
      output: port.output,
    }));
  const finalProof = collectWork(frame, concrete, [concrete.root]),
    performedPrefix = collectWork(frame, concrete, history),
    total = collectWork(frame, concrete, [concrete.root, ...history]);
  requireBridge(
    key({
      finalProof,
      performedPrefix,
      total,
      additionalCost: total.cost - performedPrefix.cost,
    }) ===
      key({
        finalProof: checked.analysis.finalProof,
        performedPrefix: checked.analysis.performedPrefix,
        total: checked.analysis.total,
        additionalCost: checked.analysis.additionalCost,
      }),
    'Qualified native history/resource reconciliation failed',
  );
  const built = materializeNativeBoxProgramOccurrenceWitness(frame.source, finalWire(concrete), {
    ...options,
    ...sourceObservation(frame.source, options),
  });
  assertOriginalHelpers();
  if (built.status !== 'candidate-ready') throw new BridgeStop(built.status, built.reason);
  requireBridge(
    built.witness.ruleCount === finalProof.cost && built.witness.height === finalProof.depth,
    'Native mathematical projection changed exact work or depth',
  );
  const ledger = execution(frame.source);
  if (ledger.pendingNative.size >= MAX_ACTIVE_NATIVE_CHECKS) throw new BridgeStop('inconclusive', 'Qualified active native-check limit');
  const pending = Object.freeze({});
  ledger.pendingNative.set(pending, undefined);
  let native: ReturnType<typeof checkNativeSectionProgram>;
  try {
    native = checkNativeSectionProgram({
      task: frame.read.view.task,
      candidate: built.candidate,
      store: built.store,
      replayLimits: options.replayLimits,
      checkpoint: (_phase, stats) => {
        ledger.pendingNative.set(pending, stats);
        if (options.checkpoint?.() === false) throw new BridgeStop('inconclusive', 'Qualified native replay interrupted');
      },
    });
    nativeDelta(ledger, native.stats);
  } catch (error) {
    const latest = ledger.pendingNative.get(pending);
    if (latest) nativeDelta(ledger, latest);
    throw error;
  } finally {
    ledger.pendingNative.delete(pending);
  }
  assertOriginalHelpers();
  if (native.status === 'checked') {
    if (ledger.programs.size >= QUALIFIED_NATIVE_SECTION_RETAINED_PROGRAMS)
      throw new BridgeStop('inconclusive', 'Qualified native receipt retention limit');
    ledger.programs.set(native.program, native.stats);
  }
  if (native.status !== 'checked') throw new BridgeStop(native.status, native.reason);
  authenticateDomain(domain, options);
  const requestedOutputs = reconcileNativeProjection(frame, concrete, native.program, options);
  const view: QualifiedNativeSectionProgramView = Object.freeze({
      domain: frame.view,
      finalProgram: native.program,
      requestedOutputs,
      witness: concrete,
      analysis: checked.analysis,
    }),
    program = Object.freeze({}) as CheckedQualifiedNativeSectionProgram;
  programs.set(program, { domain, view });
  return Object.freeze({
    status: 'checked',
    program,
    analysis: checked.analysis,
  });
}
export function checkQualifiedNativeSectionWitness(
  request: {
    readonly domain: QualifiedNativeSectionDomain;
    readonly witness: QualifiedConcreteWitness;
  },
  options: QualifiedNativeSectionOptions = {},
):
  | {
      readonly status: 'checked';
      readonly program: CheckedQualifiedNativeSectionProgram;
      readonly analysis: QualifiedWitnessAnalysis;
    }
  | Refusal {
  let source: NativeBoxProgramSource | undefined;
  try {
    request = fields(request, ['domain', 'witness']);
    source = domains.get(request.domain)?.source;
    options = captureOptions(options, source);
    const witness = captureData(request.witness, source);
    return admitWitness(request.domain, witness, options);
  } catch (error) {
    return refusal(error, source);
  }
}
export function checkQualifiedNativeSectionTypedWitness(
  request: {
    readonly domain: QualifiedNativeSectionDomain;
    readonly witness: QualifiedTypedWitness;
  },
  options: QualifiedNativeSectionOptions = {},
):
  | {
      readonly status: 'checked';
      readonly program: CheckedQualifiedNativeSectionProgram;
      readonly analysis: QualifiedWitnessAnalysis;
    }
  | Refusal {
  let source: NativeBoxProgramSource | undefined;
  try {
    request = fields(request, ['domain', 'witness']);
    source = domains.get(request.domain)?.source;
    options = captureOptions(options, source);
    const witness = captureData(request.witness, source),
      frame = authenticateDomain(request.domain, options),
      erased = eraseQualifiedDemandWitness(frame.view.compilation, witness, {
        ...options.witness,
        checkpoint: options.checkpoint,
      });
    assertOriginalHelpers();
    execution(frame.source).erasureWork += erased.statistics.work;
    execution(frame.source).erasureBytes += erased.statistics.bytes;
    if (erased.status !== 'accepted') throw new BridgeStop(erased.status === 'incomplete' ? 'inconclusive' : erased.status, erased.reason);
    return admitWitness(request.domain, erased.witness, options);
  } catch (error) {
    return refusal(error, source);
  }
}
export function qualifiedNativeSectionProgramView(
  program: CheckedQualifiedNativeSectionProgram,
  options: QualifiedNativeSectionObservation = {},
): QualifiedNativeSectionProgramView {
  const frame = programs.get(program);
  options = captureOptions(options, frame ? domains.get(frame.domain)?.source : undefined);
  requireBridge(frame, 'Unknown checked qualified native program');
  const domain = authenticateDomain(frame.domain, options);
  const requestedOutputs = reconcileNativeProjection(domain, frame.view.witness, frame.view.finalProgram, options);
  requireBridge(
    bridgeKey(domain.source)(requestedOutputs) === bridgeKey(domain.source)(frame.view.requestedOutputs),
    'Native projection changed explicitly requested output correspondence',
  );
  authenticateDomain(frame.domain, options);
  return frame.view;
}

/** Issued binding only. Call the authenticating domain view before using it to change application state. */
export function qualifiedNativeSectionDomainBinding(domain: QualifiedNativeSectionDomain) {
  assertOriginalHelpers();
  const frame = domains.get(domain);
  requireBridge(frame, 'Unknown qualified native domain');
  return Object.freeze({
    source: frame.source,
    prefix: frame.prefix,
    commitments: frame.commitments,
    qualification: frame.view.qualification,
    depth: frame.input.depth,
  });
}
/** Pure bounded inspection of explicit Known ports; retained internal supports are not promoted to Known. */
export function qualifiedNativeSectionPrefixView(prefix: QualifiedNativeSectionPrefix) {
  assertOriginalHelpers();
  const frame = prefixes.get(prefix);
  requireBridge(frame, 'Unknown qualified performed prefix');
  return Object.freeze({
    source: frame.source,
    revision: frame.revision,
    known: frame.evidence,
    occurrences: frame.occurrences,
    performed: frame.performed,
  });
}
/** Observational ledger ownership only; this read authenticates no source, program or mathematical fact. */
export function qualifiedNativeSectionSourceTracksProgram(source: NativeBoxProgramSource, program: CheckedSectionProgram): boolean {
  assertOriginalHelpers();
  return executions.get(source)?.programs.has(program) ?? false;
}
/** Cumulative structural counters; this observational read authenticates no mathematical fact. */
export function qualifiedNativeSectionSourceStatistics(sourceHandle: NativeBoxProgramSource): QualifiedNativeSectionStatistics {
  assertOriginalHelpers();
  const ledger = execution(sourceHandle),
    source = nativeBoxProgramSourceStats(sourceHandle);
  const native = { ...ledger.settledNative } as Record<keyof NativeSectionProgramStats, number>;
  for (const [program, before] of ledger.programs) {
    const after = nativeSectionProgramStats(program);
    for (const field of Object.keys(after) as (keyof NativeSectionProgramStats)[])
      native[field] = (native[field] ?? 0) + after[field] - before[field];
  }
  for (const pending of ledger.pendingNative.values()) {
    if (!pending) continue;
    for (const field of Object.keys(pending) as (keyof NativeSectionProgramStats)[]) native[field] = (native[field] ?? 0) + pending[field];
  }
  for (const field of [
    'work',
    'metadataFields',
    'metadataBytes',
    'stockFrameChecks',
    'stockFields',
    'sourceRevalidations',
    'taskFrameChecks',
    'replayOperations',
    'applications',
    'orderedRoles',
    'fullOutputs',
  ] as const)
    native[field] ??= 0;
  const work =
      source.work + ledger.captureWork + ledger.bridgeWork + ledger.compilerWork + ledger.erasureWork + ledger.monitorWork + native.work,
    bytes =
      source.bytes +
      ledger.captureBytes +
      ledger.bridgeBytes +
      ledger.compilerBytes +
      ledger.erasureBytes +
      ledger.monitorBytes +
      native.metadataBytes;
  return Object.freeze({
    work,
    bytes,
    captureWork: ledger.captureWork,
    captureBytes: ledger.captureBytes,
    bridgeWork: ledger.bridgeWork,
    bridgeBytes: ledger.bridgeBytes,
    sourceWork: source.work,
    sourceBytes: source.bytes,
    compilerWork: ledger.compilerWork,
    compilerBytes: ledger.compilerBytes,
    erasureWork: ledger.erasureWork,
    erasureBytes: ledger.erasureBytes,
    monitorWork: ledger.monitorWork,
    monitorBytes: ledger.monitorBytes,
    nativeWork: native.work,
    nativeBytes: native.metadataBytes,
    native: Object.freeze(native),
    retainedPrograms: ledger.programs.size,
    activeNativePrograms: ledger.pendingNative.size,
  });
}
export function qualifiedNativeSectionDomainStatistics(domain: QualifiedNativeSectionDomain): QualifiedNativeSectionStatistics {
  return qualifiedNativeSectionSourceStatistics(qualifiedNativeSectionDomainBinding(domain).source);
}
