/** A conservative all-captured-root value certificate; it neither proves reachability nor authorizes optimization. */
import { radEq, type Rad } from '../../math/rad';
import type { MeasureScale } from '../../math/dimension';
import { finiteSupportArenaView, type FiniteSupportArena, type FiniteSupportArenaView } from '../claim/finiteSupportArena';
import { factKey, hasSnapshotIdentity, immutable, stableKey } from '../claim/identity';
import { enrolledObjective, teachingActivation } from '../claim/teachingEnrollment';
import { TEACHING_OBJECTIVE_VERSION, type TeachingObjectivePlan } from '../claim/teachingObjective';
import { TEACHING_WEIGHTS } from '../claim/teachingQuality';
import { holds } from '../claim/truth';
import type { Claim, CompleteProofObjective, Cycle, GoalProofPolicy, RuleSpec } from '../claim/types';
import { boundaryInventoryCycle, sectionBoundaryInventory } from '../rules/sectionBoundaryInventory';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import type { SolveInput } from '../types';
import { sectionAreaValue } from './goalValue';
import { sectionGoalPolicy } from './goalPolicy';
import { prepareSectionSource } from './prepare';
import { SECTION_RULES } from './registry';

export interface SectionRootValueProfile {
  readonly profile: 'section-area-root-value-v1';
}
export interface SectionRootValueLimits {
  /** Paid data fields and original source/output records; exact source geometry is borrowed product mathematics. */
  readonly work: number;
  /** Encoded input/source data plus retained audit records; excludes borrowed runtime objects and VM overhead. */
  readonly bytes: number;
}
export const SECTION_ROOT_VALUE_LIMITS: SectionRootValueLimits = Object.freeze({ work: 200_000, bytes: 8 * 1024 * 1024 });
export interface SectionRootValueRequest {
  readonly arena: FiniteSupportArena;
  readonly input: Readonly<SolveInput>;
  /** Caller-declared identity and chapter obligations, not recovered original-plan provenance. */
  readonly planId: string;
  readonly cycle: Cycle;
  readonly requiredChapters?: readonly string[];
}
export interface SectionRootValueProfileView {
  readonly arena: FiniteSupportArena;
  readonly source: FiniteSupportArenaView;
  readonly input: Readonly<SolveInput>;
  readonly quantity: Readonly<MeasureScale>;
  readonly squaredAreaPower: 4;
  readonly publicAreaPower: 2;
  readonly plane: string;
  readonly cycle: Cycle;
  readonly plan: TeachingObjectivePlan;
  readonly goalPolicy: GoalProofPolicy;
  readonly goal: (claim: Claim) => boolean;
  readonly readValue: (claim: Claim) => Rad | null;
  readonly equalValues: typeof radEq;
  readonly objective: CompleteProofObjective;
  readonly objectiveVersion: typeof TEACHING_OBJECTIVE_VERSION;
  readonly weights: typeof TEACHING_WEIGHTS;
  readonly incomplete: 'measured-first';
  readonly value: {
    readonly status: 'certified-all-captured-matching-roots';
    readonly common: Rad;
    readonly roots: readonly {
      readonly fact: number;
      readonly family: number;
      readonly producers: readonly { readonly inference: number; readonly output: number }[];
    }[];
    /** Every matching original raw representation, including inactive producers and unused cooutputs. */
    readonly rawAliases: readonly { readonly inference: number; readonly output: number; readonly fact: number; readonly claim: Claim }[];
  };
  readonly reachability: 'not-certified';
  readonly factUniverseBound: 'not-certified';
  readonly grammarCompleteness: 'not-certified';
  readonly publicationEmbedding: 'unavailable';
  readonly optimization: { readonly status: 'blocked'; readonly reason: 'Fresh current replay/publication embedding unavailable' };
  readonly stats: SectionRootValueLimits;
}
export type SectionRootValueResult =
  | { readonly status: 'certified'; readonly profile: SectionRootValueProfile }
  | { readonly status: 'unsupported'; readonly reason: string }
  | { readonly status: 'inconclusive'; readonly reason: string };
