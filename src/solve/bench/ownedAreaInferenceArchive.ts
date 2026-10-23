/** Engineering-only admission of one reviewed owned-area observation into fresh checked support. */
import { createHash } from 'node:crypto';
import { deserialize } from 'node:v8';
import { immutable, stableKey } from '../claim/identity';
import {
  createFiniteSupportArenaCompiler,
  finiteSupportArenaView,
  type FiniteSupportArena,
  type FiniteSupportArenaStats,
  type FiniteSupportCoverage,
} from '../claim/finiteSupportArena';
import type { Claim } from '../claim/types';
import {
  createSelectedSectionProfile,
  selectedSectionProfileView,
  type SelectedSectionProfile,
  type SelectedSectionProfileStats,
} from './selectedSectionWitness';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { sectionAreaValue } from '../sections/goalValue';
import { sectionGoalPolicy } from '../sections/goalPolicy';
import {
  admitDeclaredSectionInferenceRecords,
  checkedSectionInferenceRecordsView,
  type CheckedSectionRecords,
  type DeclaredSectionRecordsRequest,
  type SectionArchiveStats,
  type SectionInferenceRecords,
} from './sectionInferenceArchive';

export const OWNED_AREA_ARCHIVE_LIMITS = Object.freeze({ encodedBytes: 1024 * 1024, work: 200_000, bytes: 8 * 1024 * 1024, guardCalls: 4 });
export const APPROVED_OWNED_AREA_OBSERVATION = Object.freeze({
  bytes: 145012,
  sha256: '480b20b35e06791abb5dbe0d5546eaaa64897b6ca4e49c5ad7db64a2467d0dea',
  manifest: '9a21c102f998474c97b8eb53b6bfc2bcdd3abb7ae34e8a9ce49f884086f50f2f',
  revision: '5bf250f835d80ede2f353c3a09ebd66cff501548',
  pins: '5d1b82bcadc61aee4415d5621e63d3a517d755eb55b5fef26da67497bf3c62f2',
  snapshotDigest: 'ef5eaf41f038f16e10c4522b2a2c6e4788bee317b267cd977e9d5ee879fc4472',
  inputDigest: 'b85596c3a14d784d04b30a6c10ff3f85f337d0268ff4d623a79e25206822a3a4',
  /** A separately declared current recipe, not a recovered historical planner record. */
  recipeDigest: '45474f7451291d4be4aeb89cca4ab7e7eaeb11f160f6ce4dee981388fab8262f',
});
export type OwnedAreaArchiveLimits = { readonly [K in keyof typeof OWNED_AREA_ARCHIVE_LIMITS]: number };
export interface OwnedAreaInferenceArchiveAdmission {
  readonly profile: 'owned-area-inference-archive-v1';
}
interface WrapperStats extends OwnedAreaArchiveLimits {
  readonly fields: number;
  readonly rootEvaluations: number;
  readonly rawGoalEvaluations: number;
  readonly archivedAvailable: number;
}
interface OwnedAreaArchiveStats {
  /** Independent logical phases; these are not one combined byte/CPU envelope. */
  readonly wrapper: WrapperStats;
  readonly records?: SectionArchiveStats;
  readonly validations: readonly SectionArchiveStats[];
  readonly arena?: FiniteSupportArenaStats;
  readonly selectedSource?: SelectedSectionProfileStats;
}
interface Failure {
  readonly status: 'unsupported' | 'inconclusive';
  readonly stage: string;
  readonly reason: string;
  readonly stats: OwnedAreaArchiveStats;
}
interface OwnedAreaInferenceArchiveView {
  readonly sourceKind: 'owned-complete-area-observation-v1';
  readonly workspace: CheckedSectionRecords['workspace'];
  readonly arena: FiniteSupportArena;
  readonly input: CheckedSectionRecords['input'];
  readonly recipe: CheckedSectionRecords['recipe'];
  readonly goal: (claim: Claim) => boolean;
  readonly goalPolicy: ReturnType<typeof sectionGoalPolicy>;
  readonly factMapping: readonly number[];
  readonly templateMapping: readonly number[];
  readonly rootFacts: readonly number[];
  readonly archivedAvailable: readonly boolean[];
  readonly observation: {
    readonly artifact: typeof APPROVED_OWNED_AREA_OBSERVATION;
    readonly coverage: FiniteSupportCoverage;
    readonly discovery: unknown;
    readonly completed: unknown;
  };
}
export type OwnedAreaArchiveResult =
  | Failure
  | {
      readonly status: 'admitted';
      readonly admission: OwnedAreaInferenceArchiveAdmission;
      readonly stats: OwnedAreaArchiveStats;
    };
