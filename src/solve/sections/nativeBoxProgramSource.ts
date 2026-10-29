/** Fresh current-input acquisition for one explicitly declared native-box producer language. */
import { createProofAgenda } from '../claim/agenda';
import { createFactIndex } from '../claim/factIndex';
import { factKey, immutable, isImmutableData, planeId, stableKey } from '../claim/identity';
import {
  createExtensibleInferenceWorkspace,
  inferenceWorkspaceGuardWork,
  isOwnedInferenceWorkspace,
  type InferenceWorkspace,
} from '../claim/inferenceWorkspace';
import { ruleAllowed } from '../claim/policy';
import { holds } from '../claim/truth';
import type { RuleProposal, Triple } from '../claim/types';
import { figureFaces } from '../claim/sectionTruth';
import { focusRules } from '../planning/focus';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { checkNativeBoxProgramSourceDeclarations, checkNativeBoxProgramTaskSource } from './nativeBoxProgramFrame';
import { sectionAreaValue } from './goalValue';
import {
  NativeProgramInterruption,
  compileNativeProgramCatalogue,
  materializeNativeProgramWire,
  nativeProgramRawKey,
  NATIVE_PROGRAM_CATALOGUE_LIMITS,
  NATIVE_PROGRAM_MATERIALIZE_LIMITS,
  NATIVE_BOX_PROGRAM_RULE_IDS,
  type NativeProgramCatalogue,
  type NativeProgramCase,
  type NativeProgramDescriptor,
  type NativeProgramMaterializationMode,
  type NativeProgramSourceRecords,
  type NativeProgramWire,
  type NativeProgramWitness,
  type NativeProgramMaterializationLimits,
} from './nativeProgramCatalogue';
import type { PreparedSectionTask } from './prepare';
import type { AreaCompositionHandle } from './areaProposalPool';
import { ownsSectionPlanMaterialization, sectionPlanAcquisitionSourceFrame, type SectionPlanAcquisition } from './planAcquisition';
import { SECTION_RULES } from './registry';
import { readNativeProgramQuantity, type NativeProgramQuantity } from './nativeProgramQuantity';
import { authenticateSectionArgumentSnapshot } from './argumentSource';
import { boundaryInventoryCycle, sectionBoundaryInventory } from '../rules/sectionBoundaryInventory';
import { prepareSectionSource } from './prepare';
import { createIncrementalSearch } from '../planning/incrementalSearch';
import { ordinaryDiscovery } from '../planning/ordinaryDiscovery';
import type { IncrementalGeometryCursor, IncrementalGeometryView } from '../rules/incrementalGeometry';
import { ordinarySourceChecks } from '../rules/ordinarySourceChecks';
import { sectionBoundaryProducer } from './boundaryProducer';
import { createCheckedFragmentScope } from '../claim/checkedFragments';

export const NATIVE_BOX_PROGRAM_PROFILE = 'native-box-diagonal-ground-v1' as const;
export const NATIVE_BOX_PROGRAM_SOURCE_LIMITS = Object.freeze({
  ...NATIVE_PROGRAM_CATALOGUE_LIMITS,
  proposals: 500_000,
  combinations: 500_000,
  expansions: 32_768,
  demands: 4096,
  inputFields: 65_536,
  inputBytes: 2 * 1024 * 1024,
});
export type NativeBoxProgramSourceLimits = { readonly [K in keyof typeof NATIVE_BOX_PROGRAM_SOURCE_LIMITS]: number };
export interface NativeBoxProgramSourceStats {
  readonly work: number;
  readonly bytes: number;
  readonly guardWork: number;
  readonly proposals: number;
  readonly combinations: number;
  readonly expansions: number;
  readonly checkerCalls: number;
  readonly facts: number;
  readonly templates: number;
  readonly rawAtoms: number;
  readonly rawCases: number;
}
type Stats = { -readonly [K in keyof NativeBoxProgramSourceStats]: number };
export interface NativeBoxProgramCoverage {
  readonly bindings: 'original-native-rule-domain' | 'declared-recipe-and-source-admits' | 'joined-recipe-demands-and-source-admits';
  readonly recipes?: readonly string[];
  readonly producers: 'open' | 'quiescent';
  readonly rawTuples: 'open' | 'complete';
  readonly worlds: 'one-exact-native-face-world';
  readonly constructors: 'zero-only';
  readonly geometry: 'not-all-geometry';
  readonly depth: 32;
}
type NativeBoxProgramSourceReason = 'profile-outside' | 'invalid-source' | 'binding-changed' | 'budget' | 'no-checked-root';
type Failure = {
  readonly status: 'unsupported' | 'inconclusive';
  readonly reasonCode: NativeBoxProgramSourceReason;
  readonly reason: string;
  readonly stats: NativeBoxProgramSourceStats;
  readonly coverage: NativeBoxProgramCoverage;
};
declare const sourceBrand: unique symbol;
export interface NativeBoxProgramSource {
  readonly [sourceBrand]: true;
}
export interface NativeBoxProgramSourceView {
  readonly task: PreparedSectionTask;
  /** Original proposals retained for provenance, never independently issued proof capabilities. */
  readonly bindingTasks?: readonly PreparedSectionTask[];
  readonly snapshot: NativeProgramSourceRecords['snapshot'];
  readonly context: NativeProgramSourceRecords['context'];
  readonly registry: NativeProgramSourceRecords['registry'];
  readonly rawCatalogue: NativeProgramCatalogue;
  readonly quantity: NativeProgramQuantity;
  readonly scope: typeof NATIVE_BOX_PROGRAM_PROFILE;
  readonly coverage: NativeBoxProgramCoverage;
}
export interface NativeBoxProgramObservation {
  /** Scheduling only. It is never retained as source validity. */
  readonly checkpoint?: () => boolean;
  readonly limits?: Partial<Pick<NativeBoxProgramSourceLimits, 'work' | 'bytes'>>;
}
type Frame = {
  readonly task: PreparedSectionTask;
  readonly workspace: InferenceWorkspace;
  readonly records: NativeProgramSourceRecords;
  readonly cases: readonly NativeProgramCase[];
  readonly view: NativeBoxProgramSourceView;
  readonly stats: Stats;
  descriptors?: readonly NativeProgramDescriptor[];
  readonly registryFrame: readonly {
    readonly object: object;
    readonly prototype: object | null;
    readonly descriptors: PropertyDescriptorMap;
  }[];
};
const sources = new WeakMap<NativeBoxProgramSource, Frame>();
const ORIGINAL_ACQUISITION = { frame: sectionPlanAcquisitionSourceFrame, owns: ownsSectionPlanMaterialization };

