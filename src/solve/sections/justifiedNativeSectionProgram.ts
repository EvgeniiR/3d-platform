/** A private math/definition receipt for one authenticated fixed-owner world; qualification and publication stay separate. */
import type { QualifiedConcreteOccurrence, QualifiedConcretePort, QualifiedConcreteWitness } from '../claim/qualifiedDemandWitness';
import { factKey, hasSnapshotIdentity, immutable } from '../claim/identity';
import { proofContext, ruleAllowed, ruleMetadata } from '../claim/policy';
import { bindingPoints } from '../claim/replay';
import {
  checkApplicationHeader,
  checkApplicationIdentity,
  checkOriginalRuleBundle,
  checkSourceApplication,
  checkedConclusionKeys,
  introductionMatches,
} from '../claim/replayChecks';
import { claimPoints, definitionParents, holds, resolvePoint } from '../claim/truth';
import type { Application, ApplicationStore, EvidenceRef, ProofContext, ProofSnapshot, RuleRegistry } from '../claim/types';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { sectionGoalWitnessPolicy, type SectionGoalWitness } from './goalPolicy';
import { NativeProgramInterruption, nativeProgramRawKey } from './nativeProgramCatalogue';
import {
  materializeQualifiedNativeFixedOwnerWitness,
  qualifiedNativeFixedOwnerSourceStats,
  qualifiedNativeFixedOwnerSourceView,
  QUALIFIED_NATIVE_FIXED_OWNER_LIMITS,
  type QualifiedNativeFixedOwnerSource,
  type QualifiedNativeFixedOwnerSourceView,
} from './qualifiedNativeFixedOwners';