export type OwnedAreaArchiveRead =
  | Failure
  | {
      readonly status: 'current';
      readonly view: OwnedAreaInferenceArchiveView;
      readonly stats: OwnedAreaArchiveStats;
    };
export interface OwnedAreaInferenceSourceAdmission {
  readonly profile: 'owned-area-selected-source-v1';
}
interface OwnedAreaInferenceSourceView extends Omit<OwnedAreaInferenceArchiveView, 'workspace' | 'arena' | 'goal' | 'goalPolicy'> {
  readonly profile: SelectedSectionProfile;
}
export type OwnedAreaSourceResult =
  | Failure
  | {
      readonly status: 'admitted-source';
      readonly admission: OwnedAreaInferenceSourceAdmission;
      readonly stats: OwnedAreaArchiveStats;
    };
export type OwnedAreaSourceRead =
  | Failure
  | {
      readonly status: 'current';
      readonly view: OwnedAreaInferenceSourceView;
      readonly stats: OwnedAreaArchiveStats;
    };
class InvalidArchive extends Error {}
class ArchiveLimit extends Error {}
class PhaseFailure extends Error {
  constructor(
    readonly status: Failure['status'],
    readonly phase: string,
    reason: string,
  ) {
    super(reason);
  }
}
function requireArchive(ok: unknown, reason: string): asserts ok {
  if (!ok) throw new InvalidArchive(reason);
}
const sha = (data: Uint8Array | string) => createHash('sha256').update(data).digest('hex');
const digest = (data: unknown) => sha(stableKey(data));
class Meter {
  readonly limits: OwnedAreaArchiveLimits;
  readonly wrapper = {
    encodedBytes: 0,
    work: 0,
    bytes: 0,
    guardCalls: 0,
    fields: 0,
    rootEvaluations: 0,
    rawGoalEvaluations: 0,
    archivedAvailable: 0,
  };
  records?: SectionArchiveStats;
  arena?: FiniteSupportArenaStats;
  selectedSource?: SelectedSectionProfileStats;
  readonly validations: SectionArchiveStats[] = [];
  stage = 'configuration';
  constructor(overrides: Partial<OwnedAreaArchiveLimits>) {
    requireArchive(
      !!overrides && Object.getPrototypeOf(overrides) === Object.prototype && !Object.getOwnPropertySymbols(overrides).length,
      'Invalid wrapper configuration',
    );
    for (const key of Object.getOwnPropertyNames(overrides)) {
      const field = Object.getOwnPropertyDescriptor(overrides, key)!;
      requireArchive(
        Object.hasOwn(OWNED_AREA_ARCHIVE_LIMITS, key) &&
          'value' in field &&
          field.enumerable &&
          Number.isSafeInteger(field.value) &&
          field.value >= 0 &&
          field.value <= OWNED_AREA_ARCHIVE_LIMITS[key as keyof OwnedAreaArchiveLimits],
        'Invalid wrapper limit',
      );
    }
    this.limits = Object.freeze({ ...OWNED_AREA_ARCHIVE_LIMITS, ...overrides });
  }
  take(kind: keyof OwnedAreaArchiveLimits, n = 1) {
    if (n > this.limits[kind] - this.wrapper[kind]) throw new ArchiveLimit(kind);
    this.wrapper[kind] += n;
  }
  /** Bounded plain-data admission before immutable copies and identity serialization. */
  data(root: unknown) {
    const active = new Set<object>();
    const visit = (x: unknown, depth: number): void => {
      this.take('work');
      this.take('bytes', 16);
      this.wrapper.fields++;
      requireArchive(depth <= 128 && this.wrapper.fields <= 1_000_000, 'Wrapper data envelope');
      if (typeof x === 'string') return this.take('bytes', 2 * x.length);
      if (typeof x === 'bigint') {
        requireArchive(x > -(1n << 8192n) && x < 1n << 8192n, 'Wrapper integer envelope');
        return this.take('bytes', 2 * x.toString().length);
      }
      if (x === undefined || x === null || typeof x === 'boolean') return;
      if (typeof x === 'number') return requireArchive(Number.isFinite(x), 'Non-finite wrapper number');
      requireArchive(typeof x === 'object' && !active.has(x), 'Wrapper requires acyclic plain data');
      const array = Array.isArray(x),
        prototype = Object.getPrototypeOf(x);
      requireArchive(
        prototype === (array ? Array.prototype : Object.prototype) || (!array && prototype === null),
        'Wrapper data prototype',
      );
      requireArchive(!Object.getOwnPropertySymbols(x).length && (!array || x.length <= 65536), 'Wrapper data envelope');
      active.add(x);
      let count = 0;
      for (const key in x) {
        const field = Object.getOwnPropertyDescriptor(x, key);
        requireArchive(field && 'value' in field && (!array || key === String(count)), 'Wrapper accessor/inherited/array field');
        this.take('bytes', 16 + 2 * key.length);
        visit(field.value, depth + 1);
        count++;
      }
      requireArchive(
        (!array || count === x.length) && Object.getOwnPropertyNames(x).length === count + Number(array),
        'Wrapper sparse/hidden data',
      );
      active.delete(x);
    };
    visit(root, 0);
  }
  stats(): OwnedAreaArchiveStats {
    return Object.freeze({
      wrapper: Object.freeze({ ...this.wrapper }),
      records: this.records,
      validations: Object.freeze([...this.validations]),
      arena: this.arena,
      ...(this.selectedSource ? { selectedSource: this.selectedSource } : {}),
    });
  }
  failure(error: unknown): Failure {
    return Object.freeze({
      status: error instanceof PhaseFailure ? error.status : error instanceof ArchiveLimit ? 'inconclusive' : 'unsupported',
      stage: error instanceof PhaseFailure ? error.phase : this.stage,
      reason: error instanceof Error ? error.message : String(error),
      stats: this.stats(),
    });
  }
  guard(records: CheckedSectionRecords) {
    this.stage = 'current-record-validation';
    this.take('guardCalls');
    this.take('bytes', 32);
    const validation = checkedSectionInferenceRecordsView(records);
    this.validations.push(validation.stats);
    if (validation.status !== 'current') throw new PhaseFailure(validation.status, validation.stage, validation.reason);
    requireArchive(validation.records === records, 'Foreign checked-record validation');
  }
}
const archives = new WeakMap<
  OwnedAreaInferenceArchiveAdmission,
  { readonly view: OwnedAreaInferenceArchiveView; readonly meter: Meter; readonly validate: () => void; failed: boolean }
