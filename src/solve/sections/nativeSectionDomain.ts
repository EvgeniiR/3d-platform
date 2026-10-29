/** Source-owned finite raw language. Core feasibility and native publication remain distinct capabilities. */
import {
  RESOURCE_CLOSURE_RAW_PROFILE,
  resourceClosureProblemView,
  resourceClosureWitnessView,
  validateResourceClosureProblem,
  type ResourceClosureLimits,
  type ResourceClosureProblem,
  type ResourceClosureProblemInput,
  type ResourceClosureStats,
  type ResourceClosureWitness,
} from '../claim/resourceClosure';
import type { SearchLimits } from '../claim/types';
import {
  materializeNativeBoxProgramWitness,
  nativeBoxProgramSourceView,
  nativeBoxProgramSourceStats,
  NATIVE_BOX_PROGRAM_SOURCE_LIMITS,
  type NativeBoxProgramCoverage,
  type NativeBoxProgramSource,
  type NativeBoxProgramSourceStats,
} from './nativeBoxProgramSource';
import {
  NativeProgramInterruption,
  NATIVE_PROGRAM_QUANTITY_SCHEMA,
  nativeProgramRawKey,
  type NativeProgramInstance,
  type NativeProgramMaterializationLimits,
} from './nativeProgramCatalogue';
import type { NativeProgramQuantity } from './nativeProgramQuantity';
import {
  checkNativeSectionProgram,
  nativeSectionProgramView,
  nativeSectionProgramStats,
  NativeSectionProgramInterruption,
  type NativeSectionProgramRequest,
  type NativeSectionProgramStats,
  type CheckedSectionProgram,
} from './nativeSectionProgram';

