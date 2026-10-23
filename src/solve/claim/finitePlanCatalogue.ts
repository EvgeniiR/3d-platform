/** Owned finite inventory. Labels/digests describe provenance; only live factory source membership grants execution. */
import { appLocale } from '../../i18n/locale';
import type { CompetitionPlan, CompetitionRequest } from './competition';
import { compatibleRules } from './competitionPolicy';
import { FiniteCompetitionInterruption, type FiniteCompetitionPlan } from './finiteCompetition';
import { inferenceWorkspaceGuardWork, isOwnedInferenceWorkspace } from './inferenceWorkspace';
import { proofContext } from './policy';
import { immutable, isImmutableData } from './identity';
import type { SchoolContinuationPolicy } from './schoolRenderPlanTypes';

export const FINITE_CATALOGUE_LIMITS = Object.freeze({
  plans: 256,
  page: 24,
  roots: 4096,
  selectors: 1536,
  /** Owned bytes in one declared descriptor or header. */
  metadataBytes: 1_048_576,
  /** Fields in one declared descriptor or header. */
  fields: 65_536,
  string: 4096,
  /** Global checked-input UTF-16/structure estimate, combining owned metadata and borrowed source graphs; not JS heap. */
  borrowedBytes: 16 * 1024 * 1024,
  guardWork: 16_777_216,
  guardBytes: 512 * 1024 * 1024,
});
export interface FiniteCatalogueFrame {
  /** Exact original request object; a serialized digest cannot replace this identity. */
  readonly original: object;
  readonly question: object;
  readonly quantity: { readonly kind: string; readonly exponent: number; readonly scale: string };
  readonly generation: 'complete' | 'prefix' | 'unknown';
  /** This API performs no acquisition. An upstream receipt remains separate from traversal charges. */
  readonly acquisition: { readonly status: 'already-owned' | 'unknown'; readonly work?: number; readonly bytes?: number };
}
export type FiniteCatalogueBinding =
  | { readonly id: string; readonly source: FiniteCompetitionPlan }
  | { readonly id: string; readonly pending: 'missing-source' | 'unsupported-source'; readonly reason: string };
interface FinitePlanDescriptor {
  readonly ordinal: number;
  readonly id: string;
  readonly snapshot: CompetitionPlan['snapshot'];
  /** Observational context grouping, never permission to share a namespace/programme. */
  readonly contextGroup: number;
  readonly constructors: CompetitionPlan['snapshot']['constructors'];
  readonly context: CompetitionRequest<unknown>['context'];
  readonly goalPolicy: string;
  readonly requiredChapters: CompetitionPlan['requiredChapters'];
  readonly renderPolicy: string;
  readonly scheduling: Readonly<Pick<CompetitionPlan, 'searchClass' | 'searchApproach' | 'searchPriority'>>;
  /** Live structural programme identity, retained for observation only; equal content grants no sharing authority. */
  readonly source?: Readonly<
    Pick<FiniteCompetitionPlan, 'depth' | 'roots' | 'graph' | 'generation'> & {
      readonly namespace: object;
      readonly edges: FiniteCompetitionPlan['workspace']['edges'];
    }
  >;
  readonly binding: 'owned-source' | 'missing-source' | 'unsupported-source';
  readonly reason?: string;
}
declare const catalogueBrand: unique symbol;
export interface FinitePlanCatalogue {
  readonly [catalogueBrand]: true;
  readonly id: string;
  readonly descriptors: readonly FinitePlanDescriptor[];
  readonly frame: FiniteCatalogueFrame;
  readonly admission: {
    readonly scope: 'descriptor-units-v1';
    /** Cumulative traversal totals; limits below apply per descriptor/header or globally as named. */
    readonly fields: number;
    readonly metadataBytes: number;
    readonly borrowedBytes: number;
    readonly unitFields: number;
    readonly unitOwnedBytes: number;
    readonly totalBytes: number;
    readonly bookkeeping: {
      readonly guardedObjects: number;
      readonly guardedFields: number;
      readonly sealBytesEstimate: number;
      readonly sealByteLimit: number;
      readonly copiedInputBytesBound: number;
      readonly copyWrapperBytesBound: number;
      readonly planRecords: number;
      readonly bindingRecords: number;
      readonly registryEntries: number;
    };
  };
}
export interface FiniteCatalogueData {
  readonly request: CompetitionRequest<unknown, SchoolContinuationPolicy | undefined>;
  readonly catalogue: FinitePlanCatalogue;
  readonly bindings: readonly FiniteCatalogueBinding[];
  readonly context: CompetitionRequest<unknown>['context'];
  guardAccounting(): Readonly<{ work: number; bytes: number }>;
  assertUnchanged(): void;
}
const catalogues = new WeakMap<object, FiniteCatalogueData>();

