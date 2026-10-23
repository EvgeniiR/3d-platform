/** Exact finite fact closure. These data handles carry no native proof authority. */
export const RESOURCE_CLOSURE_METRIC = 'captured-ground-rule-count-v1' as const;
export const RESOURCE_CLOSURE_SHARED_METRIC = 'shared-unit-work-v1' as const;
export const RESOURCE_CLOSURE_RAW_PROFILE = 'raw-unit-full-bundle-v1' as const;
export const RESOURCE_CLOSURE_SHARED_PROFILE = 'shared-unit-full-depth-v1' as const;
export type ResourceClosureMetric = typeof RESOURCE_CLOSURE_METRIC | typeof RESOURCE_CLOSURE_SHARED_METRIC;
export type ResourceClosureProfile = typeof RESOURCE_CLOSURE_RAW_PROFILE | typeof RESOURCE_CLOSURE_SHARED_PROFILE;
export const RESOURCE_CLOSURE_FINALIZE_WORK = 250_000;
export const RESOURCE_CLOSURE_LIMITS = Object.freeze({
  instances: 4096,
  resources: 4096,
  atoms: 8192,
  outputs: 32768,
  roles: 16384,
  depth: 32,
  work: 8_000_000,
  bytes: 8 * 1024 * 1024,
});
export type ResourceClosureLimits = { readonly [K in keyof typeof RESOURCE_CLOSURE_LIMITS]: number };
interface ResourceClosureContext {
  readonly source: string;
  readonly proof: string;
  readonly declarations: string;
  readonly generationCoverage: 'complete' | 'prefix' | 'unknown';
}
export interface ResourceClosureInstance {
  readonly id: string;
  readonly rule: string;
  readonly revision: number;
  readonly binding: string;
  readonly metadata: string;
  readonly hypotheses: readonly string[];
  readonly outputs: readonly string[];
  readonly core: readonly string[];
  readonly ports: readonly (readonly string[])[];
  readonly introduces: readonly string[];
}
interface ResourceClosureInputFields {
  readonly label: string;
  readonly context: ResourceClosureContext;
  readonly atoms: readonly string[];
  readonly instances: readonly ResourceClosureInstance[];
  readonly roots: readonly string[];
  readonly weights: Readonly<Record<string, number>>;
  readonly depth: number;
  readonly occurrenceLimit: number;
}
export interface ResourceClosureRawInput extends ResourceClosureInputFields {
  readonly profile?: typeof RESOURCE_CLOSURE_RAW_PROFILE;
  readonly metric: typeof RESOURCE_CLOSURE_METRIC;
  readonly goalContract: 'unqualified-raw-roots';
}
export interface ResourceClosureSharedInput extends ResourceClosureInputFields {
  /** Rule strings describe pure transitions; raw-rule pricing and native validity need an external monitor. */
  readonly profile: typeof RESOURCE_CLOSURE_SHARED_PROFILE;
  readonly metric: typeof RESOURCE_CLOSURE_SHARED_METRIC;
  readonly goalContract: 'finite-typed-roots';
}
export type ResourceClosureProblemInput = ResourceClosureRawInput | ResourceClosureSharedInput;
export interface ResourceClosureStats {
  readonly work: number;
  readonly bytes: number;
  readonly rounds: number;
  readonly instances: number;
  readonly roles: number;
  readonly outputs: number;
  readonly reached: number;
  readonly finalizeWork: number;
}
declare const problemBrand: unique symbol;
export interface ResourceClosureProblem {
  readonly [problemBrand]: true;
  /** Exact bounded semantic serialization; a label or a short hash is not cache authority. */
  readonly identity: string;
  readonly label: string;
  readonly metric: ResourceClosureMetric;
  readonly profile: ResourceClosureProfile;
  readonly depth: number;
  readonly context: ResourceClosureContext;
  readonly roots: readonly string[];
}
export type ResourceClosureProblemView = ResourceClosureProblemInput & {
  readonly identity: string;
  readonly profile: ResourceClosureProfile;
  readonly resources: readonly string[];
};
type IndexedInstance = {
  readonly descriptor: ResourceClosureInstance;
  readonly hypotheses: readonly number[];
  readonly uniqueHypotheses: readonly number[];
  readonly outputs: readonly number[];
  readonly resources: readonly number[];
};
type OwnedProblem = {
  readonly view: ResourceClosureProblemView;
  readonly atomIndex: ReadonlyMap<string, number>;
  readonly resourceIndex: ReadonlyMap<string, number>;
  readonly instanceIndex: ReadonlyMap<string, number>;
  readonly instances: readonly IndexedInstance[];
  readonly readers: readonly (readonly number[])[];
  readonly roots: readonly number[];
  readonly outputCount: number;
  readonly roleCount: number;
};
const problems = new WeakMap<ResourceClosureProblem, OwnedProblem>();
const natural = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
class ClosureStop extends Error {
  constructor(
    readonly status: 'unsupported' | 'inconclusive',
    message: string,
  ) {
    super(message);
  }
}
type MutableStats = { -readonly [K in keyof ResourceClosureStats]: ResourceClosureStats[K] };
class Meter {
  readonly limits: ResourceClosureLimits;
  readonly stats: MutableStats = { work: 0, bytes: 0, rounds: 0, instances: 0, roles: 0, outputs: 0, reached: 0, finalizeWork: 0 };
  constructor(
    overrides: Partial<ResourceClosureLimits> = {},
    readonly checkpoint?: () => boolean | void,
  ) {
    const result = { ...RESOURCE_CLOSURE_LIMITS, ...overrides };
    for (const key of Object.keys(result) as (keyof ResourceClosureLimits)[])
      if (!Object.hasOwn(RESOURCE_CLOSURE_LIMITS, key) || !natural(result[key]) || result[key] > RESOURCE_CLOSURE_LIMITS[key])
        throw new ClosureStop('unsupported', 'Invalid resource-closure limit');
    this.limits = Object.freeze(result);
  }
  tick(amount = 1): void {
    if (!natural(amount) || amount > this.limits.work - this.stats.work) throw new ClosureStop('inconclusive', 'closure:work');
    this.stats.work += amount;
    if (this.checkpoint?.() === false) throw new ClosureStop('inconclusive', 'closure:cancelled');
  }
  reserve(bytes: number): void {
    if (!natural(bytes) || bytes > this.limits.bytes - this.stats.bytes) throw new ClosureStop('inconclusive', 'closure:bytes');
    this.stats.bytes += bytes;
  }
  snapshot(): ResourceClosureStats {
    return Object.freeze({ ...this.stats });
  }
}
function requireData(condition: unknown, reason: string): asserts condition {
  if (!condition) throw new ClosureStop('unsupported', reason);
}
function record(value: unknown, fields: readonly string[]): Record<string, unknown> {
  requireData(value && typeof value === 'object' && !Array.isArray(value), 'Expected a plain resource record');
  requireData(
    Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null,
    'Foreign resource record prototype',
  );
  const keys = Reflect.ownKeys(value);
  requireData(
    keys.length === fields.length && keys.every((key) => typeof key === 'string' && fields.includes(key)),
    'Unknown or missing resource field',
  );
  const result: Record<string, unknown> = {};
  for (const key of fields) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    requireData(descriptor && 'value' in descriptor, 'Resource accessors are unsupported');
    result[key] = descriptor.value;
  }
  return result;
}
function sequence(value: unknown, maximum: number, meter: Meter, reason: string): readonly unknown[] {
  requireData(Array.isArray(value) && Object.getPrototypeOf(value) === Array.prototype, 'Expected a plain resource array');
  const length = value.length;
  if (length > maximum) throw new ClosureStop('inconclusive', reason);
  meter.reserve(24 + 8 * length);
  const keys = Reflect.ownKeys(value);
  requireData(keys.length === length + 1, 'Sparse or extended resource array');
  const result: unknown[] = [];
  for (let index = 0; index < length; index++) {
    meter.tick();
    const field = Object.getOwnPropertyDescriptor(value, String(index));
    requireData(field && 'value' in field, 'Sparse array or resource accessor');
    result.push(field.value);
  }
  return Object.freeze(result);
}
function text(value: unknown, meter: Meter): string {
  requireData(typeof value === 'string' && value.length > 0, 'Expected a nonempty exact resource string');
  meter.reserve(16 + 2 * value.length);
  meter.tick();
  return value;
}
function strings(value: unknown, maximum: number, meter: Meter, reason: string): readonly string[] {
  const items = sequence(value, maximum, meter, reason);
  meter.reserve(24 + 8 * items.length);
  return Object.freeze(items.map((item) => text(item, meter)));
}
function unique(values: readonly string[], reason: string): void {
  requireData(new Set(values).size === values.length, reason);
}
function serializedLength(value: unknown, meter: Meter): number {
  if (typeof value === 'string') {
    let size = 2;
    for (let index = 0; index < value.length; index++) {
      if (index % 1024 === 0) meter.tick();
      const code = value.charCodeAt(index);
      if (code === 34 || code === 92 || [8, 9, 10, 12, 13].includes(code)) size += 2;
      else if (code < 32) size += 6;
      else if (code >= 0xd800 && code <= 0xdbff) {
        const next = value.charCodeAt(index + 1);
        if (next >= 0xdc00 && next <= 0xdfff) {
          size += 2;
          index++;
        } else size += 6;
      } else if (code >= 0xdc00 && code <= 0xdfff) size += 6;
      else size++;
    }
    return size;
  }
  if (typeof value === 'number') return String(value).length;
  if (Array.isArray(value)) return 2 + Math.max(0, value.length - 1) + value.reduce((sum, item) => sum + serializedLength(item, meter), 0);
  const entries = Object.entries(value as Record<string, unknown>);
  return (
    2 +
    Math.max(0, entries.length - 1) +
    entries.reduce((sum, [key, item]) => sum + serializedLength(key, meter) + 1 + serializedLength(item, meter), 0)
  );
}
export type ResourceClosureAdmission =
  | { readonly status: 'validated'; readonly problem: ResourceClosureProblem; readonly stats: ResourceClosureStats }
  | { readonly status: 'unsupported' | 'inconclusive'; readonly reason: string; readonly stats: ResourceClosureStats };