>();
/** Every origin read revalidates the same current checked source; no e5ee receipt is accepted. */
export function ownedAreaInferenceArchiveView(handle: OwnedAreaInferenceArchiveAdmission): OwnedAreaArchiveRead {
  const owned = archives.get(handle);
  if (!owned) return new Meter({}).failure(new InvalidArchive('Unknown owned-area archive admission'));
  try {
    requireArchive(!owned.failed, 'Owned-area archive admission is terminal');
    owned.validate();
    return Object.freeze({ status: 'current' as const, view: owned.view, stats: owned.meter.stats() });
  } catch (error) {
    owned.failed = true;
    return owned.meter.failure(error);
  }
}
const sources = new WeakMap<
  OwnedAreaInferenceSourceAdmission,
  { readonly view: OwnedAreaInferenceSourceView; readonly meter: Meter; readonly validate: () => void; failed: boolean }
>();
/** Authentic literal provenance with a source-only profile; no workspace mutator or arena is exposed. */
export function ownedAreaInferenceSourceView(handle: OwnedAreaInferenceSourceAdmission): OwnedAreaSourceRead {
  const owned = sources.get(handle);
  if (!owned) return new Meter({}).failure(new InvalidArchive('Unknown owned-area selected source'));
  try {
    requireArchive(!owned.failed, 'Owned-area selected source is terminal');
    owned.validate();
    return Object.freeze({ status: 'current' as const, view: owned.view, stats: owned.meter.stats() });
  } catch (error) {
    owned.failed = true;
    return owned.meter.failure(error);
  }
}
/** Existing packed admission remains the default and retains its distinct authority. */
export function admitOwnedAreaInferenceArchive(
  bytes: Uint8Array,
  request: Pick<DeclaredSectionRecordsRequest, 'input' | 'recipe'>,
  limits: Partial<OwnedAreaArchiveLimits> = {},
): OwnedAreaArchiveResult {
  return admitOwnedArea(bytes, request, limits, false) as OwnedAreaArchiveResult;
}
/** The same literal restore/checking path stops at a current source-value profile, before any A compilation. */
export function admitOwnedAreaInferenceSource(
  bytes: Uint8Array,
  request: Pick<DeclaredSectionRecordsRequest, 'input' | 'recipe'>,
  limits: Partial<OwnedAreaArchiveLimits> = {},
): OwnedAreaSourceResult {
  return admitOwnedArea(bytes, request, limits, true) as OwnedAreaSourceResult;
}
/** The literal artifact authenticates historical provenance; unchanged current checking grants fresh mathematical authority. */
function admitOwnedArea(
  bytes: Uint8Array,
  request: Pick<DeclaredSectionRecordsRequest, 'input' | 'recipe'>,
  limits: Partial<OwnedAreaArchiveLimits>,
  sourceOnly: boolean,
): OwnedAreaArchiveResult | OwnedAreaSourceResult {
  let meter: Meter | undefined;
  try {
    meter = new Meter(limits);
    meter.stage = 'encoded';
    requireArchive(bytes instanceof Uint8Array, 'Expected encoded byte view');
    const length = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(Uint8Array.prototype), 'byteLength')!.get!.call(bytes) as number;
    meter.take('encodedBytes', length);
    requireArchive(length === APPROVED_OWNED_AREA_OBSERVATION.bytes, 'Unapproved owned-area artifact length');
    meter.take('bytes', length);
    const copy = new Uint8Array(length);
    Uint8Array.prototype.set.call(copy, bytes);
    requireArchive(sha(copy) === APPROVED_OWNED_AREA_OBSERVATION.sha256, 'Unapproved owned-area artifact digest');
    meter.stage = 'decoded';
    const decoded: unknown = deserialize(copy);
    meter.data(decoded);
    const archive = immutable(decoded) as {
      schema: string;
      manifestSHA256: string;
      source: { revision: string; pinsSHA256: string };
      input: { assembled: string };
      rawView: SectionInferenceRecords & {
        rawGoalFacts: readonly number[];
        rawGoalEvaluations: number;
        coverage: FiniteSupportCoverage;
        discovery: { available: readonly number[]; stopped: boolean; caps: readonly string[]; pendingRules: readonly unknown[] };
        completed: unknown;
      };
      arena: undefined;
    };
    const pin = APPROVED_OWNED_AREA_OBSERVATION,
      raw = archive.rawView;
    requireArchive(
      archive.schema === 'observational-original-checked-view-arena-v1' &&
        archive.manifestSHA256 === pin.manifest &&
        archive.source.revision === pin.revision &&
        archive.source.pinsSHA256 === pin.pins &&
        archive.input.assembled === pin.inputDigest &&
        archive.arena === undefined,
      'Owned-area observation pin differs',
    );
    meter.stage = 'request';
    meter.data(request);
    const owned = immutable(request);
    requireArchive(
      Object.keys(owned).sort().join(',') === 'input,recipe' &&
        digest(owned.input) === pin.inputDigest &&
        digest(owned.recipe) === pin.recipeDigest &&
        digest(raw.snapshot) === pin.snapshotDigest &&
        raw.snapshot.id === 'snapshot:8aa8f3465d54321e',
      'Owned-area current input/declared recipe/source pin differs',
    );
    requireArchive(
      raw.facts.length === 193 &&
        raw.edges.length === 229 &&
        raw.rawGoalEvaluations === 193 &&
        raw.coverage.archive === 'captured-complete' &&
        raw.coverage.discovery === 'unknown' &&
        raw.coverage.generation === 'unknown',
      'Owned-area archive dimensions/coverage differs',
    );
    meter.stage = 'records';
    const checked = admitDeclaredSectionInferenceRecords({
      input: owned.input,
      recipe: owned.recipe,
      records: { snapshot: raw.snapshot, context: raw.context, facts: raw.facts, edges: raw.edges, producers: raw.producers },
    });
    meter.records = checked.stats;
    if (checked.status !== 'checked-records') throw new PhaseFailure(checked.status, checked.stage, checked.reason);
    requireArchive(
      checked.stats.outputOccurrences === 376 && checked.stats.premiseReferences === 516 && checked.stats.producerOccurrences === 376,
      'Owned-area full record counts differ',
    );
    meter.guard(checked);
    meter.stage = 'roots';
    const { workspace, input, recipe, factMapping, templateMapping } = checked;
    const goal = (claim: Claim) => sectionAreaValue(recipe, claim) !== null;
    const goalPolicy = Object.freeze(sectionGoalPolicy(workspace.snapshot, workspace.context));
    meter.take('bytes', 128 + 16 * workspace.facts.length);
    const rootFacts: number[] = [],
      available = new Array<boolean>(workspace.facts.length).fill(false);
    for (const fact of raw.discovery.available) {
      meter.take('work');
      requireArchive(
        Number.isSafeInteger(fact) && fact >= 0 && fact < available.length && !available[fact],
        'Invalid owned-area availability',
      );
      available[fact] = true;
      meter.wrapper.archivedAvailable++;
    }
    requireArchive(meter.wrapper.archivedAvailable === 193, 'Incomplete owned-area availability');
    for (let fact = 0; fact < workspace.facts.length; fact++) {
      meter.take('work');
      meter.wrapper.rootEvaluations++;
      if (goal(workspace.facts[fact])) rootFacts.push(fact);
    }
    requireArchive(
      rootFacts.length === 1 && rootFacts[0] === 173 && stableKey(rootFacts) === stableKey(raw.rawGoalFacts),
      'Owned-area original root mapping differs',
    );
    for (const edge of workspace.edges)
      for (let slot = 0; slot < edge.outputs.length; slot++) {
        meter.take('work');
        meter.wrapper.rawGoalEvaluations++;
        requireArchive(goal(edge.conclusions[slot]) === rootFacts.includes(edge.outputs[slot]), 'Owned-area raw root alias differs');
      }
    if (sourceOnly) {
      meter.stage = 'source-value-profile';
      const selected = createSelectedSectionProfile(checked, { depth: 32 });
      meter.selectedSource = selected.stats;
      if (selected.status !== 'certified') throw new PhaseFailure(selected.status, meter.stage, selected.reason);
      const profile = selected.profile,
        value = selectedSectionProfileView(profile);
      requireArchive(
        value.source.facts === workspace.facts &&
          value.source.sourceEdges === workspace.edges &&
          value.source.namespace === workspace.namespace &&
          value.source.rootFacts.length === 1 &&
          value.source.rootFacts[0] === 173,
        'Fresh owned-area selected source/root differs',
      );
      meter.guard(checked);
      meter.stage = 'issued-source';
      meter.take('bytes', 320);
      const view: OwnedAreaInferenceSourceView = Object.freeze({
        sourceKind: 'owned-complete-area-observation-v1',
        profile,
        input,
        recipe,
        factMapping,
        templateMapping,
        rootFacts: Object.freeze(rootFacts),
        archivedAvailable: Object.freeze(available),
        observation: Object.freeze({ artifact: pin, coverage: raw.coverage, discovery: raw.discovery, completed: raw.completed }),
      });
      const admission: OwnedAreaInferenceSourceAdmission = Object.freeze({ profile: 'owned-area-selected-source-v1' });
      const ledger = meter;
      sources.set(admission, {
        view,
        meter,
        failed: false,
        validate: () => {
          ledger.guard(checked);
          requireArchive(selectedSectionProfileView(profile) === value, 'Owned-area selected source/value changed');
        },
      });
      return Object.freeze({ status: 'admitted-source', admission, stats: meter.stats() });
    }
    meter.stage = 'arena';
    const compiler = createFiniteSupportArenaCompiler({
      workspace,
      authority: SECTION_AUTHORITY,
      goal,
      depth: 32,
      coverage: raw.coverage,
      discoveryRuleIds: recipe.ruleIds,
      stop: { reason: 'discovery-not-certified-complete', pendingRules: raw.discovery.pendingRules.length, caps: raw.discovery.caps },
    });
    let state = compiler.completion();
    while (state.status === 'running') state = compiler.advance(64);
    meter.arena = Object.freeze({ ...state.stats });
    if (state.status !== 'compiled')
      throw new PhaseFailure(state.status === 'inconclusive' ? 'inconclusive' : 'unsupported', 'arena', state.reason);
    const source = finiteSupportArenaView(state.arena);
    meter.guard(checked);
    requireArchive(
      source.facts === workspace.facts &&
        source.sourceEdges === workspace.edges &&
        source.namespace === workspace.namespace &&
        source.roots.length === 1 &&
        source.families[source.roots[0]].fact === 173,
      'Fresh owned-area arena source/root differs',
    );
    meter.stage = 'issued';
    meter.take('bytes', 320);
    const arena = state.arena,
      policyId = goalPolicy.id,
      accept = goalPolicy.accept;
    const view: OwnedAreaInferenceArchiveView = Object.freeze({
      sourceKind: 'owned-complete-area-observation-v1',
      workspace,
      arena,
      input,
      recipe,
      goal,
      goalPolicy,
      factMapping,
      templateMapping,
      rootFacts: Object.freeze(rootFacts),
      archivedAvailable: Object.freeze(available),
      observation: Object.freeze({ artifact: pin, coverage: raw.coverage, discovery: raw.discovery, completed: raw.completed }),
    });
    const admission: OwnedAreaInferenceArchiveAdmission = Object.freeze({ profile: 'owned-area-inference-archive-v1' });
    const ledger = meter;
    archives.set(admission, {
      view,
      meter,
      failed: false,
      validate: () => {
        ledger.guard(checked);
        requireArchive(
          finiteSupportArenaView(arena) === source && goalPolicy.id === policyId && goalPolicy.accept === accept,
          'Owned-area current arena/policy changed',
        );
      },
    });
    return Object.freeze({ status: 'admitted' as const, admission, stats: meter.stats() });
  } catch (error) {
    return (meter ?? new Meter({})).failure(error);
  }
}