class InvalidProfile extends Error {}
class ProfileLimit extends Error {}
interface OwnedProfile {
  readonly view: SectionRootValueProfileView;
  readonly valid: () => boolean;
}
const profiles = new WeakMap<SectionRootValueProfile, OwnedProfile>();
const natural = (n: number) => Number.isSafeInteger(n) && n >= 0;
function requireProfile(condition: unknown, reason: string): asserts condition {
  if (!condition) throw new InvalidProfile(reason);
}
function field(object: unknown, key: string): unknown {
  requireProfile(
    !!object && typeof object === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(object)),
    'Rule metadata is not a plain record',
  );
  const descriptor = Object.getOwnPropertyDescriptor(object, key);
  requireProfile(!descriptor || 'value' in descriptor, 'Rule metadata accessor');
  return descriptor?.value;
}
/** Typed data and exact callbacks stay separate; no arbitrary callback is serialized or called. */
function ruleParts(rule: RuleSpec) {
  const discovery = field(rule, 'discovery'),
    bound = field(rule, 'boundDiscovery'),
    kind = discovery && field(discovery, 'kind');
  requireProfile(!discovery || kind === 'fact-shapes' || kind === 'finite-demands', 'Unsupported rule discovery metadata');
  return {
    data: {
      id: field(rule, 'id'),
      revision: field(rule, 'revision'),
      cost: field(rule, 'cost'),
      family: field(rule, 'family'),
      chapter: field(rule, 'chapter'),
      print: field(rule, 'print'),
      backwardKinds: field(rule, 'backwardKinds'),
      boundVersion: bound && field(bound, 'version'),
      discovery: discovery
        ? kind === 'fact-shapes'
          ? { kind, shapes: field(discovery, 'shapes') }
          : { kind, demands: field(discovery, 'demands'), gated: field(discovery, 'gated') }
        : undefined,
    },
    functions: [
      field(rule, 'check'),
      field(rule, 'propose'),
      field(rule, 'backward'),
      field(rule, 'deferredDiscovery'),
      discovery && field(discovery, 'propose'),
      bound && field(bound, 'propose'),
    ],
  };
}
/** Later reads walk only the bounded saved shape, without serializing mutable metadata. */
function sameSavedData(actual: unknown, expected: unknown, budget: { work: number }): boolean {
  if (--budget.work < 0) return false;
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
    if (!descriptor || !('value' in descriptor) || !sameSavedData(descriptor.value, (expected as Record<string, unknown>)[key], budget))
      return false;
    count++;
  }
  return Object.getOwnPropertyNames(actual).length === count + Number(array);
}
/** A handle is usable only with its original owned arena and the still-current concrete section policy. */
export function sectionRootValueProfileView(profile: SectionRootValueProfile): SectionRootValueProfileView {
  const owned = profiles.get(profile);
  if (!owned || !owned.valid()) throw Error('Unknown or changed section root-value profile');
  return owned.view;
}