/** Dense data vectors have no caller-owned iterator, entries/map method or foreign prototype. */
function dataArray(value: unknown, maximum: number): asserts value is readonly unknown[] {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) throw Error('Expected finite dense data array');
  const length = Object.getOwnPropertyDescriptor(value, 'length');
  if (!length || !('value' in length) || !Number.isSafeInteger(length.value) || length.value < 0 || length.value > maximum)
    throw Error('Outside finite metadata vector envelope');
  const keys = Reflect.ownKeys(value);
  if (
    keys.length !== length.value + 1 ||
    keys.some((key) => typeof key !== 'string' || (key !== 'length' && (!/^(0|[1-9][0-9]*)$/.test(key) || Number(key) >= length.value)))
  )
    throw Error('Expected finite dense data array');
  for (let i = 0; i < length.value; i++) {
    const descriptor = Object.getOwnPropertyDescriptor(value, String(i));
    if (!descriptor || !('value' in descriptor)) throw Error('Finite data array cannot execute getters');
  }
}

interface Seal {
  readonly object: object;
  readonly prototype: object | null;
  readonly descriptors: PropertyDescriptorMap;
}
/** Bounds newly owned metadata in each declared unit/header after immutable snapshot borrowing; identity aliases allocate once. */
function metadataSeal(unitVectors: ReadonlySet<object> = new Set(), cumulativeGuardLimit = true) {
  const seen = new WeakSet<object>();
  const active = new WeakSet<object>();
  const seals: Seal[] = [];
  let fields = 0,
    metadataBytes = 0,
    borrowedBytes = 0,
    guardedFields = 0;
  const visit = (value: unknown, borrowed = false, depth = 0, scope = { fields: 0, metadataBytes: 0 }): void => {
    if (depth > 64) throw Error('Outside finite metadata depth envelope');
    if (typeof value === 'string') {
      if (value.length > (borrowed ? FINITE_CATALOGUE_LIMITS.borrowedBytes / 2 : FINITE_CATALOGUE_LIMITS.string))
        throw Error('Outside finite metadata string envelope');
      if (borrowed) borrowedBytes += 2 * value.length;
      else {
        metadataBytes += 2 * value.length;
        scope.metadataBytes += 2 * value.length;
      }
    } else if (typeof value === 'bigint') {
      const bytes = 2 * value.toString().length;
      if (borrowed) borrowedBytes += bytes;
      else {
        metadataBytes += bytes;
        scope.metadataBytes += bytes;
      }
    } else if (value && typeof value === 'object') {
      if (active.has(value)) throw Error('Cyclic finite metadata');
      if (seen.has(value)) return;
      seen.add(value);
      active.add(value);
      if (isOwnedInferenceWorkspace(value)) {
        active.delete(value);
        return;
      }
      if (Array.isArray(value)) dataArray(value, FINITE_CATALOGUE_LIMITS.fields);
      const prototype = Object.getPrototypeOf(value);
      if (prototype !== null && prototype !== Object.prototype && prototype !== Array.prototype)
        throw Error('Expected finite plain metadata');
      const keys = Reflect.ownKeys(value);
      if (keys.length > FINITE_CATALOGUE_LIMITS.fields - scope.fields) throw Error('Outside finite metadata field envelope');
      const descriptors = Object.getOwnPropertyDescriptors(value);
      fields += keys.length;
      scope.fields += keys.length;
      if (borrowed) borrowedBytes += 24 + 16 * keys.length;
      else {
        metadataBytes += 24 + 16 * keys.length;
        scope.metadataBytes += 24 + 16 * keys.length;
      }
      if (!Object.isFrozen(value)) {
        guardedFields += keys.length;
        if (64 * (seals.length + 1) + 48 * guardedFields > FINITE_CATALOGUE_LIMITS.guardBytes)
          throw Error('Finite metadata bookkeeping envelope');
        seals.push({ object: value, prototype, descriptors });
      }
      for (const key of keys) {
        if (typeof key !== 'string') throw Error('Unexpected symbolic finite metadata');
        const descriptor = descriptors[key];
        if (!('value' in descriptor)) throw Error('Finite metadata cannot execute getters');
        visit(key, borrowed, depth + 1, scope);
        visit(descriptor.value, borrowed, depth + 1, unitVectors.has(value) && key !== 'length' ? { fields: 0, metadataBytes: 0 } : scope);
      }
      active.delete(value);
    }
    if (
      scope.metadataBytes > FINITE_CATALOGUE_LIMITS.metadataBytes ||
      metadataBytes + borrowedBytes > FINITE_CATALOGUE_LIMITS.borrowedBytes
    )
      throw Error('Outside finite metadata byte envelope');
  };
  const guards = { work: 0, bytes: 0 };
  const assertUnchanged = () => {
    const startWork = cumulativeGuardLimit ? 0 : guards.work,
      startBytes = cumulativeGuardLimit ? 0 : guards.bytes;
    for (const seal of seals) {
      const current = Object.getOwnPropertyDescriptors(seal.object);
      const keys = Reflect.ownKeys(seal.descriptors);
      guards.work += 1 + keys.length;
      guards.bytes += 24 + 16 * keys.length;
      if (guards.work - startWork > FINITE_CATALOGUE_LIMITS.guardWork || guards.bytes - startBytes > FINITE_CATALOGUE_LIMITS.guardBytes)
        throw new FiniteCompetitionInterruption('Finite metadata guard budget');
      if (
        Object.getPrototypeOf(seal.object) !== seal.prototype ||
        Reflect.ownKeys(current).length !== keys.length ||
        keys.some((key) => {
          const before = Reflect.get(seal.descriptors, key) as PropertyDescriptor;
          const after = Reflect.get(current, key) as PropertyDescriptor | undefined;
          return (
            !after ||
            ['value', 'get', 'set', 'writable', 'enumerable', 'configurable'].some(
              (field) => Reflect.get(before, field) !== Reflect.get(after, field),
            )
          );
        })
      )
        throw new FiniteCompetitionInterruption('Finite catalogue publication frame changed');
    }
  };
  return {
    visit,
    assertUnchanged,
    guards,
    totals: () => ({ fields, metadataBytes, borrowedBytes }),
    bookkeeping: () => ({ guardedObjects: seals.length, guardedFields, sealBytesEstimate: 64 * seals.length + 48 * guardedFields }),
  };
}