/** Validate the declared unit profile and own every retained container before indexing it. */
export function validateResourceClosureProblem(
  input: ResourceClosureProblemInput,
  options: { readonly limits?: Partial<ResourceClosureLimits>; readonly checkpoint?: () => boolean | void } = {},
): ResourceClosureAdmission {
  let meter: Meter | undefined;
  try {
    meter = new Meter(options.limits, options.checkpoint);
    const hasProfile = Object.hasOwn(input, 'profile');
    const data = record(input, [
      ...(hasProfile ? ['profile'] : []),
      'label',
      'metric',
      'goalContract',
      'context',
      'atoms',
      'instances',
      'roots',
      'weights',
      'depth',
      'occurrenceLimit',
    ]);
    const profile = hasProfile ? data.profile : RESOURCE_CLOSURE_RAW_PROFILE;
    const raw = profile === RESOURCE_CLOSURE_RAW_PROFILE;
    requireData(
      (raw && data.metric === RESOURCE_CLOSURE_METRIC && data.goalContract === 'unqualified-raw-roots') ||
        (profile === RESOURCE_CLOSURE_SHARED_PROFILE &&
          data.metric === RESOURCE_CLOSURE_SHARED_METRIC &&
          data.goalContract === 'finite-typed-roots'),
      'Unsupported resource profile, metric or goal contract',
    );
    requireData(natural(data.depth) && natural(data.occurrenceLimit), 'Invalid depth or occurrence bound');
    if (data.depth > meter.limits.depth) throw new ClosureStop('inconclusive', 'closure:depth');
    const contextData = record(data.context, ['source', 'proof', 'declarations', 'generationCoverage']);
    requireData(['complete', 'prefix', 'unknown'].includes(contextData.generationCoverage as string), 'Unknown generation coverage');
    const context: ResourceClosureContext = Object.freeze({
      source: text(contextData.source, meter),
      proof: text(contextData.proof, meter),
      declarations: text(contextData.declarations, meter),
      generationCoverage: contextData.generationCoverage as ResourceClosureContext['generationCoverage'],
    });
    const atoms = [...strings(data.atoms, meter.limits.atoms, meter, 'closure:atoms')].sort(compare);
    unique(atoms, 'Duplicate exact raw atom');
    meter.reserve(96 * atoms.length);
    const atomIndex = new Map(atoms.map((atom, index) => [atom, index]));
    const weightsData = data.weights;
    requireData(weightsData && typeof weightsData === 'object' && !Array.isArray(weightsData), 'Expected resource weights');
    requireData(
      Object.getPrototypeOf(weightsData) === Object.prototype || Object.getPrototypeOf(weightsData) === null,
      'Foreign resource weights',
    );
    const resources = Reflect.ownKeys(weightsData);
    requireData(
      resources.every((key) => typeof key === 'string'),
      'Symbol resource identity',
    );
    if (resources.length > meter.limits.resources) throw new ClosureStop('inconclusive', 'closure:resources');
    meter.reserve(120 * resources.length);
    const names = (resources as string[]).sort(compare),
      weights: Record<string, number> = Object.create(null);
    for (const id of names) {
      text(id, meter);
      const field = Object.getOwnPropertyDescriptor(weightsData, id)!;
      requireData('value' in field && field.value === 1, 'Only distinct unit resource prices are supported');
      weights[id] = 1;
    }
    const resourceIndex = new Map(names.map((name, index) => [name, index]));
    const instances: ResourceClosureInstance[] = [],
      paidOwners = new Set<string>();
    let outputCount = 0,
      roleCount = 0;
    for (const item of sequence(data.instances, meter.limits.instances, meter, 'closure:instances')) {
      meter.tick();
      meter.reserve(144);
      const entry = record(item, ['id', 'rule', 'revision', 'binding', 'metadata', 'hypotheses', 'outputs', 'core', 'ports', 'introduces']);
      const hypotheses = strings(entry.hypotheses, meter.limits.roles - roleCount, meter, 'closure:roles');
      const outputs = strings(entry.outputs, meter.limits.outputs - outputCount, meter, 'closure:outputs');
      roleCount += hypotheses.length;
      outputCount += outputs.length;
      requireData(outputs.length > 0, 'An instance must retain its full nonempty output bundle');
      requireData(raw || outputs.length === 1, 'Shared-unit transitions require one complete logical output');
      for (const atom of [...hypotheses, ...outputs]) requireData(atomIndex.has(atom), 'Undeclared exact raw atom');
      requireData(
        Array.isArray(entry.core) && (!raw || entry.core.length <= 1),
        'Only one distinct unit core per raw instance is supported',
      );
      const core = strings(entry.core, raw ? 1 : meter.limits.resources, meter, 'closure:core-profile');
      unique(core, 'Duplicate core resource');
      const rule = text(entry.rule, meter);
      requireData(
        !raw || (core.length === Number(rule !== 'source.admit') && (rule !== 'source.admit' || hypotheses.length === 0)),
        'The metric requires free empty source admits and one unit core per other instance',
      );
      for (const atom of core) {
        requireData(resourceIndex.has(atom) && (!raw || !paidOwners.has(atom)), 'Unknown or shared raw unit core resource');
        paidOwners.add(atom);
      }
      requireData(Array.isArray(entry.ports) && entry.ports.length === outputs.length, 'Missing raw output footprints');
      const ports = sequence(entry.ports, outputs.length, meter, 'closure:ports');
      requireData(ports.length === outputs.length, 'Missing raw output footprints');
      const footprints = ports.map((port) => {
        requireData(Array.isArray(port) && port.length === 0, 'Nonempty port footprints are unsupported by this profile');
        const values = sequence(port, 0, meter!, 'closure:port-profile');
        requireData(values.length === 0, 'Nonempty port footprints are unsupported by this profile');
        return values as readonly string[];
      });
      requireData(Array.isArray(entry.introduces) && entry.introduces.length === 0, 'Introduced objects are outside this profile');
      const introduces = sequence(entry.introduces, 0, meter, 'closure:introductions');
      requireData(introduces.length === 0, 'Introduced objects are outside this profile');
      requireData(natural(entry.revision) && entry.revision > 0, 'Invalid rule revision');
      instances.push(
        Object.freeze({
          id: text(entry.id, meter),
          rule,
          revision: entry.revision,
          binding: text(entry.binding, meter),
          metadata: text(entry.metadata, meter),
          hypotheses,
          outputs,
          core,
          ports: Object.freeze(footprints),
          introduces: Object.freeze([]),
        }),
      );
    }
    instances.sort((a, b) => compare(a.id, b.id));
    unique(
      instances.map((item) => item.id),
      'Duplicate ground instance ID',
    );
    requireData(!raw || paidOwners.size === names.length, 'Unowned resource in raw unit profile');
    requireData(data.occurrenceLimit >= instances.length, 'A binding occurrence limit needs a separate encoding');
    const roots = strings(data.roots, meter.limits.atoms, meter, 'closure:roots');
    for (const root of roots) requireData(atomIndex.has(root), 'Undeclared exact raw root');
    const label = text(data.label, meter);
    const semantic = {
      profile: profile as ResourceClosureProfile,
      metric: data.metric as ResourceClosureMetric,
      goalContract: data.goalContract as ResourceClosureProblemInput['goalContract'],
      context,
      atoms: Object.freeze(atoms),
      instances: Object.freeze(instances),
      roots,
      weights: Object.freeze(weights),
      depth: data.depth,
      occurrenceLimit: data.occurrenceLimit,
    };
    const keyLength = serializedLength(semantic, meter);
    meter.reserve(24 + 2 * keyLength);
    const identity = JSON.stringify(semantic);
    requireData(identity.length === keyLength, 'Resource identity accounting mismatch');
    meter.reserve(
      128 * instances.length +
        32 * atoms.length +
        24 * (roleCount + outputCount) +
        16 * instances.reduce((sum, instance) => sum + instance.core.length, 0),
    );
    const readers: number[][] = atoms.map(() => []);
    const indexed = instances.map((descriptor, index): IndexedInstance => {
      const hypotheses = descriptor.hypotheses.map((atom) => atomIndex.get(atom)!);
      const uniqueHypotheses = [...new Set(hypotheses)];
      for (const atom of uniqueHypotheses) readers[atom].push(index);
      return Object.freeze({
        descriptor,
        hypotheses: Object.freeze(hypotheses),
        uniqueHypotheses: Object.freeze(uniqueHypotheses),
        outputs: Object.freeze(descriptor.outputs.map((atom) => atomIndex.get(atom)!)),
        resources: Object.freeze(descriptor.core.map((resource) => resourceIndex.get(resource)!)),
      });
    });
    // The matched profile/metric/goal triple is validated above before these data are retained.
    const view = Object.freeze({ ...semantic, label, identity, resources: Object.freeze(names) }) as ResourceClosureProblemView;
    const problem = Object.freeze({
      identity,
      label,
      metric: view.metric,
      profile: view.profile,
      depth: data.depth,
      context,
      roots,
    }) as ResourceClosureProblem;
    problems.set(problem, {
      view,
      atomIndex,
      resourceIndex,
      instanceIndex: new Map(instances.map((item, index) => [item.id, index])),
      instances: Object.freeze(indexed),
      readers: Object.freeze(readers.map((row) => Object.freeze(row))),
      roots: Object.freeze(roots.map((root) => atomIndex.get(root)!)),
      outputCount,
      roleCount,
    });
    return Object.freeze({ status: 'validated', problem, stats: meter.snapshot() });
  } catch (error) {
    return Object.freeze({
      status: error instanceof ClosureStop ? error.status : 'unsupported',
      reason: error instanceof Error ? error.message : String(error),
      stats:
        meter?.snapshot() ??
        Object.freeze({ work: 0, bytes: 0, rounds: 0, instances: 0, roles: 0, outputs: 0, reached: 0, finalizeWork: 0 }),
    });
  }
}
function owned(problem: ResourceClosureProblem): OwnedProblem {
  const value = problems.get(problem);
  requireData(value && value.view.identity === problem.identity, 'Foreign resource problem');
  return value;
}
export function resourceClosureProblemView(problem: ResourceClosureProblem): ResourceClosureProblemView {
  return owned(problem).view;
}
function fitProblem(source: OwnedProblem, meter: Meter): void {
  const counts = {
    instances: source.instances.length,
    resources: source.view.resources.length,
    atoms: source.view.atoms.length,
    outputs: source.outputCount,
    roles: source.roleCount,
    depth: source.view.depth,
  };
  for (const field of Object.keys(counts) as (keyof typeof counts)[])
    if (counts[field] > meter.limits[field]) throw new ClosureStop('inconclusive', `closure:${field}`);
}
interface ResourceClosureReference {
  readonly node: number;
  readonly output: number;
}
interface ResourceClosureWireNode {
  readonly instance: string;
  readonly premises: readonly ResourceClosureReference[];
  readonly activeOutputs: readonly number[];
}
export interface ResourceClosureWire {
  readonly problemIdentity: string;
  readonly availableResources: readonly string[];
  readonly nodes: readonly ResourceClosureWireNode[];
  readonly roots: readonly ResourceClosureReference[];
}
declare const witnessBrand: unique symbol;
export interface ResourceClosureWitness {
  readonly [witnessBrand]: true;
  readonly wire: ResourceClosureWire;
  readonly usedResources: readonly string[];
  readonly cost: number;
  readonly height: number;
  readonly authority: 'plain-p0-only';
}
const witnesses = new WeakMap<ResourceClosureWitness, ResourceClosureProblem>();
export type ResourceClosureWitnessCheck =
  | {
      readonly status: 'feasible';
      readonly problem: ResourceClosureProblem;
      readonly witness: ResourceClosureWitness;
      readonly stats: ResourceClosureStats;
    }
  | {
      readonly status: 'unsupported' | 'inconclusive';
      readonly problem: ResourceClosureProblem;
      readonly reason: string;
      readonly stats: ResourceClosureStats;
    };