export const NATIVE_SECTION_DOMAIN_LIMITS = Object.freeze({
  work: 2_000_000,
  bytes: 32 * 1024 * 1024,
});
export interface NativeSectionDomainOptions {
  readonly checkpoint?: (stats: NativeSectionDomainStats) => boolean | void;
  /** Per-call allowance; cumulative counters remain visible across every call. */
  readonly limits?: Partial<{
    readonly [K in keyof typeof NATIVE_SECTION_DOMAIN_LIMITS]: number;
  }>;
  readonly sourceLimits?: Partial<{ work: number; bytes: number }>;
  readonly closureLimits?: Partial<ResourceClosureLimits>;
}
export interface NativeSectionDomainStats {
  readonly work: number;
  readonly bytes: number;
  readonly source?: NativeBoxProgramSourceStats;
  readonly closure?: ResourceClosureStats;
  /** Work of the latest native witness attempt; source/adapter fields remain cumulative. */
  readonly native?: NativeSectionProgramStats;
  readonly nativeApplications: number;
  readonly nativeOutputs: number;
}
type MutableStats = {
  -readonly [K in keyof NativeSectionDomainStats]: NativeSectionDomainStats[K];
};
type NativeSectionDomainReason = 'foreign-domain' | 'source-changed' | 'outside-domain' | 'budget' | 'native-refused';
type Failure = {
  readonly status: 'unsupported' | 'inconclusive';
  readonly reasonCode: NativeSectionDomainReason;
  readonly reason: string;
  readonly stats: NativeSectionDomainStats;
};
declare const domainBrand: unique symbol;
export interface NativeSectionDomain {
  readonly [domainBrand]: true;
}
export interface NativeSectionDomainView {
  readonly problem: ResourceClosureProblem;
  readonly scope: 'native-box-diagonal-ground-v1';
  readonly objective: 'captured-ground-rule-count-v1';
  readonly quantity: NativeProgramQuantity;
  readonly quantitySchema: typeof NATIVE_PROGRAM_QUANTITY_SCHEMA;
  readonly root: {
    readonly kind: 'one-exact-raw-output';
    readonly fact: string;
  };
  readonly depth: number;
  readonly coverage: NativeBoxProgramCoverage & {
    readonly generation: 'unknown';
    readonly programLanguage: 'unqualified-raw-roots';
    readonly nativeAcceptance: 'per-concrete-wire';
    readonly publication: 'per-concrete-wire';
  };
  readonly initialLowerBound: 0;
}
type Entry = {
  readonly source: NativeBoxProgramSource;
  readonly view: NativeSectionDomainView;
  readonly sourceCatalogue: object;
  readonly instances: ReadonlyMap<string, NativeProgramInstance>;
  readonly stats: MutableStats;
};
const domains = new WeakMap<NativeSectionDomain, Entry>();
const emptyStats = (): MutableStats => ({
  work: 0,
  bytes: 0,
  nativeApplications: 0,
  nativeOutputs: 0,
});
class DomainStop extends Error {
  constructor(
    readonly status: 'unsupported' | 'inconclusive',
    readonly reasonCode: NativeSectionDomainReason,
    reason: string,
  ) {
    super(reason);
  }
}
function requireDomain(condition: unknown, reason: string): asserts condition {
  if (!condition) throw new DomainStop('unsupported', 'outside-domain', reason);
}
const callbacks = () => [
  nativeBoxProgramSourceView,
  nativeBoxProgramSourceStats,
  materializeNativeBoxProgramWitness,
  nativeProgramRawKey,
  validateResourceClosureProblem,
  resourceClosureProblemView,
  resourceClosureWitnessView,
  checkNativeSectionProgram,
  nativeSectionProgramView,
  nativeSectionProgramStats,
];
const originalCallbacks = callbacks();
function assertCallbacks(): void {
  if (callbacks().some((callback, index) => callback !== originalCallbacks[index]))
    throw new DomainStop('unsupported', 'source-changed', 'Native domain adapter callback changed');
}
function inspectOptions(options: object): void {
  requireDomain(
    options && (Object.getPrototypeOf(options) === Object.prototype || Object.getPrototypeOf(options) === null),
    'Expected plain native domain options',
  );
  const keys = Reflect.ownKeys(options);
  requireDomain(keys.length <= 9, 'Native domain option envelope');
  const allowed = ['checkpoint', 'limits', 'sourceLimits', 'closureLimits', 'domain', 'witness', 'materializationLimits', 'replayLimits'];
  for (const key of keys) {
    requireDomain(typeof key === 'string' && allowed.includes(key), 'Unknown native domain option');
    const descriptor = Object.getOwnPropertyDescriptor(options, key)!;
    requireDomain('value' in descriptor, 'Native domain options cannot execute getters');
    if (!key.endsWith('Limits') && key !== 'limits') continue;
    const value = descriptor.value;
    if (value === undefined) continue;
    requireDomain(
      value && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null),
      'Expected plain native limit record',
    );
    const fields = Reflect.ownKeys(value);
    requireDomain(fields.length <= 32, 'Native limit field envelope');
    for (const field of fields) {
      const property = Object.getOwnPropertyDescriptor(value, field)!;
      requireDomain(
        typeof field === 'string' && 'value' in property && Number.isSafeInteger(property.value) && property.value >= 0,
        'Expected data native limit',
      );
    }
  }
}
function operation(stats: MutableStats, options: NativeSectionDomainOptions, source: NativeBoxProgramSource) {
  inspectOptions(options);
  const descriptor = Object.getOwnPropertyDescriptor(options, 'checkpoint');
  requireDomain(
    !descriptor || ('value' in descriptor && (descriptor.value === undefined || typeof descriptor.value === 'function')),
    'Expected a data checkpoint',
  );
  const callback = descriptor?.value as NativeSectionDomainOptions['checkpoint'];
  const limit = { ...NATIVE_SECTION_DOMAIN_LIMITS, ...options.limits };
  for (const key of Object.keys(limit) as (keyof typeof limit)[])
    requireDomain(
      Object.hasOwn(NATIVE_SECTION_DOMAIN_LIMITS, key) &&
        Number.isSafeInteger(limit[key]) &&
        limit[key] >= 0 &&
        limit[key] <= NATIVE_SECTION_DOMAIN_LIMITS[key],
      'Invalid native domain allowance',
    );
  const sourceLimit = {
    work: NATIVE_BOX_PROGRAM_SOURCE_LIMITS.work,
    bytes: NATIVE_BOX_PROGRAM_SOURCE_LIMITS.bytes,
    ...options.sourceLimits,
  };
  requireDomain(
    Object.keys(sourceLimit).every((key) => key === 'work' || key === 'bytes'),
    'Unknown source allowance',
  );
  for (const key of ['work', 'bytes'] as const)
    requireDomain(
      Number.isSafeInteger(sourceLimit[key]) && sourceLimit[key] >= 0 && sourceLimit[key] <= NATIVE_BOX_PROGRAM_SOURCE_LIMITS[key],
      'Invalid cumulative source allowance',
    );
  const readSourceStats = () => {
    assertCallbacks();
    try {
      return nativeBoxProgramSourceStats(source);
    } catch (error) {
      throw new DomainStop('unsupported', 'source-changed', error instanceof Error ? error.message : 'Unknown native source');
    }
  };
  const sourceStart = readSourceStats();
  stats.source = sourceStart;
  const remainingSource = () => {
    const observed = readSourceStats();
    stats.source = observed;
    const result = { work: 0, bytes: 0 };
    for (const key of ['work', 'bytes'] as const) {
      const spent = observed[key] - sourceStart[key];
      if (!Number.isSafeInteger(spent) || spent < 0)
        throw new DomainStop('unsupported', 'source-changed', 'Source accounting moved backwards');
      if (spent > sourceLimit[key]) throw new DomainStop('inconclusive', 'budget', `Cumulative source ${key} allowance`);
      result[key] = sourceLimit[key] - spent;
    }
    return result;
  };
  const start = { work: stats.work, bytes: stats.bytes };
  const checkpoint = () => {
    assertCallbacks();
    let proceed: boolean | void;
    try {
      proceed = callback?.(Object.freeze({ ...stats }));
    } catch (error) {
      throw new DomainStop('inconclusive', 'budget', error instanceof Error ? error.message : 'Native domain interrupted');
    }
    assertCallbacks();
    if (proceed === false) throw new DomainStop('inconclusive', 'budget', 'Native domain interrupted');
  };
  const take = (kind: 'work' | 'bytes', amount = 1) => {
    if (!Number.isSafeInteger(amount) || amount < 0 || amount > limit[kind] - (stats[kind] - start[kind]))
      throw new DomainStop('inconclusive', 'budget', `Native domain ${kind} allowance`);
    stats[kind] += amount;
    if (kind === 'work' && (stats.work - start.work === 1 || (stats.work - start.work) % 128 === 0)) checkpoint();
  };
  const key = (value: unknown): string => {
    try {
      const result = nativeProgramRawKey(value, () => take('work'), {
        reserve: (bytes) => take('bytes', bytes),
        maxArray: 65_536,
        maxFields: 65_536,
        maxString: limit.bytes / 2,
        // This function reads only authenticated native source/claim data, never an untrusted JSON wire.
        allowNativeBigInt: true,
      });
      take('bytes', 2 * result.length);
      return result;
    } catch (error) {
      if (error instanceof NativeProgramInterruption && error.status === 'inconclusive')
        throw new DomainStop('inconclusive', 'budget', error.message);
      throw error;
    }
  };
  const booleanCheckpoint = () => {
    try {
      checkpoint();
      return true;
    } catch (error) {
      if (error instanceof DomainStop && error.status === 'inconclusive') return false;
      throw error;
    }
  };
  checkpoint();
  return { take, key, checkpoint, booleanCheckpoint, remainingSource };
}
function failure(error: unknown, stats: MutableStats): Failure {
  return Object.freeze({
    status: error instanceof DomainStop ? error.status : 'unsupported',
    reasonCode: error instanceof DomainStop ? error.reasonCode : 'outside-domain',
    reason: error instanceof Error ? error.message : String(error),
    stats: Object.freeze({ ...stats }),
  });
}
function sourceView(source: NativeBoxProgramSource, stats: MutableStats, op: ReturnType<typeof operation>) {
  op.checkpoint();
  const result = nativeBoxProgramSourceView(source, {
    checkpoint: op.booleanCheckpoint,
    limits: op.remainingSource(),
  });
  stats.source = result.stats;
  if (result.status !== 'ready')
    throw new DomainStop(result.status, result.reasonCode === 'budget' ? 'budget' : 'source-changed', result.reason);
  op.checkpoint();
  op.remainingSource();
  return result.view;
}
function current(entry: Entry, op: ReturnType<typeof operation>) {
  const view = sourceView(entry.source, entry.stats, op);
  requireDomain(view.rawCatalogue === entry.sourceCatalogue, 'Source raw catalogue changed');
  requireDomain(view.quantity === entry.view.quantity, 'Source quantity changed');
  const problem = resourceClosureProblemView(entry.view.problem);
  requireDomain(
    problem.profile === RESOURCE_CLOSURE_RAW_PROFILE &&
      problem.metric === 'captured-ground-rule-count-v1' &&
      problem.goalContract === 'unqualified-raw-roots',
    'Foreign native resource language',
  );
  requireDomain(
    problem.depth === entry.view.depth && problem.roots.length === 1 && problem.roots[0] === entry.view.root.fact,
    'Native resource depth or root changed',
  );
  return view;
}

