/** Engineering-only rechecks of finite section records; no discovery or serialized ownership authority. */
import { createHash } from 'node:crypto';
import { deserialize } from 'node:v8';
import { freezeSnapshot, immutable, stableKey, factKey } from '../claim/identity';
import { createInferenceWorkspace, type InferenceWorkspace, type InferenceTemplate } from '../claim/inferenceWorkspace';
import {
  createFiniteSupportArenaCompiler,
  finiteSupportArenaView,
  type FiniteSupportArena,
  type FiniteSupportArenaStats,
} from '../claim/finiteSupportArena';
import { ruleAllowed } from '../claim/policy';
import type { Claim, ProofContext, ProofSnapshot, RuleSpec } from '../claim/types';
import { freezeConstructorCatalogue } from '../planning/constructorCatalogue';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { boundaryInventoryCycle, sectionBoundaryInventory } from '../rules/sectionBoundaryInventory';
import { SECTION_RULES } from '../sections/registry';
import { prepareSectionSource } from '../sections/prepare';
import { sectionAreaValue } from '../sections/goalValue';
import { sectionGoalPolicy } from '../sections/goalPolicy';
import type { SectionPlanRecipe } from '../sections/types';
import type { SolveInput } from '../types';

const SECTION_ARCHIVE_LIMITS = Object.freeze({
  encodedBytes: 1024 * 1024,
  work: 2_000_000,
  bytes: 16 * 1024 * 1024,
  checkerCalls: 2048,
});
export type SectionArchiveLimits = { readonly [K in keyof typeof SECTION_ARCHIVE_LIMITS]: number };
export const APPROVED_SECTION_OBSERVATION = Object.freeze({
  bytes: 502478,
  sha256: 'daf50ec6595d52ca74cc4b66b74e40834d3e1ca124eecd5a38d931f407ed93c3',
  manifest: '59ed2fc1a62d348155aeb23b1ae718719f3dc9513817312d40c88acb3976b7f0',
  revision: '213cdf13b95599572cdd85469d91b16a25d100b5',
  sourceDigest: 'a0e944cfd7090aa244dceffee518d0983221706f379a3f30aa57c964bc3ff4eb',
  snapshotDigest: '0663e689ef526f8d0af072362c06387ca3c759c90fcf66a4325b51e5425beb17',
  inputDigest: 'b85596c3a14d784d04b30a6c10ff3f85f337d0268ff4d623a79e25206822a3a4',
  recipeDigest: 'f2708ef10936d2d2ed79ea9c6edc8cf73a10ecc8ce99ac3bf7b1edff349265d0',
});
export interface SectionInferenceRecords {
  readonly snapshot: ProofSnapshot;
  readonly context: ProofContext;
  readonly facts: readonly Claim[];
  readonly edges: readonly InferenceTemplate[];
  readonly producers: readonly {
    readonly fact: number;
    readonly producers: readonly { readonly inference: number; readonly output: number }[];
  }[];
}
export interface DeclaredSectionRecordsRequest {
  readonly input: Readonly<SolveInput>;
  readonly recipe: SectionPlanRecipe;
  readonly records: SectionInferenceRecords;
}
export interface SectionArchiveStats extends SectionArchiveLimits {
  readonly fields: number;
  readonly facts: number;
  readonly templates: number;
  readonly outputOccurrences: number;
  readonly premiseReferences: number;
  readonly producerOccurrences: number;
  readonly rootEvaluations: number;
  readonly rawRootAliases: number;
  readonly rawGoalEvaluations: number;
  readonly archivedAvailable: number;
  readonly arenaAdvances: number;
}
type Failure = {
  readonly status: 'unsupported' | 'inconclusive';
  readonly stage: string;
  readonly reason: string;
  readonly stats: SectionArchiveStats;
  readonly arenaStats?: FiniteSupportArenaStats;
};
export interface CheckedSectionRecords {
  readonly status: 'checked-records';
  readonly kind: 'declared-finite-set';
  readonly workspace: InferenceWorkspace;
  readonly input: Readonly<SolveInput>;
  readonly recipe: SectionPlanRecipe;
  readonly factMapping: readonly number[];
  readonly templateMapping: readonly number[];
  readonly stats: SectionArchiveStats;
}
export type CheckedSectionRecordsValidation =
  { readonly status: 'current'; readonly records: CheckedSectionRecords; readonly stats: SectionArchiveStats } | Failure;
