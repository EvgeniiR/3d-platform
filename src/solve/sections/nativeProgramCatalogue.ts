/** Plain raw-catalogue compilation and native payload construction. These functions issue no authority. */
import { applicationId, factKey, immutable, isImmutableData } from '../claim/identity';
import { bindingPoints } from '../claim/replay';
import { claimPoints, holds } from '../claim/truth';
import { checkNativeBoxProgramDeclarations, checkNativeBoxProgramSourceDeclarations } from '../sections/nativeBoxProgramFrame';
import type { Application, ApplicationStore, Candidate, Claim, EvidenceRef, RuleBinding, RuleId } from '../claim/types';
import { checkedSourceFact } from '../rules/figureSources';
import { SECTION_RULES } from '../sections/registry';
import type { ProofContext, ProofSnapshot, RuleRegistry } from '../claim/types';
import type { InferenceTemplate } from '../claim/inferenceWorkspace';
import { readNativeProgramQuantity, type NativeProgramQuantity, type NativeProgramQuantityIdentity } from './nativeProgramQuantity';

export const NATIVE_PROGRAM_QUANTITY_SCHEMA = 'native-program-quantity-v1' as const;
export const NATIVE_PROGRAM_RULE_COUNT = 'captured-ground-rule-count-v1' as const;
export const NATIVE_PROGRAM_DECLARATION_COUNT = 'captured-ground-rule-and-native-face-declaration-count-v1' as const;
const NATIVE_PROGRAM_RULE_IDS: readonly RuleId[] = Object.freeze([
  'definition.box',
  'incidence.definition',
  'incidence.line-in-plane',
  'perpendicular.plane-direction',
  'position.native-outside',
  'section.direction-contained',
  'section.native-face',
  'section.parallel-membership',
  'section.parallelogram',
  'section.plane-definition',
  'section.polygon-partition',
  'section.shape',
  'source.admit',
  'incidence.noncollinear-plane',
  'section.boundary',
  'metric.pythagoras',
  'metric.pythagoras-leg',
  'section.area-rectangle',
  'area.right-triangle',
  'area.heron',
  'section.area-goal',
  'section.area-fan',
  'section.area-partition',
]);
export const NATIVE_BOX_PROGRAM_RULE_IDS: readonly RuleId[] = Object.freeze([
  ...NATIVE_PROGRAM_RULE_IDS,
  'metric.congruent-right-triangles',
  'metric.equal-segment',
]);
// Capture implementation identities, not same-ID replacements or function-source hashes.
const STOCK = new Map(
  NATIVE_BOX_PROGRAM_RULE_IDS.map((id) => {
    const rule = SECTION_RULES.find((rule) => rule.id === id);
    if (!rule) throw Error(`Missing P0 stock rule: ${id}`);
    return [id, { rule, check: rule.check }] as const;
  }),
);
const STOCK_TRUTH = holds;
export const NATIVE_PROGRAM_CATALOGUE_LIMITS = Object.freeze({
  facts: 4096,
  templates: 8192,
  rawAtoms: 16384,
  cases: 32768,
  work: 2_000_000,
  bytes: 32 * 1024 * 1024,
});
const LIMITS = NATIVE_PROGRAM_CATALOGUE_LIMITS;
export type NativeProgramLimits = { readonly [K in keyof typeof LIMITS]: number };
export interface NativeProgramStats {
  readonly facts: number;
  readonly templates: number;
  readonly rawAtoms: number;
  readonly rawRootAliases: number;
  readonly plannedCases: number;
  readonly checkerCalls: number;
  readonly canonicalChecked: number;
  readonly accepted: number;
  readonly rejected: number;
  readonly work: number;
  readonly bytes: number;
}
export interface NativeProgramInstance {
  readonly id: string;
  readonly revision: 1;
  readonly binding: string;
  readonly hypotheses: readonly string[];
  readonly outputs: readonly string[];
  readonly core: readonly string[];
  readonly ports: readonly (readonly string[])[];
  readonly metadata: { readonly rule: RuleId; readonly sourceEdges: readonly number[]; readonly declarations: readonly string[] };
}
export interface NativeProgramCatalogue {
  readonly name: 'captured-native-box-p0-v1';
  readonly instances: readonly NativeProgramInstance[];
  readonly roots: readonly string[];
  readonly weights: Readonly<Record<string, number>>;
  readonly depth_limit: number;
  readonly occurrence_limit: number;
  readonly metadata: {
    readonly status: 'compare-only-transport-no-authority';
    readonly language: 'canonical-input-restricted' | 'captured-observed-raw-closure';
    readonly objective: typeof NATIVE_PROGRAM_RULE_COUNT;
    readonly sourceSnapshot: string;
    readonly context: string;
    readonly quantity?: { readonly schema: typeof NATIVE_PROGRAM_QUANTITY_SCHEMA; readonly identity: NativeProgramQuantityIdentity };
    readonly givenConvention: 'authenticated-box-template-edge-dimensions';
    readonly planeDeclarationPrice: 'checked-native-face-notation-zero';
    readonly declarations: readonly { readonly id: string; readonly parents: readonly string[]; readonly face: readonly string[] }[];
    readonly methodQualification: 'original-context-and-external-replay-policy-only';
    readonly rootSemantics: 'one-checked-literal-raw-root';
    readonly optimization: 'not-performed';
  };
}
export interface NativeProgramWitness {
  readonly status: 'untrusted-native-candidate-requires-replay-and-publication';
  readonly candidate: Candidate;
  readonly store: ApplicationStore;
  readonly height: number;
  readonly ruleCount: number;
  readonly declarationSensitivity: {
    readonly objective: typeof NATIVE_PROGRAM_DECLARATION_COUNT;
    readonly used: readonly string[];
    readonly cost: number;
  };
}
interface NativeProgramCaseObservation {
  readonly edge: number;
  readonly aliases: readonly number[];
  readonly canonical: boolean;
  readonly result: 'accepted' | 'rejected' | 'different-bundle';
  readonly returnedBundle?: string;
}
export interface NativeProgramResult {
  readonly status: 'conformant' | 'inclusion-unproved' | 'inconclusive' | 'unsupported';
  readonly reason?: string;
  readonly stats: NativeProgramStats;
  readonly observations: readonly NativeProgramCaseObservation[];
  readonly canonical?: NativeProgramCatalogue;
  readonly expanded?: NativeProgramCatalogue;
  readonly witness?: NativeProgramWitness;
}
export class NativeProgramInterruption extends Error {
  constructor(
    readonly status: NativeProgramResult['status'],
    reason: string,
  ) {
    super(reason);
  }
}
export function requireNativeProgram(condition: unknown, reason: string): asserts condition {
  if (!condition) throw new NativeProgramInterruption('unsupported', reason);
}