/** Native zero-constructor producers derive their carrier vocabulary from original faces, independently of metric plans. */
function nativeSourceTask(task: PreparedSectionTask): PreparedSectionTask {
  if (!task.ordinary || task.plans.length || !task.input) throw Error('Source-only native task required');
  const source = prepareSectionSource(task.input, 'section');
  if (source.status !== 'ready') throw Error('Original native section source unavailable');
  const planes = Object.fromEntries(
    figureFaces(source.base.figure!).map((face) => {
      const triple = face.slice(0, 3) as unknown as Triple;
      return [planeId(triple), { triple }];
    }),
  );
  const snapshot = authenticateSectionArgumentSnapshot(source, { auxiliaries: {}, goalCorners: [], planes });
  if (!snapshot) throw Error('Original native carrier vocabulary is invalid');
  return immutable({ ...task, source, ordinary: { ...task.ordinary, source: snapshot } });
}
const coverage = (
  producers: NativeBoxProgramCoverage['producers'] = 'open',
  rawTuples: NativeBoxProgramCoverage['rawTuples'] = 'open',
  recipes?: readonly string[],
): NativeBoxProgramCoverage =>
  Object.freeze({
    bindings: recipes ? 'joined-recipe-demands-and-source-admits' : 'declared-recipe-and-source-admits',
    ...(recipes ? { recipes } : {}),
    producers,
    rawTuples,
    worlds: 'one-exact-native-face-world',
    constructors: 'zero-only',
    geometry: 'not-all-geometry',
    depth: 32,
  });