const checkedRecordResults = new WeakMap<
  CheckedSectionRecords,
  { readonly valid: (ledger: Meter) => boolean; readonly limits: SectionArchiveLimits }
>();
export interface ObservedSectionArchiveAdmission {
  readonly profile: 'observed-section-archive-admission-v1';
}
export interface ObservedSectionArchiveView {
  readonly workspace: InferenceWorkspace;
  readonly arena: FiniteSupportArena;
  readonly input: Readonly<SolveInput>;
  /** Historical plain recipe rechecked as a declared current plan; U owns its independent obligation checks. */
  readonly recipe: SectionPlanRecipe;
  readonly goal: (claim: Claim) => boolean;
  readonly goalPolicy: ReturnType<typeof sectionGoalPolicy>;
  readonly factMapping: readonly number[];
  readonly templateMapping: readonly number[];
  readonly rootFacts: readonly number[];
  readonly archivedAvailable: readonly boolean[];
  readonly observation: {
    readonly artifact: typeof APPROVED_SECTION_OBSERVATION;
    readonly coverage: { readonly archive: 'captured-complete'; readonly discovery: 'prefix'; readonly generation: 'unknown' };
    readonly discovery: unknown;
    readonly completed: unknown;
    readonly selectedCertificate: unknown;
  };
  readonly stats: SectionArchiveStats;
  readonly arenaStats: FiniteSupportArenaStats;
}
export type SectionArchiveAdmission =
  Failure | (ObservedSectionArchiveView & { readonly status: 'admitted'; readonly admission: ObservedSectionArchiveAdmission });
const admittedArchives = new WeakMap<
  ObservedSectionArchiveAdmission,
  { readonly view: ObservedSectionArchiveView; readonly valid: () => boolean }