const JUSTIFIED_NATIVE_PROGRAM_LIMITS = Object.freeze({
  work: 4_000_000,
  bytes: 16 * 1024 * 1024,
  occurrences: 4096,
  roles: 16384,
  applications: 2048,
  outputs: 8192,
  depth: 32,
});
export type JustifiedNativeProgramLimits = {
  readonly [K in keyof typeof JUSTIFIED_NATIVE_PROGRAM_LIMITS]: number;
};
export interface JustifiedNativeProgramStats {
  readonly work: number;
  readonly bytes: number;
  readonly occurrences: number;
  readonly roles: number;
  readonly applications: number;
  readonly fullOutputs: number;
  readonly originalChecks: number;
  readonly source: Readonly<{ work: number; bytes: number }>;
}
export interface JustifiedNativeSectionProgramRequest {
  readonly source: QualifiedNativeFixedOwnerSource;
  /** Untrusted concrete occurrence graph; its identity string grants no table or method authority. */
  readonly witness: QualifiedConcreteWitness;
  readonly limits?: Partial<JustifiedNativeProgramLimits>;
  readonly sourceLimits?: Partial<{
    readonly [K in keyof typeof QUALIFIED_NATIVE_FIXED_OWNER_LIMITS]: number;
  }>;
  readonly checkpoint?: (stats: JustifiedNativeProgramStats) => boolean | void;
}
declare const justifiedBrand: unique symbol;
export interface CheckedJustifiedNativeSectionProgram {
  readonly [justifiedBrand]: true;
}
export interface JustifiedNativeSectionProgramView {
  readonly language: 'justified-math-definition-v1';
  readonly sourceProfile: 'qualified-native-fixed-owner-v1';
  readonly source: QualifiedNativeFixedOwnerSource;
  readonly task: QualifiedNativeFixedOwnerSourceView['task'];
  readonly snapshot: ProofSnapshot;
  readonly context: ProofContext;
  readonly registry: RuleRegistry;
  readonly witness: QualifiedConcreteWitness;
  readonly performed: readonly QualifiedConcretePort[];
  readonly occurrences: readonly {
    readonly occurrence: string;
    readonly application: string;
  }[];
  readonly applications: readonly Application[];
  /** Only applications named by this checked combined graph are verified; other stored entries confer no authority. */
  readonly store: ApplicationStore;
  /** Original section goal observation over mathematical ancestors only; not an old replay capability. */
  readonly math: SectionGoalWitness;
  readonly owners: readonly {
    readonly point: string;
    readonly occurrence: string;
    readonly application: string;
  }[];
  readonly usedResources: readonly string[];
  readonly height: number;
  readonly methodQualification: 'not-certified-by-native-kernel';
  readonly publication: 'not-certified-by-native-kernel';
}
type Refusal = {
  readonly status: 'unsupported' | 'inconclusive';
  readonly reasonCode: 'binding-changed' | 'budget' | 'not-admitted';
  readonly reason: string;
};
export type JustifiedNativeSectionProgramResult = (
  | {
      readonly status: 'checked';
      readonly program: CheckedJustifiedNativeSectionProgram;
    }
  | Refusal
) & { readonly stats: JustifiedNativeProgramStats };
class KernelStop extends Error {
  constructor(
    readonly status: Refusal['status'],
    readonly reasonCode: Refusal['reasonCode'],
    message: string,
  ) {
    super(message);
  }
}
/** Typed refusal transport for callers observing an already checked receipt; this class grants no authority. */
export { KernelStop as JustifiedNativeSectionFailure };
function required(condition: unknown, message: string): asserts condition {
  if (!condition) throw new KernelStop('unsupported', 'not-admitted', message);
}
const callbacks = () => [
  factKey,
  hasSnapshotIdentity,
  immutable,
  proofContext,
  ruleAllowed,
  ruleMetadata,
  bindingPoints,
  checkApplicationHeader,
  checkApplicationIdentity,
  checkOriginalRuleBundle,
  checkSourceApplication,
  checkedConclusionKeys,
  introductionMatches,
  claimPoints,
  definitionParents,
  holds,
  resolvePoint,
  sectionGoalWitnessPolicy,
  nativeProgramRawKey,
  materializeQualifiedNativeFixedOwnerWitness,
  qualifiedNativeFixedOwnerSourceStats,
  qualifiedNativeFixedOwnerSourceView,
  SECTION_AUTHORITY.validate,
  NativeProgramInterruption,
  QUALIFIED_NATIVE_FIXED_OWNER_LIMITS,
];
const originalCallbacks = callbacks();
const originalSourceStats = qualifiedNativeFixedOwnerSourceStats;
function helpersCurrent(): void {
  if (callbacks().some((value, at) => value !== originalCallbacks[at]))
    throw new KernelStop('unsupported', 'binding-changed', 'Original justified kernel helper changed');
}
const originalChecks: Readonly<{
  checkApplicationHeader: typeof checkApplicationHeader;
  checkApplicationIdentity: typeof checkApplicationIdentity;
  checkOriginalRuleBundle: typeof checkOriginalRuleBundle;
  checkSourceApplication: typeof checkSourceApplication;
  checkedConclusionKeys: typeof checkedConclusionKeys;
  introductionMatches: typeof introductionMatches;
}> = Object.freeze({
  checkApplicationHeader,
  checkApplicationIdentity,
  checkOriginalRuleBundle,
  checkSourceApplication,
  checkedConclusionKeys,
  introductionMatches,
});
function tighten<T extends Record<string, number>>(
  baseline: T,
  supplied: Partial<{ readonly [K in keyof T]: number }> | undefined,
): { readonly [K in keyof T]: number } {
  const result: Record<string, number> = { ...baseline };
  for (const [key, value] of Object.entries(supplied ?? {})) {
    required(
      Object.hasOwn(result, key) && Number.isSafeInteger(value) && value! >= 0 && value! <= result[key],
      'Invalid justified kernel limit',
    );
    Object.assign(result, { [key]: value });
  }
  return Object.freeze(result) as { readonly [K in keyof T]: number };
}
type KernelOptions = Omit<JustifiedNativeSectionProgramRequest, 'source' | 'witness'>;
/** Read only own data properties before callbacks; preserve opaque source identity. */
function dataFields(value: unknown, allowed: readonly string[], requiredFields: readonly string[] = []): Readonly<Record<string, unknown>> {
  required(value !== null && typeof value === 'object' && !Array.isArray(value), 'Justified request data record required');
  const prototype = Object.getPrototypeOf(value);
  required(prototype === Object.prototype || prototype === null, 'Plain justified request required');
  const keys = Reflect.ownKeys(value);
  required(
    keys.length <= allowed.length &&
      keys.every((key) => typeof key === 'string' && allowed.includes(key)) &&
      requiredFields.every((key) => keys.includes(key)),
    'Unknown or missing justified request field',
  );
  const copy: Record<string, unknown> = {};
  for (const key of keys) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    required(typeof key === 'string' && descriptor && 'value' in descriptor, 'Justified request accessors are unsupported');
    Object.defineProperty(copy, key, { value: descriptor.value, enumerable: true });
  }
  return Object.freeze(copy);
}
function captureOptions(options: KernelOptions): KernelOptions {
  const fields = dataFields(options, ['limits', 'sourceLimits', 'checkpoint']);
  required(fields.checkpoint === undefined || typeof fields.checkpoint === 'function', 'Invalid justified checkpoint');
  return Object.freeze({
    ...(fields.limits === undefined
      ? {}
      : { limits: dataFields(fields.limits, Object.keys(JUSTIFIED_NATIVE_PROGRAM_LIMITS)) as Partial<JustifiedNativeProgramLimits> }),
    ...(fields.sourceLimits === undefined
      ? {}
      : {
          sourceLimits: dataFields(fields.sourceLimits, Object.keys(QUALIFIED_NATIVE_FIXED_OWNER_LIMITS)) as KernelOptions['sourceLimits'],
        }),
    ...(fields.checkpoint === undefined ? {} : { checkpoint: fields.checkpoint as KernelOptions['checkpoint'] }),
  });
}
class Operation {
  readonly options: KernelOptions;
  readonly cap: JustifiedNativeProgramLimits;
  readonly sourceCap: Readonly<{ work: number; bytes: number }>;
  readonly before: Readonly<{ work: number; bytes: number }>;
  readonly counters = {
    work: 0,
    bytes: 0,
    occurrences: 0,
    roles: 0,
    applications: 0,
    fullOutputs: 0,
    originalChecks: 0,
  };
  constructor(
    readonly source: QualifiedNativeFixedOwnerSource,
    options: KernelOptions,
  ) {
    helpersCurrent();
    this.options = captureOptions(options);
    this.cap = tighten(JUSTIFIED_NATIVE_PROGRAM_LIMITS, this.options.limits);
    this.sourceCap = tighten(QUALIFIED_NATIVE_FIXED_OWNER_LIMITS, this.options.sourceLimits);
    try {
      this.before = originalSourceStats(source);
    } catch {
      throw new KernelStop('unsupported', 'binding-changed', 'Unknown fixed-owner source');
    }
  }
  stats(): JustifiedNativeProgramStats {
    return Object.freeze({
      ...this.counters,
      source: originalSourceStats(this.source),
    });
  }
  take(kind: 'work' | 'bytes', amount = 1): void {
    if (!Number.isSafeInteger(amount) || amount < 0 || amount > this.cap[kind] - this.counters[kind])
      throw new KernelStop('inconclusive', 'budget', `Justified native ${kind} budget`);
    this.counters[kind] += amount;
  }
  key(value: unknown, native = false): string {
    return nativeProgramRawKey(value, () => this.take('work'), {
      reserve: (bytes) => this.take('bytes', bytes),
      maxArray: 16384,
      maxFields: 128,
      maxString: 1024 * 1024,
      ...(native ? { allowNativeBigInt: true } : {}),
    });
  }
  observe = (): boolean => {
    helpersCurrent();
    try {
      if (this.options.checkpoint?.(this.stats()) === false) throw Error('Justified native observation stopped');
    } catch (error) {
      throw new KernelStop('inconclusive', 'budget', error instanceof Error ? error.message : 'Justified native observation stopped');
    }
    helpersCurrent();
    return true;
  };
  sourceOptions() {
    const now = originalSourceStats(this.source);
    const remaining = (kind: 'work' | 'bytes') => {
      const left = this.sourceCap[kind] - (now[kind] - this.before[kind]);
      if (left < 0) throw new KernelStop('inconclusive', 'budget', `Cumulative fixed-owner ${kind} budget`);
      return left;
    };
    return {
      checkpoint: () => {
        try {
          return this.observe();
        } catch (error) {
          if (error instanceof KernelStop && error.reasonCode === 'budget') return false;
          throw error;
        }
      },
      limits: { work: remaining('work'), bytes: remaining('bytes') },
    };
  }
  read(expected?: QualifiedNativeFixedOwnerSourceView): QualifiedNativeFixedOwnerSourceView {
    helpersCurrent();
    const result = qualifiedNativeFixedOwnerSourceView(this.source, this.sourceOptions());
    helpersCurrent();
    if (result.status !== 'ready')
      throw new KernelStop(result.status, result.status === 'inconclusive' ? 'budget' : 'binding-changed', result.reason);
    if (expected && result.view !== expected) throw new KernelStop('unsupported', 'binding-changed', 'Fixed-owner frame changed');
    return result.view;
  }
  checkpoint(frame: QualifiedNativeFixedOwnerSourceView): void {
    this.read(frame);
    this.observe();
    this.read(frame);
  }
}
const receipts = new WeakMap<
  CheckedJustifiedNativeSectionProgram,
  {
    readonly view: JustifiedNativeSectionProgramView;
    readonly frame: QualifiedNativeFixedOwnerSourceView;
  }
