/** Source-bound method and actual-use qualification over one finite checked fixed-owner world. */
import { immutable } from '../claim/identity';
import {
  compileQualifiedDemand,
  QUALIFIED_DEMAND_METRIC,
  type QualifiedDemand,
  type QualifiedDemandCompilation,
  type QualifiedDemandInput,
  type QualifiedDemandOptions,
} from '../claim/qualifiedDemand';
import {
  eraseQualifiedDemandWitness,
  monitorQualifiedDemandWitness,
  type QualifiedConcreteWitness,
  type QualifiedTypedWitness,
  type QualifiedWitnessAnalysis,
  type QualifiedWitnessOptions,
} from '../claim/qualifiedDemandWitness';
import { nativeSectionDemandProfile, type NativeSectionQualification } from './nativeSectionDemandProfile';
import { nativeProgramRawKey } from './nativeProgramCatalogue';
import {
  qualifiedNativeFixedOwnerSourceView,
  qualifiedNativeFixedOwnerSourceStats,
  QUALIFIED_NATIVE_FIXED_OWNER_LIMITS,
  type QualifiedNativeFixedOwnerSource,
  type QualifiedNativeFixedOwnerSourceView,
} from './qualifiedNativeFixedOwners';
import {
  checkJustifiedNativeSectionProgram,
  JustifiedNativeSectionFailure,
  justifiedNativeSectionProgramView,
  type CheckedJustifiedNativeSectionProgram,
  type JustifiedNativeProgramLimits,
} from './justifiedNativeSectionProgram';

