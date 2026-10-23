/** Authenticated finite fixed-owner worlds; reserved plans are distinct from newly requested checked actions. */
import type {
  QualifiedDemandContext,
  QualifiedPrefixOccurrence,
  QualifiedPrefixPort,
  QualifiedRawRule,
  QualifiedRawPort,
} from '../claim/qualifiedDemand';
import type { QualifiedConcreteWitness } from '../claim/qualifiedDemandWitness';
import type {
  Application,
  ApplicationStore,
  Candidate,
  Claim,
  PointDefinition,
  ProofContext,
  ProofSnapshot,
  RuleBinding,
  RuleRegistry,
} from '../claim/types';
import type { NativeBoxProgramObservation, NativeBoxProgramSource } from './nativeBoxProgramSource';
import type { PreparedSectionTask } from './prepare';

type QualifiedNativeFixedDefinition = Extract<PointDefinition, { kind: 'midpoint' | 'division' }>;
interface QualifiedNativeFixedOwnerDescriptor {
  readonly instance: QualifiedRawRule;
  readonly binding: RuleBinding;
  readonly inputs: readonly Claim[];
  readonly outputs: readonly Claim[];
  readonly introduces: readonly string[];
}
interface QualifiedNativeFixedOwner {
  readonly object: string;
  readonly definition: QualifiedNativeFixedDefinition;
  readonly owner: string;
  readonly witnessOutput: number;
}
export interface QualifiedNativeFixedOwnerSourceView {
  readonly profile: 'qualified-native-fixed-owner-v1';
  readonly task: PreparedSectionTask;
  readonly snapshot: ProofSnapshot;
  readonly context: ProofContext;
  readonly registry: RuleRegistry;
  readonly frame: QualifiedDemandContext;
  readonly descriptors: readonly QualifiedNativeFixedOwnerDescriptor[];
  readonly owners: readonly QualifiedNativeFixedOwner[];
  readonly sealedOccurrences: readonly QualifiedPrefixOccurrence[];
  readonly performed: readonly QualifiedPrefixPort[];
  readonly definitions: readonly {
    readonly instance: string;
    readonly dependencies: readonly {
      readonly kind: 'definition';
      readonly object: string;
      readonly fact: string;
      readonly pin: QualifiedPrefixPort;
      readonly demands: readonly string[];
    }[];
  }[];
  readonly mandatoryPins: readonly { readonly instance: string; readonly occurrence: string }[];
  readonly use: readonly { readonly object: string; readonly ports: readonly QualifiedRawPort[] }[];
  readonly goal: string;
  readonly resources: readonly { readonly id: string; readonly weight: number }[];
  readonly depth: number;
  readonly coverage: {
    readonly constructors: 'fixed-given-endpoint-midpoint-or-interior-rational-division-v1';
    readonly language: 'declared-finite-original-checked-descriptors';
    readonly worlds: 'one-exact-fixed-owner-world';
    readonly geometry: 'not-all-geometry';
    readonly metric: 'captured-ground-rule-count-v1';
    readonly currentC: 'not-equivalent';
  };
}
declare const sourceBrand: unique symbol;
export interface QualifiedNativeFixedOwnerSource {
  readonly [sourceBrand]: true;
}
export type QualifiedNativeFixedOwnerObservation = NativeBoxProgramObservation;
export type QualifiedNativeFixedOwnerSourceResult =
  | {
      readonly status: 'ready';
      readonly source: QualifiedNativeFixedOwnerSource;
      readonly view: QualifiedNativeFixedOwnerSourceView;
      readonly stats: { readonly work: number; readonly bytes: number };
    }
  | {
      readonly status: 'unsupported' | 'inconclusive';
      readonly reasonCode: 'binding-changed' | 'budget' | 'profile-outside' | 'not-admitted';
      readonly reason: string;
      readonly stats: { readonly work: number; readonly bytes: number };
    };