// Finite native-data envelopes bound decimal allocation; these are resource limits, not arithmetic identities.
const NATIVE_INTEGER_ENVELOPES = [64, 256, 1024, 4096, 16384, 65536].map((bits) => {
  const upper = 1n << BigInt(bits);
  return { bits, upper, lower: -upper };
});

/** Literal data identity: unlike factKey/stableKey, optional presence and signed zero survive. */
export function nativeProgramRawKey(
  value: unknown,
  spend: () => void = () => {},
  transport?: {
    readonly reserve: (bytes: number) => void;
    readonly maxArray: number;
    readonly maxFields: number;
    readonly maxString: number;
    /** Only bounded native source/claim data opts in; JSON wire transport keeps its encoded-integer contract. */
    readonly allowNativeBigInt?: true;
  },
): string {
  const active = new Set<object>();
  const encode = (value: unknown, depth: number): unknown => {
    spend();
    transport?.reserve(96);
    requireNativeProgram(depth <= 128, 'Raw data depth');
    if (value === null) return ['null'];
    if (value === undefined) return ['undefined'];
    if (typeof value === 'string') {
      requireNativeProgram(!transport || value.length <= transport.maxString, 'Raw transport string limit');
      transport?.reserve(12 * value.length);
      return ['string', value];
    }
    if (typeof value === 'boolean') return ['boolean', value];
    if (typeof value === 'bigint') {
      if (transport) {
        requireNativeProgram(transport.allowNativeBigInt === true, 'Raw transport requires encoded integers');
        const envelope = NATIVE_INTEGER_ENVELOPES.find(({ lower, upper }) => {
          spend();
          return value > lower && value < upper;
        });
        if (!envelope) throw new NativeProgramInterruption('inconclusive', 'Native integer resource envelope');
        // 2^3 < 10: ceil(bits/3)+2 bounds decimal digits and sign before String(value) allocates.
        transport.reserve(12 * (Math.ceil(envelope.bits / 3) + 2));
      }
      return ['bigint', String(value)];
    }
    if (typeof value === 'number') {
      requireNativeProgram(Number.isFinite(value), 'Nonfinite raw number');
      return ['number', Object.is(value, -0) ? '-0' : String(value)];
    }
    requireNativeProgram(typeof value === 'object' && !active.has(value), 'Raw data requires acyclic records');
    active.add(value);
    const array = Array.isArray(value),
      proto = Object.getPrototypeOf(value);
    requireNativeProgram(proto === (array ? Array.prototype : Object.prototype), 'Raw data prototype');
    if (transport && array) requireNativeProgram(value.length <= transport.maxArray, 'Raw transport array limit');
    const keys = Object.keys(value);
    if (transport) {
      requireNativeProgram(keys.length <= (array ? transport.maxArray : transport.maxFields), 'Raw transport field limit');
      transport.reserve(32 * keys.length);
      for (const field of keys) {
        requireNativeProgram(field.length <= transport.maxString, 'Raw transport key limit');
        transport.reserve(12 * field.length);
      }
    }
    requireNativeProgram(Reflect.ownKeys(value).length === keys.length + Number(array), 'Hidden raw data field');
    if (array) requireNativeProgram(keys.length === value.length && keys.every((key, index) => key === String(index)), 'Sparse raw array');
    const entries = (array ? keys : keys.sort()).map((key) => {
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      requireNativeProgram(descriptor && 'value' in descriptor, 'Raw accessor');
      const encoded = encode(descriptor.value, depth + 1);
      return array ? encoded : [key, encoded];
    });
    active.delete(value);
    return [array ? 'array' : 'record', entries];
  };
  return JSON.stringify(encode(value, 0));
}