/** Pure preflight for adapters before source-only mathematical admission; never grants source authority. */
export function finiteMetadataEnvelope(value: unknown) {
  const seal = metadataSeal();
  seal.visit(value, true);
  return Object.freeze(seal.totals());
}

/**
 * A typed bounded inventory owns one header and at most 256 descriptor units. Each unit retains
 * the ordinary field/depth limits; one identity ledger charges all bytes, with no content sharing.
 */
export function finiteMetadataInventory(value: object, unitsKey: string) {
  dataProperties(value, FINITE_CATALOGUE_LIMITS.fields);
  const descriptor = Object.getOwnPropertyDescriptor(value, unitsKey);
  if (!descriptor || !('value' in descriptor)) throw Error('Missing finite inventory vector');
  const units = descriptor.value as unknown;
  dataArray(units, FINITE_CATALOGUE_LIMITS.plans);
  const seal = metadataSeal(new Set([units]));
  seal.visit(value, true);
  return Object.freeze({
    ...seal.totals(),
    scope: 'descriptor-units-v1' as const,
    units: units.length,
    unitFields: FINITE_CATALOGUE_LIMITS.fields,
    unitOwnedBytes: FINITE_CATALOGUE_LIMITS.metadataBytes,
    totalBytes: FINITE_CATALOGUE_LIMITS.borrowedBytes,
  });
}

/** A bounded borrowed data frame guard grants no mathematical source authority. */
export function createFiniteMetadataGuard(value: object) {
  dataProperties(value, FINITE_CATALOGUE_LIMITS.fields);
  const seal = metadataSeal(new Set(), false);
  seal.visit(value, true);
  return Object.freeze({
    limitScope: 'per-comparison' as const,
    assertUnchanged: seal.assertUnchanged,
    accounting: () => Object.freeze({ ...seal.guards }),
  });
}

function dataProperties(value: object, maximum: number): void {
  if (!value || typeof value !== 'object' || (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null))
    throw Error('Expected finite plain data record');
  const keys = Reflect.ownKeys(value);
  if (keys.length > maximum) throw Error('Outside finite metadata object envelope');
  if (keys.some((key) => !('value' in Object.getOwnPropertyDescriptor(value, key)!))) throw Error('Finite metadata cannot execute getters');
}