declare const domainBrand: unique symbol;
export interface QualifiedNativeFixedOwnerDomain {
  readonly [domainBrand]: true;
}
declare const programBrand: unique symbol;
export interface CheckedQualifiedNativeFixedOwnerProgram {
  readonly [programBrand]: true;
}
type QualifiedNativeFixedOwnerPhase = 'source' | 'compiler' | 'erasure' | 'monitor' | 'native-check' | 'native-observation';
export interface QualifiedNativeFixedOwnerDomainOptions {
  readonly checkpoint?: (phase: QualifiedNativeFixedOwnerPhase) => boolean | void;
  readonly sourceLimits?: Partial<{ readonly work: number; readonly bytes: number }>;
  readonly compiler?: Omit<QualifiedDemandOptions, 'checkpoint'>;
  readonly witness?: Omit<QualifiedWitnessOptions, 'checkpoint' | 'checks'>;
  readonly nativeLimits?: Partial<JustifiedNativeProgramLimits>;
}
export interface QualifiedNativeFixedOwnerDomainView {
  readonly profile: 'qualified-native-fixed-owner-demand-v1';
  readonly source: QualifiedNativeFixedOwnerSourceView;
  readonly qualification: NativeSectionQualification;
  readonly requiredUses: readonly string[];
  readonly compilation: QualifiedDemandCompilation;
  readonly rawMetric: 'captured-ground-rule-count-v1';
  readonly compiledMetric: typeof QUALIFIED_DEMAND_METRIC;
  readonly objectiveScope: 'performed-prefix-union-completion';
  readonly ownership: 'one-exact-fixed-owner-world';
  readonly explanations: 'not-in-compiled-language';
  readonly publication: 'requires-independent-justified-program-publication';
}
export interface QualifiedNativeFixedOwnerProgramView {
  readonly domain: QualifiedNativeFixedOwnerDomainView;
  readonly program: CheckedJustifiedNativeSectionProgram;
  readonly witness: QualifiedConcreteWitness;
  readonly analysis: QualifiedWitnessAnalysis;
}
type Refusal = { readonly status: 'unsupported' | 'inconclusive' | 'rejected'; readonly reason: string };
class DomainStop extends Error {
  constructor(
    readonly status: Refusal['status'],
    reason: string,
  ) {
    super(reason);
  }
}
function required(condition: unknown, reason: string): asserts condition {
  if (!condition) throw new DomainStop('unsupported', reason);
}
function refusal(error: unknown): Refusal {
  return Object.freeze({
    status:
      (error instanceof DomainStop || error instanceof JustifiedNativeSectionFailure) &&
      (error.status === 'inconclusive' || error.status === 'rejected')
        ? error.status
        : 'unsupported',
    reason: error instanceof Error ? error.message : String(error),
  });
}
const callbacks = () => [
  immutable,
  compileQualifiedDemand,
  eraseQualifiedDemandWitness,
  monitorQualifiedDemandWitness,
  nativeSectionDemandProfile,
  nativeProgramRawKey,
  qualifiedNativeFixedOwnerSourceView,
  qualifiedNativeFixedOwnerSourceStats,
  checkJustifiedNativeSectionProgram,
  JustifiedNativeSectionFailure,
  justifiedNativeSectionProgramView,
];
const originalCallbacks = callbacks();
function current(): void {
  required(
    callbacks().every((value, index) => value === originalCallbacks[index]),
    'Original fixed-owner domain helper changed',
  );
}
function fields<T extends object>(value: T, requiredFields: readonly string[], optional: readonly string[] = []): T {
  required(
    value && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype,
    'Expected fixed-owner query data record',
  );
  const keys = Reflect.ownKeys(value);
  required(
    keys.length <= requiredFields.length + optional.length &&
      keys.every((field) => typeof field === 'string' && (requiredFields.includes(field) || optional.includes(field))) &&
      requiredFields.every((field) => keys.includes(field)),
    'Unknown or missing fixed-owner query field',
  );
  const result: Record<string, unknown> = {};
  for (const field of keys) {
    const descriptor = Object.getOwnPropertyDescriptor(value, field)!;
    required(typeof field === 'string' && 'value' in descriptor, 'Fixed-owner query accessors are unsupported');
    Object.defineProperty(result, field, { value: descriptor.value, enumerable: true });
  }
  return Object.freeze(result) as T;
}
function copy<T>(value: T): T {
  let work = 0,
    bytes = 0;
  nativeProgramRawKey(
    value,
    () => {
      if (++work > 2_000_000) throw new DomainStop('inconclusive', 'Fixed-owner query capture work allowance');
    },
    {
      reserve: (amount) => {
        bytes += amount;
        if (bytes > 32 * 1024 * 1024) throw new DomainStop('inconclusive', 'Fixed-owner query capture byte allowance');
      },
      maxArray: 65536,
      maxFields: 128,
      maxString: 4 * 1024 * 1024,
    },
  );
  return immutable(value);
}
function controls(raw: QualifiedNativeFixedOwnerDomainOptions): QualifiedNativeFixedOwnerDomainOptions {
  current();
  const value = fields(raw, [], ['checkpoint', 'sourceLimits', 'compiler', 'witness', 'nativeLimits']);
  required(value.checkpoint === undefined || typeof value.checkpoint === 'function', 'Invalid fixed-owner query checkpoint');
  return Object.freeze({
    ...Object.fromEntries(
      Object.entries(value)
        .filter(([field, item]) => field !== 'checkpoint' && item !== undefined)
        .map(([field, item]) => [field, copy(item)]),
    ),
    ...(value.checkpoint
      ? {
          checkpoint: (phase: QualifiedNativeFixedOwnerPhase) => {
            current();
            const result = value.checkpoint!(phase);
            current();
            return result;
          },
        }
      : {}),
  });
}
function operation(source: QualifiedNativeFixedOwnerSource, options: QualifiedNativeFixedOwnerDomainOptions) {
  const before = qualifiedNativeFixedOwnerSourceStats(source),
    limits = { ...QUALIFIED_NATIVE_FIXED_OWNER_LIMITS, ...options.sourceLimits };
  for (const field of Reflect.ownKeys(limits))
    required(
      (field === 'work' || field === 'bytes') &&
        Number.isSafeInteger(limits[field]) &&
        limits[field] >= 0 &&
        limits[field] <= QUALIFIED_NATIVE_FIXED_OWNER_LIMITS[field],
      'Invalid fixed-owner source allowance',
    );
  const remaining = () => {
    const now = qualifiedNativeFixedOwnerSourceStats(source),
      work = limits.work - (now.work - before.work),
      bytes = limits.bytes - (now.bytes - before.bytes);
    if (work < 0 || bytes < 0) throw new DomainStop('inconclusive', 'Fixed-owner cumulative source allowance');
    return { work, bytes };
  };
  const read = () => {
    const result = qualifiedNativeFixedOwnerSourceView(source, {
      limits: remaining(),
      checkpoint: options.checkpoint ? () => options.checkpoint!('source') !== false : undefined,
    });
    current();
    if (result.status !== 'ready') throw new DomainStop(result.status, result.reason);
    return result.view;
  };
  return { read, remaining };
}
type Frame = { readonly source: QualifiedNativeFixedOwnerSource; readonly view: QualifiedNativeFixedOwnerDomainView };
const domains = new WeakMap<QualifiedNativeFixedOwnerDomain, Frame>();
const programs = new WeakMap<
  CheckedQualifiedNativeFixedOwnerProgram,
  {
    readonly domain: QualifiedNativeFixedOwnerDomain;
    readonly view: QualifiedNativeFixedOwnerProgramView;
  }