export interface QualifiedNativeFixedOwnerSourceRequest {
  readonly base: NativeBoxProgramSource;
  readonly constructions: readonly {
    readonly definition: QualifiedNativeFixedDefinition;
    readonly performed?: boolean; /* A new requested original-checked action, never imported history. */
  }[];
  /** Exact finite source recipe declarations; original stock checkers derive all full outputs. */
  readonly extensions?: readonly { readonly binding: RuleBinding; readonly hypotheses: readonly QualifiedRawPort[] }[];
}
import { auxiliaryId, factKey, freezeSnapshot, hasSnapshotIdentity, immutable } from '../claim/identity';
import { ruleAllowed } from '../claim/policy';
import { bindingPoints } from '../claim/replay';
import { claimPoints, holds } from '../claim/truth';
import { radAsRat } from '../../math/rad';
import { freezeConstructorCatalogue } from '../planning/constructorCatalogue';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { SECTION_RULES } from './registry';
import { nativeBoxProgramSourceDescriptorView, nativeBoxProgramSourceStats } from './nativeBoxProgramSource';
import {
  createNativeProgramPayloadInterner,
  nativeProgramRawKey,
  NativeProgramInterruption,
  NATIVE_BOX_PROGRAM_RULE_IDS,
} from './nativeProgramCatalogue';
import type { PointRecord } from '../claim/types';
export const QUALIFIED_NATIVE_FIXED_OWNER_LIMITS = Object.freeze({ work: 2_000_000, bytes: 32 * 1024 * 1024 });
const sourceCallbacks = () => [
  nativeBoxProgramSourceDescriptorView,
  nativeBoxProgramSourceStats,
  ruleAllowed,
  holds,
  auxiliaryId,
  freezeSnapshot,
  freezeConstructorCatalogue,
  bindingPoints,
  claimPoints,
  radAsRat,
  hasSnapshotIdentity,
  immutable,
  nativeProgramRawKey,
  createNativeProgramPayloadInterner,
];
const originalCallbacks = sourceCallbacks();
function assertOriginalSource(): void {
  if (sourceCallbacks().some((callback, index) => callback !== originalCallbacks[index]))
    throw new SourceStop('unsupported', 'binding-changed', 'Original fixed-owner source helper changed');
}
const owners = new WeakMap<
  QualifiedNativeFixedOwnerSource,
  {
    readonly base: NativeBoxProgramSource;
    readonly view: QualifiedNativeFixedOwnerSourceView;
    readonly stats: { work: number; bytes: number };
  }