/** Generic original/question/quantity labels are declared provenance; adapters independently admit their source frame. */
/** Binding requires the complete ordered plan inventory, including entries without a usable source. */
export function createFinitePlanCatalogue<Value>(
  request: CompetitionRequest<Value, SchoolContinuationPolicy | undefined>,
  input: { readonly id: string; readonly frame: FiniteCatalogueFrame; readonly bindings: readonly FiniteCatalogueBinding[] },
): FinitePlanCatalogue {
  dataProperties(request, 32);
  dataProperties(input, 8);
  dataArray(request.plans, FINITE_CATALOGUE_LIMITS.plans);
  dataArray(input.bindings, FINITE_CATALOGUE_LIMITS.plans);
  const seal = metadataSeal(new Set([request.plans, input.bindings]));
  for (let ordinal = 0; ordinal < request.plans.length; ordinal++) {
    const plan = Object.getOwnPropertyDescriptor(request.plans, String(ordinal))!.value as CompetitionPlan;
    dataProperties(plan, 32);
    // Only known immutable snapshot graphs are exempt from owned descriptor limits.
    if (isImmutableData(plan.snapshot)) seal.visit(plan.snapshot, true);
  }
  // Validate owned envelopes before borrowed provenance so aliases cannot change their accounting class.
  // Bound every owned recipe field before copying data or invoking any authority callback.
  seal.visit(request);
  for (const binding of input.bindings) {
    dataProperties(binding, 4);
    seal.visit(binding);
  }
  seal.visit(input.frame, true);
  seal.visit(input);
  if (
    request.engine !== undefined ||
    request.finite !== undefined ||
    typeof input.id !== 'string' ||
    !input.id.trim() ||
    input.id.length > 1024 ||
    !request.plans.length ||
    request.plans.length > FINITE_CATALOGUE_LIMITS.plans ||
    input.bindings.length !== request.plans.length
  )
    throw Error('Outside finite catalogue plan envelope');
  if (
    !['complete', 'prefix', 'unknown'].includes(input.frame.generation) ||
    !['already-owned', 'unknown'].includes(input.frame.acquisition.status) ||
    !Number.isSafeInteger(input.frame.quantity.exponent) ||
    typeof input.frame.quantity.kind !== 'string' ||
    !input.frame.quantity.kind.trim() ||
    typeof input.frame.quantity.scale !== 'string' ||
    !input.frame.quantity.scale.trim()
  )
    throw Error('Invalid finite catalogue request frame');
  const context = proofContext(request.context);
  // One copy operation preserves aliases across all pure retained metadata. Source namespaces stay separate.
  const copied = immutable({
    question: input.frame.question,
    quantity: input.frame.quantity,
    acquisition: input.frame.acquisition,
    roots: input.bindings.map((binding) => ('source' in binding ? binding.source.roots : undefined)),
    requiredChapters: request.plans.map((plan) => plan.requiredChapters),
  });
  // Inspect every request field, but source-heavy plan subgraphs retain their separate borrowed accounting.
  const requestProperties = Object.getOwnPropertyDescriptors(request);
  const requestPrototype = Object.getPrototypeOf(request);
  let roots = 0,
    selectors = 0;
  const ids = new Set<string>();
  const fullRules = new Map(request.registry.map((rule) => [rule.id, rule]));
  const sourceSeals: {
    readonly source: FiniteCompetitionPlan;
    readonly workspace: FiniteCompetitionPlan['workspace'];
    readonly edges: FiniteCompetitionPlan['workspace']['edges'];
    readonly facts: FiniteCompetitionPlan['workspace']['facts'];
  }[] = [];
  const snapshots = new Map<CompetitionPlan['snapshot'], number>();
  const descriptors: FinitePlanDescriptor[] = [];
  const planRefs = [...request.plans];
  for (let ordinal = 0; ordinal < request.plans.length; ordinal++) {
    const plan = request.plans[ordinal];
    const binding = input.bindings[ordinal];
    if (
      typeof plan.id !== 'string' ||
      !plan.id.trim() ||
      plan.id.length > 1024 ||
      ids.has(plan.id) ||
      binding.id !== plan.id ||
      (plan.searchClass !== undefined && (typeof plan.searchClass !== 'string' || !plan.searchClass.trim())) ||
      (plan.searchApproach !== undefined && (typeof plan.searchApproach !== 'string' || !plan.searchApproach.trim())) ||
      (plan.searchPriority !== undefined && !Number.isFinite(plan.searchPriority))
    )
      throw Error('Invalid ordered finite plan inventory');
    ids.add(plan.id);
    seal.visit(plan.snapshot, true);
    // Snapshot and registry already have independent bounds before this complete recipe is inspected.
    seal.visit(plan);
    if (!snapshots.has(plan.snapshot)) snapshots.set(plan.snapshot, snapshots.size);
    let reason: string | undefined;
    if ('source' in binding) {
      const source = binding.source,
        workspace = source.workspace;
      if (
        source.id !== plan.id ||
        !isOwnedInferenceWorkspace(workspace) ||
        !workspace.authorized ||
        !workspace.matches(plan.snapshot, context, request.registry, request.authority) ||
        workspace.snapshot.id !== plan.snapshot.id
      )
        throw Error('Finite catalogue requires its genuine current source capability');
      if (
        workspace.registry.length !== request.registry.length ||
        workspace.registry.some((rule) => {
          const expected = fullRules.get(rule.id);
          return (
            !expected ||
            Reflect.ownKeys(rule).length !== Reflect.ownKeys(expected).length ||
            Reflect.ownKeys(rule).some((key) => Reflect.get(rule, key) !== Reflect.get(expected, key))
          );
        })
      )
        throw Error('Finite catalogue current producer frame mismatch');
      // A content-equivalent independently owned snapshot never donates construction ownership.
      if (workspace.snapshot !== plan.snapshot) throw Error('Finite source snapshot ownership mismatch');
      if (
        !Number.isSafeInteger(source.depth) ||
        source.depth < 1 ||
        source.depth > 24 ||
        !['declared-complete', 'captured-prefix'].includes(source.graph) ||
        !['complete', 'prefix'].includes(source.generation)
      )
        throw Error('Invalid finite source language declaration');
      if (source.roots.length > FINITE_CATALOGUE_LIMITS.roots - roots) throw Error('Outside finite catalogue root envelope');
      roots += source.roots.length;
      for (const root of source.roots) {
        if (!Number.isSafeInteger(root.fact) || root.fact < 0) throw Error('Invalid finite catalogue root');
        selectors += root.producers?.length ?? 0;
        if (
          selectors > FINITE_CATALOGUE_LIMITS.selectors ||
          root.producers?.some(
            (p) => !Number.isSafeInteger(p.inference) || p.inference < 0 || !Number.isSafeInteger(p.output) || p.output < 0,
          )
        )
          throw Error('Outside finite catalogue producer envelope');
      }
      seal.visit(source);
      seal.visit(workspace.snapshot, true);
      seal.visit(workspace.context, true);
      seal.visit(workspace.registry, true);
      seal.visit(workspace.facts, true);
      seal.visit(workspace.edges, true);
      if (workspace.edges.some(({ rule }) => !plan.rules.some(({ id }) => id === rule)))
        throw Error('Finite graph exceeds focused plan rules');
      sourceSeals.push({ source, workspace, edges: workspace.edges, facts: workspace.facts });
    } else {
      if (
        !['missing-source', 'unsupported-source'].includes(binding.pending) ||
        typeof binding.reason !== 'string' ||
        !binding.reason.trim()
      )
        throw Error('Invalid pending source');
      reason = binding.reason;
      seal.visit(binding);
    }
    descriptors.push(
      Object.freeze({
        ordinal,
        id: plan.id,
        snapshot: plan.snapshot,
        contextGroup: snapshots.get(plan.snapshot)!,
        constructors: plan.snapshot.constructors,
        context,
        goalPolicy: plan.goalPolicy.id,
        requiredChapters: copied.requiredChapters[ordinal],
        renderPolicy: (plan.renderPolicy ?? request.renderPolicy).id,
        scheduling: Object.freeze({
          searchClass: plan.searchClass,
          searchApproach: plan.searchApproach,
          searchPriority: plan.searchPriority,
        }),
        ...('source' in binding
          ? {
              source: Object.freeze({
                depth: binding.source.depth,
                roots: copied.roots[ordinal]!,
                graph: binding.source.graph,
                generation: binding.source.generation,
                namespace: binding.source.workspace.namespace,
                edges: binding.source.workspace.edges,
              }),
            }
          : {}),
        binding: 'source' in binding ? 'owned-source' : binding.pending,
        ...(reason ? { reason } : {}),
      }),
    );
  }
  if (!compatibleRules(request.plans, request.registry)) throw Error('Finite catalogue full registry mismatch');
  // Known authority/publication callbacks are sealed by exact own property identity, including nested rule metadata above.
  seal.visit(request.authority);
  seal.visit(request);
  seal.visit(input);
  const locale = appLocale();
  const bindingRefs = [...input.bindings];
  const ownedBindings = Object.freeze(
    input.bindings.map((binding, index): FiniteCatalogueBinding =>
      'source' in binding
        ? Object.freeze({ id: binding.id, source: Object.freeze({ ...binding.source, roots: copied.roots[index]! }) })
        : Object.freeze({ ...binding }),
    ),
  );
  const catalogue = Object.freeze({
    id: input.id,
    descriptors: Object.freeze(descriptors),
    frame: Object.freeze({
      ...input.frame,
      question: copied.question,
      quantity: copied.quantity,
      acquisition: copied.acquisition,
    }),
    admission: Object.freeze({
      ...seal.totals(),
      scope: 'descriptor-units-v1' as const,
      unitFields: FINITE_CATALOGUE_LIMITS.fields,
      unitOwnedBytes: FINITE_CATALOGUE_LIMITS.metadataBytes,
      totalBytes: FINITE_CATALOGUE_LIMITS.borrowedBytes,
      bookkeeping: Object.freeze({
        ...seal.bookkeeping(),
        sealByteLimit: FINITE_CATALOGUE_LIMITS.guardBytes,
        // Two <=256 wrappers and their keys are bounded separately from copied input records.
        copyWrapperBytesBound: 16_384,
        copiedInputBytesBound: seal.totals().metadataBytes + seal.totals().borrowedBytes + 16_384,
        planRecords: request.plans.length,
        bindingRecords: input.bindings.length,
        registryEntries: fullRules.size,
      }),
    }),
  }) as FinitePlanCatalogue;
  const data: FiniteCatalogueData = Object.freeze({
    request: request as CompetitionRequest<unknown, SchoolContinuationPolicy | undefined>,
    catalogue,
    bindings: ownedBindings,
    context,
    guardAccounting: () => Object.freeze({ ...seal.guards }),
    assertUnchanged() {
      seal.assertUnchanged();
      const current = Object.getOwnPropertyDescriptors(request);
      if (
        appLocale() !== locale ||
        Object.getPrototypeOf(request) !== requestPrototype ||
        Reflect.ownKeys(current).length !== Reflect.ownKeys(requestProperties).length ||
        Reflect.ownKeys(requestProperties).some((key) => {
          const before = Reflect.get(requestProperties, key) as PropertyDescriptor;
          const after = Reflect.get(current, key) as PropertyDescriptor | undefined;
          return (
            !after ||
            ['value', 'get', 'set', 'writable', 'enumerable', 'configurable'].some(
              (field) => Reflect.get(before, field) !== Reflect.get(after, field),
            )
          );
        }) ||
        request.plans.length !== planRefs.length ||
        request.plans.some((plan, i) => plan !== planRefs[i]) ||
        input.bindings.length !== bindingRefs.length ||
        input.bindings.some((binding, i) => binding !== bindingRefs[i])
      )
        throw new FiniteCompetitionInterruption('Finite catalogue request, order or locale changed');
      for (const captured of sourceSeals) {
        const work = inferenceWorkspaceGuardWork(captured.workspace);
        seal.guards.work += work;
        seal.guards.bytes += 16 * work;
        if (seal.guards.work > FINITE_CATALOGUE_LIMITS.guardWork || seal.guards.bytes > FINITE_CATALOGUE_LIMITS.guardBytes)
          throw new FiniteCompetitionInterruption('Finite source guard budget');
        if (
          !isOwnedInferenceWorkspace(captured.workspace) ||
          captured.source.workspace !== captured.workspace ||
          captured.workspace.edges !== captured.edges ||
          captured.workspace.facts !== captured.facts
        )
          throw new FiniteCompetitionInterruption('Finite catalogue live source changed');
      }
    },
  });
  catalogues.set(catalogue, data);
  data.assertUnchanged();
  return catalogue;
}

/** Private membership lookup: arbitrary descriptors/IDs cannot reopen live source authority. */
export function finiteCatalogueData<Value>(
  catalogue: FinitePlanCatalogue,
  request: CompetitionRequest<Value, SchoolContinuationPolicy | undefined>,
): FiniteCatalogueData {
  const data = catalogues.get(catalogue);
  if (!data || data.request !== request) throw Error('Foreign finite catalogue request');
  return data;
}