/** Check a root-connected normal wire independently of the closure implementation. */
export function checkResourceClosureWitness(
  problem: ResourceClosureProblem,
  input: ResourceClosureWire,
  options: { readonly limits?: Partial<ResourceClosureLimits>; readonly checkpoint?: () => boolean | void } = {},
): ResourceClosureWitnessCheck {
  let meter: Meter | undefined;
  try {
    meter = new Meter(options.limits, options.checkpoint);
    const source = owned(problem),
      view = source.view;
    fitProblem(source, meter);
    const data = record(input, ['problemIdentity', 'availableResources', 'nodes', 'roots']);
    requireData(data.problemIdentity === problem.identity, 'Foreign witness problem identity');
    const availableResources = strings(data.availableResources, view.resources.length, meter, 'closure:resources');
    unique(availableResources, 'Duplicate available resource');
    const available = new Set(availableResources);
    for (const resource of available) requireData(source.resourceIndex.has(resource), 'Foreign available resource');
    const records = sequence(data.nodes, view.instances.length, meter, 'closure:witness-instances');
    meter.reserve(96 * records.length + 32 * view.atoms.length);
    const nodes: ResourceClosureWireNode[] = [],
      descriptors: IndexedInstance[] = [],
      heights: number[] = [],
      active: Set<number>[] = [];
    const selected = new Set<string>(),
      used = new Set<string>(),
      factWitness = new Map<string, string>();
    const demand = (reference: ResourceClosureReference, atom: string, before: number) => {
      requireData(natural(reference.node) && reference.node < before && natural(reference.output), 'Non-topological raw reference');
      const producer = descriptors[reference.node];
      requireData(
        reference.output < producer.outputs.length && active[reference.node].has(reference.output),
        'Missing or inactive owned output slot',
      );
      requireData(producer.descriptor.outputs[reference.output] === atom, 'Substituted exact raw hypothesis/root');
      const key = `${reference.node}:${reference.output}`,
        previous = factWitness.get(atom);
      requireData(previous === undefined || previous === key, 'More than one selected witness for one exact raw fact');
      factWitness.set(atom, key);
    };
    const readReference = (value: unknown): ResourceClosureReference => {
      const fields = record(value, ['node', 'output']);
      requireData(natural(fields.node) && natural(fields.output), 'Invalid raw reference index');
      meter!.tick();
      meter!.reserve(32);
      return Object.freeze({ node: fields.node, output: fields.output });
    };
    for (const item of records) {
      meter.tick();
      meter.stats.instances++;
      const entry = record(item, ['instance', 'premises', 'activeOutputs']);
      requireData(
        typeof entry.instance === 'string' && source.instanceIndex.has(entry.instance) && !selected.has(entry.instance),
        'Unknown or repeated fixed instance',
      );
      const descriptor = source.instances[source.instanceIndex.get(entry.instance)!];
      selected.add(entry.instance);
      const premises = sequence(entry.premises, descriptor.hypotheses.length, meter, 'closure:witness-roles').map(readReference);
      requireData(premises.length === descriptor.hypotheses.length, 'Changed ordered hypothesis roles');
      const outputSlots = sequence(entry.activeOutputs, descriptor.outputs.length, meter, 'closure:witness-outputs');
      const slots = new Set<number>();
      for (const slot of outputSlots) {
        meter.tick();
        meter.stats.outputs++;
        requireData(natural(slot) && slot < descriptor.outputs.length && !slots.has(slot), 'Invalid or repeated active raw slot');
        slots.add(slot);
      }
      requireData(slots.size > 0, 'An unused instance is not a root-connected normal witness');
      for (let role = 0; role < premises.length; role++) {
        meter.tick();
        meter.stats.roles++;
        demand(premises[role], descriptor.descriptor.hypotheses[role], nodes.length);
      }
      const height = 1 + Math.max(0, ...premises.map((reference) => heights[reference.node]));
      requireData(height <= view.depth, 'Witness exceeds original depth');
      for (const resource of descriptor.descriptor.core) {
        requireData(available.has(resource), 'Unpaid selected instance');
        used.add(resource);
      }
      nodes.push(
        Object.freeze({
          instance: entry.instance,
          premises: Object.freeze(premises),
          activeOutputs: Object.freeze([...slots].sort((a, b) => a - b)),
        }),
      );
      descriptors.push(descriptor);
      active.push(slots);
      heights.push(height);
    }
    const roots = sequence(data.roots, view.roots.length, meter, 'closure:witness-roots').map(readReference);
    requireData(roots.length === view.roots.length, 'Changed required root roles');
    for (let index = 0; index < roots.length; index++) demand(roots[index], view.roots[index], nodes.length);
    const reachable = new Set<number>(),
      demandedSlots = nodes.map(() => new Set<number>()),
      todo = [...roots];
    while (todo.length) {
      meter.tick();
      const reference = todo.pop()!;
      demandedSlots[reference.node].add(reference.output);
      if (reachable.has(reference.node)) continue;
      reachable.add(reference.node);
      todo.push(...nodes[reference.node].premises);
    }
    requireData(reachable.size === nodes.length, 'Disconnected witness padding');
    requireData(
      active.every((slots, node) => slots.size === demandedSlots[node].size),
      'Undemanded active output',
    );
    meter.reserve(96 + 16 * (used.size + available.size));
    const wire = Object.freeze({
      problemIdentity: problem.identity,
      availableResources: Object.freeze([...available].sort(compare)),
      nodes: Object.freeze(nodes),
      roots: Object.freeze(roots),
    });
    const witness = Object.freeze({
      wire,
      usedResources: Object.freeze([...used].sort(compare)),
      cost: used.size,
      height: Math.max(0, ...roots.map((reference) => heights[reference.node])),
      authority: 'plain-p0-only',
    }) as ResourceClosureWitness;
    witnesses.set(witness, problem);
    return Object.freeze({ status: 'feasible', problem, witness, stats: meter.snapshot() });
  } catch (error) {
    return Object.freeze({
      status: error instanceof ClosureStop ? error.status : 'unsupported',
      problem,
      reason: error instanceof Error ? error.message : String(error),
      stats:
        meter?.snapshot() ??
        Object.freeze({ work: 0, bytes: 0, rounds: 0, instances: 0, roles: 0, outputs: 0, reached: 0, finalizeWork: 0 }),
    });
  }
}
export function resourceClosureWitnessView(problem: ResourceClosureProblem, witness: ResourceClosureWitness): ResourceClosureWitness {
  owned(problem);
  requireData(witnesses.get(witness) === problem, 'Foreign checked resource witness');
  return witness;
}
type ResourceClosureOracleResult =
  | { readonly status: 'running'; readonly problem: ResourceClosureProblem; readonly stats: ResourceClosureStats }
  | {
      readonly status: 'feasible';
      readonly problem: ResourceClosureProblem;
      readonly heights: readonly number[];
      readonly witness: ResourceClosureWitness;
      readonly stats: ResourceClosureStats;
    }
  | {
      readonly status: 'infeasible';
      readonly problem: ResourceClosureProblem;
      readonly heights: readonly number[];
      readonly stats: ResourceClosureStats;
    }
  | {
      readonly status: 'unsupported' | 'inconclusive';
      readonly problem: ResourceClosureProblem;
      readonly reason: string;
      readonly stats: ResourceClosureStats;
    };