const emptyStats = (): Stats => ({
  work: 0,
  bytes: 0,
  guardWork: 0,
  proposals: 0,
  combinations: 0,
  expansions: 0,
  checkerCalls: 0,
  facts: 0,
  templates: 0,
  rawAtoms: 0,
  rawCases: 0,
});
class SourceStop extends Error {
  constructor(
    readonly status: 'unsupported' | 'inconclusive',
    readonly reasonCode: NativeBoxProgramSourceReason,
    reason: string,
  ) {
    super(reason);
  }
}
function requireSource(condition: unknown, reason: string, code: NativeBoxProgramSourceReason = 'invalid-source'): asserts condition {
  if (!condition) throw new SourceStop('unsupported', code, reason);
}
function failure(error: unknown, stats: Stats, scope: NativeBoxProgramCoverage): Failure {
  return immutable({
    status:
      error instanceof SourceStop || error instanceof NativeProgramInterruption
        ? error.status === 'inconclusive'
          ? 'inconclusive'
          : 'unsupported'
        : 'unsupported',
    reasonCode:
      error instanceof SourceStop
        ? error.reasonCode
        : error instanceof NativeProgramInterruption && error.status === 'inconclusive'
          ? 'budget'
          : 'invalid-source',
    reason: error instanceof Error ? error.message : String(error),
    stats: { ...stats },
    coverage: scope,
  });
}
function limits<T extends Record<string, number>>(
  defaults: T,
  overrides: Partial<{ [K in keyof T]: number }> = {},
): { [K in keyof T]: number } {
  const result = { ...defaults, ...overrides };
  for (const key of Object.keys(result))
    requireSource(
      Object.hasOwn(defaults, key) && Number.isSafeInteger(result[key]) && result[key] >= 0 && result[key] <= defaults[key],
      'Invalid source resource limit',
    );
  return result;
}
function meter(stats: Stats, limit: Pick<NativeBoxProgramSourceLimits, 'work' | 'bytes'>) {
  const start = { work: stats.work, bytes: stats.bytes };
  return (kind: 'work' | 'bytes', amount = 1) => {
    if (!Number.isSafeInteger(amount) || amount < 0 || amount > limit[kind] - (stats[kind] - start[kind]))
      throw new SourceStop('inconclusive', 'budget', `Source ${kind} limit`);
    stats[kind] += amount;
  };
}
function registryFrame() {
  const result: { object: object; prototype: object | null; descriptors: PropertyDescriptorMap }[] = [],
    seen = new WeakSet<object>();
  const visit = (value: unknown) => {
    if (!value || typeof value !== 'object' || seen.has(value)) return;
    seen.add(value);
    const descriptors = Object.getOwnPropertyDescriptors(value);
    result.push({ object: value, prototype: Object.getPrototypeOf(value), descriptors });
    for (const descriptor of Object.values(descriptors)) if ('value' in descriptor) visit(descriptor.value);
  };
  visit(SECTION_RULES);
  return result;
}
const ORIGINAL_REGISTRY_FRAME = registryFrame();
const ORIGINAL_AUTHORITY = { validate: SECTION_AUTHORITY.validate, goalCorner: SECTION_AUTHORITY.goalCorner, holds };
function originalAuthority() {
  requireSource(
    SECTION_AUTHORITY.validate === ORIGINAL_AUTHORITY.validate &&
      SECTION_AUTHORITY.goalCorner === ORIGINAL_AUTHORITY.goalCorner &&
      holds === ORIGINAL_AUTHORITY.holds,
    'Changed original source authority',
    'binding-changed',
  );
}
function current(frame: Pick<Frame, 'workspace' | 'registryFrame'>, stats: Stats, take: ReturnType<typeof meter>) {
  originalAuthority();
  const amount = inferenceWorkspaceGuardWork(frame.workspace);
  take('work', amount);
  stats.guardWork += amount;
  requireSource(isOwnedInferenceWorkspace(frame.workspace), 'Changed source workspace', 'binding-changed');
  for (const { object, prototype, descriptors } of frame.registryFrame) {
    const keys = Reflect.ownKeys(descriptors);
    take('work', keys.length + 1);
    stats.guardWork += keys.length + 1;
    requireSource(
      Object.getPrototypeOf(object) === prototype && Reflect.ownKeys(object).length === keys.length,
      'Changed original registry',
      'binding-changed',
    );
    for (const key of keys) {
      const before = Reflect.get(descriptors, key) as PropertyDescriptor,
        after = Object.getOwnPropertyDescriptor(object, key);
      requireSource(
        after &&
          ['value', 'get', 'set', 'writable', 'enumerable', 'configurable'].every(
            (field) => Reflect.get(before, field) === Reflect.get(after, field),
          ),
        'Changed original rule metadata',
        'binding-changed',
      );
    }
  }
  requireSource(
    frame.workspace.matches(frame.workspace.snapshot, frame.workspace.context, frame.workspace.registry, SECTION_AUTHORITY),
    'Changed original source or checker',
    'binding-changed',
  );
}
function checkpoint(observation: NativeBoxProgramObservation, check: () => void) {
  check();
  if (observation.checkpoint) {
    const proceed = observation.checkpoint();
    check();
    if (!proceed) throw new SourceStop('inconclusive', 'budget', 'Source checkpoint stopped');
  }
}

export interface NativeBoxProgramRecipeBinding {
  readonly task: PreparedSectionTask;
  readonly handle: AreaCompositionHandle;
}

function captureRecipeBindings(value: unknown) {
  const fields = (object: unknown, names: readonly string[]): Record<string, unknown> => {
    requireSource(
      object && typeof object === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(object)),
      'Expected plain acquired recipe binding',
    );
    const keys = Reflect.ownKeys(object as object);
    requireSource(
      keys.length === names.length && keys.every((key) => typeof key === 'string' && names.includes(key)),
      'Unexpected acquired recipe binding fields',
    );
    const result: Record<string, unknown> = {};
    for (const name of names) {
      const field = Object.getOwnPropertyDescriptor(object, name);
      requireSource(field && 'value' in field && field.enumerable, 'Acquired recipe bindings require own data fields');
      result[name] = field.value;
    }
    return result;
  };
  const record = fields(value, ['acquisition', 'members']),
    tuple = record.members;
  requireSource(Array.isArray(tuple) && Object.getPrototypeOf(tuple) === Array.prototype, 'Expected an ordinary acquired recipe tuple');
  const keys = Reflect.ownKeys(tuple);
  requireSource(
    keys.length === 3 &&
      keys.every((key) => typeof key === 'string' && ['0', '1', 'length'].includes(key)) &&
      Object.getOwnPropertyDescriptor(tuple, 'length')?.value === 2,
    'Exactly two dense acquired recipe members required',
  );
  const read = (index: number) => {
    const entry = Object.getOwnPropertyDescriptor(tuple, String(index));
    requireSource(entry && 'value' in entry && entry.enumerable, 'Acquired recipe tuple cannot execute getters');
    const member = fields(entry.value, ['task', 'handle']);
    return Object.freeze({ task: member.task as PreparedSectionTask, handle: member.handle as AreaCompositionHandle });
  };
  return Object.freeze({ acquisition: record.acquisition as SectionPlanAcquisition, members: Object.freeze([read(0), read(1)]) });
}