>();
/** Fresh owned import receipt, not a D/F/U/optimality certificate. */
export function observedSectionArchiveAdmissionView(handle: ObservedSectionArchiveAdmission): ObservedSectionArchiveView {
  const owned = admittedArchives.get(handle);
  try {
    if (owned?.valid()) return owned.view;
  } catch {
    /* Invalid current source or bounded validation failure. */
  }
  throw Error('Unknown or changed observed section archive admission');
}
class InvalidArchive extends Error {}
class ArchiveLimit extends Error {}
const natural = (n: number) => Number.isSafeInteger(n) && n >= 0;
function requireArchive(condition: unknown, reason: string): asserts condition {
  if (!condition) throw new InvalidArchive(reason);
}
class Meter {
  readonly limits: SectionArchiveLimits;
  readonly stats = {
    encodedBytes: 0,
    work: 0,
    bytes: 0,
    checkerCalls: 0,
    fields: 0,
    facts: 0,
    templates: 0,
    outputOccurrences: 0,
    premiseReferences: 0,
    producerOccurrences: 0,
    rootEvaluations: 0,
    rawRootAliases: 0,
    rawGoalEvaluations: 0,
    archivedAvailable: 0,
    arenaAdvances: 0,
  };
  stage = 'configuration';
  arenaStats?: FiniteSupportArenaStats;
  constructor(overrides: Partial<SectionArchiveLimits>) {
    this.limits = Object.freeze({ ...SECTION_ARCHIVE_LIMITS, ...overrides });
    for (const key of Object.keys(this.limits) as (keyof SectionArchiveLimits)[])
      requireArchive(
        Object.hasOwn(SECTION_ARCHIVE_LIMITS, key) && natural(this.limits[key]) && this.limits[key] <= SECTION_ARCHIVE_LIMITS[key],
        'Invalid archive limit',
      );
  }
  take(kind: keyof SectionArchiveLimits, n = 1) {
    if (n > this.limits[kind] - this.stats[kind]) throw new ArchiveLimit(kind);
    this.stats[kind] += n;
  }
  data(root: unknown): void {
    const ancestors = new Set<object>();
    const visit = (value: unknown, depth: number) => {
      this.take('work');
      this.take('bytes', 16);
      this.stats.fields++;
      requireArchive(depth <= 128 && this.stats.fields <= 1_000_000, 'Archive data envelope');
      if (typeof value === 'string') {
        this.take('bytes', 2 * value.length);
        return;
      }
      if (typeof value === 'bigint') {
        requireArchive(value > -(1n << 8192n) && value < 1n << 8192n, 'Archive integer envelope');
        this.take('bytes', 2 * value.toString().length);
        return;
      }
      if (value === undefined || value === null || typeof value === 'boolean') return;
      if (typeof value === 'number') {
        requireArchive(Number.isFinite(value), 'Non-finite archive number');
        return;
      }
      requireArchive(typeof value === 'object' && !ancestors.has(value), 'Archive requires acyclic plain data');
      const array = Array.isArray(value),
        prototype = Object.getPrototypeOf(value);
      requireArchive(
        prototype === (array ? Array.prototype : Object.prototype) || (!array && prototype === null),
        'Archive data prototype',
      );
      if (array) requireArchive(value.length <= 65536, 'Archive array envelope');
      requireArchive(!Object.getOwnPropertySymbols(value).length, 'Archive symbols');
      ancestors.add(value);
      let count = 0;
      for (const key in value) {
        const descriptor = Object.getOwnPropertyDescriptor(value, key);
        requireArchive(descriptor && 'value' in descriptor && (!array || key === String(count)), 'Archive accessor/inherited/array field');
        this.take('bytes', 16 + 2 * key.length);
        visit(descriptor.value, depth + 1);
        count++;
      }
      requireArchive(
        (!array || count === value.length) && Object.getOwnPropertyNames(value).length === count + Number(array),
        'Archive sparse/hidden fields',
      );
      ancestors.delete(value);
    };
    visit(root, 0);
  }
  failure(error: unknown): Failure {
    return {
      status: error instanceof ArchiveLimit ? 'inconclusive' : 'unsupported',
      stage: this.stage,
      reason: error instanceof Error ? error.message : String(error),
      stats: { ...this.stats },
      arenaStats: this.arenaStats,
    };
  }
}
function execute<T>(overrides: Partial<SectionArchiveLimits>, run: (meter: Meter) => T): T | Failure {
  let meter: Meter | undefined;
  try {
    meter = new Meter(overrides);
    return run(meter);
  } catch (error) {
    return meter
      ? meter.failure(error)
      : { status: 'unsupported', stage: 'configuration', reason: String(error), stats: new Meter({}).stats };
  }
}
function dataField(object: unknown, key: string): unknown {
  requireArchive(
    !!object && typeof object === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(object)),
    'Non-data rule metadata',
  );
  const descriptor = Object.getOwnPropertyDescriptor(object, key);
  requireArchive(!descriptor || 'value' in descriptor, 'Rule metadata accessor');
  return descriptor?.value;
}
function ruleParts(rule: RuleSpec) {
  const discovery = dataField(rule, 'discovery'),
    bound = dataField(rule, 'boundDiscovery'),
    kind = discovery && dataField(discovery, 'kind');
  requireArchive(!discovery || kind === 'fact-shapes' || kind === 'finite-demands', 'Rule discovery metadata');
  return {
    data: {
      id: dataField(rule, 'id'),
      revision: dataField(rule, 'revision'),
      cost: dataField(rule, 'cost'),
      family: dataField(rule, 'family'),
      chapter: dataField(rule, 'chapter'),
      print: dataField(rule, 'print'),
      backwardKinds: dataField(rule, 'backwardKinds'),
      boundVersion: bound && dataField(bound, 'version'),
      discovery: discovery
        ? kind === 'fact-shapes'
          ? { kind, shapes: dataField(discovery, 'shapes') }
          : { kind, demands: dataField(discovery, 'demands'), gated: dataField(discovery, 'gated') }
        : undefined,
    },
    functions: [
      dataField(rule, 'check'),
      dataField(rule, 'propose'),
      dataField(rule, 'backward'),
      dataField(rule, 'deferredDiscovery'),
      discovery && dataField(discovery, 'propose'),
      bound && dataField(bound, 'propose'),
    ],
  };
}
function sameData(actual: unknown, expected: unknown, meter: Meter): boolean {
  meter.take('work');
  if (actual === expected) return true;
  if (!actual || !expected || typeof actual !== 'object' || typeof expected !== 'object') return false;
  const array = Array.isArray(expected);
  if (Array.isArray(actual) !== array || (array && (actual as unknown[]).length !== (expected as unknown[]).length)) return false;
  const prototype = Object.getPrototypeOf(actual);
  if (prototype !== (array ? Array.prototype : Object.prototype) && (array || prototype !== null)) return false;
  if (Object.getOwnPropertySymbols(actual).length) return false;
  let count = 0;
  for (const key in expected) {
    const descriptor = Object.getOwnPropertyDescriptor(actual, key);
    if (!descriptor || !('value' in descriptor) || !sameData(descriptor.value, (expected as Record<string, unknown>)[key], meter))
      return false;
    count++;
  }
  return Object.getOwnPropertyNames(actual).length === count + Number(array);
}
function sourceSeal(meter: Meter) {
  requireArchive(SECTION_RULES.length <= 512, 'Section registry envelope');
  const validate = SECTION_AUTHORITY.validate,
    goalCorner = SECTION_AUTHORITY.goalCorner;
  const saved = SECTION_RULES.map((rule) => {
    const parts = ruleParts(rule);
    meter.data(parts.data);
    meter.take('bytes', 128);
    return { rule, data: immutable(parts.data), functions: parts.functions };
  });
  return (ledger: Meter = meter) =>
    SECTION_AUTHORITY.validate === validate &&
    SECTION_AUTHORITY.goalCorner === goalCorner &&
    SECTION_RULES.length === saved.length &&
    saved.every((item, i) => {
      if (SECTION_RULES[i] !== item.rule) return false;
      ledger.take('bytes', 384);
      const current = ruleParts(SECTION_RULES[i]);
      return current.functions.every((fn, at) => fn === item.functions[at]) && sameData(current.data, item.data, ledger);
    });
}
function checkRecords(request: DeclaredSectionRecordsRequest, meter: Meter) {
  meter.stage = 'data';
  meter.data(request);
  const owned = immutable(request),
    { input, recipe, records } = owned;
  requireArchive(Object.keys(owned).sort().join(',') === 'input,recipe,records', 'Unexpected declared-record request fields');
  requireArchive(Object.keys(records).sort().join(',') === 'context,edges,facts,producers,snapshot', 'Unexpected declared-record fields');
  requireArchive(
    Array.isArray(records.facts) && Array.isArray(records.edges) && records.facts.length <= 512 && records.edges.length <= 2048,
    'Finite source dimensions',
  );
  meter.stage = 'source';
  const currentSource = sourceSeal(meter);
  const admitted = prepareSectionSource(input, 'section');
  requireArchive(admitted.status === 'ready', 'Current original section admission failed');
  const { id, ...data } = records.snapshot,
    snapshot = freezeSnapshot(data);
  requireArchive(
    snapshot.id === id && sameData(snapshot, records.snapshot, meter) && SECTION_AUTHORITY.validate(snapshot),
    'Current snapshot authority/content differs',
  );
  requireArchive(sameData(admitted.context, records.context, meter), 'Foreign proof context');
  for (const key of ['admission', 'figure', 'sources', 'reservedNames', 'points'] as const)
    requireArchive(sameData(snapshot[key], admitted.base[key], meter), 'Original source data differs');
  requireArchive(
    snapshot.section?.kind === 'section' && snapshot.section.plane === admitted.question.plane && snapshot.section.goalCorners.length === 0,
    'Foreign section target/corners',
  );
  for (const [key, value] of Object.entries(admitted.base.planes))
    requireArchive(sameData(snapshot.planes[key], value, meter), 'Rewritten base plane');
  requireArchive(
    recipe.id.length > 0 &&
      recipe.id.length <= 256 &&
      sameData(recipe.question, admitted.question, meter) &&
      !Object.keys(recipe.auxiliaries).length &&
      recipe.goalCorners.length === 0,
    'Foreign declared recipe',
  );
  requireArchive(sameData({ ...recipe.planes, ...admitted.base.planes }, snapshot.planes, meter), 'Recipe/source plane union differs');
  const constructors = freezeConstructorCatalogue(admitted.base, {}, []);
  requireArchive(constructors.ok && sameData(constructors.catalogue, snapshot.constructors, meter), 'Foreign constructor catalogue');
  const inventory = sectionBoundaryInventory(snapshot),
    expected = inventory && boundaryInventoryCycle(inventory, [], recipe.cycle);
  requireArchive(
    expected &&
      recipe.cycle.length >= 3 &&
      recipe.cycle.length <= 40 &&
      new Set(recipe.cycle).size === recipe.cycle.length &&
      factKey({ kind: 'section-boundary', plane: admitted.question.plane, cycle: expected }) ===
        factKey({ kind: 'section-boundary', plane: admitted.question.plane, cycle: recipe.cycle }),
    'Foreign declared cycle',
  );
  const workspace = createInferenceWorkspace(snapshot, admitted.context, SECTION_RULES, SECTION_AUTHORITY);
  requireArchive(workspace.authorized && workspace.facts.length === 0 && workspace.edges.length === 0, 'Fresh workspace rejected');
  meter.stage = 'records';
  let slots = 0;
  meter.take('bytes', 64 + 8 * (records.facts.length + records.edges.length));
  const factMapping: number[] = [],
    templateMapping: number[] = [];
  for (let id = 0; id < records.edges.length; id++) {
    meter.take('work');
    const old = records.edges[id];
    requireArchive(
      old.id === id &&
        old.rule === old.binding.kind &&
        old.revision === 1 &&
        old.introduces.length === 0 &&
        old.outputs.length > 0 &&
        old.outputs.length <= 512 &&
        old.premises.length <= 512 &&
        old.outputs.length === old.conclusions.length,
      'Invalid complete temporal template',
    );
    slots += old.outputs.length + old.premises.length;
    requireArchive(slots <= 65536, 'Full slot envelope');
    for (const fact of old.premises) {
      meter.take('work');
      requireArchive(
        natural(fact) && fact < workspace.facts.length && sameData(workspace.facts[fact], records.facts[fact], meter),
        'Premise not previously admitted in temporal order',
      );
      meter.stats.premiseReferences++;
    }
    const rule = SECTION_RULES.find((entry) => entry.id === old.rule);
    requireArchive(rule && ruleAllowed(rule, admitted.context), 'Current rule unavailable in this context');
    meter.take('checkerCalls');
    const current = workspace.intern(old.binding, old.premises, undefined, { facts: 512, applications: 2048 });
    requireArchive(current?.added && sameData(current.edge, old, meter), 'Current full template recheck differs');
    templateMapping.push(current.edge.id);
    meter.stats.templates++;
    for (const fact of current.edge.outputs) {
      meter.take('work');
      requireArchive(
        fact < records.facts.length && sameData(workspace.facts[fact], records.facts[fact], meter),
        'Canonical first fact/raw alias differs',
      );
      meter.stats.outputOccurrences++;
    }
  }
  requireArchive(
    workspace.facts.length === records.facts.length && workspace.edges.length === records.edges.length,
    'Incomplete fact/template population',
  );
  meter.stage = 'producers';
  requireArchive(records.producers.length === records.facts.length, 'Missing full producer table');
  meter.take('bytes', 48 * records.facts.length + 32 * meter.stats.outputOccurrences);
  const scanned: { inference: number; output: number }[][] = Array.from({ length: records.facts.length }, () => []);
  for (const edge of workspace.edges)
    for (let output = 0; output < edge.outputs.length; output++) {
      meter.take('work');
      scanned[edge.outputs[output]].push({ inference: edge.id, output });
      meter.stats.producerOccurrences++;
    }
  for (let fact = 0; fact < records.facts.length; fact++) {
    meter.take('work');
    requireArchive(sameData(workspace.facts[fact], records.facts[fact], meter), 'Canonical fact record differs');
    const producers = scanned[fact];
    requireArchive(
      records.producers[fact].fact === fact &&
        sameData(producers, records.producers[fact].producers, meter) &&
        sameData(producers, workspace.producers(fact), meter),
      'Complete producer occurrence mapping differs',
    );
    requireArchive(workspace.witness(fact) === undefined, 'Historical witnesses must not be restored');
    factMapping.push(fact);
  }
  meter.stats.facts = workspace.facts.length;
  // The finite-source owner seals the factory object's public shape; private witness/memo
  // updates remain legal. Method replacement is observable and invalidates later receipts.
  Object.seal(workspace);
  const names = Object.getOwnPropertyNames(workspace),
    descriptors = Object.getOwnPropertyDescriptors(workspace),
    prototype = Object.getPrototypeOf(workspace);
  meter.take('bytes', 128 * names.length);
  const facts = workspace.facts,
    edges = workspace.edges;
  const valid = (ledger: Meter = meter) => {
    if (
      Object.getPrototypeOf(workspace) !== prototype ||
      Object.isExtensible(workspace) ||
      Object.getOwnPropertySymbols(workspace).length ||
      Object.getOwnPropertyNames(workspace).length !== names.length
    )
      return false;
    for (const name of names) {
      ledger.take('work');
      const actual = Object.getOwnPropertyDescriptor(workspace, name),
        saved = descriptors[name];
      if (
        !actual ||
        actual.value !== saved.value ||
        actual.get !== saved.get ||
        actual.set !== saved.set ||
        actual.writable !== saved.writable ||
        actual.enumerable !== saved.enumerable ||
        actual.configurable !== saved.configurable
      )
        return false;
    }
    return (
      workspace.facts === facts &&
      workspace.edges === edges &&
      currentSource(ledger) &&
      workspace.matches(snapshot, admitted.context, SECTION_RULES, SECTION_AUTHORITY)
    );
  };
  requireArchive(valid(), 'Current source changed during record admission');
  meter.take('bytes', 48); // Retained checked-result guard record and its references.
  const result: CheckedSectionRecords = Object.freeze({
    status: 'checked-records',
    kind: 'declared-finite-set',
    workspace,
    input,
    recipe,
    factMapping: Object.freeze(factMapping),
    templateMapping: Object.freeze(templateMapping),
    stats: Object.freeze({ ...meter.stats }),
  });
  checkedRecordResults.set(result, { valid, limits: meter.limits });
  return { result, valid };
}
/** Real current checking of a caller-declared finite set. It mints NO arena or observed-capture authority. */
export function admitDeclaredSectionInferenceRecords(
  request: DeclaredSectionRecordsRequest,
  overrides: Partial<SectionArchiveLimits> = {},
): CheckedSectionRecords | Failure {
  return execute(overrides, (meter) => checkRecords(request, meter).result);
}
/** Authenticates only a fresh checked finite set, with separately metered current source validation. */
export function checkedSectionInferenceRecordsView(records: CheckedSectionRecords): CheckedSectionRecordsValidation {
  const owned = checkedRecordResults.get(records);
  return execute(owned?.limits ?? {}, (meter) => {
    meter.stage = 'checked-record-validation';
    requireArchive(owned, 'Unknown checked section records');
    requireArchive(owned.valid(meter), 'Current checked section source changed');
    return Object.freeze({ status: 'current' as const, records, stats: Object.freeze({ ...meter.stats }) });
  });
}
const sha = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const digest = (data: unknown) => sha(Buffer.from(stableKey(data)));