>();
const emptyStats: JustifiedNativeProgramStats = Object.freeze({
  work: 0,
  bytes: 0,
  occurrences: 0,
  roles: 0,
  applications: 0,
  fullOutputs: 0,
  originalChecks: 0,
  source: Object.freeze({ work: 0, bytes: 0 }),
});
function refusal(error: unknown, stats: JustifiedNativeProgramStats): JustifiedNativeSectionProgramResult {
  const kernelStatus = error instanceof KernelStop ? error.status : undefined,
    kernelReason = error instanceof KernelStop ? error.reasonCode : undefined,
    budget = (error instanceof NativeProgramInterruption && error.status === 'inconclusive') || kernelStatus === 'inconclusive';
  return Object.freeze({
    status: budget ? 'inconclusive' : 'unsupported',
    reasonCode: kernelReason === 'binding-changed' || kernelReason === 'budget' ? kernelReason : budget ? 'budget' : 'not-admitted',
    reason: error instanceof Error ? error.message : String(error),
    stats,
  });
}

/** Only this entry joins the private source, concrete combined graph and original theorem checks. */
export function checkJustifiedNativeSectionProgram(request: JustifiedNativeSectionProgramRequest): JustifiedNativeSectionProgramResult {
  let op: Operation | undefined;
  let frame: QualifiedNativeFixedOwnerSourceView | undefined;
  try {
    const captured = dataFields(request, ['source', 'witness', 'limits', 'sourceLimits', 'checkpoint'], ['source', 'witness']);
    const capturedSource = captured.source as QualifiedNativeFixedOwnerSource;
    const capturedOptions = captureOptions({
      limits: captured.limits as KernelOptions['limits'],
      sourceLimits: captured.sourceLimits as KernelOptions['sourceLimits'],
      checkpoint: captured.checkpoint as KernelOptions['checkpoint'],
    });
    op = new Operation(capturedSource, capturedOptions);
    const work = op;
    // Validate transport before copying. No external callback runs while the raw codec traverses this input.
    work.key(captured.witness);
    const witness = immutable(captured.witness) as QualifiedConcreteWitness;
    required(Array.isArray(witness.occurrences), 'Concrete occurrence array required');
    if (witness.occurrences.length > work.cap.occurrences) throw new KernelStop('inconclusive', 'budget', 'Justified occurrence budget');
    frame = work.read();
    const source = frame;
    required(source.profile === 'qualified-native-fixed-owner-v1', 'Unsupported fixed-owner source profile');
    required(
      source.snapshot.section?.kind === 'section' && source.snapshot.section.goalCorners.length === 0,
      'First justified profile excludes constructed goal corners',
    );
    required(hasSnapshotIdentity(source.snapshot) && SECTION_AUTHORITY.validate(source.snapshot), 'Unverified original fixed-owner source');
    required(source.registry.length > 0 && source.task.input?.method === 'synthetic', 'Original synthetic rule frame required');
    const context = proofContext(source.context);
    const materialized = materializeQualifiedNativeFixedOwnerWitness(work.source, witness, work.sourceOptions());
    if (materialized.status !== 'candidate-ready') {
      work.read(source);
      throw new KernelStop(
        materialized.status,
        materialized.reasonCode === 'binding-changed'
          ? 'binding-changed'
          : materialized.status === 'inconclusive'
            ? 'budget'
            : 'not-admitted',
        materialized.reason,
      );
    }
    work.read(source);
    if (witness.occurrences.length > work.cap.occurrences) throw new KernelStop('inconclusive', 'budget', 'Justified occurrence budget');
    const descriptors = new Map(source.descriptors.map((item) => [item.instance.id, item]));
    const nodes = new Map(witness.occurrences.map((node) => [node.id, node]));
    required(nodes.size === witness.occurrences.length && descriptors.size === source.descriptors.length, 'Repeated justified identity');
    const mapping = new Map(materialized.occurrences.map((entry) => [entry.occurrence, entry.application]));
    required(mapping.size === nodes.size && materialized.occurrences.length === nodes.size, 'Changed concrete-to-native map');
    const store = materialized.store;
    const registry = new Map(source.registry.map((rule) => [rule.id, rule]));
    required(registry.size === source.registry.length, 'Duplicate original rule registration');
    for (const rule of source.registry) {
      work.take('work');
      ruleMetadata(rule);
      required(Number.isSafeInteger(rule.cost) && rule.cost >= 0 && rule.revision === 1, 'Invalid original rule metadata');
    }
    const fixed = new Map(source.sealedOccurrences.map((node) => [node.id, node]));
    const pins = new Map<string, QualifiedConcreteOccurrence>();
    const ownerByObject = new Map(source.owners.map((owner) => [owner.object, owner]));
    const mandatory = new Map(source.mandatoryPins.map((pin) => [pin.instance, pin.occurrence]));
    for (const node of nodes.values()) {
      work.take('work');
      required(descriptors.has(node.instance) && mapping.has(node.id), 'Unknown concrete raw instance');
      if (node.prefix !== undefined) {
        required(fixed.has(node.prefix) && !pins.has(node.prefix), 'Repeated or foreign fixed occurrence');
        pins.set(node.prefix, node);
      }
    }
    const rawPort = (port: QualifiedConcretePort) => {
      work.take('work');
      const node = nodes.get(port.occurrence),
        descriptor = node && descriptors.get(node.instance);
      required(
        node && descriptor && Number.isSafeInteger(port.output) && port.output >= 0 && port.output < descriptor.outputs.length,
        'Invalid concrete raw output',
      );
      return { node, descriptor, claim: descriptor.outputs[port.output] };
    };
    const nativeApp = (node: QualifiedConcreteOccurrence): Application => {
      const id = mapping.get(node.id),
        app = id && store[id];
      required(app && app.id === id, 'Missing concrete native application');
      return app;
    };
    const activeOutputs = new Map<string, Set<number>>();
    const markPort = (port: QualifiedConcretePort) => {
      const result = rawPort(port),
        outputs = activeOutputs.get(port.occurrence) ?? new Set<number>();
      outputs.add(port.output);
      activeOutputs.set(port.occurrence, outputs);
      return result;
    };
    const performed = source.performed.map((port): QualifiedConcretePort => {
      const node = pins.get(port.occurrence);
      required(node, 'Missing actual performed constructor');
      return { occurrence: node.id, output: port.output };
    });
    const colors = new Map<string, number>(),
      heights = new Map<string, number>(),
      ordered: QualifiedConcreteOccurrence[] = [];
    function visit(port: QualifiedConcretePort, traversalDepth = 1): void {
      if (traversalDepth > work.cap.depth) throw new KernelStop('inconclusive', 'budget', 'Justified native traversal depth budget');
      const { node } = markPort(port);
      required(colors.get(node.id) !== 1, 'Circular combined occurrence evidence');
      if (colors.get(node.id) === 2) return;
      colors.set(node.id, 1);
      work.counters.roles += node.dependencies.length;
      if (work.counters.roles > work.cap.roles) throw new KernelStop('inconclusive', 'budget', 'Justified native role budget');
      for (const dependency of node.dependencies) visit(dependency.port, traversalDepth + 1);
      const height =
        1 +
        Math.max(
          0,
          ...node.dependencies.map((dependency: QualifiedConcreteOccurrence['dependencies'][number]) =>
            heights.get(dependency.port.occurrence)!,
          ),
        );
      required(height <= source.depth, 'Combined graph exceeds declared full depth');
      if (height > work.cap.depth) throw new KernelStop('inconclusive', 'budget', 'Justified native height budget');
      heights.set(node.id, height);
      colors.set(node.id, 2);
      ordered.push(node);
    }
    visit(witness.root);
    performed.forEach((port) => visit(port));
    required(colors.size === nodes.size, 'Unreachable combined occurrence padding');
    const given = new Set<string>(),
      activeGiven = new Set<string>();
    const establishGiven = (point: string, depth = 1): void => {
      work.take('work');
      if (depth > work.cap.depth) throw new KernelStop('inconclusive', 'budget', 'Given definition depth budget');
      if (given.has(point)) return;
      required(!activeGiven.has(point), 'Circular given definition');
      const record = source.snapshot.points[point];
      required(record?.origin === 'given', 'Given depends on an unintroduced point');
      activeGiven.add(point);
      definitionParents(record.definition).forEach((parent) => establishGiven(parent, depth + 1));
      required(resolvePoint(source.snapshot, point), 'Invalid original given point');
      activeGiven.delete(point);
      given.add(point);
    };
    for (const [point, record] of Object.entries(source.snapshot.points)) if (record.origin === 'given') establishGiven(point);
    const owners = new Map<string, { point: string; occurrence: string; application: string }>();
    const checkedApplications = new Set<string>();
    for (const node of ordered) {
      work.take('work');
      work.counters.occurrences++;
      const descriptor = descriptors.get(node.instance)!,
        app = nativeApp(node),
        rule = registry.get(app.rule);
      originalChecks.checkApplicationHeader(source.snapshot, app, rule);
      required(ruleAllowed(rule, context), 'Rule outside explicit curriculum');
      required(
        work.key(
          {
            rule: app.rule,
            revision: app.revision,
            binding: app.binding,
            outputs: app.outputs,
            introduces: app.introduces,
          },
          true,
        ) ===
          work.key(
            {
              rule: descriptor.instance.rule,
              revision: descriptor.instance.revision,
              binding: descriptor.binding,
              outputs: descriptor.outputs,
              introduces: descriptor.introduces,
            },
            true,
          ),
        'Changed complete source-owned raw descriptor',
      );
      const mathematical = node.dependencies.filter((dependency) => dependency.kind === 'math');
      const definitions = node.dependencies.filter((dependency) => dependency.kind === 'definition');
      required(
        mathematical.length === descriptor.inputs.length && mathematical.every((dependency, role) => dependency.role === role),
        'Changed ordered mathematical roles',
      );
      required(
        node.dependencies.every((dependency) => dependency.kind === 'math' || dependency.kind === 'definition'),
        'Explanation schema is outside this native profile',
      );
      const references: EvidenceRef[] = mathematical.map((dependency, role) => {
        const parent = rawPort(dependency.port),
          producer = nativeApp(parent.node);
        required(work.key(parent.claim, true) === work.key(descriptor.inputs[role], true), 'Changed literal raw premise');
        return {
          app: producer.id,
          output: dependency.port.output,
          fact: factKey(producer.outputs[dependency.port.output]),
        };
      });
      required(work.key(references) === work.key(app.premises), 'Substituted native ordered references');
      if (node.prefix !== undefined) {
        const sealed = fixed.get(node.prefix)!;
        required(
          sealed.instance === node.instance &&
            work.key(sealed.fullOutputs) === work.key(descriptor.instance.outputs.map((output) => output.fact)),
          'Changed sealed owner bundle',
        );
        const concreteSealed = node.dependencies.map((dependency) => {
          const parent = rawPort(dependency.port).node;
          required(parent.prefix !== undefined, 'Unsealed dependency of fixed occurrence');
          return {
            ...dependency,
            port: { occurrence: parent.prefix, output: dependency.port.output },
          };
        });
        required(work.key(concreteSealed) === work.key(sealed.dependencies), 'Changed sealed owner wiring');
      }
      const expectedDefinitions = source.definitions.find((entry) => entry.instance === node.instance)?.dependencies ?? [];
      required(definitions.length === expectedDefinitions.length, 'Changed exact definition role inventory');
      const definitionOwners = new Map<string, string>();
      for (const expected of expectedDefinitions) {
        const matches = definitions.filter((dependency) => dependency.object === expected.object);
        required(matches.length === 1, 'Missing or repeated definition object role');
        const dependency = matches[0],
          parent = rawPort(dependency.port);
        required(
          parent.node.prefix === expected.pin.occurrence &&
            dependency.port.output === expected.pin.output &&
            parent.descriptor.instance.outputs[dependency.port.output].fact === expected.fact,
          'Wrong definition owner output',
        );
        definitionOwners.set(expected.object, parent.node.id);
      }
      required(app.introduces.length <= 1 && new Set(app.introduces).size === app.introduces.length, 'Invalid introduction bundle');
      const available = (point: string) =>
        given.has(point) || (owners.has(point) && definitionOwners.get(point) === owners.get(point)!.occurrence);
      for (const point of app.introduces) {
        work.take('work');
        const owner = ownerByObject.get(point);
        required(
          owner && node.prefix === owner.owner && mandatory.get(node.instance) === node.prefix,
          'Introduction is not the fixed source owner',
        );
        required(
          !given.has(point) && !owners.has(point) && originalChecks.introductionMatches(source.snapshot, app, point),
          'Conflicting fixed construction ownership',
        );
        required(
          definitionParents(source.snapshot.points[point].definition).every(available),
          'Construction before its definition parents',
        );
        required(resolvePoint(source.snapshot, point), 'Invalid fixed construction');
        owners.set(point, { point, occurrence: node.id, application: app.id });
      }
      const used = new Set([
        ...bindingPoints(source.snapshot, app.binding),
        ...app.outputs.flatMap((claim) => claimPoints(source.snapshot, claim)),
      ]);
      const expectedObjects = [...used].filter((point) => !given.has(point) && !app.introduces.includes(point)).sort();
      required(
        work.key([...definitionOwners.keys()].sort()) === work.key(expectedObjects),
        'Definition roles differ from full-bundle point use',
      );
      for (const point of used) {
        work.take('work');
        required(app.introduces.includes(point) || available(point), 'Point absent from exact combined owner dependencies');
      }
      if (!checkedApplications.has(app.id)) {
        work.counters.applications++;
        if (work.counters.applications > work.cap.applications)
          throw new KernelStop('inconclusive', 'budget', 'Justified native application budget');
        originalChecks.checkApplicationIdentity(app);
        originalChecks.checkOriginalRuleBundle(
          source.snapshot,
          app,
          rule,
          mathematical.map((dependency) => rawPort(dependency.port).claim),
        );
        work.counters.originalChecks++;
        originalChecks.checkSourceApplication(source.snapshot, app);
        originalChecks.checkedConclusionKeys(app);
        for (const output of app.outputs) {
          work.take('work');
          work.counters.fullOutputs++;
          if (work.counters.fullOutputs > work.cap.outputs)
            throw new KernelStop('inconclusive', 'budget', 'Justified native output budget');
          required(holds(source.snapshot, output), 'False or undefined native conclusion');
        }
        checkedApplications.add(app.id);
      }
      if (work.counters.occurrences % 32 === 0) work.checkpoint(source);
    }
    required(
      materialized.candidate.applications.length === checkedApplications.size &&
        materialized.candidate.applications.every((id) => checkedApplications.has(id)),
      'Native payload set differs from combined graph',
    );
    const root = rawPort(witness.root),
      nativeRoot = nativeApp(root.node);
    required(root.descriptor.instance.outputs[witness.root.output].fact === source.goal, 'Changed exact raw native goal');
    const rootReference = {
      app: nativeRoot.id,
      output: witness.root.output,
      fact: factKey(nativeRoot.outputs[witness.root.output]),
    };
    required(work.key(materialized.candidate.root) === work.key(rootReference), 'Changed native root projection');
    const mathNodes = new Set<string>(),
      mathActive = new Set<string>(),
      mathApps: Application[] = [];
    function mathVisit(id: string): void {
      work.take('work');
      required(!mathActive.has(id), 'Cyclic native math projection');
      if (mathNodes.has(id)) return;
      const app = store[id];
      required(app && checkedApplications.has(id), 'Missing native math ancestor');
      mathActive.add(id);
      app.premises.forEach((reference) => mathVisit(reference.app));
      mathActive.delete(id);
      mathNodes.add(id);
      mathApps.push(app);
    }
    mathVisit(rootReference.app);
    const math: SectionGoalWitness = immutable({
      snapshot: source.snapshot.id,
      context,
      root: rootReference,
      applications: mathApps,
    });
    required(
      sectionGoalWitnessPolicy(source.snapshot, context).accept(source.snapshot, math),
      'Original math-ancestry goal policy rejected candidate',
    );
    const resourceSet = new Set(source.resources.map((resource) => resource.id)),
      usedResources = new Set<string>();
    for (const [id, outputs] of activeOutputs)
      for (const output of outputs)
        for (const resource of descriptors.get(nodes.get(id)!.instance)!.instance.outputs[output].resources) {
          work.take('work');
          required(resourceSet.has(resource), 'Foreign source work atom');
          usedResources.add(resource);
        }
    work.checkpoint(source);
    const view: JustifiedNativeSectionProgramView = Object.freeze({
      language: 'justified-math-definition-v1',
      sourceProfile: source.profile,
      source: work.source,
      task: source.task,
      snapshot: source.snapshot,
      context,
      registry: source.registry,
      witness,
      performed: immutable(performed),
      occurrences: materialized.occurrences,
      applications: Object.freeze([...checkedApplications].map((id) => store[id])),
      store,
      math,
      owners: immutable([...owners.values()]),
      usedResources: Object.freeze([...usedResources].sort()),
      height: Math.max(heights.get(witness.root.occurrence)!, ...performed.map((port) => heights.get(port.occurrence)!)),
      methodQualification: 'not-certified-by-native-kernel',
      publication: 'not-certified-by-native-kernel',
    });
    const program = Object.freeze({}) as CheckedJustifiedNativeSectionProgram;
    receipts.set(program, { view, frame: source });
    return Object.freeze({ status: 'checked', program, stats: work.stats() });
  } catch (error) {
    // A changed or expired source is never reported as a negative about a wire or paid set.
    if (op && frame) {
      try {
        op.read(frame);
      } catch (currentError) {
        error = currentError;
      }
    }
    return refusal(error, op ? op.stats() : emptyStats);
  }
}

/** Durable source authentication uses only this observation's budget, never the issuing job deadline. */
export function justifiedNativeSectionProgramView(
  program: CheckedJustifiedNativeSectionProgram,
  options: Omit<JustifiedNativeSectionProgramRequest, 'source' | 'witness'> = {},
): JustifiedNativeSectionProgramView {
  const entry = receipts.get(program);
  if (!entry) throw new KernelStop('unsupported', 'binding-changed', 'Unknown justified native program');
  const work = new Operation(entry.view.source, options);
  work.read(entry.frame);
  return entry.view;
}