/** Only a live current-input source can own a finite optimization domain. */
export function createNativeSectionDomain(
  source: NativeBoxProgramSource,
  options: NativeSectionDomainOptions = {},
):
  | {
      readonly status: 'ready';
      readonly domain: NativeSectionDomain;
      readonly stats: NativeSectionDomainStats;
    }
  | Failure {
  const stats = emptyStats();
  try {
    const op = operation(stats, options, source),
      frame = sourceView(source, stats, op),
      catalogue = frame.rawCatalogue;
    requireDomain(
      frame.task.input?.route === undefined && frame.task.plans.every((plan) => plan.recipe.route === undefined),
      'Qualified section route requires a consumed-method contract',
    );
    requireDomain(
      frame.coverage.producers === 'quiescent' && frame.coverage.rawTuples === 'complete',
      'Source acquisition or raw closure is open',
    );
    requireDomain(
      catalogue.metadata.language === 'captured-observed-raw-closure' && catalogue.roots.length === 1,
      'Exactly one closed literal raw root required',
    );
    requireDomain(
      catalogue.metadata.quantity?.schema === NATIVE_PROGRAM_QUANTITY_SCHEMA &&
        catalogue.metadata.quantity.identity === frame.quantity.identity,
      'Exact native quantity schema and identity required',
    );
    const atoms = new Set<string>(),
      descriptors: ResourceClosureProblemInput['instances'][number][] = [];
    const instances = new Map<string, NativeProgramInstance>();
    for (const instance of catalogue.instances) {
      op.take('work');
      op.take('bytes', 160 + 16 * (instance.hypotheses.length + instance.outputs.length));
      requireDomain(!instances.has(instance.id), 'Repeated source instance');
      instances.set(instance.id, instance);
      for (const fact of [...instance.hypotheses, ...instance.outputs]) {
        op.take('work');
        atoms.add(fact);
      }
      descriptors.push({
        id: instance.id,
        rule: instance.metadata.rule,
        revision: instance.revision,
        binding: instance.binding,
        metadata: op.key(instance.metadata),
        hypotheses: instance.hypotheses,
        outputs: instance.outputs,
        core: instance.core,
        ports: instance.ports,
        introduces: [],
      });
    }
    const input: ResourceClosureProblemInput = {
      label: frame.scope,
      profile: RESOURCE_CLOSURE_RAW_PROFILE,
      metric: 'captured-ground-rule-count-v1',
      goalContract: 'unqualified-raw-roots',
      context: {
        source: op.key({ snapshot: frame.snapshot, quantity: { schema: NATIVE_PROGRAM_QUANTITY_SCHEMA, ...frame.quantity } }),
        proof: op.key(frame.context),
        declarations: op.key(catalogue.metadata.declarations),
        generationCoverage: 'unknown',
      },
      atoms: [...atoms],
      instances: descriptors,
      roots: catalogue.roots,
      weights: catalogue.weights,
      depth: catalogue.depth_limit,
      occurrenceLimit: catalogue.occurrence_limit,
    };
    const admitted = validateResourceClosureProblem(input, {
      limits: options.closureLimits,
      checkpoint: op.booleanCheckpoint,
    });
    stats.closure = admitted.stats;
    if (admitted.status !== 'validated')
      throw new DomainStop(admitted.status, admitted.status === 'inconclusive' ? 'budget' : 'outside-domain', admitted.reason);
    const view: NativeSectionDomainView = Object.freeze({
      problem: admitted.problem,
      scope: frame.scope,
      objective: 'captured-ground-rule-count-v1',
      quantity: frame.quantity,
      quantitySchema: NATIVE_PROGRAM_QUANTITY_SCHEMA,
      root: Object.freeze({
        kind: 'one-exact-raw-output',
        fact: catalogue.roots[0],
      }),
      depth: catalogue.depth_limit,
      coverage: Object.freeze({
        ...frame.coverage,
        generation: 'unknown',
        programLanguage: 'unqualified-raw-roots',
        nativeAcceptance: 'per-concrete-wire',
        publication: 'per-concrete-wire',
      }),
      initialLowerBound: 0,
    });
    const entry: Entry = {
      source,
      view,
      sourceCatalogue: catalogue,
      instances,
      stats,
    };
    current(entry, op);
    const domain = Object.freeze({}) as NativeSectionDomain;
    domains.set(domain, entry);
    return Object.freeze({
      status: 'ready',
      domain,
      stats: Object.freeze({ ...stats }),
    });
  } catch (error) {
    return failure(error, stats);
  }
}
export function nativeSectionDomainView(
  domain: NativeSectionDomain,
  options: NativeSectionDomainOptions = {},
):
  | {
      readonly status: 'ready';
      readonly view: NativeSectionDomainView;
      readonly stats: NativeSectionDomainStats;
    }
  | Failure {
  const entry = domains.get(domain),
    stats = entry?.stats ?? emptyStats();
  try {
    if (!entry) throw new DomainStop('unsupported', 'foreign-domain', 'Unknown native section domain');
    const op = operation(stats, options, entry.source);
    current(entry, op);
    return Object.freeze({
      status: 'ready',
      view: entry.view,
      stats: Object.freeze({ ...stats }),
    });
  } catch (error) {
    return failure(error, stats);
  }
}