/** Only the reviewed exact artifact can recover observed provenance, always in a NEW current namespace. */
export function admitObservedSectionArchive(
  bytes: Uint8Array,
  request: Pick<DeclaredSectionRecordsRequest, 'input' | 'recipe'>,
  overrides: Partial<SectionArchiveLimits> = {},
): SectionArchiveAdmission {
  return execute(overrides, (meter) => {
    meter.stage = 'encoded';
    requireArchive(bytes instanceof Uint8Array, 'Expected encoded byte view');
    const byteLength = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(Uint8Array.prototype), 'byteLength')!.get!.call(
      bytes,
    ) as number;
    meter.take('encodedBytes', byteLength);
    requireArchive(byteLength === APPROVED_SECTION_OBSERVATION.bytes, 'Unapproved artifact length');
    meter.take('bytes', byteLength);
    const copy = new Uint8Array(byteLength);
    copy.set(bytes);
    requireArchive(sha(copy) === APPROVED_SECTION_OBSERVATION.sha256, 'Unapproved artifact digest');
    meter.stage = 'decoded';
    const decoded: unknown = deserialize(copy);
    meter.data(decoded);
    const archive = immutable(decoded) as {
      schema: string;
      manifestSHA256: string;
      code: { revision: string; sourceDigest: string };
      provenance: { inputDigest: string; nativeRecipe: string; nativeRecipeDigest: string };
      rawView: SectionInferenceRecords & {
        rawGoalFacts: number[];
        rawGoalEvaluations: number;
        discovery: { available: number[]; stopped: boolean; caps: string[]; pendingRules: unknown[] };
        coverage: { archive: 'captured-complete'; discovery: 'prefix'; generation: 'unknown' };
        completed: unknown;
      };
      arena: {
        depth: number;
        discoveryRuleIds: readonly string[];
        stop: { reason: string; pendingRules: number; caps: readonly string[] };
      };
      selectedSourceCertificateObservation: unknown;
    };
    requireArchive(
      archive.schema === 'observational-original-checked-view-arena-v1' &&
        archive.manifestSHA256 === APPROVED_SECTION_OBSERVATION.manifest &&
        archive.code.revision === APPROVED_SECTION_OBSERVATION.revision &&
        archive.code.sourceDigest === APPROVED_SECTION_OBSERVATION.sourceDigest,
      'Historical observation pin differs',
    );
    meter.data(request);
    const owned = immutable(request);
    requireArchive(
      digest(owned.input) === APPROVED_SECTION_OBSERVATION.inputDigest &&
        digest(owned.recipe) === APPROVED_SECTION_OBSERVATION.recipeDigest &&
        archive.provenance.inputDigest === APPROVED_SECTION_OBSERVATION.inputDigest &&
        archive.provenance.nativeRecipeDigest === APPROVED_SECTION_OBSERVATION.recipeDigest &&
        owned.recipe.id === archive.provenance.nativeRecipe &&
        digest(archive.rawView.snapshot) === APPROVED_SECTION_OBSERVATION.snapshotDigest,
      'Original input/recipe/content pin differs',
    );
    const raw = archive.rawView;
    requireArchive(
      raw.facts.length === 187 &&
        raw.edges.length === 89 &&
        archive.arena.depth === 32 &&
        raw.rawGoalEvaluations === 187 &&
        sameData(raw.coverage, { archive: 'captured-complete', discovery: 'prefix', generation: 'unknown' }, meter),
      'Approved archive dimensions/coverage differs',
    );
    const checked = checkRecords(
      {
        input: owned.input,
        recipe: owned.recipe,
        records: { snapshot: raw.snapshot, context: raw.context, facts: raw.facts, edges: raw.edges, producers: raw.producers },
      },
      meter,
    );
    const { workspace, input, recipe, factMapping, templateMapping } = checked.result;
    meter.stage = 'roots';
    const goal = (claim: Claim) => sectionAreaValue(recipe, claim) !== null,
      goalPolicy = sectionGoalPolicy(workspace.snapshot, workspace.context);
    meter.take('bytes', 64 + 16 * workspace.facts.length);
    const rootFacts: number[] = [],
      available = new Array<boolean>(workspace.facts.length).fill(false);
    for (const fact of raw.discovery.available) {
      meter.take('work');
      requireArchive(natural(fact) && fact < available.length && !available[fact], 'Invalid historical availability');
      available[fact] = true;
      meter.stats.archivedAvailable++;
    }
    for (let fact = 0; fact < workspace.facts.length; fact++) {
      meter.take('work');
      meter.stats.rootEvaluations++;
      if (goal(workspace.facts[fact])) rootFacts.push(fact);
    }
    requireArchive(sameData(rootFacts, raw.rawGoalFacts, meter), 'All matching root facts differ');
    for (const edge of workspace.edges)
      for (let slot = 0; slot < edge.outputs.length; slot++) {
        meter.take('work');
        const matches = goal(edge.conclusions[slot]);
        meter.stats.rawGoalEvaluations++;
        requireArchive(matches === rootFacts.includes(edge.outputs[slot]), 'Raw goal alias mapping differs');
        if (matches) meter.stats.rawRootAliases++;
      }
    meter.stage = 'arena';
    const compiler = createFiniteSupportArenaCompiler({
      workspace,
      authority: SECTION_AUTHORITY,
      goal,
      depth: 32,
      coverage: raw.coverage,
      discoveryRuleIds: archive.arena.discoveryRuleIds,
      stop: {
        reason: raw.discovery.stopped ? 'discovery-stopped' : 'discovery-not-certified-complete',
        pendingRules: raw.discovery.pendingRules.length,
        caps: raw.discovery.caps,
      },
    });
    let state = compiler.completion();
    while (state.status === 'running') {
      meter.stats.arenaAdvances++;
      state = compiler.advance(64);
    }
    meter.arenaStats = state.stats;
    if (state.status === 'inconclusive') throw new ArchiveLimit(`arena:${state.reason}`);
    requireArchive(state.status === 'compiled', state.status === 'unsupported' ? state.reason : 'Arena did not compile');
    const arenaView = finiteSupportArenaView(state.arena);
    const viewSource = arenaView,
      admittedArena = state.arena;
    meter.take('bytes', 256);
    const projection = {
      depth: arenaView.depth,
      coverage: arenaView.coverage,
      discoveryRuleIds: arenaView.discoveryRuleIds,
      stop: arenaView.stop,
      activeEdgeIds: arenaView.activeEdgeIds,
      excludedEdgeIds: arenaView.excludedEdgeIds,
      demands: arenaView.demands,
      roots: arenaView.roots,
      families: arenaView.families,
      productions: arenaView.productions,
    };
    requireArchive(
      sameData(projection, archive.arena, meter) &&
        sameData(
          arenaView.roots.map((id) => arenaView.families[id].fact),
          rootFacts,
          meter,
        ),
      'Fresh packed grammar differs from approved observation',
    );
    requireArchive(checked.valid(), 'Current source changed during arena admission');
    Object.freeze(goalPolicy);
    meter.take('bytes', 192);
    const view: ObservedSectionArchiveView = Object.freeze({
      workspace,
      arena: state.arena,
      input,
      recipe,
      goal,
      goalPolicy,
      factMapping,
      templateMapping,
      rootFacts: Object.freeze(rootFacts),
      archivedAvailable: Object.freeze(available),
      observation: Object.freeze({
        artifact: APPROVED_SECTION_OBSERVATION,
        coverage: raw.coverage,
        discovery: raw.discovery,
        completed: raw.completed,
        selectedCertificate: archive.selectedSourceCertificateObservation,
      }),
      stats: Object.freeze({ ...meter.stats }),
      arenaStats: Object.freeze({ ...state.stats }),
    });
    const handle = Object.freeze({ profile: 'observed-section-archive-admission-v1' as const });
    const savedPolicyId = goalPolicy.id,
      savedAccept = goalPolicy.accept;
    admittedArchives.set(handle, {
      view,
      valid: () =>
        goalPolicy.id === savedPolicyId &&
        goalPolicy.accept === savedAccept &&
        checked.valid(new Meter(meter.limits)) &&
        finiteSupportArenaView(admittedArena) === viewSource,
    });
    return Object.freeze({ status: 'admitted' as const, admission: handle, ...view });
  });
}