export function createNativeBoxProgramSource(request: {
  readonly task: PreparedSectionTask;
  /** Explicit acquisition-owned joined demand language; never a claim that old proof languages are equivalent. */
  readonly bindings?: {
    readonly acquisition: SectionPlanAcquisition;
    readonly members: readonly [NativeBoxProgramRecipeBinding, NativeBoxProgramRecipeBinding];
  };
  readonly profile: typeof NATIVE_BOX_PROGRAM_PROFILE;
  readonly checkpoint?: () => boolean;
  readonly limits?: Partial<NativeBoxProgramSourceLimits>;
}):
  | {
      readonly status: 'ready';
      readonly source: NativeBoxProgramSource;
      readonly stats: NativeBoxProgramSourceStats;
      readonly coverage: NativeBoxProgramCoverage;
    }
  | Failure {
  const stats = emptyStats();
  let completed = coverage();
  try {
    const cap = limits(NATIVE_BOX_PROGRAM_SOURCE_LIMITS, request.limits),
      take = meter(stats, cap);
    requireSource(request.profile === NATIVE_BOX_PROGRAM_PROFILE, 'Unknown native program profile', 'profile-outside');
    let task = request.task;
    requireSource(task && isImmutableData(task), 'Owned immutable prepared task required');
    const origin = request.bindings === undefined ? undefined : captureRecipeBindings(request.bindings);
    const acquisition = origin?.acquisition;
    const members = origin?.members;
    requireSource(
      !members || members.every((member) => member.task && isImmutableData(member.task)),
      'Owned immutable recipe members required',
    );
    requireSource(!members || (members[0].task === task && members[1].task !== task), 'Invalid primary or repeated recipe member');
    const checkAcquisition = () => {
      if (!members) return;
      requireSource(
        sectionPlanAcquisitionSourceFrame === ORIGINAL_ACQUISITION.frame && ownsSectionPlanMaterialization === ORIGINAL_ACQUISITION.owns,
        'Changed acquisition authority',
        'binding-changed',
      );
      let owned: ReturnType<typeof sectionPlanAcquisitionSourceFrame>;
      try {
        owned = ORIGINAL_ACQUISITION.frame(acquisition!);
      } catch {
        throw new SourceStop('unsupported', 'binding-changed', 'Changed acquired recipe source');
      }
      requireSource(
        owned.input === members[0].task.input &&
          members.every(({ task: member, handle }) => ORIGINAL_ACQUISITION.owns(acquisition!, member, handle)),
        'Changed acquired recipe membership',
        'binding-changed',
      );
    };
    checkAcquisition();
    let fields = 0,
      inputBytes = 0;
    const seen = new WeakSet<object>();
    const preflight = (value: unknown) => {
      take('work');
      if (++fields > cap.inputFields) throw new SourceStop('inconclusive', 'budget', 'Source input fields limit');
      const bytes = typeof value === 'string' ? 2 * value.length : 16;
      inputBytes += bytes;
      if (inputBytes > cap.inputBytes) throw new SourceStop('inconclusive', 'budget', 'Source input bytes limit');
      take('bytes', bytes);
      if (value && typeof value === 'object' && !seen.has(value)) {
        seen.add(value);
        for (const [key, child] of Object.entries(value)) {
          const keyBytes = 2 * key.length;
          inputBytes += keyBytes;
          if (inputBytes > cap.inputBytes) throw new SourceStop('inconclusive', 'budget', 'Source input bytes limit');
          take('bytes', keyBytes);
          preflight(child);
        }
      }
    };
    preflight(task);
    if (members) preflight(members[1].task);
    const sourceOnly = !!task.ordinary && task.plans.length === 0;
    requireSource(!sourceOnly || !members, 'Source-owned native domains do not consume recipe acquisitions', 'profile-outside');
    if (sourceOnly) {
      task = nativeSourceTask(task);
      preflight(task);
    }
    requireSource(sourceOnly || task.plans.length === 1, 'One selected world required', 'profile-outside');
    requireSource(
      task.input?.route === undefined && (sourceOnly || task.plans[0].recipe.route === undefined),
      'Qualified routes need a root-witness method contract',
      'profile-outside',
    );
    const checkedQuantity = readNativeProgramQuantity(task.input?.scale);
    requireSource(
      checkedQuantity.status === 'ready' && task.context.method === 'synthetic',
      'Outside the native synthetic quantity profile',
      'profile-outside',
    );
    const { status: _quantityStatus, ...quantityData } = checkedQuantity;
    const quantity: NativeProgramQuantity = immutable(quantityData);
    originalAuthority();
    let selected = task.plans[0];
    let snapshot = sourceOnly ? task.ordinary!.source : selected.snapshot;
    let recipe = sourceOnly ? undefined : selected.recipe;
    if (recipe && recipe.demands.length > cap.demands) throw new SourceStop('inconclusive', 'budget', 'Source binding limit');
    try {
      checkNativeBoxProgramSourceDeclarations({
        snapshot,
        context: task.context,
        plane: task.question.plane,
        quantityKind: task.input?.scale?.kind ?? 'plain',
        quantity: task.input?.scale,
      });
    } catch (error) {
      throw new SourceStop('unsupported', 'profile-outside', error instanceof Error ? error.message : String(error));
    }
    checkNativeBoxProgramTaskSource(task);
    const allowed = new Set(NATIVE_BOX_PROGRAM_RULE_IDS);
    if (recipe) {
      requireSource(recipe.ruleIds.includes('source.admit'), 'Recipe must declare original source admission', 'profile-outside');
      requireSource(
        recipe.ruleIds.every((id) => allowed.has(id)) && recipe.demands.every((d) => allowed.has(d.binding.kind)),
        'Rule outside declared native language',
        'profile-outside',
      );
    }
    let recipeNames: readonly string[] | undefined;
    if (members) {
      requireSource(recipe, 'Legacy acquired language requires its explicit declaration');
      const other = members[1].task;
      requireSource(other && isImmutableData(other) && other.plans.length === 1, 'Owned single-plan recipe member required');
      requireSource(
        other.input === task.input &&
          other.context === task.context &&
          other.capability === task.capability &&
          other.plans[0].snapshot === snapshot &&
          nativeProgramRawKey(other.question, () => take('work')) === nativeProgramRawKey(task.question, () => take('work')),
        'Recipe members do not share the exact source world',
        'profile-outside',
      );
      const second = other.plans[0].recipe;
      const declaration = ({ id: _id, demands: _demands, ruleIds: _rules, ...rest }: NonNullable<typeof recipe>) => rest;
      requireSource(
        nativeProgramRawKey(declaration(second), () => take('work')) === nativeProgramRawKey(declaration(recipe), () => take('work')),
        'Recipe members differ in native declarations or goal',
        'profile-outside',
      );
      requireSource(
        second.id !== recipe.id &&
          second.ruleIds.includes('source.admit') &&
          second.ruleIds.every((id) => allowed.has(id)) &&
          second.demands.every((d) => allowed.has(d.binding.kind)),
        'Recipe member lies outside the declared native language',
        'profile-outside',
      );
      recipeNames = immutable([recipe.id, second.id]);
      completed = coverage('open', 'open', recipeNames);
      if (second.demands.length > cap.demands - recipe.demands.length)
        throw new SourceStop('inconclusive', 'budget', 'Joined source binding limit');
      checkNativeBoxProgramTaskSource(other);
      checkAcquisition();
      take('work', recipe.demands.length + second.demands.length);
      take('bytes', 64 + 16 * (recipe.demands.length + second.demands.length + recipe.ruleIds.length + second.ruleIds.length));
      take('bytes', 128 + 12 * recipeNames.reduce((size, name) => size + name.length, 0));
      const unionId = `section.native-same-world-recipe-union-v1:${nativeProgramRawKey(recipeNames, () => take('work'))}`;
      recipe = immutable({
        ...recipe,
        id: unionId,
        demands: [...recipe.demands, ...second.demands],
        ruleIds: [...new Set([...recipe.ruleIds, ...second.ruleIds])],
      });
      selected = immutable({ ...selected, recipe });
      task = immutable({ ...task, plans: [selected] });
      checkNativeBoxProgramTaskSource(task);
      completed = coverage('open', 'open', recipeNames);
    }
    const nativeRules = SECTION_RULES.filter((rule) => allowed.has(rule.id) && ruleAllowed(rule, task.context));
    const workspaceRegistry = sourceOnly ? nativeRules : SECTION_RULES;
    const workspace = createExtensibleInferenceWorkspace(
        snapshot,
        task.context,
        workspaceRegistry,
        SECTION_AUTHORITY,
        undefined,
        ordinarySourceChecks(workspaceRegistry),
      ),
      captured = ORIGINAL_REGISTRY_FRAME;
    const frame = { workspace, registryFrame: captured },
      check = () => {
        current(frame, stats, take);
        checkAcquisition();
      };
    checkpoint(request, check);
    // Source claims are obtained only through the stock source.admit checker.
    const demands = [
      ...(recipe?.demands ?? []),
      ...Object.keys(snapshot.sources).map((source) => ({ binding: { kind: 'source.admit' as const, source }, facts: [] })),
    ];
    take('work', demands.length);
    take('bytes', 128 * demands.length);
    const rules = (
      sourceOnly
        ? nativeRules
        : focusRules(snapshot, demands, SECTION_RULES, [...new Set([...recipe!.ruleIds, 'source.admit' as const])], {
            finiteOnly: true,
            gated: true,
          })
    ).filter((rule) => ruleAllowed(rule, task.context));
    if (sourceOnly) {
      const boundaryProducer = sectionBoundaryProducer(task.source!, rules);
      const boundary = boundaryProducer.acquire({
        source: snapshot,
        snapshot: () => workspace.snapshot,
        spend: () => {
          take('work');
          return true;
        },
      });
      let acquired = false;
      for (let next = boundary.next(); !next.done; next = boundary.next()) {
        if (!next.value) continue;
        const scope = createCheckedFragmentScope({
          snapshot: workspace.snapshot,
          context: task.context,
          rules: SECTION_RULES,
          authority: SECTION_AUTHORITY,
          proofLanguage: 'acyclic-program-v1',
          limits: { auxiliaries: 0, goalCorners: 0 },
        });
        const checked = scope.check(next.value);
        requireSource(checked.ok, checked.ok ? '' : checked.error);
        const view = scope.inspect(checked.fragment);
        requireSource(workspace.extend(view.snapshot).ok, 'Native source certificate changed its immutable arena');
        for (const app of view.applications) {
          take('work');
          stats.checkerCalls++;
          const premises = app.premises.map((port) => workspace.fact(port.fact));
          requireSource(
            premises.every((id) => id !== undefined),
            'Unresolved native boundary certificate premise',
          );
          requireSource(
            workspace.intern(app.binding, premises as number[], undefined, { facts: cap.facts, applications: cap.templates }),
            'Original native boundary certificate checker failed',
          );
        }
        acquired = true;
        break;
      }
      requireSource(acquired, 'No native boundary certificate in the original zero-constructor language', 'no-checked-root');
      snapshot = workspace.snapshot;
      task = immutable({ ...task, ordinary: { ...task.ordinary!, source: snapshot } });
      checkNativeBoxProgramTaskSource(task);
      const boundaryInventory = sectionBoundaryInventory(snapshot),
        cycle = boundaryInventory && boundaryInventoryCycle(boundaryInventory, []);
      requireSource(cycle, 'Original native source has no complete fixed contour', 'profile-outside');
      function* constructorFree(view: IncrementalGeometryView): IncrementalGeometryCursor {
        const cursor = ordinaryDiscovery(view);
        let receipt: string | null = null;
        for (let next = cursor.next(); !next.done; next = cursor.next(receipt)) {
          receipt = null;
          if (next.value.kind === 'row') yield next.value;
          else if (next.value.request.kind === 'plane') {
            const plane = planeId(next.value.request.triple);
            receipt = view.snapshot().planes[plane] ? plane : null;
          }
        }
      }
      const search = createIncrementalSearch({
        workspace,
        roots: [{ kind: 'section-area-sq', plane: task.question.plane, cycle }],
        registry: rules,
        context: task.context,
        authority: SECTION_AUTHORITY,
        discover: constructorFree,
        acquire: false,
        limits: {
          work: Math.min(cap.work - stats.work, cap.proposals),
          facts: cap.facts,
          applications: cap.templates,
          rows: Math.min(cap.templates, cap.demands),
          goals: cap.facts,
          depth: 32,
          auxiliaries: 0,
          constructionDepth: 0,
        },
      });
      let charged = 0;
      for (;;) {
        const state = search.resume(64),
          amount = state.work - charged;
        charged = state.work;
        take('work', amount);
        stats.proposals += amount;
        checkpoint(request, check);
        if (state.state === 'bounded')
          throw new SourceStop('inconclusive', 'budget', `Native declared role domain: ${state.caps.join(',')}`);
        if (state.state === 'closed') break;
      }
      stats.checkerCalls += search.diagnostics().checkedTuples;
      stats.facts = workspace.facts.length;
      stats.templates = workspace.edges.length;
    } else {
      const index = createFactIndex(),
        attempted = new Set<string>();
      const spend = (kind: 'proposals' | 'combinations' | 'expansions') => {
        take('work');
        if (stats[kind] >= cap[kind]) throw new SourceStop('inconclusive', 'budget', `Source ${kind} limit`);
        stats[kind]++;
        return true;
      };
      const agenda = createProofAgenda<number>({
        rules,
        publish: (claims, charge) =>
          index.append(
            claims.map((claim) => ({ key: factKey(claim), claim })),
            charge,
          ),
        view: (charge, shapes) => {
          const facts = index.capture(shapes, charge);
          return facts
            ? {
                snapshot,
                facts,
                byKey: index.keyed(facts),
                byShape: index.shaped(facts),
                factRevision: shapes === undefined ? index.revision : undefined,
                spend: charge,
              }
            : null;
        },
        frontier: (key) => {
          const id = workspace.fact(key);
          return { revision: id === undefined ? 0 : 1, alternatives: id === undefined ? [] : [id] };
        },
        identity: (id) => String(id),
        spend,
        stopped: () => false,
        valid: (proposal, rule, binding) => {
          if (proposal.premises.length > cap.facts) throw new SourceStop('inconclusive', 'budget', 'Source premise arity limit');
          return proposal.binding.kind === rule.id && (!binding || stableKey(binding) === stableKey(proposal.binding));
        },
        admit: (proposal: RuleProposal) => {
          const stamp = nativeProgramRawKey([proposal.binding, proposal.premises], () => take('work'));
          take('bytes', 2 * stamp.length);
          if (attempted.has(stamp)) return;
          attempted.add(stamp);
          const premises = proposal.premises.map((key) => workspace.fact(key));
          requireSource(
            premises.every((id) => id !== undefined),
            'Unknown source premise',
          );
          const before = workspace.facts.length;
          stats.checkerCalls++;
          let found;
          try {
            found = workspace.intern(proposal.binding, premises as number[], undefined, { facts: cap.facts, applications: cap.templates });
          } catch (error) {
            if (
              error instanceof Error &&
              (error.message === 'Inference facts capacity' || error.message === 'Inference applications capacity')
            )
              throw new SourceStop('inconclusive', 'budget', error.message);
            throw error;
          }
          stats.facts = workspace.facts.length;
          stats.templates = workspace.edges.length;
          if (!found) return;
          requireSource(
            nativeProgramRawKey(found.edge.binding, () => take('work')) === nativeProgramRawKey(proposal.binding, () => take('work')),
            'Canonical template identity merges distinct raw bindings',
            'profile-outside',
          );
          requireSource(found.edge.introduces.length === 0, 'Introduced object outside source language', 'profile-outside');
          if (found.added) take('bytes', 2 * nativeProgramRawKey(found.edge, () => take('work')).length);
          const fresh = workspace.facts.slice(before);
          if (fresh.length) agenda.notify(fresh, fresh.map(factKey));
        },
      });
      while (!agenda.run(64)) checkpoint(request, check);
    }
    checkpoint(request, check);
    completed = {
      ...coverage('quiescent', 'open', recipeNames),
      ...(sourceOnly ? { bindings: 'original-native-rule-domain' as const } : {}),
    };
    const inventory = sourceOnly && sectionBoundaryInventory(snapshot);
    const contour = inventory && boundaryInventoryCycle(inventory, []);
    const rootFacts = workspace.facts.flatMap((claim, id) =>
      (
        recipe
          ? sectionAreaValue(recipe, claim) !== null
          : !!contour &&
            claim.kind === 'section-area-sq' &&
            claim.plane === task.question.plane &&
            factKey({ kind: 'convex-polygon', cycle: claim.cycle }) === factKey({ kind: 'convex-polygon', cycle: contour })
      )
        ? [id]
        : [],
    );
    requireSource(
      rootFacts.length === 1,
      'Exactly one checked literal goal required',
      rootFacts.length ? 'profile-outside' : 'no-checked-root',
    );
    const records: NativeProgramSourceRecords = {
      snapshot: workspace.snapshot,
      context: workspace.context,
      registry: workspace.registry,
      facts: workspace.facts,
      sourceEdges: workspace.edges,
      rootFacts,
      depth: 32,
      quantity,
    };
    const remaining = Object.fromEntries(
      Object.keys(NATIVE_PROGRAM_CATALOGUE_LIMITS).map((key) => [key, cap[key as keyof typeof cap]]),
    ) as typeof NATIVE_PROGRAM_CATALOGUE_LIMITS;
    const compiled = compileNativeProgramCatalogue(
      records,
      {
        limits: remaining,
        reconstruct: false,
        profile: 'current-native-face-names',
        charge: take,
        checkpoint: (event) => {
          if (event.ordinal % 64 === 1) checkpoint(request, check);
        },
      },
      'audit',
    );
    stats.checkerCalls += compiled.result.stats.checkerCalls;
    stats.rawAtoms = compiled.result.stats.rawAtoms;
    stats.rawCases = compiled.result.stats.checkerCalls;
    // A changed callback/source is terminal, never a skippable outside-profile world.
    check();
    if (compiled.result.status !== 'conformant')
      throw new SourceStop(
        compiled.result.status === 'inconclusive' ? 'inconclusive' : 'unsupported',
        compiled.result.status === 'inconclusive' ? 'budget' : 'profile-outside',
        ('reason' in compiled.result ? compiled.result.reason : undefined) ?? 'Raw source conformance incomplete',
      );
    const rawCatalogue = compiled.result.expanded!;
    requireSource(
      rawCatalogue.roots.length === 1 && compiled.result.stats.rawRootAliases === 1,
      'One literal raw root required by this profile',
      'profile-outside',
    );
    completed = {
      ...coverage('quiescent', 'complete', recipeNames),
      ...(sourceOnly ? { bindings: 'original-native-rule-domain' as const } : {}),
    };
    checkpoint(request, check);
    const view = Object.freeze({
      task,
      ...(members ? { bindingTasks: immutable(members.map((member) => member.task)) } : {}),
      snapshot: workspace.snapshot,
      context: workspace.context,
      registry: workspace.registry,
      rawCatalogue,
      quantity,
      scope: NATIVE_BOX_PROGRAM_PROFILE,
      coverage: completed,
    });
    const source = immutable({}) as NativeBoxProgramSource;
    sources.set(source, {
      task,
      workspace,
      records,
      cases: compiled.tables.find((table) => table.catalogue === rawCatalogue)!.cases,
      view,
      stats,
      registryFrame: captured,
    });
    return immutable({ status: 'ready', source, stats: { ...stats }, coverage: completed });
  } catch (error) {
    return failure(error, stats, completed);
  }
}