>();
function owned(domain: QualifiedNativeFixedOwnerDomain): Frame {
  const frame = domains.get(domain);
  required(frame, 'Unknown fixed-owner qualification domain');
  return frame;
}
function authenticate(frame: Frame, read: () => QualifiedNativeFixedOwnerSourceView): void {
  required(read() === frame.view.source, 'Changed fixed-owner qualification source');
}
export function createQualifiedNativeFixedOwnerDomain(
  request: {
    readonly source: QualifiedNativeFixedOwnerSource;
    readonly qualification: NativeSectionQualification;
    readonly requiredUses?: readonly string[];
    readonly depth?: number;
  },
  raw: QualifiedNativeFixedOwnerDomainOptions = {},
):
  | { readonly status: 'ready'; readonly domain: QualifiedNativeFixedOwnerDomain; readonly view: QualifiedNativeFixedOwnerDomainView }
  | Refusal {
  try {
    current();
    request = fields(request, ['source', 'qualification'], ['requiredUses', 'depth']);
    request = Object.freeze({ ...request, requiredUses: copy(request.requiredUses ?? []) });
    const options = controls(raw),
      job = operation(request.source, options),
      source = job.read(),
      requiredUses = [...new Set(request.requiredUses)].sort();
    required(
      requiredUses.every((object) => typeof object === 'string' && source.owners.some((owner) => owner.object === object)),
      'Use demands require exact original fixed-owner objects',
    );
    const profile = nativeSectionDemandProfile({
      snapshot: source.snapshot,
      goal: source.goal,
      qualification: request.qualification,
      descriptors: source.descriptors.map((entry) => ({
        id: entry.instance.id,
        binding: entry.binding,
        inputs: entry.inputs,
        outputs: entry.outputs,
        rawOutputs: entry.instance.outputs.map((output) => output.fact),
      })),
    });
    if (profile.status !== 'ready') throw new DomainStop('unsupported', profile.reason);
    const useDemands: QualifiedDemand[] = requiredUses.map((object, index) => ({
      id: `native-fixed:use:${index}`,
      kind: 'contains',
      channels: ['math'],
      ports: source.use.find((entry) => entry.object === object)!.ports,
    }));
    const input: QualifiedDemandInput = immutable({
      label: 'qualified-native-fixed-owner-demand-v1',
      profile: 'pinned-definition-v1',
      metric: QUALIFIED_DEMAND_METRIC,
      context: source.frame,
      facts: [
        ...new Set(
          source.descriptors.flatMap((entry) => [...entry.instance.hypotheses, ...entry.instance.outputs.map((output) => output.fact)]),
        ),
      ],
      rules: source.descriptors.map((entry) => entry.instance),
      resources: source.resources,
      demands: [...profile.demands, ...useDemands],
      explanations: [],
      definitions: source.definitions,
      mandatoryPins: source.mandatoryPins,
      prefix: { context: source.frame, occurrences: source.sealedOccurrences, performed: source.performed },
      goal: { fact: source.goal, demands: [profile.rootDemand, ...useDemands.map((demand) => demand.id)] },
      depth: request.depth ?? source.depth,
    });
    required(Number.isSafeInteger(input.depth) && input.depth >= 1 && input.depth <= source.depth, 'Invalid fixed-owner combined depth');
    const result = compileQualifiedDemand(input, { ...options.compiler, checkpoint: () => options.checkpoint?.('compiler') });
    current();
    if (result.status !== 'complete') throw new DomainStop(result.status === 'incomplete' ? 'inconclusive' : 'unsupported', result.reason);
    required(job.read() === source, 'Fixed-owner source changed during compilation');
    const view: QualifiedNativeFixedOwnerDomainView = Object.freeze({
      profile: 'qualified-native-fixed-owner-demand-v1',
      source,
      qualification: request.qualification,
      requiredUses: Object.freeze(requiredUses),
      compilation: result.compilation,
      rawMetric: 'captured-ground-rule-count-v1',
      compiledMetric: QUALIFIED_DEMAND_METRIC,
      objectiveScope: 'performed-prefix-union-completion',
      ownership: 'one-exact-fixed-owner-world',
      explanations: 'not-in-compiled-language',
      publication: 'requires-independent-justified-program-publication',
    });
    const domain = Object.freeze({}) as QualifiedNativeFixedOwnerDomain;
    domains.set(domain, { source: request.source, view });
    return Object.freeze({ status: 'ready', domain, view });
  } catch (error) {
    return refusal(error);
  }
}
function key(value: unknown): string {
  let work = 0,
    bytes = 0;
  return nativeProgramRawKey(
    value,
    () => {
      if (++work > 2_000_000) throw new DomainStop('inconclusive', 'Fixed-owner native correspondence work allowance');
    },
    {
      reserve: (amount) => {
        bytes += amount;
        if (bytes > 32 * 1024 * 1024) throw new DomainStop('inconclusive', 'Fixed-owner native correspondence byte allowance');
      },
      maxArray: 65536,
      maxFields: 128,
      maxString: 4 * 1024 * 1024,
      allowNativeBigInt: true,
    },
  );
}
function reconcile(
  frame: Frame,
  witness: QualifiedConcreteWitness,
  analysis: QualifiedWitnessAnalysis,
  native: ReturnType<typeof justifiedNativeSectionProgramView>,
): void {
  required(
    native.source === frame.source && key(native.witness) === key(witness),
    'Justified native proof changed the monitored occurrence forest',
  );
  required(
    key(native.usedResources) === key(analysis.total.resources) &&
      native.usedResources.length === analysis.total.cost &&
      native.height === analysis.total.depth,
    'Justified native proof changed exact active H-union-S resources or combined depth',
  );
}
function admit(
  domain: QualifiedNativeFixedOwnerDomain,
  witness: QualifiedConcreteWitness,
  options: QualifiedNativeFixedOwnerDomainOptions,
  job: ReturnType<typeof operation>,
):
  | { readonly status: 'checked'; readonly program: CheckedQualifiedNativeFixedOwnerProgram; readonly analysis: QualifiedWitnessAnalysis }
  | Refusal {
  const frame = owned(domain);
  authenticate(frame, job.read);
  const checked = monitorQualifiedDemandWitness(frame.view.compilation.table, witness, {
    ...options.witness,
    checkpoint: () => options.checkpoint?.('monitor'),
  });
  current();
  if (checked.status !== 'accepted')
    throw new DomainStop(checked.status === 'incomplete' ? 'inconclusive' : checked.status, checked.reason);
  const result = checkJustifiedNativeSectionProgram({
    source: frame.source,
    witness: checked.witness,
    limits: options.nativeLimits,
    sourceLimits: job.remaining(),
    checkpoint: () => options.checkpoint?.('native-check'),
  });
  current();
  if (result.status !== 'checked') throw new DomainStop(result.status, result.reason);
  const native = justifiedNativeSectionProgramView(result.program, {
    limits: options.nativeLimits,
    sourceLimits: job.remaining(),
    checkpoint: () => options.checkpoint?.('native-observation'),
  });
  current();
  reconcile(frame, checked.witness, checked.analysis, native);
  authenticate(frame, job.read);
  const program = Object.freeze({}) as CheckedQualifiedNativeFixedOwnerProgram,
    view: QualifiedNativeFixedOwnerProgramView = Object.freeze({
      domain: frame.view,
      program: result.program,
      witness: checked.witness,
      analysis: checked.analysis,
    });
  programs.set(program, { domain, view });
  return Object.freeze({ status: 'checked', program, analysis: checked.analysis });
}
export function checkQualifiedNativeFixedOwnerWitness(
  request: { readonly domain: QualifiedNativeFixedOwnerDomain; readonly witness: QualifiedConcreteWitness },
  raw: QualifiedNativeFixedOwnerDomainOptions = {},
): ReturnType<typeof admit> {
  try {
    current();
    request = fields(request, ['domain', 'witness']);
    const witness = copy(request.witness),
      options = controls(raw),
      frame = owned(request.domain),
      job = operation(frame.source, options);
    return admit(request.domain, witness, options, job);
  } catch (error) {
    return refusal(error);
  }
}
export function checkQualifiedNativeFixedOwnerTypedWitness(
  request: { readonly domain: QualifiedNativeFixedOwnerDomain; readonly witness: QualifiedTypedWitness },
  raw: QualifiedNativeFixedOwnerDomainOptions = {},
): ReturnType<typeof admit> {
  try {
    current();
    request = fields(request, ['domain', 'witness']);
    const witness = copy(request.witness),
      options = controls(raw),
      frame = owned(request.domain),
      job = operation(frame.source, options);
    authenticate(frame, job.read);
    const result = eraseQualifiedDemandWitness(frame.view.compilation, witness, {
      ...options.witness,
      checkpoint: () => options.checkpoint?.('erasure'),
    });
    current();
    if (result.status !== 'accepted') throw new DomainStop(result.status === 'incomplete' ? 'inconclusive' : result.status, result.reason);
    return admit(request.domain, result.witness, options, job);
  } catch (error) {
    return refusal(error);
  }
}
export function qualifiedNativeFixedOwnerProgramView(
  program: CheckedQualifiedNativeFixedOwnerProgram,
  raw: QualifiedNativeFixedOwnerDomainOptions = {},
): QualifiedNativeFixedOwnerProgramView {
  current();
  const entry = programs.get(program);
  required(entry, 'Unknown checked fixed-owner qualified program');
  const frame = owned(entry.domain),
    options = controls(raw),
    job = operation(frame.source, options);
  authenticate(frame, job.read);
  const native = justifiedNativeSectionProgramView(entry.view.program, {
    limits: options.nativeLimits,
    sourceLimits: job.remaining(),
    checkpoint: () => options.checkpoint?.('native-observation'),
  });
  current();
  reconcile(frame, entry.view.witness, entry.view.analysis, native);
  authenticate(frame, job.read);
  return entry.view;
}
