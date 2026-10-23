/** Closed source-domain bridge into the existing shared resource backend. This module performs no search. */
import { immutable } from '../claim/identity';
import { qualifiedDemandResourceInput, QUALIFIED_DEMAND_LIMITS, type QualifiedDemandLimits } from '../claim/qualifiedDemand';
import type { QualifiedTypedWitness, QualifiedWitnessAnalysis } from '../claim/qualifiedDemandWitness';
import {
  validateResourceClosureProblem,
  resourceClosureProblemView,
  resourceClosureWitnessView,
  RESOURCE_CLOSURE_LIMITS,
  type ResourceClosureLimits,
  type ResourceClosureProblem,
  type ResourceClosureSharedInput,
  type ResourceClosureWitness,
} from '../claim/resourceClosure';
import { nativeBoxProgramSourceStats, NATIVE_BOX_PROGRAM_SOURCE_LIMITS, type NativeBoxProgramSourceLimits } from './nativeBoxProgramSource';
import { nativeProgramRawKey } from './nativeProgramCatalogue';
import {
  QualifiedNativeSectionFailure,
  qualifiedNativeSectionDomainBinding,
  qualifiedNativeSectionDomainView,
  qualifiedNativeSectionDomainStatistics,
  checkQualifiedNativeSectionTypedWitness,
  type CheckedQualifiedNativeSectionProgram,
  type QualifiedNativeSectionDomain,
  type QualifiedNativeSectionOptions,
  type QualifiedNativeSectionDomainView,
} from './qualifiedNativeSection';
declare const resourceBrand: unique symbol;
export interface QualifiedNativeSectionResourceDomain {
  readonly [resourceBrand]: true;
}
export interface QualifiedNativeSectionResourceStatistics {
  /** Adapter structural work only. The source/compiler/native cumulative ledger is separate. */
  readonly work: number;
  readonly bytes: number;
  readonly captureWork: number;
  readonly captureBytes: number;
  readonly conversionWork: number;
  readonly conversionBytes: number;
  readonly admissionWork: number;
  readonly admissionBytes: number;
  readonly mappingWork: number;
  readonly mappingBytes: number;
}
export interface QualifiedNativeSectionResourceOptions {
  readonly checkpoint?: () => boolean | void;
  readonly sourceLimits?: Partial<Pick<NativeBoxProgramSourceLimits, 'work' | 'bytes'>>;
  readonly conversionLimits?: Partial<QualifiedDemandLimits>;
  readonly problemLimits?: Partial<ResourceClosureLimits>;
  /** Transport/inverse mapping allowance; omission preserves the legacy problemLimits mapping cap. */
  readonly mappingLimits?: Partial<Pick<ResourceClosureLimits, 'work' | 'bytes'>>;
  readonly nativeLimits?: Omit<QualifiedNativeSectionOptions, 'compiler' | 'checkpoint' | 'limits'>;
}
export interface QualifiedNativeSectionResourceView {
  readonly problem: ResourceClosureProblem;
  readonly domain: QualifiedNativeSectionDomain;
  readonly qualified: QualifiedNativeSectionDomainView;
  readonly profile: 'shared-unit-full-depth-v1';
  readonly metric: 'shared-unit-work-v1';
  readonly rawMetric: 'captured-ground-rule-count-v1';
  readonly objectiveScope: 'performed-prefix-union-completion';
}
export type QualifiedNativeSectionResourceRefusal = {
  readonly status: 'unsupported' | 'inconclusive' | 'rejected';
  readonly reason: string;
  readonly statistics: QualifiedNativeSectionResourceStatistics;
};
type Stats = {
  captureWork: number;
  captureBytes: number;
  conversionWork: number;
  conversionBytes: number;
  admissionWork: number;
  admissionBytes: number;
  mappingWork: number;
  mappingBytes: number;
};
const empty = (): Stats => ({
  captureWork: 0,
  captureBytes: 0,
  conversionWork: 0,
  conversionBytes: 0,
  admissionWork: 0,
  admissionBytes: 0,
  mappingWork: 0,
  mappingBytes: 0,
});
const stats = (value: Stats): QualifiedNativeSectionResourceStatistics =>
  Object.freeze({
    ...value,
    work: value.captureWork + value.conversionWork + value.admissionWork + value.mappingWork,
    bytes: value.captureBytes + value.conversionBytes + value.admissionBytes + value.mappingBytes,
  });