export function nativeBoxProgramSourceView(
  source: NativeBoxProgramSource,
  observation: NativeBoxProgramObservation = {},
): { readonly status: 'ready'; readonly view: NativeBoxProgramSourceView; readonly stats: NativeBoxProgramSourceStats } | Failure {
  const frame = sources.get(source),
    stats = frame?.stats ?? emptyStats();
  try {
    requireSource(frame, 'Foreign native program source', 'binding-changed');
    const cap = limits({ work: NATIVE_BOX_PROGRAM_SOURCE_LIMITS.work, bytes: NATIVE_BOX_PROGRAM_SOURCE_LIMITS.bytes }, observation.limits),
      take = meter(stats, cap);
    checkpoint(observation, () => current(frame, stats, take));
    return Object.freeze({ status: 'ready' as const, view: frame.view, stats: Object.freeze({ ...stats }) });
  } catch (error) {
    return failure(error, stats, frame?.view.coverage ?? coverage());
  }
}

/** Read exact checked descriptors; this observation grants no native or qualified proof authority. */
export function nativeBoxProgramSourceDescriptorView(
  source: NativeBoxProgramSource,
  observation: NativeBoxProgramObservation = {},
):
  | {
      readonly status: 'ready';
      readonly view: NativeBoxProgramSourceView;
      readonly descriptors: readonly NativeProgramDescriptor[];
      readonly stats: NativeBoxProgramSourceStats;
    }
  | Failure {
  const frame = sources.get(source),
    stats = frame?.stats ?? emptyStats();
  try {
    requireSource(frame, 'Foreign native program source', 'binding-changed');
    const cap = limits({ work: NATIVE_BOX_PROGRAM_SOURCE_LIMITS.work, bytes: NATIVE_BOX_PROGRAM_SOURCE_LIMITS.bytes }, observation.limits),
      take = meter(stats, cap),
      check = () => current(frame, stats, take);
    checkpoint(observation, check);
    if (!frame.descriptors) {
      // These private checked records are already bounded. Reserve their copied containers before immutable clones them.
      const seen = new WeakSet<object>();
      const reserve = (value: unknown): void => {
        take('work');
        take('bytes', 16);
        if (typeof value === 'string') return take('bytes', 2 * value.length);
        if (!value || typeof value !== 'object' || isImmutableData(value) || seen.has(value)) return;
        seen.add(value);
        take('bytes', 64);
        for (const key in value) {
          take('bytes', 32 + 2 * key.length);
          reserve(Reflect.get(value, key));
        }
      };
      reserve(frame.cases);
      frame.descriptors = immutable(frame.cases);
      checkpoint(observation, check);
    }
    return Object.freeze({
      status: 'ready' as const,
      view: frame.view,
      descriptors: frame.descriptors,
      stats: Object.freeze({ ...stats }),
    });
  } catch (error) {
    return failure(error, stats, frame?.view.coverage ?? coverage());
  }
}