export interface NativeProgramSourceRecords {
  readonly snapshot: ProofSnapshot;
  readonly context: ProofContext;
  readonly registry: RuleRegistry;
  readonly facts: readonly Claim[];
  readonly sourceEdges: readonly InferenceTemplate[];
  readonly rootFacts: readonly number[];
  readonly depth: number;
  /** Present on fresh production sources; omitted archived records retain their original plain binding. */
  readonly quantity?: NativeProgramQuantity;
}
function declarations(source: NativeProgramSourceRecords, currentFaceNames: boolean) {
  if (source.quantity) {
    const checked = readNativeProgramQuantity(source.quantity.quantity);
    requireNativeProgram(
      currentFaceNames &&
        checked.status === 'ready' &&
        checked.identity === source.quantity.identity &&
        checked.normalization === source.quantity.normalization &&
        source.quantity.lengthSquaredPower === 2 &&
        source.quantity.areaSquaredPower === 4 &&
        source.quantity.publicAreaPower === 2,
      'Changed native program quantity descriptor',
    );
  }
  return (currentFaceNames ? checkNativeBoxProgramSourceDeclarations : checkNativeBoxProgramDeclarations)({
    snapshot: source.snapshot,
    context: source.context,
    plane: source.snapshot.section!.plane,
    quantityKind: source.quantity?.quantity.kind ?? 'plain',
    ...(currentFaceNames ? { quantity: source.quantity?.quantity } : {}),
  });
}

export type NativeProgramCase = {
  readonly edge: number;
  readonly origins: number[];
  readonly inputs: readonly Claim[];
  readonly instance: NativeProgramInstance;
  readonly binding: RuleBinding;
  readonly outputs: readonly Claim[];
};

/** Authenticated observations expose copied origins as readonly data, never the compiler's mutable accumulator. */
export type NativeProgramDescriptor = Omit<NativeProgramCase, 'origins'> & { readonly origins: readonly number[] };
export type NativeProgramMaterializationMode = 'raw-unique-v1' | 'qualified-occurrences-v1';

export interface NativeProgramWire {
  readonly nodes: readonly {
    readonly instance: string;
    readonly premises: readonly { readonly node: number; readonly output: number }[];
    readonly activeOutputs?: readonly number[];
  }[];
  readonly root: { readonly node: number; readonly output: number };
}
export type NativeProgramCaptureResult =
  | {
      readonly status: 'canonical-captured';
      readonly canonical: NativeProgramCatalogue;
      readonly capturedCanonical: number;
      readonly stats: NativeProgramStats;
    }
  | { readonly status: 'inconclusive' | 'unsupported'; readonly reason: string; readonly stats: NativeProgramStats };
export type NativeProgramMaterializationFrame = {
  readonly source: NativeProgramSourceRecords;
  readonly cases: readonly NativeProgramCase[];
};
export const NATIVE_PROGRAM_MATERIALIZE_LIMITS = Object.freeze({
  nodes: 709,
  references: 2_000,
  outputs: 4_096,
  work: 2_000_000,
  bytes: 16 * 1024 * 1024,
});
export type NativeProgramMaterializationLimits = { readonly [K in keyof typeof NATIVE_PROGRAM_MATERIALIZE_LIMITS]: number };
export type NativeProgramMaterialization =
  | { readonly status: 'materialized'; readonly witness: NativeProgramWitness; readonly stats: Readonly<{ work: number; bytes: number }> }
  | { readonly status: 'inconclusive' | 'unsupported'; readonly reason: string; readonly stats: Readonly<{ work: number; bytes: number }> };

export type NativeProgramApplicationPayload = Omit<Application, 'id'>;

/** One bounded literal interner over owned immutable data; source, graph, introduction and proof admission remain separate. */
export function createNativeProgramPayloadInterner(take: (kind: 'work' | 'bytes', amount?: number) => void) {
  const records = new Map<string, { readonly application: Application; readonly key: string }>();
  let cached: readonly Application[] | undefined;
  return Object.freeze({
    intern(payload: NativeProgramApplicationPayload): { readonly application: Application; readonly reused: boolean } {
      requireNativeProgram(isImmutableData(payload), 'Owned immutable native payload required');
      const encoded = nativeProgramRawKey(payload, () => take('work'), {
        reserve: (bytes) => take('bytes', bytes),
        maxArray: 16384,
        maxFields: 65536,
        maxString: 2 * 1024 * 1024,
        allowNativeBigInt: true,
      });
      const fields = ['snapshot', 'rule', 'revision', 'binding', 'premises', 'outputs', 'introduces'];
      requireNativeProgram(
        payload &&
          typeof payload === 'object' &&
          !Array.isArray(payload) &&
          Object.keys(payload).length === fields.length &&
          fields.every((field) => Object.hasOwn(payload, field)),
        'Native application payload schema',
      );
      take('bytes', 160 + 2 * encoded.length);
      const id = applicationId(payload),
        previous = records.get(id);
      requireNativeProgram(!previous || previous.key === encoded, 'Native application identity collision');
      if (previous) return Object.freeze({ application: previous.application, reused: true });
      const application = immutable({ ...payload, id });
      records.set(id, { application, key: encoded });
      cached = undefined;
      return Object.freeze({ application, reused: false });
    },
    applications(): readonly Application[] {
      if (!cached) {
        take('work', records.size);
        take('bytes', 16 * records.size);
        cached = Object.freeze([...records.values()].map((record) => record.application));
      }
      return cached;
    },
  });
}