>();
let worldRevision = 0;
class SourceStop extends Error {
  constructor(
    readonly status: 'unsupported' | 'inconclusive',
    readonly reasonCode: 'binding-changed' | 'budget' | 'profile-outside' | 'not-admitted',
    message: string,
  ) {
    super(message);
  }
}
function required(condition: unknown, message: string, reasonCode: SourceStop['reasonCode'] = 'not-admitted'): asserts condition {
  if (!condition) throw new SourceStop('unsupported', reasonCode, message);
}
function fields<T extends object>(value: T, requiredFields: readonly string[], optional: readonly string[] = []): T {
  required(
    value && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype,
    'Expected fixed-owner data record',
  );
  const keys = Reflect.ownKeys(value),
    copy: Record<string, unknown> = {};
  required(
    keys.length <= requiredFields.length + optional.length &&
      keys.every((field) => typeof field === 'string' && (requiredFields.includes(field) || optional.includes(field))) &&
      requiredFields.every((field) => keys.includes(field)),
    'Unknown fixed-owner data field',
  );
  for (const field of keys) {
    const d = Object.getOwnPropertyDescriptor(value, field)!;
    required(typeof field === 'string' && 'value' in d, 'Fixed-owner data accessors are unsupported');
    Object.defineProperty(copy, field, { value: d.value, enumerable: true });
  }
  return Object.freeze(copy) as T;
}
function observation(value: QualifiedNativeFixedOwnerObservation): QualifiedNativeFixedOwnerObservation {
  const result = fields(value, [], ['checkpoint', 'limits']);
  required(result.checkpoint === undefined || typeof result.checkpoint === 'function', 'Invalid fixed-owner checkpoint');
  return Object.freeze({
    ...(result.checkpoint ? { checkpoint: result.checkpoint } : {}),
    ...(result.limits ? { limits: Object.freeze({ ...fields(result.limits, [], ['work', 'bytes']) }) } : {}),
  });
}
function meter(stats: { work: number; bytes: number }, options: QualifiedNativeFixedOwnerObservation) {
  const cap = { ...QUALIFIED_NATIVE_FIXED_OWNER_LIMITS, ...options.limits },
    start = { ...stats };
  for (const name of ['work', 'bytes'] as const)
    required(
      Number.isSafeInteger(cap[name]) && cap[name] >= 0 && cap[name] <= QUALIFIED_NATIVE_FIXED_OWNER_LIMITS[name],
      'Invalid fixed-owner budget',
    );
  const take = (kind: 'work' | 'bytes', amount = 1) => {
    if (!Number.isSafeInteger(amount) || amount < 0 || amount > cap[kind] - (stats[kind] - start[kind]))
      throw new SourceStop('inconclusive', 'budget', `Fixed-owner ${kind} limit`);
    stats[kind] += amount;
  };
  const key = (value: unknown) =>
    nativeProgramRawKey(value, () => take('work'), {
      reserve: (amount) => take('bytes', amount),
      maxArray: 16384,
      maxFields: 128,
      maxString: 1024 * 1024,
      allowNativeBigInt: true,
    });
  const copy = <T>(value: T): T => {
    key(value);
    return immutable(value);
  };
  return { take, key, copy, remaining: (kind: 'work' | 'bytes') => cap[kind] - (stats[kind] - start[kind]) };
}
function failed(
  error: unknown,
  stats: { work: number; bytes: number },
): Exclude<QualifiedNativeFixedOwnerSourceResult, { status: 'ready' }> {
  return Object.freeze({
    status:
      error instanceof SourceStop
        ? error.status
        : error instanceof NativeProgramInterruption && error.status === 'inconclusive'
          ? 'inconclusive'
          : 'unsupported',
    reasonCode:
      error instanceof SourceStop
        ? error.reasonCode
        : error instanceof NativeProgramInterruption && error.status === 'inconclusive'
          ? 'budget'
          : 'not-admitted',
    reason: error instanceof Error ? error.message : String(error),
    stats: Object.freeze({ ...stats }),
  });
}
function baseRead(base: NativeBoxProgramSource, options: QualifiedNativeFixedOwnerObservation, work: ReturnType<typeof meter>) {
  assertOriginalSource();
  let before: ReturnType<typeof nativeBoxProgramSourceStats>;
  try {
    before = nativeBoxProgramSourceStats(base);
  } catch {
    throw new SourceStop('unsupported', 'binding-changed', 'Foreign original native source');
  }
  const result = nativeBoxProgramSourceDescriptorView(base, {
    checkpoint: options.checkpoint,
    limits: { work: work.remaining('work'), bytes: work.remaining('bytes') },
  });
  work.take('work', result.stats.work - before.work);
  work.take('bytes', result.stats.bytes - before.bytes);
  if (result.status !== 'ready')
    throw new SourceStop(
      result.status,
      result.reasonCode === 'binding-changed'
        ? 'binding-changed'
        : result.status === 'inconclusive'
          ? 'budget'
          : result.reasonCode === 'profile-outside'
            ? 'profile-outside'
            : 'not-admitted',
      result.reason,
    );
  assertOriginalSource();
  return result;
}