/** One failed native wire is not a no-good for its used or affordable resource set. */
export function checkNativeSectionDomainWitness(
  request: NativeSectionDomainOptions & {
    readonly domain: NativeSectionDomain;
    readonly witness: ResourceClosureWitness;
    readonly materializationLimits?: Partial<NativeProgramMaterializationLimits>;
    readonly replayLimits?: Partial<SearchLimits>;
  },
):
  | {
      readonly status: 'checked';
      readonly program: CheckedSectionProgram;
      readonly actualUsedResources: readonly string[];
      readonly cost: number;
      readonly stats: NativeSectionDomainStats;
    }
  | Failure {
  let stats = emptyStats();
  try {
    inspectOptions(request);
    const entry = domains.get(request.domain);
    stats = entry?.stats ?? stats;
    delete stats.native;
    if (!entry) throw new DomainStop('unsupported', 'foreign-domain', 'Unknown native section domain');
    const op = operation(stats, request, entry.source),
      frame = current(entry, op);
    const witness = resourceClosureWitnessView(entry.view.problem, request.witness);
    requireDomain(witness.wire.roots.length === 1, 'Native domain requires one exact raw root');
    const materialized = materializeNativeBoxProgramWitness(
      entry.source,
      {
        nodes: witness.wire.nodes,
        root: witness.wire.roots[0],
      },
      {
        checkpoint: op.booleanCheckpoint,
        limits: op.remainingSource(),
        materializationLimits: request.materializationLimits,
      },
    );
    stats.source = materialized.stats;
    if (materialized.status !== 'candidate-ready')
      throw new DomainStop(
        materialized.status,
        materialized.reasonCode === 'budget'
          ? 'budget'
          : materialized.reasonCode === 'binding-changed'
            ? 'source-changed'
            : 'outside-domain',
        materialized.reason,
      );
    op.remainingSource();
    const nativeCheckpoint: NonNullable<NativeSectionProgramRequest['checkpoint']> = (_phase, nativeStats) => {
      stats.native = nativeStats;
      op.checkpoint();
    };
    const checked = checkNativeSectionProgram({
      task: frame.task,
      candidate: materialized.candidate,
      store: materialized.store,
      replayLimits: request.replayLimits,
      checkpoint: nativeCheckpoint,
    });
    stats.native = checked.stats;
    if (checked.status !== 'checked') {
      // A changed source or execution frame is not evidence against this wire or any paid family.
      current(entry, op);
      throw new DomainStop(
        checked.status,
        checked.reasonCode === 'binding-changed' ? 'source-changed' : checked.status === 'inconclusive' ? 'budget' : 'native-refused',
        checked.reason,
      );
    }
    let native: ReturnType<typeof nativeSectionProgramView>;
    try {
      native = nativeSectionProgramView(checked.program, { checkpoint: nativeCheckpoint });
    } catch (error) {
      stats.native = nativeSectionProgramStats(checked.program);
      current(entry, op);
      if (error instanceof NativeSectionProgramInterruption) throw new DomainStop('inconclusive', 'budget', error.message);
      // This handle was just issued by the owned checker. A failed observation is a frame failure, not a wire refutation.
      throw new DomainStop('unsupported', 'source-changed', error instanceof Error ? error.message : 'Native program frame changed');
    }
    stats.native = nativeSectionProgramStats(checked.program);
    stats.nativeApplications += native.proof.applications.length;
    const selected = new Map(witness.wire.nodes.map((node) => [node.instance, entry.instances.get(node.instance)!]));
    const remaining = new Set(selected.keys()),
      actual = new Set<string>();
    const apps = new Map(native.proof.applications.map((app) => [app.id, app]));
    for (const app of native.proof.applications) {
      op.take('work');
      stats.nativeOutputs += app.outputs.length;
      const binding = op.key(app.binding),
        hypotheses = app.premises.map((ref) => op.key(apps.get(ref.app)!.outputs[ref.output])),
        outputs = app.outputs.map(op.key);
      const matches = [...remaining].filter((id) => {
        op.take('work');
        const instance = selected.get(id)!;
        return (
          instance.metadata.rule === app.rule &&
          instance.revision === app.revision &&
          instance.binding === binding &&
          instance.hypotheses.length === hypotheses.length &&
          instance.hypotheses.every((fact, i) => fact === hypotheses[i]) &&
          instance.outputs.length === outputs.length &&
          instance.outputs.every((fact, i) => fact === outputs[i])
        );
      });
      requireDomain(matches.length === 1 && app.introduces.length === 0, 'Native replay changed exact raw instance membership');
      const instance = selected.get(matches[0])!;
      remaining.delete(matches[0]);
      // This initial core profile admits no independently priced output ports.
      requireDomain(
        instance.ports.every((port) => port.length === 0),
        'Priced port requires a new domain contract',
      );
      instance.core.forEach((atom) => actual.add(atom));
    }
    const actualUsedResources = [...actual].sort();
    requireDomain(
      remaining.size === 0 &&
        actualUsedResources.length === witness.usedResources.length &&
        actualUsedResources.every((atom, i) => atom === witness.usedResources[i]),
      'Native and mathematical work footprints differ',
    );
    requireDomain(
      actual.size === witness.cost && actual.size === materialized.witness.ruleCount && materialized.witness.height === witness.height,
      'Native price or original depth differs',
    );
    const root = native.proof.root;
    requireDomain(op.key(apps.get(root.app)!.outputs[root.output]) === entry.view.root.fact, 'Native literal root changed');
    current(entry, op);
    return Object.freeze({
      status: 'checked',
      program: checked.program,
      actualUsedResources: Object.freeze(actualUsedResources),
      cost: actual.size,
      stats: Object.freeze({ ...stats }),
    });
  } catch (error) {
    return failure(error, stats);
  }
}