/** One plain native payload builder for availability and explicit postorder wires. */
export function materializeNativeProgramWire(
  frame: NativeProgramMaterializationFrame,
  catalogue: NativeProgramCatalogue,
  wire: NativeProgramWire,
  limits: NativeProgramMaterializationLimits,
  take: (kind: 'work' | 'bytes', amount?: number) => void,
  mode: NativeProgramMaterializationMode = 'raw-unique-v1',
): NativeProgramWitness {
  requireNativeProgram(mode === 'raw-unique-v1' || mode === 'qualified-occurrences-v1', 'Unknown native materialization mode');
  const key = (value: unknown) => nativeProgramRawKey(value, () => take('work'));
  // Validate data descriptors and reserve retained/serialized transport before reading its schema.
  // VM key arrays and Proxy behavior remain covered by the enclosing process memory guard.
  const encoded = nativeProgramRawKey(wire, () => take('work'), {
    reserve: (bytes) => take('bytes', bytes),
    maxArray: 4096,
    maxFields: 3,
    maxString: 256,
  });
  const fields = (value: object, required: readonly string[], optional: readonly string[] = []) => {
    const keys = Object.keys(value);
    requireNativeProgram(
      required.every((field) => Object.hasOwn(value, field)) && keys.every((field) => required.includes(field) || optional.includes(field)),
      'Unknown P0 wire field',
    );
  };
  requireNativeProgram(wire && typeof wire === 'object' && !Array.isArray(wire), 'Missing P0 wire');
  fields(wire, ['nodes', 'root']);
  requireNativeProgram(Array.isArray(wire.nodes) && wire.nodes.length > 0, 'Missing P0 wire');
  if (wire.nodes.length > limits.nodes) throw new NativeProgramInterruption('inconclusive', 'materialize:nodes');
  let referenceCount = 0,
    activeCount = 0;
  const rawReference = (ref: { readonly node: number; readonly output: number }) => {
    requireNativeProgram(ref && typeof ref === 'object' && !Array.isArray(ref), 'Invalid P0 reference record');
    fields(ref, ['node', 'output']);
    requireNativeProgram(Number.isSafeInteger(ref.node) && Number.isSafeInteger(ref.output), 'Invalid P0 reference integers');
  };
  rawReference(wire.root);
  for (const row of wire.nodes) {
    requireNativeProgram(row && typeof row === 'object' && !Array.isArray(row), 'Invalid P0 wire row');
    fields(row, ['instance', 'premises'], ['activeOutputs']);
    requireNativeProgram(typeof row.instance === 'string' && Array.isArray(row.premises), 'Invalid P0 wire row');
    referenceCount += row.premises.length;
    if (referenceCount > limits.references) throw new NativeProgramInterruption('inconclusive', 'materialize:references');
    row.premises.forEach(rawReference);
    if (row.activeOutputs !== undefined) {
      requireNativeProgram(
        Array.isArray(row.activeOutputs) && row.activeOutputs.every((slot: number) => Number.isSafeInteger(slot) && slot >= 0),
        'Invalid active output list',
      );
      activeCount += row.activeOutputs.length;
      if (activeCount > limits.outputs) throw new NativeProgramInterruption('inconclusive', 'materialize:active-outputs');
    }
  }
  take('bytes', 2 * encoded.length);
  const captured = immutable(wire);
  take('bytes', 96 * frame.cases.length + 96 * captured.nodes.length);
  const entries = new Map(frame.cases.map((entry) => [entry.instance.id, entry])),
    usedInstances = new Set<string>(),
    payloads = createNativeProgramPayloadInterner(take),
    applications: Application[] = [],
    heights: number[] = [],
    requiredSlots = captured.nodes.map(() => new Set<number>()),
    declared = new Set<string>(),
    footprint = new Set<string>();
  let references = 0,
    outputs = 0;
  const reference = (ref: { readonly node: number; readonly output: number }, before: number): EvidenceRef => {
    take('work');
    requireNativeProgram(ref && Number.isSafeInteger(ref.node) && ref.node >= 0 && ref.node < before, 'Non-postorder P0 reference');
    const parent = applications[ref.node];
    requireNativeProgram(
      Number.isSafeInteger(ref.output) && ref.output >= 0 && ref.output < parent.outputs.length,
      'Unknown raw output slot',
    );
    requiredSlots[ref.node].add(ref.output);
    return { app: parent.id, output: ref.output, fact: factKey(parent.outputs[ref.output]) };
  };
  for (const [index, row] of captured.nodes.entries()) {
    take('work');
    requireNativeProgram(
      typeof row.instance === 'string' && (mode === 'qualified-occurrences-v1' || !usedInstances.has(row.instance)),
      'Duplicate or invalid P0 instance',
    );
    const entry = entries.get(row.instance);
    requireNativeProgram(entry, 'Foreign P0 descriptor');
    requireNativeProgram(
      entry.binding.kind === entry.instance.metadata.rule && key(entry.binding) === entry.instance.binding,
      'Changed full raw binding',
    );
    requireNativeProgram(
      Array.isArray(row.premises) && row.premises.length === entry.instance.hypotheses.length,
      'Changed ordered premise arity',
    );
    references += row.premises.length;
    outputs += entry.outputs.length;
    if (references > limits.references || outputs > limits.outputs)
      throw new NativeProgramInterruption('inconclusive', 'materialize:shape');
    take('bytes', 160 + 32 * row.premises.length + 16 * entry.outputs.length);
    const premises = row.premises.map((ref) => reference(ref, index));
    for (const [role, ref] of row.premises.entries())
      requireNativeProgram(key(applications[ref.node].outputs[ref.output]) === entry.instance.hypotheses[role], 'Substituted raw premise');
    requireNativeProgram(entry.outputs.length === entry.instance.outputs.length, 'Changed full output arity');
    entry.outputs.forEach((output, slot) => requireNativeProgram(key(output) === entry.instance.outputs[slot], 'Changed full raw output'));
    const height = 1 + Math.max(0, ...row.premises.map((ref) => heights[ref.node]));
    requireNativeProgram(height <= catalogue.depth_limit, 'P0 witness exceeds declared depth');
    const payload = {
      snapshot: frame.source.snapshot.id,
      rule: entry.instance.metadata.rule,
      revision: entry.instance.revision,
      binding: entry.binding,
      premises,
      outputs: entry.outputs,
      introduces: [],
    };
    const { application: app, reused } = payloads.intern(immutable(payload));
    requireNativeProgram(!reused || mode === 'qualified-occurrences-v1', 'Duplicate native application');
    // References, selected slots, connectivity and heights remain indexed by the original wire row.
    applications.push(app);
    heights.push(height);
    usedInstances.add(row.instance);
    entry.instance.core.forEach((resource) => footprint.add(resource));
    entry.instance.metadata.declarations.forEach((id) => declared.add(id));
  }
  const root = reference(captured.root, applications.length);
  requireNativeProgram(
    catalogue.roots.length === 1 && key(applications[captured.root.node].outputs[captured.root.output]) === catalogue.roots[0],
    'Changed literal P0 root',
  );
  const connected = new Set<number>(),
    pending = [captured.root.node];
  while (pending.length) {
    take('work');
    const node = pending.pop()!;
    if (connected.has(node)) continue;
    connected.add(node);
    for (const ref of captured.nodes[node].premises) pending.push(ref.node);
  }
  requireNativeProgram(connected.size === captured.nodes.length, 'Unreachable P0 application');
  for (const [index, row] of captured.nodes.entries()) {
    if (row.activeOutputs !== undefined)
      requireNativeProgram(key(row.activeOutputs) === key([...requiredSlots[index]].sort((a, b) => a - b)), 'Changed active output slots');
    const entry = entries.get(row.instance)!;
    for (const slot of requiredSlots[index]) entry.instance.ports[slot].forEach((resource) => footprint.add(resource));
  }
  let ruleCount = 0;
  for (const resource of footprint) {
    requireNativeProgram(catalogue.weights[resource] === 1, 'Unsupported P0 resource price');
    ruleCount += catalogue.weights[resource];
  }
  const uniqueApplications = payloads.applications();
  const witness: NativeProgramWitness = {
    status: 'untrusted-native-candidate-requires-replay-and-publication',
    candidate: { root, applications: uniqueApplications.map((app) => app.id).sort() },
    store: Object.fromEntries(uniqueApplications.map((app) => [app.id, app])),
    height: heights[captured.root.node],
    ruleCount,
    declarationSensitivity: { objective: NATIVE_PROGRAM_DECLARATION_COUNT, used: [...declared].sort(), cost: ruleCount + declared.size },
  };
  take('bytes', 2 * key(witness).length);
  return immutable(witness);
}