const fixedRuleIds: ReadonlySet<string> = new Set([
  ...NATIVE_BOX_PROGRAM_RULE_IDS,
  'construction.midpoint',
  'construction.division',
  'incidence.affine',
  'section.division-scale',
  'section.collinear-directions',
  'section.noncollinear-transfer',
  'metric.division-length',
]);
function originalCheck(snapshot: ProofSnapshot, context: ProofContext, binding: RuleBinding, inputs: readonly Claim[]) {
  required(fixedRuleIds.has(binding.kind), 'Rule is outside the finite native division profile', 'profile-outside');
  const rule = SECTION_RULES.find((entry) => entry.id === binding.kind);
  required(rule && ruleAllowed(rule, context), 'Fixed-owner rule is outside the original curriculum');
  const result = rule.check(snapshot, binding, inputs);
  required(
    result && result.outputs.length > 0 && result.outputs.every((claim) => holds(snapshot, claim)),
    'Original rule does not check in the fixed-owner world',
  );
  return { rule, result };
}
function current(
  frame: { readonly base: NativeBoxProgramSource; readonly view: QualifiedNativeFixedOwnerSourceView },
  options: QualifiedNativeFixedOwnerObservation,
  work: ReturnType<typeof meter>,
) {
  baseRead(frame.base, options, work);
  work.take('work');
  required(
    hasSnapshotIdentity(frame.view.snapshot) && SECTION_AUTHORITY.validate(frame.view.snapshot),
    'Fixed-owner source is no longer admitted',
    'binding-changed',
  );
  required(
    frame.view.snapshot.section?.goalCorners.length === 0,
    'Constructed boundary corners need their original mathematical ancestry profile',
    'profile-outside',
  );
}
export function createQualifiedNativeFixedOwnerSource(
  request: QualifiedNativeFixedOwnerSourceRequest,
  options: QualifiedNativeFixedOwnerObservation = {},
): QualifiedNativeFixedOwnerSourceResult {
  const stats = { work: 0, bytes: 0 };
  try {
    assertOriginalSource();
    request = fields(request, ['base', 'constructions'], ['extensions']);
    options = observation(options);
    const work = meter(stats, options),
      constructions = work.copy(request.constructions),
      extensions = work.copy(request.extensions ?? []),
      base = baseRead(request.base, options, work);
    required(
      Array.isArray(constructions) && constructions.length <= 8 && Array.isArray(extensions) && extensions.length <= 256,
      'Fixed-owner finite source envelope',
      'profile-outside',
    );
    required(
      base.view.task.plans.length === 1 && base.view.task.input?.route === undefined && base.view.task.plans[0].recipe.route === undefined,
      'One original unrouted native source required',
      'profile-outside',
    );
    const original = base.view.snapshot,
      auxiliaries: Record<string, PointRecord & { readonly origin: 'auxiliary' }> = {},
      declared: { object: string; definition: QualifiedNativeFixedDefinition; performed: boolean }[] = [];
    for (const raw of constructions) {
      const item = fields(raw, ['definition'], ['performed']),
        definition = fields(item.definition, item.definition.kind === 'midpoint' ? ['kind', 'a', 'b'] : ['kind', 'a', 'b', 't']);
      required(
        (definition.kind === 'midpoint' || definition.kind === 'division') &&
          (item.performed === undefined || typeof item.performed === 'boolean'),
        'Unsupported fixed constructor request',
        'profile-outside',
      );
      required(
        definition.a !== definition.b &&
          original.points[definition.a]?.origin === 'given' &&
          original.points[definition.b]?.origin === 'given',
        'First fixed-owner constructors require distinct original given endpoints',
        'profile-outside',
      );
      if (definition.kind === 'division') {
        const ratio = radAsRat(definition.t);
        required(
          ratio && ratio.n > 0n && ratio.n < ratio.d,
          'First fixed division profile requires an interior rational parameter',
          'profile-outside',
        );
      }
      const object = auxiliaryId(definition);
      required(!original.points[object] && !auxiliaries[object], 'Duplicate exact fixed owner object');
      auxiliaries[object] = immutable({ origin: 'auxiliary', definition });
      declared.push({ object, definition, performed: item.performed === true });
    }
    const catalogue = freezeConstructorCatalogue(original, auxiliaries, []);
    required(catalogue.ok, 'Original constructor catalogue rejected the fixed world', 'profile-outside');
    const { id: _oldId, ...data } = original,
      snapshot = freezeSnapshot({ ...data, points: { ...original.points, ...auxiliaries }, constructors: catalogue.catalogue });
    required(SECTION_AUTHORITY.validate(snapshot), 'Original source rejects the extended fixed-owner snapshot');
    const descriptors: QualifiedNativeFixedOwnerDescriptor[] = [],
      byId = new Map<string, QualifiedNativeFixedOwnerDescriptor>(),
      resources = new Map<string, number>(),
      byFullDescriptor = new Map<string, QualifiedNativeFixedOwnerDescriptor>();
    const add = (entry: QualifiedNativeFixedOwnerDescriptor) => {
      required(!byId.has(entry.instance.id), 'Duplicate fixed raw descriptor');
      const identity = work.key({
          rule: entry.instance.rule,
          revision: entry.instance.revision,
          binding: entry.binding,
          inputs: entry.inputs,
          outputs: entry.outputs,
          introduces: entry.introduces,
        }),
        existing = byFullDescriptor.get(identity);
      if (existing) {
        byId.set(entry.instance.id, existing);
        return existing;
      }
      descriptors.push(entry);
      byId.set(entry.instance.id, entry);
      byFullDescriptor.set(identity, entry);
      for (const output of entry.instance.outputs) for (const resource of output.resources) resources.set(resource, 1);
      work.take('bytes', 128 + 32 * entry.inputs.length + 32 * entry.outputs.length);
      return entry;
    };
    for (const entry of base.descriptors) {
      work.take('work');
      const checked = originalCheck(snapshot, base.view.context, entry.binding, entry.inputs);
      required(
        work.key(checked.result) === work.key({ outputs: entry.outputs, introduces: [] }),
        'Retained base full bundle changes in the extended world',
      );
      add(
        immutable({
          binding: entry.binding,
          inputs: entry.inputs,
          outputs: checked.result.outputs,
          introduces: checked.result.introduces,
          instance: {
            id: entry.instance.id,
            rule: entry.instance.metadata.rule,
            revision: entry.instance.revision,
            binding: entry.instance.binding,
            metadata: work.key(entry.instance.metadata),
            hypotheses: entry.instance.hypotheses,
            outputs: entry.instance.outputs.map((fact, output) => ({
              fact,
              resources: [...new Set([...entry.instance.core, ...entry.instance.ports[output]])].sort(),
            })),
            introduces: [],
          },
        }),
      );
    }
    const fixed: QualifiedNativeFixedOwner[] = [],
      sealed: QualifiedPrefixOccurrence[] = [],
      performed: QualifiedPrefixPort[] = [],
      mandatoryPins: { instance: string; occurrence: string }[] = [];
    for (const [index, item] of declared.entries()) {
      const binding: RuleBinding =
        item.definition.kind === 'midpoint'
          ? { kind: 'construction.midpoint', point: item.object, a: item.definition.a, b: item.definition.b }
          : { kind: 'construction.division', point: item.object, a: item.definition.a, b: item.definition.b, t: item.definition.t };
      const checked = originalCheck(snapshot, base.view.context, binding, []);
      required(
        checked.result.introduces.length === 1 && checked.result.introduces[0] === item.object,
        'Original constructor introduces another object',
      );
      const instance = `fixed-owner:${index}`,
        owner = `sealed:${instance}`,
        outputs = checked.result.outputs.map((claim) => ({ fact: work.key(claim), resources: [`invoke:${instance}`] }));
      add(
        immutable({
          binding,
          inputs: [],
          outputs: checked.result.outputs,
          introduces: checked.result.introduces,
          instance: {
            id: instance,
            rule: binding.kind,
            revision: checked.rule.revision,
            binding: work.key(binding),
            metadata: work.key({ profile: 'fixed-owner-original-constructor-v1', object: item.object, definition: item.definition }),
            hypotheses: [],
            outputs,
            introduces: checked.result.introduces,
          },
        }),
      );
      fixed.push(immutable({ object: item.object, definition: item.definition, owner, witnessOutput: 0 }));
      sealed.push(immutable({ id: owner, instance, fullOutputs: outputs.map((output) => output.fact), dependencies: [] }));
      mandatoryPins.push({ instance, occurrence: owner });
      if (item.performed) performed.push({ occurrence: owner, output: 0 });
    }
    const extensionDemands: { binding: RuleBinding; facts: readonly Claim[] }[] = [];
    for (const [index, raw] of extensions.entries()) {
      const item = fields(raw, ['binding', 'hypotheses']);
      required(Array.isArray(item.hypotheses) && item.hypotheses.length <= 64, 'Ordered extension hypothesis envelope', 'profile-outside');
      const inputs: Claim[] = item.hypotheses.map((port: QualifiedRawPort) => {
        const ref = fields(port, ['instance', 'output']),
          entry = byId.get(ref.instance);
        required(
          entry && Number.isSafeInteger(ref.output) && ref.output >= 0 && ref.output < entry.outputs.length,
          'Foreign extension hypothesis port',
        );
        return entry.outputs[ref.output];
      });
      const checked = originalCheck(snapshot, base.view.context, item.binding, inputs);
      required(
        checked.result.introduces.length === 0,
        'Alternative constructors are excluded before fixed-world compilation',
        'profile-outside',
      );
      const instance = `fixed-extension:${index}`,
        outputs = checked.result.outputs.map((claim) => ({
          fact: work.key(claim),
          resources: item.binding.kind === 'source.admit' ? [] : [`invoke:${instance}`],
        }));
      add(
        immutable({
          binding: item.binding,
          inputs,
          outputs: checked.result.outputs,
          introduces: [],
          instance: {
            id: instance,
            rule: item.binding.kind,
            revision: checked.rule.revision,
            binding: work.key(item.binding),
            metadata: work.key({ profile: 'fixed-owner-declared-extension-v1' }),
            hypotheses: inputs.map((claim) => work.key(claim)),
            outputs,
            introduces: [],
          },
        }),
      );
      extensionDemands.push({ binding: item.binding, facts: inputs });
    }
    const ownerByObject = new Map(fixed.map((owner) => [owner.object, owner])),
      definitions: QualifiedNativeFixedOwnerSourceView['definitions'][number][] = [],
      use: QualifiedNativeFixedOwnerSourceView['use'][number][] = [];
    for (const entry of descriptors) {
      work.take('work');
      const requiredObjects = [
        ...new Set([...bindingPoints(snapshot, entry.binding), ...entry.outputs.flatMap((claim) => claimPoints(snapshot, claim))]),
      ];
      const dependencies = requiredObjects
        .filter((point) => !entry.introduces.includes(point) && snapshot.points[point]?.origin !== 'given')
        .sort()
        .map((object) => {
          const owner = ownerByObject.get(object);
          required(owner, 'Auxiliary full-bundle use has no fixed owner');
          const sealedOwner = sealed.find((node) => node.id === owner.owner)!;
          return {
            kind: 'definition' as const,
            object,
            fact: byId.get(sealedOwner.instance)!.instance.outputs[owner.witnessOutput].fact,
            pin: { occurrence: owner.owner, output: owner.witnessOutput },
            demands: [],
          };
        });
      required(
        requiredObjects.every((point) => snapshot.points[point]),
        'Original binding or output mentions an unknown object',
      );
      if (dependencies.length) definitions.push({ instance: entry.instance.id, dependencies });
    }
    for (const owner of fixed) {
      const ports = descriptors.flatMap((entry) =>
        entry.outputs.flatMap((claim, output) =>
          [...claimPoints(snapshot, claim), ...entry.inputs.flatMap((input) => claimPoints(snapshot, input))].includes(owner.object)
            ? [{ instance: entry.instance.id, output }]
            : [],
        ),
      );
      use.push({ object: owner.object, ports });
    }
    const selected = base.view.task.plans[0],
      recipe = {
        ...selected.recipe,
        auxiliaries,
        demands: [
          ...selected.recipe.demands,
          ...declared.map((item) => ({
            binding: byId.get(sealed.find((node) => node.id === ownerByObject.get(item.object)!.owner)!.instance)!.binding,
            facts: [],
          })),
          ...extensionDemands,
        ],
        ruleIds: [...new Set([...selected.recipe.ruleIds, ...descriptors.map((entry) => entry.binding.kind)])],
      };
    const task: PreparedSectionTask = immutable({
      ...base.view.task,
      plans: [{ ...selected, recipe, snapshot, limits: { auxiliaries: declared.length, goalCorners: 0 } }],
    });
    const frame: QualifiedDemandContext = immutable({
      source: `qualified-fixed-source:${++worldRevision}`,
      world: work.key({
        snapshot,
        constructors: fixed,
        descriptors: descriptors.map((entry) => entry.instance),
        sealedOccurrences: sealed,
        declarations: base.view.rawCatalogue.metadata.declarations,
        scope: 'qualified-native-fixed-owner-v1',
      }),
      proof: work.key(base.view.context),
      declarations: work.key(base.view.rawCatalogue.metadata.declarations),
    });
    const viewData: Omit<QualifiedNativeFixedOwnerSourceView, 'registry'> = immutable({
      profile: 'qualified-native-fixed-owner-v1',
      task,
      snapshot,
      context: base.view.context,
      frame,
      descriptors,
      owners: fixed,
      sealedOccurrences: sealed,
      performed,
      definitions,
      mandatoryPins,
      use,
      goal: base.view.rawCatalogue.roots[0],
      resources: [...resources].map(([id, weight]) => ({ id, weight })),
      depth: base.view.rawCatalogue.depth_limit,
      coverage: {
        constructors: 'fixed-given-endpoint-midpoint-or-interior-rational-division-v1',
        language: 'declared-finite-original-checked-descriptors',
        worlds: 'one-exact-fixed-owner-world',
        geometry: 'not-all-geometry',
        metric: 'captured-ground-rule-count-v1',
        currentC: 'not-equivalent',
      },
    });
    const view: QualifiedNativeFixedOwnerSourceView = Object.freeze({ ...viewData, registry: base.view.registry });
    current({ base: request.base, view }, options, work);
    const source = Object.freeze({}) as QualifiedNativeFixedOwnerSource;
    owners.set(source, { base: request.base, view, stats });
    return Object.freeze({ status: 'ready', source, view, stats: Object.freeze({ ...stats }) });
  } catch (error) {
    return failed(error, stats);
  }
}
export function qualifiedNativeFixedOwnerSourceView(
  source: QualifiedNativeFixedOwnerSource,
  options: QualifiedNativeFixedOwnerObservation = {},
):
  | Omit<Extract<QualifiedNativeFixedOwnerSourceResult, { status: 'ready' }>, 'source'>
  | Exclude<QualifiedNativeFixedOwnerSourceResult, { status: 'ready' }> {
  const frame = owners.get(source),
    stats = frame?.stats ?? { work: 0, bytes: 0 };
  try {
    assertOriginalSource();
    options = observation(options);
    const work = meter(stats, options);
    required(frame, 'Foreign fixed-owner source handle', 'binding-changed');
    current(frame, options, work);
    return Object.freeze({ status: 'ready', view: frame.view, stats: Object.freeze({ ...stats }) });
  } catch (error) {
    return failed(error, stats);
  }
}
export function materializeQualifiedNativeFixedOwnerWitness(
  source: QualifiedNativeFixedOwnerSource,
  witness: QualifiedConcreteWitness,
  options: QualifiedNativeFixedOwnerObservation = {},
):
  | {
      readonly status: 'candidate-ready';
      readonly candidate: Candidate;
      readonly store: ApplicationStore;
      readonly occurrences: readonly { readonly occurrence: string; readonly application: string }[];
      readonly stats: { readonly work: number; readonly bytes: number };
    }
  | Exclude<QualifiedNativeFixedOwnerSourceResult, { status: 'ready' }> {
  const frame = owners.get(source),
    stats = frame?.stats ?? { work: 0, bytes: 0 };
  try {
    assertOriginalSource();
    options = observation(options);
    const work = meter(stats, options);
    required(frame, 'Foreign fixed-owner source handle', 'binding-changed');
    witness = work.copy(witness);
    current(frame, options, work);
    fields(witness, ['identity', 'root', 'occurrences']);
    required(
      Array.isArray(witness.occurrences) && witness.occurrences.length <= 4096,
      'Fixed-owner occurrence envelope',
      'profile-outside',
    );
    const raw = new Map(frame.view.descriptors.map((entry) => [entry.instance.id, entry])),
      nodes = new Map<string, QualifiedConcreteWitness['occurrences'][number]>(),
      fixed = new Map(frame.view.sealedOccurrences.map((node) => [node.id, node])),
      pinned = new Map<string, string>();
    for (const node of witness.occurrences) {
      fields(node, ['id', 'instance', 'dependencies'], ['prefix']);
      required(
        typeof node.id === 'string' &&
          node.id.length > 0 &&
          !nodes.has(node.id) &&
          raw.has(node.instance) &&
          Array.isArray(node.dependencies),
        'Foreign fixed-owner occurrence',
      );
      nodes.set(node.id, node);
      if (node.prefix !== undefined) {
        required(fixed.has(node.prefix) && !pinned.has(node.prefix), 'Foreign or repeated fixed occurrence');
        pinned.set(node.prefix, node.id);
      }
    }
    const port = (value: QualifiedConcreteWitness['root']) => {
      fields(value, ['occurrence', 'output']);
      const node = nodes.get(value.occurrence),
        entry = node && raw.get(node.instance);
      required(
        node && entry && Number.isSafeInteger(value.output) && value.output >= 0 && value.output < entry.outputs.length,
        'Unknown fixed-owner evidence port',
      );
      return { node, entry };
    };
    const forced = new Map(frame.view.mandatoryPins.map((pin) => [pin.instance, pin.occurrence]));
    for (const node of nodes.values()) {
      work.take('work');
      const entry = raw.get(node.instance)!;
      if (entry.introduces.length)
        required(node.prefix === forced.get(node.instance), 'Introducing occurrence is not the exact fixed owner');
      if (node.prefix !== undefined) required(node.instance === fixed.get(node.prefix)!.instance, 'Changed fixed owner raw descriptor');
      const mathematical = node.dependencies.filter((child) => child.kind === 'math');
      required(
        mathematical.length === entry.inputs.length && mathematical.every((child, role) => child.role === role),
        'Changed ordered stock hypotheses',
      );
      for (const [role, child] of mathematical.entries())
        required(
          port(child.port).entry.instance.outputs[child.port.output].fact === entry.instance.hypotheses[role],
          'Changed exact raw mathematical premise',
        );
      const actual = node.dependencies.filter((child) => child.kind === 'definition'),
        expected = frame.view.definitions.find((item) => item.instance === node.instance)?.dependencies ?? [];
      required(
        actual.length === expected.length && node.dependencies.every((child) => child.kind === 'math' || child.kind === 'definition'),
        'Unexpected fixed-owner dependency class',
      );
      for (const dependency of expected) {
        const matches = actual.filter((child) => child.object === dependency.object);
        required(matches.length === 1, 'Missing or duplicate exact definition role');
        const child = matches[0],
          target = port(child.port);
        required(
          target.node.prefix === dependency.pin.occurrence &&
            child.port.output === dependency.pin.output &&
            target.entry.instance.outputs[child.port.output].fact === dependency.fact,
          'Wrong fixed owner definition token',
        );
      }
    }
    for (const performed of frame.view.performed) required(pinned.has(performed.occurrence), 'Missing newly performed constructor history');
    const history = frame.view.performed.map((value) => ({ occurrence: pinned.get(value.occurrence)!, output: value.output })),
      colors = new Map<string, number>(),
      heights = new Map<string, number>(),
      ordered: string[] = [];
    function visit(value: QualifiedConcreteWitness['root']): void {
      work.take('work');
      const { node } = port(value);
      required(colors.get(node.id) !== 1, 'Cyclic justified occurrence graph');
      if (colors.get(node.id) === 2) return;
      colors.set(node.id, 1);
      for (const dependency of node.dependencies) visit(dependency.port);
      const height = 1 + Math.max(0, ...node.dependencies.map((dependency) => heights.get(dependency.port.occurrence)!));
      required(height <= frame!.view.depth, 'Fixed-owner graph exceeds full declared depth');
      heights.set(node.id, height);
      colors.set(node.id, 2);
      ordered.push(node.id);
    }
    visit(witness.root);
    history.forEach(visit);
    required(colors.size === nodes.size, 'Unreachable fixed-owner witness padding');
    required(
      port(witness.root).entry.instance.outputs[witness.root.output].fact === frame.view.goal,
      'Changed exact fixed-owner section goal',
    );
    const interner = createNativeProgramPayloadInterner(work.take),
      native = new Map<string, Application>();
    for (const id of ordered) {
      const node = nodes.get(id)!,
        entry = raw.get(node.instance)!,
        premises = node.dependencies
          .filter((child) => child.kind === 'math')
          .map((child) => {
            const app = native.get(child.port.occurrence)!;
            return { app: app.id, output: child.port.output, fact: factKey(app.outputs[child.port.output]) };
          });
      const payload = immutable({
        snapshot: frame.view.snapshot.id,
        rule: entry.binding.kind,
        revision: entry.instance.revision as Application['revision'],
        binding: entry.binding,
        premises,
        outputs: entry.outputs,
        introduces: entry.introduces,
      });
      native.set(id, interner.intern(payload).application);
    }
    const rootApplication = native.get(witness.root.occurrence)!,
      root = { app: rootApplication.id, output: witness.root.output, fact: factKey(rootApplication.outputs[witness.root.output]) },
      applications = interner.applications();
    current(frame, options, work);
    return immutable({
      status: 'candidate-ready',
      candidate: { root, applications: applications.map((app) => app.id).sort() },
      store: Object.fromEntries(applications.map((app) => [app.id, app])),
      occurrences: [...native].map(([occurrence, app]) => ({ occurrence, application: app.id })),
      stats: { ...stats },
    });
  } catch (error) {
    return failed(error, stats);
  }
}
/** Cumulative observation only: this does not authenticate a source or grant a proof capability. */
export function qualifiedNativeFixedOwnerSourceStats(source: QualifiedNativeFixedOwnerSource): Readonly<{ work: number; bytes: number }> {
  const frame = owners.get(source);
  if (!frame) throw Error('Unknown fixed-owner source');
  return Object.freeze({ ...frame.stats });
}