export function createSectionRootValueProfile(
  request: SectionRootValueRequest,
  overrides: Partial<SectionRootValueLimits> = {},
): SectionRootValueResult {
  const stats = { work: 0, bytes: 0 };
  try {
    const limits = { ...SECTION_ROOT_VALUE_LIMITS, ...overrides };
    for (const key of Object.keys(limits) as (keyof SectionRootValueLimits)[])
      requireProfile(
        Object.hasOwn(SECTION_ROOT_VALUE_LIMITS, key) && natural(limits[key]) && limits[key] <= SECTION_ROOT_VALUE_LIMITS[key],
        'Invalid section root-value limit',
      );
    const take = (key: keyof SectionRootValueLimits, n: number) => {
      if (n > limits[key] - stats[key]) throw new ProfileLimit(key);
      stats[key] += n;
    };
    // Validate bounded plain data before immutable/structuredClone/source preparation can allocate a copy.
    const visiting = new WeakSet<object>();
    function data(value: unknown, depth = 0): void {
      take('work', 1);
      take('bytes', 8);
      requireProfile(depth <= 64, 'Input data nesting is unsupported');
      if (value === undefined || value === null || typeof value === 'boolean') return;
      if (typeof value === 'number') return requireProfile(Number.isFinite(value), 'Non-finite source number');
      if (typeof value === 'string') {
        take('bytes', 2 * value.length);
        return;
      }
      if (typeof value === 'bigint') {
        requireProfile(value < 1n << 8192n && value > -(1n << 8192n), 'Source integer is too large');
        take('bytes', 2 * value.toString().length);
        return;
      }
      requireProfile(typeof value === 'object', 'Source contains non-data values');
      const object = value as object;
      requireProfile(!visiting.has(object), 'Cyclic source data');
      requireProfile(Array.isArray(object) || [Object.prototype, null].includes(Object.getPrototypeOf(object)), 'Source is not plain data');
      if (Array.isArray(object)) requireProfile(object.length <= 65_536, 'Oversized source array');
      visiting.add(object);
      let count = 0;
      for (const key in object) {
        count++;
        if (Array.isArray(object))
          requireProfile(
            Number.isSafeInteger(Number(key)) && String(Number(key)) === key && Number(key) >= 0 && Number(key) < object.length,
            'Extra source array field',
          );
        requireProfile(Object.hasOwn(object, key), 'Inherited source data');
        take('bytes', 2 * key.length);
        const descriptor = Object.getOwnPropertyDescriptor(object, key)!;
        requireProfile('value' in descriptor, 'Source accessors are unsupported');
        data(descriptor.value, depth + 1);
      }
      requireProfile(
        Object.getOwnPropertyNames(object).length === count + Number(Array.isArray(object)) &&
          (!Array.isArray(object) || count === object.length),
        'Sparse or hidden source data',
      );
      requireProfile(Object.getOwnPropertySymbols(object).length === 0, 'Symbol source fields are unsupported');
      visiting.delete(object);
    }
    const source = finiteSupportArenaView(request.arena);
    data(request.input);
    data(request.cycle);
    data(request.planId);
    data(request.requiredChapters);
    data(source.snapshot);
    data(source.facts);
    data(source.sourceEdges);
    requireProfile(source.registry.length === SECTION_RULES.length, 'Registry is not the full current section registry');
    take('bytes', 256 * source.registry.length);
    const seal = (rule: RuleSpec) => {
      const projected = ruleParts(rule);
      data(projected.data);
      return { rule, data: immutable(projected.data), functions: Object.freeze(projected.functions) };
    };
    const registrySeal = source.registry.map(seal),
      currentRegistrySeal = SECTION_RULES.map(seal);
    const sameSeal = (left: (typeof registrySeal)[number], right: (typeof registrySeal)[number]) =>
      left.functions.every((fn, i) => fn === right.functions[i]) && sameSavedData(left.data, right.data, { work: limits.work });
    requireProfile(
      new Set(registrySeal.map((row) => row.data.id)).size === SECTION_RULES.length &&
        registrySeal.every((row) => currentRegistrySeal.some((current) => sameSeal(row, current))),
      'Registry is not the full current section registry',
    );
    requireProfile(request.planId.length > 0 && request.planId.length <= 256, 'Invalid declared plan identity');
    requireProfile(
      !request.requiredChapters ||
        (request.requiredChapters.length <= 6 &&
          new Set(request.requiredChapters).size === request.requiredChapters.length &&
          request.requiredChapters.every((chapter) =>
            ['foundations', 'planimetry', 'parallelism', 'perpendicularity', 'polyhedra', 'volumes'].includes(chapter),
          )),
      'Invalid chapter obligations',
    );
    const input = immutable(request.input),
      cycle = immutable(request.cycle),
      requiredChapters = request.requiredChapters && immutable(request.requiredChapters),
      admitted = prepareSectionSource(input, 'section');
    requireProfile(admitted.status === 'ready', 'Original section source is not admitted');
    const snapshot = source.snapshot;
    requireProfile(hasSnapshotIdentity(snapshot) && SECTION_AUTHORITY.validate(snapshot), 'Foreign section snapshot');
    requireProfile(stableKey(admitted.context) === stableKey(source.context), 'Foreign section context');
    requireProfile(stableKey(admitted.base.admission) === stableKey(snapshot.admission), 'Foreign original source admission');
    requireProfile(stableKey(admitted.base.figure) === stableKey(snapshot.figure), 'Foreign original figure');
    requireProfile(stableKey(admitted.base.sources) === stableKey(snapshot.sources), 'Foreign original source claims');
    for (const key of ['points', 'planes'] as const)
      for (const [id, original] of Object.entries(admitted.base[key]))
        requireProfile(stableKey(snapshot[key][id]) === stableKey(original), 'Section extension rewrites original source');
    requireProfile(snapshot.section?.kind === 'section' && snapshot.section.plane === admitted.question.plane, 'Foreign section target');
    const inventory = sectionBoundaryInventory(snapshot),
      expected = inventory && boundaryInventoryCycle(inventory, snapshot.section.goalCorners, cycle);
    requireProfile(
      expected && cycle.length >= 3 && cycle.length <= 40 && new Set(cycle).size === cycle.length,
      'Invalid section boundary cycle',
    );
    const recipe = immutable({ question: admitted.question, cycle });
    requireProfile(
      factKey({ kind: 'section-boundary', plane: snapshot.section.plane, cycle }) ===
        factKey({ kind: 'section-boundary', plane: snapshot.section.plane, cycle: expected }),
      'Foreign section boundary cycle',
    );
    const scale = input.scale ?? { kind: 'plain' as const };
    requireProfile(
      scale.kind === 'plain' ||
        (scale.kind === 'symbol' && scale.symbol === 'a') ||
        (scale.kind === 'unit' && ['mm', 'cm', 'dm', 'm'].includes(scale.unit)),
      'Unsupported source quantity',
    );
    const quantity = immutable(scale),
      goalPolicy = sectionGoalPolicy(snapshot, source.context),
      plan = Object.freeze({ id: request.planId, snapshot, goalPolicy, ...(requiredChapters ? { requiredChapters } : {}) }),
      objective = enrolledObjective('section', {
        context: source.context,
        registry: source.registry,
        plans: [plan],
        incomplete: 'measured-first',
      });
    requireProfile(
      objective && objective.id === TEACHING_OBJECTIVE_VERSION && objective.incomplete === 'measured-first',
      'Current section teaching objective is unavailable',
    );
    Object.freeze(objective);
    const readValue = (claim: Claim) => sectionAreaValue(recipe, claim),
      goal = (claim: Claim) => readValue(claim) !== null;
    const matching: number[] = [];
    let common: Rad | undefined;
    const check = (claim: Claim) => {
      const value = readValue(claim);
      if (value === null) return false;
      requireProfile(holds(snapshot, claim), 'Stronger all-root invariant has a false matching raw claim');
      requireProfile(common === undefined || radEq(common, value), 'Stronger all-root invariant has conflicting values');
      common ??= value;
      return true;
    };
    for (const [fact, claim] of source.facts.entries()) {
      take('work', 1);
      if (check(claim)) {
        take('bytes', 16);
        matching.push(fact);
      }
    }
    requireProfile(common !== undefined && matching.length > 0, 'No matching section-area roots');
    take('bytes', 96 * source.roots.length);
    const families = source.roots.map((id) => source.families[id]);
    requireProfile(
      families.length === matching.length &&
        new Set(families.map((family) => family?.fact)).size === matching.length &&
        matching.every((fact) => families.some((family) => family?.fact === fact && family.remainingDepth === source.depth)),
      'Incomplete matching section root set',
    );
    take('bytes', 96 * matching.length);
    const rows = matching.map((fact) => ({
        fact,
        family: families.find((family) => family.fact === fact)!.id,
        producers: [] as { inference: number; output: number }[],
      })),
      byFact = new Map(rows.map((row) => [row.fact, row])),
      rawAliases: { inference: number; output: number; fact: number; claim: Claim }[] = [];
    for (const edge of source.sourceEdges)
      for (const [output, fact] of edge.outputs.entries()) {
        take('work', 1);
        const raw = edge.conclusions[output];
        requireProfile(raw && factKey(raw) === factKey(source.facts[fact]), 'Changed raw producer mapping');
        const row = byFact.get(fact);
        if (row) {
          requireProfile(check(raw), 'Raw root alias no longer matches the section goal');
          take('bytes', 160);
          row.producers.push({ inference: edge.id, output });
          rawAliases.push({ inference: edge.id, output, fact, claim: raw });
        } else requireProfile(!goal(raw), 'Raw root alias is absent from the matching fact set');
      }
    for (const row of rows) {
      const demanded = source.demands.find((demand) => demand.fact === row.fact);
      requireProfile(demanded && stableKey(demanded.producers) === stableKey(row.producers), 'Incomplete original root producers');
    }
    const arena = request.arena,
      validate = SECTION_AUTHORITY.validate,
      goalCorner = SECTION_AUTHORITY.goalCorner;
    const valid = () => {
      const budget = { work: SECTION_ROOT_VALUE_LIMITS.work };
      const unchanged = (rule: RuleSpec, saved: (typeof registrySeal)[number]) => {
        if (rule !== saved.rule) return false;
        const actual = ruleParts(rule);
        return actual.functions.every((fn, i) => fn === saved.functions[i]) && sameSavedData(actual.data, saved.data, budget);
      };
      return (
        finiteSupportArenaView(arena) === source &&
        SECTION_AUTHORITY.validate === validate &&
        SECTION_AUTHORITY.goalCorner === goalCorner &&
        teachingActivation('section') === 'teaching' &&
        source.registry.length === registrySeal.length &&
        SECTION_RULES.length === currentRegistrySeal.length &&
        source.registry.every((rule, i) => unchanged(rule, registrySeal[i])) &&
        SECTION_RULES.every((rule, i) => unchanged(rule, currentRegistrySeal[i]))
      );
    };
    requireProfile(valid(), 'Section policy changed during certification');
    const view: SectionRootValueProfileView = Object.freeze({
      arena,
      source,
      input,
      quantity,
      squaredAreaPower: 4,
      publicAreaPower: 2,
      plane: snapshot.section.plane,
      cycle,
      plan,
      goalPolicy,
      goal,
      readValue,
      equalValues: radEq,
      objective,
      objectiveVersion: TEACHING_OBJECTIVE_VERSION,
      weights: TEACHING_WEIGHTS,
      incomplete: 'measured-first',
      value: immutable({ status: 'certified-all-captured-matching-roots' as const, common, roots: rows, rawAliases }),
      reachability: 'not-certified',
      factUniverseBound: 'not-certified',
      grammarCompleteness: 'not-certified',
      publicationEmbedding: 'unavailable',
      optimization: Object.freeze({ status: 'blocked', reason: 'Fresh current replay/publication embedding unavailable' }),
      stats: Object.freeze({ ...stats }),
    });
    const profile: SectionRootValueProfile = Object.freeze({ profile: 'section-area-root-value-v1' });
    profiles.set(profile, { view, valid });
    return { status: 'certified', profile };
  } catch (error) {
    return error instanceof ProfileLimit
      ? { status: 'inconclusive', reason: error.message }
      : { status: 'unsupported', reason: error instanceof Error ? error.message : String(error) };
  }
}