export interface NativeBoxProgramMaterializationOptions extends NativeBoxProgramObservation {
  readonly materializationLimits?: Partial<NativeProgramMaterializationLimits>;
}

function materializeWitness(
  source: NativeBoxProgramSource,
  wire: NativeProgramWire,
  options: NativeBoxProgramMaterializationOptions = {},
  mode: NativeProgramMaterializationMode = 'raw-unique-v1',
):
  | {
      readonly status: 'candidate-ready';
      readonly witness: NativeProgramWitness;
      readonly candidate: NativeProgramWitness['candidate'];
      readonly store: NativeProgramWitness['store'];
      readonly stats: NativeBoxProgramSourceStats;
    }
  | Failure {
  const frame = sources.get(source),
    stats = frame?.stats ?? emptyStats();
  try {
    requireSource(frame, 'Foreign native program source', 'binding-changed');
    const cap = limits({ work: NATIVE_BOX_PROGRAM_SOURCE_LIMITS.work, bytes: NATIVE_BOX_PROGRAM_SOURCE_LIMITS.bytes }, options.limits),
      take = meter(stats, cap);
    const check = () => current(frame, stats, take);
    checkpoint(options, check);
    const witness = materializeNativeProgramWire(
      { source: frame.records, cases: frame.cases },
      frame.view.rawCatalogue,
      wire,
      limits(NATIVE_PROGRAM_MATERIALIZE_LIMITS, options.materializationLimits),
      take,
      mode,
    );
    checkpoint(options, check);
    return immutable({ status: 'candidate-ready', witness, candidate: witness.candidate, store: witness.store, stats: { ...stats } });
  } catch (error) {
    return failure(error, stats, frame?.view.coverage ?? coverage());
  }
}

/** The unqualified raw path retains its one-row-per-instance contract. */
export function materializeNativeBoxProgramWitness(
  source: NativeBoxProgramSource,
  wire: NativeProgramWire,
  options: NativeBoxProgramMaterializationOptions = {},
) {
  return materializeWitness(source, wire, options);
}

/** Build only the final mathematical projection; qualification and performed history are checked separately. */
export function materializeNativeBoxProgramOccurrenceWitness(
  source: NativeBoxProgramSource,
  wire: NativeProgramWire,
  options: NativeBoxProgramMaterializationOptions = {},
) {
  return materializeWitness(source, wire, options, 'qualified-occurrences-v1');
}

/** Observational ledger only: factory membership is checked, but no source validity or authority is asserted. */
export function nativeBoxProgramSourceStats(source: NativeBoxProgramSource): NativeBoxProgramSourceStats {
  const frame = sources.get(source);
  if (!frame) throw new SourceStop('unsupported', 'binding-changed', 'Foreign native program source');
  return Object.freeze({ ...frame.stats });
}