interface ResourceClosureOracle {
  /** Closure transitions yield at this budget; final proof checking has its own bounded synchronous cap. */
  advance(work?: number): ResourceClosureOracleResult;
}
export type ResourceClosureOracleCreation =
  | {
      readonly status: 'running';
      readonly problem: ResourceClosureProblem;
      readonly oracle: ResourceClosureOracle;
      readonly stats: ResourceClosureStats;
    }
  | {
      readonly status: 'unsupported' | 'inconclusive';
      readonly problem: ResourceClosureProblem;
      readonly reason: string;
      readonly stats: ResourceClosureStats;
    };

/** A continuation never publishes a partially committed layer as completed reachability. */
export function createResourceClosureOracle(
  problem: ResourceClosureProblem,
  resources: readonly string[],
  options: {
    readonly limits?: Partial<ResourceClosureLimits>;
    readonly finalizeWork?: number;
    readonly checkpoint?: () => boolean | void;
  } = {},
): ResourceClosureOracleCreation {
  let meter: Meter | undefined;
  try {
    meter = new Meter(options.limits, options.checkpoint);
    const source = owned(problem),
      view = source.view;
    fitProblem(source, meter);
    const finalizeLimit = options.finalizeWork ?? RESOURCE_CLOSURE_FINALIZE_WORK;
    requireData(natural(finalizeLimit) && finalizeLimit <= RESOURCE_CLOSURE_FINALIZE_WORK, 'Invalid finalization work capacity');
    const names = strings(resources, view.resources.length, meter, 'closure:resources');
    unique(names, 'Duplicate available resource');
    meter.reserve(48 * names.length + 28 * view.atoms.length + 20 * view.instances.length);
    const paid = new Set<number>();
    for (const name of names) {
      requireData(source.resourceIndex.has(name), 'Unknown available resource');
      paid.add(source.resourceIndex.get(name)!);
    }
    const heights = new Int32Array(view.atoms.length),
      achiever = new Int32Array(view.atoms.length).fill(-1),
      ports = new Int32Array(view.atoms.length).fill(-1);
    const pendingOwner = new Int32Array(view.atoms.length).fill(-1),
      pendingPort = new Int32Array(view.atoms.length).fill(-1),
      unmet = new Int32Array(view.instances.length);
    const enabled = new Uint8Array(view.instances.length);
    let ready: number[] = [],
      next: number[] = [],
      pending: number[] = [],
      phase: 'initialize' | 'produce' | 'commit' | 'notify' | 'complete' = 'initialize';
    let index = 0,
      resource = 0,
      output = 0,
      reader = 0,
      layer = 1,
      busy = false;
    let result: ResourceClosureOracleResult | undefined;
    const progress = (): ResourceClosureOracleResult => Object.freeze({ status: 'running', problem, stats: meter!.snapshot() });
    const finish = (): ResourceClosureOracleResult => {
      const finalMeter = new Meter(
        {
          ...meter!.limits,
          work: Math.min(finalizeLimit, meter!.limits.work - meter!.stats.work),
          bytes: meter!.limits.bytes - meter!.stats.bytes,
        },
        options.checkpoint,
      );
      let completedHeights: readonly number[] = [],
        witness: ResourceClosureWitness | undefined;
      try {
        finalMeter.tick();
        finalMeter.reserve(24 + 8 * heights.length);
        completedHeights = Object.freeze(Array.from(heights));
        let rootsReached = true;
        for (const atom of source.roots) {
          finalMeter.tick();
          if (heights[atom] === 0) {
            rootsReached = false;
            break;
          }
        }
        if (rootsReached) {
          const rows: { instance: string; premises: ResourceClosureReference[]; activeOutputs: number[] }[] = [];
          const selected = new Map<number, number>(),
            activeSlots: Set<number>[] = [];
          const build = (atom: number): ResourceClosureReference => {
            finalMeter.tick();
            finalMeter.reserve(32);
            const owner = achiever[atom],
              slot = ports[atom];
            requireData(owner >= 0 && slot >= 0, 'Unfounded closure achiever');
            let node = selected.get(owner);
            if (node === undefined) {
              const entry = source.instances[owner];
              finalMeter.reserve(160 + 32 * entry.hypotheses.length + 8 * entry.outputs.length);
              const premises = entry.hypotheses.map(build);
              node = rows.length;
              selected.set(owner, node);
              rows.push({ instance: entry.descriptor.id, premises, activeOutputs: [] });
              activeSlots.push(new Set());
            }
            if (!activeSlots[node].has(slot)) {
              activeSlots[node].add(slot);
              rows[node].activeOutputs.push(slot);
            }
            return { node, output: slot };
          };
          const roots = source.roots.map(build);
          const checked = checkResourceClosureWitness(
            problem,
            { problemIdentity: problem.identity, availableResources: names, nodes: rows, roots },
            {
              checkpoint: options.checkpoint,
              limits: {
                ...finalMeter.limits,
                work: finalMeter.limits.work - finalMeter.stats.work,
                bytes: finalMeter.limits.bytes - finalMeter.stats.bytes,
              },
            },
          );
          finalMeter.reserve(checked.stats.bytes);
          finalMeter.tick(checked.stats.work);
          if (checked.status !== 'feasible') throw new ClosureStop(checked.status, checked.reason);
          witness = checked.witness;
        }
      } finally {
        // Finalization is synchronous but separately bounded and charged to the same session.
        meter!.reserve(finalMeter.stats.bytes);
        meter!.stats.finalizeWork += finalMeter.stats.work;
        meter!.tick(finalMeter.stats.work);
      }
      return witness
        ? Object.freeze({ status: 'feasible', problem, heights: completedHeights, witness, stats: meter!.snapshot() })
        : Object.freeze({ status: 'infeasible', problem, heights: completedHeights, stats: meter!.snapshot() });
    };
    const oracle: ResourceClosureOracle = Object.freeze({
      advance(work = 2048): ResourceClosureOracleResult {
        if (result) return result;
        if (busy) throw Error('Reentrant resource closure advance');
        if (!natural(work) || work === 0 || work > RESOURCE_CLOSURE_LIMITS.work)
          return Object.freeze({ status: 'unsupported', problem, reason: 'Invalid closure dispatch budget', stats: meter!.snapshot() });
        busy = true;
        try {
          for (let dispatched = 0; dispatched < work && !result; dispatched++) {
            meter!.tick();
            if (phase === 'initialize') {
              if (index === source.instances.length || view.depth === 0) {
                index = 0;
                phase = view.depth === 0 ? 'complete' : 'produce';
                continue;
              }
              const entry = source.instances[index];
              if (resource === 0) {
                meter!.stats.instances++;
                unmet[index] = entry.uniqueHypotheses.length;
                enabled[index] = 1;
              }
              if (resource < entry.resources.length) {
                if (!paid.has(entry.resources[resource++])) enabled[index] = 0;
                continue;
              }
              if (enabled[index] && unmet[index] === 0) ready.push(index);
              index++;
              resource = 0;
              continue;
            }
            if (phase === 'produce') {
              if (index === ready.length) {
                index = 0;
                phase = 'commit';
                continue;
              }
              const owner = ready[index],
                entry = source.instances[owner];
              if (output === entry.outputs.length) {
                output = 0;
                index++;
                continue;
              }
              const atom = entry.outputs[output];
              meter!.stats.outputs++;
              if (!heights[atom]) {
                if (pendingOwner[atom] < 0) {
                  pending.push(atom);
                  pendingOwner[atom] = owner;
                  pendingPort[atom] = output;
                } else if (owner < pendingOwner[atom] || (owner === pendingOwner[atom] && output < pendingPort[atom])) {
                  pendingOwner[atom] = owner;
                  pendingPort[atom] = output;
                }
              }
              output++;
              continue;
            }
            if (phase === 'commit') {
              if (index === pending.length) {
                meter!.stats.rounds = pending.length ? layer : Math.max(0, layer - 1);
                index = 0;
                phase = 'notify';
                continue;
              }
              const atom = pending[index++];
              heights[atom] = layer;
              achiever[atom] = pendingOwner[atom];
              ports[atom] = pendingPort[atom];
              meter!.stats.reached++;
              continue;
            }
            if (phase === 'notify') {
              if (index === pending.length) {
                if (!next.length || layer === view.depth) phase = 'complete';
                else {
                  layer++;
                  ready = next;
                  next = [];
                  pending = [];
                  index = 0;
                  output = 0;
                  reader = 0;
                  phase = 'produce';
                }
                continue;
              }
              const atom = pending[index];
              if (reader === source.readers[atom].length) {
                index++;
                reader = 0;
                continue;
              }
              const target = source.readers[atom][reader++];
              meter!.stats.roles++;
              if (enabled[target] && --unmet[target] === 0) next.push(target);
              continue;
            }
            result = finish();
          }
          return result ?? progress();
        } catch (error) {
          result = Object.freeze({
            status: error instanceof ClosureStop ? error.status : 'unsupported',
            problem,
            reason: error instanceof Error ? error.message : String(error),
            stats: meter!.snapshot(),
          });
          return result;
        } finally {
          busy = false;
        }
      },
    });
    return Object.freeze({ status: 'running', problem, oracle, stats: meter.snapshot() });
  } catch (error) {
    return Object.freeze({
      status: error instanceof ClosureStop ? error.status : 'unsupported',
      problem,
      reason: error instanceof Error ? error.message : String(error),
      stats:
        meter?.snapshot() ??
        Object.freeze({ work: 0, bytes: 0, rounds: 0, instances: 0, roles: 0, outputs: 0, reached: 0, finalizeWork: 0 }),
    });
  }
}