class ResourceBridgeStop extends Error {
  constructor(
    readonly status: 'unsupported' | 'inconclusive' | 'rejected',
    message: string,
  ) {
    super(message);
  }
}
function required(condition: unknown, reason: string): asserts condition {
  if (!condition) throw new ResourceBridgeStop('unsupported', reason);
}
const helperFrame = () => [
  immutable,
  QualifiedNativeSectionFailure,
  qualifiedDemandResourceInput,
  validateResourceClosureProblem,
  resourceClosureProblemView,
  resourceClosureWitnessView,
  nativeBoxProgramSourceStats,
  nativeProgramRawKey,
  qualifiedNativeSectionDomainBinding,
  qualifiedNativeSectionDomainView,
  qualifiedNativeSectionDomainStatistics,
  checkQualifiedNativeSectionTypedWitness,
];
const originalHelpers = helperFrame();
function original() {
  required(
    helperFrame().every((value, index) => value === originalHelpers[index]),
    'Original qualified resource helper changed',
  );
}
function fields<T extends object>(value: T, allowed: readonly string[], mandatory: readonly string[] = []): T {
  required(
    value && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype,
    'Expected qualified resource data record',
  );
  const keys = Reflect.ownKeys(value);
  required(
    keys.length <= allowed.length &&
      keys.every((field) => typeof field === 'string' && allowed.includes(field)) &&
      mandatory.every((field) => keys.includes(field)),
    'Unknown or missing qualified resource field',
  );
  const result: Record<string, unknown> = {};
  for (const field of keys) {
    const d = Object.getOwnPropertyDescriptor(value, field)!;
    required(typeof field === 'string' && 'value' in d, 'Qualified resource accessors are unsupported');
    Object.defineProperty(result, field, { value: d.value, enumerable: true });
  }
  return Object.freeze(result) as T;
}
function options(raw: QualifiedNativeSectionResourceOptions, statistics: Stats): QualifiedNativeSectionResourceOptions {
  original();
  const data = fields(raw, ['checkpoint', 'sourceLimits', 'conversionLimits', 'problemLimits', 'mappingLimits', 'nativeLimits']);
  required(data.checkpoint === undefined || typeof data.checkpoint === 'function', 'Invalid qualified resource checkpoint');
  const copy = <T>(value: T): T => {
    let work = 0,
      bytes = 0;
    nativeProgramRawKey(
      value,
      () => {
        statistics.captureWork++;
        if (++work > 1_000_000) throw new ResourceBridgeStop('inconclusive', 'Resource option work allowance');
      },
      {
        reserve: (amount) => {
          bytes += amount;
          statistics.captureBytes += amount;
          if (bytes > 8 * 1024 * 1024) throw new ResourceBridgeStop('inconclusive', 'Resource option byte allowance');
        },
        maxArray: 16384,
        maxFields: 128,
        maxString: 1024 * 1024,
      },
    );
    return immutable(value);
  };
  if (data.nativeLimits) fields(data.nativeLimits, ['witness', 'materializationLimits', 'replayLimits']);
  if (data.sourceLimits) fields(data.sourceLimits, ['work', 'bytes']);
  for (const [value, defaults] of [
    [data.conversionLimits, QUALIFIED_DEMAND_LIMITS],
    [data.problemLimits, RESOURCE_CLOSURE_LIMITS],
    [data.mappingLimits, { work: RESOURCE_CLOSURE_LIMITS.work, bytes: RESOURCE_CLOSURE_LIMITS.bytes }],
  ] as const) {
    if (!value) continue;
    const captured = fields(value, Object.keys(defaults));
    for (const [field, item] of Object.entries(captured)) {
      const limit = defaults[field as keyof typeof defaults];
      required(Number.isSafeInteger(item) && item >= 0 && item <= limit, 'Invalid qualified backend allowance');
    }
  }
  return Object.freeze({
    ...Object.fromEntries(
      Object.entries(data)
        .filter(([field, value]) => field !== 'checkpoint' && value !== undefined)
        .map(([field, value]) => [field, copy(value)]),
    ),
    ...(data.checkpoint
      ? {
          checkpoint: () => {
            original();
            const result = data.checkpoint!();
            original();
            return result;
          },
        }
      : {}),
  });
}
function failed(error: unknown, statistics: Stats): QualifiedNativeSectionResourceRefusal {
  return Object.freeze({
    status:
      (error instanceof ResourceBridgeStop || error instanceof QualifiedNativeSectionFailure) &&
      (error.status === 'inconclusive' || error.status === 'rejected')
        ? error.status
        : 'unsupported',
    reason: error instanceof Error ? error.message : String(error),
    statistics: stats(statistics),
  });
}
type Transport = {
  readonly namespace: string;
  readonly atoms: ReadonlyMap<string, string>;
  readonly transitions: ReadonlyMap<string, string>;
  readonly resources: ReadonlyMap<string, string>;
};
let transportRevision = 0;
type MappingDebit = (work?: number, bytes?: number) => void;
function mappingAllowance(statistics: Stats, controls: QualifiedNativeSectionResourceOptions): MappingDebit {
  const start = { work: statistics.mappingWork, bytes: statistics.mappingBytes },
    cap = {
      work: RESOURCE_CLOSURE_LIMITS.work,
      bytes: RESOURCE_CLOSURE_LIMITS.bytes,
      ...(controls.mappingLimits ?? controls.problemLimits),
    };
  return (work = 1, bytes = 0) => {
    if (work > cap.work - (statistics.mappingWork - start.work) || bytes > cap.bytes - (statistics.mappingBytes - start.bytes))
      throw new ResourceBridgeStop('inconclusive', 'Qualified witness mapping allowance');
    statistics.mappingWork += work;
    statistics.mappingBytes += bytes;
    if (controls.checkpoint?.() === false) throw new ResourceBridgeStop('inconclusive', 'Qualified witness mapping interrupted');
  };
}
function mappedIds(symbols: ReadonlyMap<string, string>, ids: readonly string[], take: MappingDebit): readonly string[] {
  take(1, 24 + 8 * ids.length);
  return Object.freeze(
    ids.map((id) => {
      take();
      const original = symbols.get(id);
      required(original !== undefined, 'Unknown qualified transport symbol');
      return original;
    }),
  );
}
/** An isomorphic finite transport graph; only the private frame binds its symbols to the original grammar. */
function compactTransport(
  input: ResourceClosureSharedInput,
  resourceCount: number,
  take: MappingDebit,
): {
  readonly input: ResourceClosureSharedInput;
  readonly transport: Transport;
} {
  required(Number.isSafeInteger(transportRevision + 1), 'Qualified transport namespace exhausted');
  take(1, 320);
  const namespace = `qualified-native-transport:${++transportRevision}`;
  function symbols(ids: readonly string[], prefix: string) {
    take(1, 128);
    const forward = new Map<string, string>(),
      inverse = new Map<string, string>();
    take(1, 24 + 8 * ids.length);
    const ordered = [...ids].sort((a, b) => {
      take();
      return a < b ? -1 : a > b ? 1 : 0;
    });
    for (const [index, id] of ordered.entries()) {
      // Retain each original string once and both maps; compact names fit the fixed backend dimensions.
      take(1, 160 + 2 * id.length);
      const compact = `${prefix}:${String(index).padStart(4, '0')}`;
      required(!forward.has(id) && !inverse.has(compact), 'Ambiguous qualified transport symbol');
      forward.set(id, compact);
      inverse.set(compact, id);
    }
    return { forward, inverse };
  }
  take(1, 24 + 8 * input.instances.length);
  const atoms = symbols(input.atoms, 'a'),
    transitions = symbols(
      input.instances.map((instance) => instance.id),
      't',
    );
  take(1, 24 + 8 * resourceCount);
  const resourceIds = Object.keys(input.weights);
  required(resourceIds.length === resourceCount, 'Changed qualified transport resource inventory');
  const resources = symbols(resourceIds, 'r'),
    mapped = (table: ReadonlyMap<string, string>, ids: readonly string[]) => mappedIds(table, ids, take);
  take(1, 24 + 8 * input.instances.length);
  const instances = input.instances.map((instance) => {
    take(1, 160 + 2 * instance.rule.length);
    const id = transitions.forward.get(instance.id);
    required(id !== undefined && instance.introduces.length === 0, 'Changed qualified transport instance');
    take(1, 24 + 8 * instance.ports.length);
    return Object.freeze({
      id,
      rule: instance.rule,
      revision: instance.revision,
      binding: id,
      metadata: namespace,
      hypotheses: mapped(atoms.forward, instance.hypotheses),
      outputs: mapped(atoms.forward, instance.outputs),
      core: mapped(resources.forward, instance.core),
      ports: Object.freeze(instance.ports.map((port) => mapped(resources.forward, port))),
      introduces: Object.freeze([] as string[]),
    });
  });
  take(1, 64);
  const weights: Record<string, number> = Object.create(null);
  for (const id of resourceIds) {
    take(1, 32);
    const compact = resources.forward.get(id);
    required(compact !== undefined, 'Unknown qualified transport resource');
    weights[compact] = input.weights[id];
  }
  const compact: ResourceClosureSharedInput = Object.freeze({
    ...input,
    context: Object.freeze({
      source: namespace,
      proof: namespace,
      declarations: namespace,
      generationCoverage: input.context.generationCoverage,
    }),
    atoms: mapped(atoms.forward, input.atoms),
    instances: Object.freeze(instances),
    roots: mapped(atoms.forward, input.roots),
    weights: Object.freeze(weights),
  });
  return Object.freeze({
    input: compact,
    transport: Object.freeze({ namespace, atoms: atoms.inverse, transitions: transitions.inverse, resources: resources.inverse }),
  });
}
type Frame = {
  readonly domain: QualifiedNativeSectionDomain;
  readonly problem: ResourceClosureProblem;
  readonly qualified: QualifiedNativeSectionDomainView;
  readonly statistics: Stats;
  readonly transport: Transport;
};
const owned = new WeakMap<QualifiedNativeSectionResourceDomain, Frame>();
function sourceBudget(domain: QualifiedNativeSectionDomain, options: QualifiedNativeSectionResourceOptions) {
  const source = qualifiedNativeSectionDomainBinding(domain).source,
    before = nativeBoxProgramSourceStats(source),
    cap = { work: NATIVE_BOX_PROGRAM_SOURCE_LIMITS.work, bytes: NATIVE_BOX_PROGRAM_SOURCE_LIMITS.bytes, ...options.sourceLimits };
  for (const name of ['work', 'bytes'] as const)
    required(
      Number.isSafeInteger(cap[name]) && cap[name] >= 0 && cap[name] <= NATIVE_BOX_PROGRAM_SOURCE_LIMITS[name],
      'Invalid qualified source allowance',
    );
  return () => {
    const now = nativeBoxProgramSourceStats(source),
      work = cap.work - (now.work - before.work),
      bytes = cap.bytes - (now.bytes - before.bytes);
    if (work < 0 || bytes < 0) throw new ResourceBridgeStop('inconclusive', 'Qualified resource cumulative source allowance');
    return { checkpoint: options.checkpoint ? () => options.checkpoint!() !== false : undefined, limits: { work, bytes } };
  };
}
export function createQualifiedNativeSectionResourceDomain(
  domain: QualifiedNativeSectionDomain,
  raw: QualifiedNativeSectionResourceOptions = {},
):
  | {
      readonly status: 'ready';
      readonly domain: QualifiedNativeSectionResourceDomain;
      readonly statistics: QualifiedNativeSectionResourceStatistics;
    }
  | QualifiedNativeSectionResourceRefusal {
  const statistics = empty();
  try {
    const request = options(raw, statistics),
      source = sourceBudget(domain, request),
      qualified = qualifiedNativeSectionDomainView(domain, source()),
      converted = qualifiedDemandResourceInput(qualified.compilation, {
        limits: request.conversionLimits,
        checkpoint: request.checkpoint,
        generationCoverage: 'unknown',
      });
    original();
    statistics.conversionWork += converted.statistics.work;
    statistics.conversionBytes += converted.statistics.bytes;
    if (converted.status !== 'complete')
      throw new ResourceBridgeStop(converted.status === 'incomplete' ? 'inconclusive' : 'unsupported', converted.reason);
    const take = mappingAllowance(statistics, request),
      compact = compactTransport(converted.input, qualified.compilation.grammar.resources.length, take),
      admitted = validateResourceClosureProblem(compact.input, { limits: request.problemLimits, checkpoint: request.checkpoint });
    original();
    statistics.admissionWork += admitted.stats.work;
    statistics.admissionBytes += admitted.stats.bytes;
    if (admitted.status !== 'validated') throw new ResourceBridgeStop(admitted.status, admitted.reason);
    const problem = resourceClosureProblemView(admitted.problem);
    required(
      problem.profile === 'shared-unit-full-depth-v1' &&
        problem.metric === 'shared-unit-work-v1' &&
        problem.goalContract === 'finite-typed-roots' &&
        problem.depth === qualified.compilation.grammar.depth &&
        nativeProgramRawKey(mappedIds(compact.transport.atoms, problem.roots, take)) ===
          nativeProgramRawKey(qualified.compilation.grammar.roots),
      'Changed qualified backend profile, roots or full depth',
    );
    required(qualifiedNativeSectionDomainView(domain, source()) === qualified, 'Qualified resource source changed');
    const handle = Object.freeze({}) as QualifiedNativeSectionResourceDomain;
    owned.set(handle, { domain, problem: admitted.problem, qualified, statistics, transport: compact.transport });
    return Object.freeze({ status: 'ready', domain: handle, statistics: stats(statistics) });
  } catch (error) {
    return failed(error, statistics);
  }
}
export function qualifiedNativeSectionResourceDomainView(
  domain: QualifiedNativeSectionResourceDomain,
  raw: QualifiedNativeSectionResourceOptions = {},
): QualifiedNativeSectionResourceView {
  const frame = owned.get(domain);
  required(frame, 'Unknown qualified resource domain');
  const request = options(raw, frame.statistics);
  const qualified = qualifiedNativeSectionDomainView(frame.domain, sourceBudget(frame.domain, request)());
  required(qualified === frame.qualified, 'Qualified source/domain mismatch');
  resourceClosureProblemView(frame.problem);
  original();
  return Object.freeze({
    problem: frame.problem,
    domain: frame.domain,
    qualified,
    profile: 'shared-unit-full-depth-v1',
    metric: 'shared-unit-work-v1',
    rawMetric: 'captured-ground-rule-count-v1',
    objectiveScope: 'performed-prefix-union-completion',
  });
}
export function qualifiedNativeSectionResourceDomainStatistics(
  domain: QualifiedNativeSectionResourceDomain,
): QualifiedNativeSectionResourceStatistics {
  original();
  const frame = owned.get(domain);
  required(frame, 'Unknown qualified resource domain');
  return stats(frame.statistics);
}
export function checkQualifiedNativeSectionResourceWitness(
  request: { readonly domain: QualifiedNativeSectionResourceDomain; readonly witness: ResourceClosureWitness },
  raw: QualifiedNativeSectionResourceOptions = {},
):
  | {
      readonly status: 'checked';
      readonly program: CheckedQualifiedNativeSectionProgram;
      readonly analysis: QualifiedWitnessAnalysis;
      readonly statistics: QualifiedNativeSectionResourceStatistics;
    }
  | QualifiedNativeSectionResourceRefusal {
  let statistics = empty();
  try {
    request = fields(request, ['domain', 'witness'], ['domain', 'witness']);
    const frame = owned.get(request.domain);
    required(frame, 'Unknown qualified resource domain');
    statistics = frame.statistics;
    const controls = options(raw, statistics);
    const observation = sourceBudget(frame.domain, controls),
      qualified = qualifiedNativeSectionDomainView(frame.domain, observation()),
      witness = resourceClosureWitnessView(frame.problem, request.witness);
    original();
    required(qualified === frame.qualified, 'Foreign qualified native domain');
    const take = mappingAllowance(statistics, controls),
      problem = resourceClosureProblemView(frame.problem),
      id = (node: number) => `qualified-core:${node}`;
    required(
      problem.context.source === frame.transport.namespace &&
        problem.context.proof === frame.transport.namespace &&
        problem.context.declarations === frame.transport.namespace &&
        nativeProgramRawKey(mappedIds(frame.transport.atoms, problem.roots, take)) ===
          nativeProgramRawKey(qualified.compilation.grammar.roots),
      'Changed qualified transport namespace or roots',
    );
    required(witness.wire.roots.length === qualified.compilation.grammar.roots.length, 'Missing qualified forest roots');
    take(1, 176 + 8 * (witness.wire.roots.length + witness.wire.nodes.length));
    const typed: QualifiedTypedWitness = {
      identity: qualified.compilation.grammar.identity,
      roots: witness.wire.roots.map((root) => {
        take();
        required(root.output === 0, 'Changed logical root port');
        return id(root.node);
      }),
      occurrences: witness.wire.nodes.map((node, index) => {
        take(1, 96 + 16 * node.premises.length);
        const transition = frame.transport.transitions.get(node.instance);
        required(
          transition !== undefined && node.activeOutputs.length === 1 && node.activeOutputs[0] === 0,
          'Changed typed transition or active output',
        );
        return {
          id: id(index),
          transition,
          dependencies: node.premises.map((ref) => {
            take();
            required(ref.output === 0 && ref.node < index, 'Changed ordered typed dependency port');
            return id(ref.node);
          }),
        };
      }),
    };
    const availableResources = mappedIds(frame.transport.resources, witness.wire.availableResources, take),
      originalUsed = mappedIds(frame.transport.resources, witness.usedResources, take);
    take(1, 24 + 8 * originalUsed.length);
    const usedResources = [...originalUsed].sort((a, b) => {
      take();
      return a < b ? -1 : a > b ? 1 : 0;
    });
    const checked = checkQualifiedNativeSectionTypedWitness(
      { domain: frame.domain, witness: typed },
      {
        ...controls.nativeLimits,
        ...observation(),
        witness: { ...controls.nativeLimits?.witness, affordableResources: availableResources },
      },
    );
    original();
    if (checked.status !== 'checked') throw new ResourceBridgeStop(checked.status, checked.reason);
    required(
      nativeProgramRawKey(checked.analysis.total.resources) === nativeProgramRawKey(usedResources) &&
        checked.analysis.total.cost === witness.cost &&
        checked.analysis.total.depth <= witness.height,
      'Typed/native forest changed exact shared resource union or depth',
    );
    required(
      qualifiedNativeSectionDomainView(frame.domain, observation()) === qualified,
      'Qualified source changed during native checking',
    );
    return Object.freeze({ status: 'checked', program: checked.program, analysis: checked.analysis, statistics: stats(statistics) });
  } catch (error) {
    return failed(error, statistics);
  }
}