/** Exhaust the predeclared observed-alias grid once. A new bundle never grows this grid. */
export function compileNativeProgramCatalogue(
  source: NativeProgramSourceRecords,
  options: {
    readonly limits?: Partial<NativeProgramLimits>;
    readonly reconstruct?: boolean;
    readonly profile?: 'captured-seven-plane' | 'current-native-face-names';
    /** Declared language envelope, separate from an optionally tighter execution budget. */
    readonly caseEnvelope?: number;
    readonly charge?: (kind: 'work' | 'bytes', amount: number) => void;
    readonly checkpoint?: (event: {
      readonly phase: 'before-case';
      readonly ordinal: number;
      readonly edge: number;
      readonly aliases: readonly number[];
      readonly canonical: boolean;
      readonly stats: NativeProgramStats;
    }) => void;
  } = {},
  mode: 'audit' | 'capture' = 'audit',
): {
  readonly result: NativeProgramResult | Extract<NativeProgramCaptureResult, { readonly status: 'canonical-captured' }>;
  readonly tables: readonly { readonly catalogue: NativeProgramCatalogue; readonly cases: readonly NativeProgramCase[] }[];
} {
  const limits = { ...LIMITS, ...options.limits };
  const stats = {
    facts: 0,
    templates: 0,
    rawAtoms: 0,
    rawRootAliases: 0,
    plannedCases: 0,
    checkerCalls: 0,
    canonicalChecked: 0,
    accepted: 0,
    rejected: 0,
    work: 0,
    bytes: 0,
  };
  const observations: NativeProgramCaseObservation[] = [];
  const tables: { catalogue: NativeProgramCatalogue; cases: readonly NativeProgramCase[] }[] = [];
  let canonical: NativeProgramCatalogue | undefined, witness: NativeProgramWitness | undefined;
  const take = (kind: 'work' | 'bytes', amount = 1) => {
    if (amount > limits[kind] - stats[kind]) throw new NativeProgramInterruption('inconclusive', `bridge:${kind}`);
    options.charge?.(kind, amount);
    stats[kind] += amount;
  };
  const key = (value: unknown) => nativeProgramRawKey(value, () => take('work'));
  const retain = (value: unknown) => take('bytes', 2 * JSON.stringify(value).length);
  const observe = (value: NativeProgramCaseObservation) => {
    retain(value);
    observations.push(value);
  };
  const current = () => {
    requireNativeProgram(holds === STOCK_TRUTH, 'Changed geometry truth checker');
    for (const edge of source.sourceEdges) {
      const stock = STOCK.get(edge.rule);
      requireNativeProgram(stock && stock.rule.check === stock.check && stock.rule.revision === edge.revision, 'Changed stock checker');
    }
  };
  try {
    for (const field of Object.keys(limits) as (keyof NativeProgramLimits)[])
      requireNativeProgram(
        Object.hasOwn(LIMITS, field) && Number.isSafeInteger(limits[field]) && limits[field] >= 0 && limits[field] <= LIMITS[field],
        'Invalid bridge limit',
      );
    requireNativeProgram(holds === STOCK_TRUTH, 'Changed geometry truth checker');
    const { snapshot, facts, sourceEdges: edges } = source;
    stats.facts = facts.length;
    stats.templates = edges.length;
    if (facts.length > limits.facts || edges.length > limits.templates)
      throw new NativeProgramInterruption('inconclusive', 'bridge:source-envelope');
    requireNativeProgram(source.rootFacts.length === 1, 'Exactly one captured raw root is required');
    const productionProfile = options.profile === 'current-native-face-names';
    requireNativeProgram(
      options.profile === undefined || options.profile === 'captured-seven-plane' || productionProfile,
      'Unknown raw catalogue profile',
    );
    const allowedRules = new Set(productionProfile ? NATIVE_BOX_PROGRAM_RULE_IDS : NATIVE_PROGRAM_RULE_IDS);
    const scope = declarations(source, productionProfile),
      declaredIds = new Set(scope.planes.map((plane) => plane.id));
    const mentioned = (value: unknown, result = new Set<string>()): Set<string> => {
      take('work');
      if (typeof value === 'string' && declaredIds.has(value)) result.add(value);
      else if (Array.isArray(value)) for (const child of value) mentioned(child, result);
      else if (value && typeof value === 'object') for (const child of Object.values(value)) mentioned(child, result);
      return result;
    };
    const rawKeys = new Map<Claim, string>(),
      aliases = facts.map((claim) => [claim]),
      atoms = new Set<string>();
    const raw = (claim: Claim) => {
      let value = rawKeys.get(claim);
      if (value === undefined) {
        value = key(claim);
        take('bytes', 2 * value.length);
        rawKeys.set(claim, value);
      }
      return value;
    };
    const add = (fact: number, claim: Claim) => {
      requireNativeProgram(facts[fact] && factKey(claim) === factKey(facts[fact]), 'Foreign semantic output slot');
      requireNativeProgram(
        claimPoints(snapshot, claim).every((point) => scope.native.has(point)),
        'Unscoped raw claim object',
      );
      const value = raw(claim);
      if (!atoms.has(value)) {
        if (atoms.size >= limits.rawAtoms) throw new NativeProgramInterruption('inconclusive', 'bridge:raw-atoms');
        atoms.add(value);
        take('bytes', 2 * value.length);
        stats.rawAtoms = atoms.size;
      }
      if (!aliases[fact].some((previous) => raw(previous) === value)) aliases[fact].push(claim);
    };
    facts.forEach((claim, fact) => add(fact, claim));
    for (const [index, edge] of edges.entries()) {
      const stock = STOCK.get(edge.rule),
        captured = source.registry.find((rule) => rule.id === edge.rule);
      // Workspaces freeze copies of RuleSpec metadata, preserving the original check function.
      // Private source reauthentication owns the complete metadata/context/producer frame.
      requireNativeProgram(
        edge.id === index &&
          stock &&
          allowedRules.has(edge.rule) &&
          captured?.check === stock.check &&
          captured.revision === stock.rule.revision &&
          stock.rule.check === stock.check &&
          edge.revision === stock.rule.revision,
        'Foreign stock checker or captured template',
      );
      requireNativeProgram(
        edge.introduces.length === 0 && edge.outputs.length === edge.conclusions.length,
        'Introduced object or changed full bundle',
      );
      requireNativeProgram(
        bindingPoints(snapshot, edge.binding).every((point) => scope.native.has(point)),
        'Unscoped binding object',
      );
      for (const fact of edge.premises) requireNativeProgram(facts[fact], 'Unknown ordered premise role');
      edge.conclusions.forEach((claim, output) => add(edge.outputs[output], claim));
    }
    for (const edge of edges) {
      let product = 1;
      for (const fact of edge.premises) {
        product *= aliases[fact].length;
        if (productionProfile && (!Number.isSafeInteger(product) || product > limits.cases))
          throw new NativeProgramInterruption('inconclusive', 'bridge:planned-cases');
        requireNativeProgram(Number.isSafeInteger(product), 'Unsafe raw tuple count');
      }
      stats.plannedCases += product;
      if (productionProfile && (!Number.isSafeInteger(stats.plannedCases) || stats.plannedCases > limits.cases))
        throw new NativeProgramInterruption('inconclusive', 'bridge:planned-cases');
      requireNativeProgram(Number.isSafeInteger(stats.plannedCases), 'Unsafe raw grid size');
    }
    stats.rawRootAliases = aliases[source.rootFacts[0]].length;
    requireNativeProgram(stats.rawRootAliases === 1, 'The captured goal must have exactly one literal raw representation');
    // The grid remains visible under a lower test budget, without silently truncating the language.
    requireNativeProgram(stats.plannedCases <= (options.caseEnvelope ?? LIMITS.cases), 'Outside the fixed observed raw grid envelope');
    const cases: NativeProgramCase[] = [],
      canonicalCases: NativeProgramCase[] = [],
      descriptors = new Map<string, NativeProgramCase>();
    const check = (edgeIndex: number, vector: readonly number[], isCanonical: boolean) => {
      if ((mode === 'audit' ? stats.checkerCalls : canonicalCases.length) >= limits.cases)
        throw new NativeProgramInterruption('inconclusive', 'bridge:cases');
      const edge = edges[edgeIndex],
        stock = STOCK.get(edge.rule)!;
      const inputs = edge.premises.map((fact, role) => aliases[fact][vector[role]]);
      options.checkpoint?.(
        Object.freeze({
          phase: 'before-case',
          ordinal: stats.checkerCalls + 1,
          edge: edge.id,
          aliases: Object.freeze([...vector]),
          canonical: isCanonical,
          stats: Object.freeze({ ...stats }),
        }),
      );
      requireNativeProgram(stock.rule.check === stock.check, 'Stock checker changed during conformance');
      if (mode === 'audit') stats.checkerCalls++;
      // Canonical capture reads the real source provider's freshly checked records.
      const checked =
        mode === 'capture' ? { outputs: edge.conclusions, introduces: edge.introduces } : stock.check(snapshot, edge.binding, inputs);
      if (!checked) {
        observe({ edge: edge.id, aliases: [...vector], canonical: isCanonical, result: 'rejected' });
        stats.rejected++;
        if (isCanonical) throw new NativeProgramInterruption('unsupported', 'Canonical captured case no longer checks');
        return;
      }
      const bundle = key({ outputs: checked.outputs, introduces: checked.introduces });
      if (bundle !== key({ outputs: edge.conclusions, introduces: edge.introduces })) {
        observe({
          edge: edge.id,
          aliases: [...vector],
          canonical: isCanonical,
          result: 'different-bundle',
          returnedBundle: bundle,
        });
        throw new NativeProgramInterruption(
          isCanonical ? 'unsupported' : 'inclusion-unproved',
          'Accepted raw case changes the retained full bundle',
        );
      }
      if (edge.binding.kind === 'source.admit') {
        const given = checkedSourceFact(snapshot, edge.binding.source);
        requireNativeProgram(
          inputs.length === 0 && checked.outputs.length === 1 && given && raw(given.claim) === raw(checked.outputs[0]),
          'Unauthorized zero-work source',
        );
      }
      const descriptor = key({
        rule: edge.rule,
        revision: edge.revision,
        binding: edge.binding,
        inputs,
        outputs: edge.conclusions,
        introduces: edge.introduces,
      });
      let instance = descriptors.get(descriptor);
      if (!instance) {
        take('bytes', 2 * descriptor.length);
        const id = `p0:${cases.length}`,
          core = edge.rule === 'source.admit' ? [] : [`invoke:${id}`];
        const origins = [edge.id];
        const scoped = [...mentioned([edge.binding, inputs, edge.conclusions])].sort();
        const record: NativeProgramInstance = {
          id,
          revision: edge.revision,
          binding: key(edge.binding),
          hypotheses: inputs.map(raw),
          outputs: edge.conclusions.map(raw),
          core,
          ports: edge.outputs.map(() => []),
          metadata: { rule: edge.rule, sourceEdges: origins, declarations: scoped },
        };
        retain(record);
        instance = { edge: edge.id, origins, inputs, binding: edge.binding, outputs: edge.conclusions, instance: record };
        descriptors.set(descriptor, instance);
        cases.push(instance);
      } else if (!instance.origins.includes(edge.id)) {
        take('bytes', 16);
        instance.origins.push(edge.id);
      }
      if (isCanonical) {
        canonicalCases.push(instance);
        if (mode === 'audit') stats.canonicalChecked++;
      }
      if (mode === 'audit') {
        observe({ edge: edge.id, aliases: [...vector], canonical: isCanonical, result: 'accepted' });
        stats.accepted++;
      }
    };
    const catalogue = (
      selected: readonly NativeProgramCase[],
      language: NativeProgramCatalogue['metadata']['language'],
    ): NativeProgramCatalogue => {
      const instances = [...new Map(selected.map((value) => [value.instance.id, value.instance])).values()];
      const weights = Object.fromEntries(instances.flatMap((instance) => instance.core.map((atom) => [atom, 1])));
      const result: NativeProgramCatalogue = {
        name: 'captured-native-box-p0-v1',
        instances,
        roots: source.rootFacts.map((fact) => raw(facts[fact])),
        weights,
        depth_limit: source.depth,
        occurrence_limit: instances.length,
        metadata: {
          status: 'compare-only-transport-no-authority',
          language,
          objective: NATIVE_PROGRAM_RULE_COUNT,
          sourceSnapshot: snapshot.id,
          context: key(
            source.quantity
              ? { proofContext: source.context, quantity: { schema: NATIVE_PROGRAM_QUANTITY_SCHEMA, identity: source.quantity.identity } }
              : source.context,
          ),
          ...(source.quantity ? { quantity: { schema: NATIVE_PROGRAM_QUANTITY_SCHEMA, identity: source.quantity.identity } } : {}),
          givenConvention: 'authenticated-box-template-edge-dimensions',
          planeDeclarationPrice: 'checked-native-face-notation-zero',
          declarations: scope.planes,
          methodQualification: 'original-context-and-external-replay-policy-only',
          rootSemantics: 'one-checked-literal-raw-root',
          optimization: 'not-performed',
        },
      };
      retain(result);
      const frozen = immutable(result);
      const byId = new Map(frozen.instances.map((instance) => [instance.id, instance]));
      tables.push({ catalogue: frozen, cases: selected.map((entry) => ({ ...entry, instance: byId.get(entry.instance.id)! })) });
      return frozen;
    };
    for (const edge of edges)
      check(
        edge.id,
        edge.premises.map(() => 0),
        true,
      );
    canonical = catalogue(canonicalCases, 'canonical-input-restricted');
    if (mode === 'capture') {
      current();
      return { result: immutable({ status: 'canonical-captured', canonical, capturedCanonical: canonicalCases.length, stats }), tables };
    }
    // First-achievement reconstruction is availability only, never a minimum-price claim.
    const reached = new Map<string, { case: NativeProgramCase; output: number; height: number }>();
    for (let height = 1; options.reconstruct !== false && height <= source.depth; height++) {
      const pending = new Map<string, { case: NativeProgramCase; output: number; height: number }>();
      for (const entry of canonicalCases) {
        take('work');
        if (!entry.instance.hypotheses.every((claim) => reached.has(claim))) continue;
        entry.instance.outputs.forEach((claim, output) => {
          if (!reached.has(claim) && !pending.has(claim)) pending.set(claim, { case: entry, output, height });
        });
      }
      if (!pending.size) break;
      for (const [claim, value] of pending) reached.set(claim, value);
    }
    const rootRaw = canonical.roots[0],
      rootWitness = reached.get(rootRaw);
    if (rootWitness) {
      const nodes: { instance: string; premises: { node: number; output: number }[] }[] = [],
        indexes = new Map<string, number>(),
        active = new Set<string>();
      const build = (claim: string): { node: number; output: number } => {
        const value = reached.get(claim);
        requireNativeProgram(value, 'Unfounded raw witness');
        const entry = value.case;
        let node = indexes.get(entry.instance.id);
        if (node === undefined) {
          requireNativeProgram(!active.has(entry.instance.id), 'Cyclic raw witness');
          active.add(entry.instance.id);
          const premises = entry.instance.hypotheses.map(build);
          node = nodes.length;
          nodes.push({ instance: entry.instance.id, premises });
          indexes.set(entry.instance.id, node);
          active.delete(entry.instance.id);
        }
        return { node, output: value.output };
      };
      const root = build(rootRaw);
      witness = materializeNativeProgramWire(
        { source, cases: tables.find((table) => table.catalogue === canonical)!.cases },
        canonical,
        { nodes, root },
        NATIVE_PROGRAM_MATERIALIZE_LIMITS,
        take,
      );
      requireNativeProgram(witness.height === rootWitness.height, 'Changed first-achiever height');
    }
    for (const edge of edges) {
      const visit = (role: number, vector: number[]) => {
        take('work');
        if (role === edge.premises.length) {
          if (vector.some((index) => index !== 0)) check(edge.id, vector, false);
          return;
        }
        for (let alias = 0; alias < aliases[edge.premises[role]].length; alias++) visit(role + 1, [...vector, alias]);
      };
      visit(0, []);
    }
    requireNativeProgram(stats.checkerCalls === stats.plannedCases, 'Incomplete observed raw grid');
    const expanded = catalogue(cases, 'captured-observed-raw-closure');
    current();
    return {
      result: immutable({ status: 'conformant', stats, observations, canonical, expanded, ...(witness ? { witness } : {}) }),
      tables,
    };
  } catch (error) {
    // A completed restricted catalogue survives a raw-variant cutoff, but never a changed source.
    const status = (cause: unknown): NativeProgramResult['status'] =>
      cause instanceof NativeProgramInterruption
        ? cause.status
        : cause && typeof cause === 'object' && 'status' in cause && cause.status === 'inconclusive'
          ? 'inconclusive'
          : 'unsupported';
    try {
      current();
    } catch (cause) {
      canonical = undefined;
      witness = undefined;
      error = new NativeProgramInterruption(
        status(cause),
        `Changed P0 source profile: ${cause instanceof Error ? cause.message : String(cause)}`,
      );
    }
    return {
      result: immutable({
        status: status(error),
        reason: error instanceof Error ? error.message : String(error),
        stats,
        observations,
        ...(canonical ? { canonical } : {}),
        ...(witness ? { witness } : {}),
      }),
      tables,
    };
  }
}
