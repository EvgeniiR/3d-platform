import { metricSectionAreaRecipes, compileMetricSectionAreaGraph, legacySectionAreaEnabled } from './metricAreaGoalGraph';
import { SECTION_RULES } from './registry';
import { observePhase } from '../observation';
import { freezeConstructorCatalogue, SECTION_CONSTRUCTOR_LIMITS } from '../planning/constructorCatalogue';
import { generateSectionAreaProposals, normalizeSectionBoundaryObligations, sectionConstructionKey } from './goalGeneration';
import { generateSectionKindProposals } from './kindGoalGeneration';
import { sectionPreparationRequest } from './preparationRequest';
import { sectionBoundaryInventory } from '../rules/sectionBoundaryInventory';
/** Bounded section admission from the original task; planners supply requests, not facts. */
import { radIsZero } from '../../math/rad';
import { vCross, vDot, vEq, vIsZero, vSub } from '../../math/vec3';
import { resolveScene } from '../../model/resolveScene';
import { freezeSnapshot, immutable, semanticPlaneId, stableKey } from '../claim/identity';
import { proofContext } from '../claim/policy';
import { finiteMetadataEnvelope } from '../claim/finitePlanCatalogue';
import { figureVertices } from '../claim/sectionTruth';
import { resolvePlane } from '../claim/truth';
import type { ProofContext, ProofSnapshot, Triple } from '../claim/types';
import { planeOfSlot, planeRecordOf } from '../givenPlane';
type GivenPlane = Exclude<ReturnType<typeof planeOfSlot>, string>;
import { namedPlane } from '../planeNames';
import { checkedFigureSource, createFigureSnapshot, selectedDefinitionClosure } from '../rules/figureSources';
import { SECTION_AUTHORITY, sectionCapability, sectionPlaneRecord, type SectionCapability } from '../rules/sectionSources';
import { routeKey } from '../routes';
import type { SolveInput } from '../types';
import { DEFAULT_SECTION_AUXILIARIES, type SectionPlanner, type SectionPlanRecipe } from './types';
import { validateSectionRecipeInventory } from './recipeAdmission';
import { authoredRelativeDefinition } from '../definitions/declarations';
import type { GenerationStage } from '../planning/generationAccounting';

interface PreparedSectionPlan {
  /** Scheduling provenance only; neither a source assertion nor a completed-proof certificate. */
  readonly origin?: 'declared' | 'generated';
  readonly recipe: SectionPlanRecipe;
  readonly goalGraph?: import('../planning/goalGraph').FiniteGoalGraph;
  readonly snapshot: ProofSnapshot;
  readonly limits: { readonly goalCorners: number; readonly auxiliaries: number };
}
export interface PreparedSectionTask {
  readonly ordinary?: import('../claim/ordinaryFamilyTypes').OrdinaryFamilyTask;
  readonly source?: PreparedSectionSource;
  readonly input?: SolveInput;
  readonly status: 'ready';
  readonly question: SectionPlanRecipe['question'];
  readonly context: ProofContext;
  readonly capability: SectionCapability;
  readonly plans: readonly PreparedSectionPlan[];
  readonly generation?: readonly GenerationStage[];
}
export type SectionPreparation =
  | PreparedSectionTask
  | {
      readonly status: 'outside-framework';
      readonly reason: 'method' | 'route' | 'source-mode' | 'closure' | 'configuration' | 'target' | 'generation-budget';
      readonly generation?: readonly GenerationStage[];
    }
  | { readonly status: 'invalid-input'; readonly reason: 'fields' | 'geometry' | 'point-mismatch' | 'definitions' };

/** Original scene and plane admission is shared by section and retained-trace measurement planners. */
export function prepareSectionSource(
  input: SolveInput,
  kind: SectionPlanRecipe['question']['kind'],
):
  | Exclude<SectionPreparation, PreparedSectionTask>
  | {
      readonly status: 'ready';
      readonly base: ProofSnapshot;
      readonly context: ProofContext;
      readonly question: SectionPlanRecipe['question'];
      readonly capability: SectionCapability;
      readonly inventory: NonNullable<ReturnType<typeof sectionBoundaryInventory>>;
      readonly scene: NonNullable<SolveInput['scene']>;
      readonly selected: string[];
    } {
  const method = input.method ?? 'synthetic';
  if (method !== 'synthetic' && method !== 'traces') return { status: 'outside-framework', reason: 'method' };
  if (input.targets?.target && input.targets.target !== 'figure') return { status: 'outside-framework', reason: 'target' };
  if (Object.keys(input.unresolved ?? {}).length) return { status: 'invalid-input', reason: 'fields' };
  if (input.surfaceError) return { status: 'invalid-input', reason: 'geometry' };
  if (!input.scene) return { status: 'outside-framework', reason: 'source-mode' };
  const scene = structuredClone(input.scene);
  const source = checkedFigureSource(scene);
  if (!source) return { status: 'outside-framework', reason: 'source-mode' };
  const given = planeOfSlot(input, 'plane');
  if (typeof given === 'string') return { status: 'invalid-input', reason: 'fields' };
  const linePairs = given.lines.every((line) => line.length === 2);
  const validRoles =
    given.form === 'points'
      ? given.through.length >= 3 && given.lines.length === 0 && given.parallelTo === null
      : given.form === 'parallel-plane'
        ? given.through.length === 1 && given.lines.length === 0 && !!given.parallelTo && given.parallelTo.length >= 3
        : given.form === 'parallel-line'
          ? given.through.length === 2 && given.lines.length === 1 && linePairs && given.parallelTo === null
          : given.form === 'parallel-lines' &&
            given.through.length === 1 &&
            given.lines.length === 2 &&
            linePairs &&
            given.parallelTo === null;
  if (!validRoles) return { status: 'invalid-input', reason: 'fields' };
  const ref = parallelFaceReference(given, planeRecordOf(given)),
    sourceRecord = sectionPlaneRecord(ref);
  if (!sourceRecord) return { status: 'outside-framework', reason: 'configuration' };
  const written =
    given.form === 'points'
      ? namedPlane(
          given.through.map((point) => point.position),
          input.planeNames,
        )
      : null;
  const record =
    written &&
    'triple' in sourceRecord &&
    written.every((point) => sourceRecord.triple.includes(point.id)) &&
    written.some((point, i) => point.id !== sourceRecord.triple[i])
      ? { ...sourceRecord, displayOrder: written.map((point) => point.id) as unknown as Triple }
      : sourceRecord;
  const selected = [...new Set(ref.refs)].sort();
  const closure = selectedDefinitionClosure(scene, selected),
    resolved = resolveScene(scene);
  if (!closure || [...closure].some((id) => !resolved.byId.get(id)?.position)) return { status: 'invalid-input', reason: 'definitions' };
  const points = [...given.through, ...given.lines.flat(), ...(given.parallelTo ?? []), ...(input.slots.plane ?? [])];
  if (stableKey((input.slots.plane ?? []).map((p) => p.id)) !== stableKey(given.through.map((p) => p.id)))
    return { status: 'invalid-input', reason: 'fields' };
  if (points.some((p) => !resolved.byId.get(p.id)?.position || !vEq(resolved.byId.get(p.id)!.position!, p.position)))
    return { status: 'invalid-input', reason: 'point-mismatch' };
  const native = new Set(figureVertices(source));
  if ([...closure].some((id) => !native.has(id) && !authoredRelativeDefinition(scene.points.find((p) => p.id === id)!.def)))
    return { status: 'outside-framework', reason: 'closure' };
  const plane = semanticPlaneId(record),
    question = { kind, plane };
  const figure = createFigureSnapshot(scene, selected, { [plane]: record }, {}, 'definition-arena-v1');
  if (!figure) return { status: 'invalid-input', reason: 'geometry' };
  const { id: _baseId, ...baseData } = figure;
  const constructors = freezeConstructorCatalogue(figure, {}, [], SECTION_CONSTRUCTOR_LIMITS);
  if (!constructors.ok) return { status: 'invalid-input', reason: 'definitions' };
  const base = freezeSnapshot({
    ...baseData,
    admission: { ...figure.admission!, initialSelected: selected, question: { kind, plane: ref } },
    section: { ...question, goalCorners: [] },
    constructors: constructors.catalogue,
  });
  const actual = resolvePlane(base, plane);
  if (
    !actual ||
    vIsZero(given.plane.normal) ||
    !vIsZero(vCross(actual.normal, given.plane.normal)) ||
    !radIsZero(vDot(actual.normal, vSub(given.plane.point, actual.point)))
  )
    return { status: 'invalid-input', reason: 'geometry' };
  const capability = sectionCapability(base);
  const inventory = sectionBoundaryInventory(base);
  if (!capability || !inventory || !SECTION_AUTHORITY.validate(base)) return { status: 'outside-framework', reason: 'configuration' };
  // Preserve the caller's actual curriculum; taskChapter's broader mapping belongs to task assembly.
  const context = sectionProofContext(input, method);
  return { status: 'ready' as const, base, context, question, capability, inventory, scene, selected };
}

/**
 * A plane parallel to a plane given by the corners of a face keeps three of them as its reference: the
 * rest lie in that plane and add nothing. The question keeps the plane as it was written.
 */
function parallelFaceReference(given: GivenPlane, ref: ReturnType<typeof planeRecordOf>): ReturnType<typeof planeRecordOf> {
  if (given.form !== 'parallel-plane' || !given.parallelTo || given.parallelTo.length <= 3) return ref;
  const [a, b, ...rest] = given.parallelTo;
  const third = rest.find((point) => !vIsZero(vCross(vSub(b.position, a.position), vSub(point.position, a.position))));
  return third ? { form: 'parallel-plane', refs: [ref.refs[0], a.id, b.id, third.id] } : ref;
}

/** The proof context of a section solve: the one thing a preparation embeds that depends on the method. */
export function sectionProofContext(input: SolveInput, method: 'synthetic' | 'traces'): ProofContext {
  return proofContext({
    ...(input.curriculum ? { curriculum: input.curriculum } : {}),
    chapter: input.chapter ?? 'perpendicularity',
    method,
    allowBeyondSyllabus: false,
  });
}

export type PreparedSectionSource = Extract<ReturnType<typeof prepareSectionSource>, { status: 'ready' }>;

/** Structural/UTF-16 input accounting; this is separate from factor bytes and process heap memory. */
export const SECTION_RETAINED_WORLD_BYTES = 64 * 1024 * 1024;
export class SectionWorldCacheCapacity extends Error {
  constructor(
    readonly requiredBytes: number,
    readonly ceilingBytes: number,
  ) {
    super('Section retained world cache capacity');
  }
}
/** One admitted source interns full construction worlds; equal point vectors never merge different plane declarations. */
export function createSectionWorldInterner(source: PreparedSectionSource, cache?: { readonly retainedBytes: number }) {
  if (
    cache &&
    (!Number.isSafeInteger(cache.retainedBytes) || cache.retainedBytes < 0 || cache.retainedBytes > SECTION_RETAINED_WORLD_BYTES)
  )
    throw Error('Invalid retained world cache ceiling');
  const estimateCacheBytes = !!cache;
  const { base, question, inventory, scene, selected } = source;
  const audits = new Map<string, ReturnType<typeof freezeConstructorCatalogue>>();
  const snapshots = new Map<string, ProofSnapshot>();
  let requests = 0,
    reused = 0,
    examined = 0,
    snapshotBytesEstimate = 0,
    auditBytesEstimate = 0,
    snapshotPeakBytesEstimate = 0,
    auditPeakBytesEstimate = 0,
    retainedBytes = 0,
    retainedPeakBytes = 0;
  let retainedObjects = new WeakSet<object>();
  // These are checked-input structural/UTF-16 estimates, not JavaScript heap measurements.
  // The new acquisition admits <=512 distinct worlds; each estimated object has the ordinary 16 MiB data envelope.
  const estimate = (value: unknown) => (estimateCacheBytes ? finiteMetadataEnvelope(value).borrowedBytes : 0);
  const shareRecord = <T>(record: Readonly<Record<string, T>>, common: Readonly<Record<string, T>>) =>
    Object.fromEntries(
      Object.entries(record).map(([key, value]) => [
        key,
        Object.hasOwn(common, key) && stableKey(common[key]) === stableKey(value) ? common[key] : value,
      ]),
    );
  const reserve = (key: string, value: unknown) => {
    if (!cache) return;
    const added = new Set<object>();
    // Match the admitted input metric, sharing only actual object identities across retained worlds.
    // Map entry/key estimates are additional logical accounting; none of these numbers measure heap use.
    const walk = (item: unknown): number => {
      if (typeof item === 'string') return 2 * item.length;
      if (typeof item === 'bigint') return 2 * item.toString().length;
      if (!item || typeof item !== 'object' || retainedObjects.has(item) || added.has(item)) return 0;
      added.add(item);
      const keys = Object.getOwnPropertyNames(item);
      return 24 + 16 * keys.length + keys.reduce((sum, name) => sum + 2 * name.length + walk(Reflect.get(item, name)), 0);
    };
    const bytes = 48 + 2 * key.length + walk(value),
      required = retainedBytes + bytes;
    if (required > cache.retainedBytes) throw new SectionWorldCacheCapacity(required, cache.retainedBytes);
    for (const object of added) retainedObjects.add(object);
    retainedBytes = required;
    retainedPeakBytes = Math.max(retainedPeakBytes, retainedBytes);
  };
  const keyOf = (recipe: SectionPlanRecipe) => stableKey([recipe.auxiliaries, recipe.planes, recipe.goalCorners]);
  const audit = (recipe: SectionPlanRecipe) => {
    validateSectionRecipeInventory(source, recipe);
    requests++;
    const key = keyOf(recipe),
      known = audits.get(key);
    if (known) {
      reused++;
      return { ...known, examined: 0 };
    }
    const result = immutable(freezeConstructorCatalogue(base, recipe.auxiliaries, recipe.goalCorners));
    examined += result.examined;
    const bytes = estimate(result);
    reserve(key, result);
    audits.set(key, result);
    auditBytesEstimate += bytes;
    auditPeakBytesEstimate = Math.max(auditPeakBytesEstimate, auditBytesEstimate);
    return result;
  };
  return Object.freeze({
    audit,
    plan(recipe: SectionPlanRecipe): PreparedSectionPlan {
      const checked = audit(recipe);
      if (!checked.ok) throw Error(`Unsupported section construction: ${checked.reason}`);
      const key = keyOf(recipe);
      let snapshot = snapshots.get(key);
      if (!snapshot) {
        const assembled = createFigureSnapshot(scene, selected, { ...recipe.planes, ...base.planes }, recipe.auxiliaries);
        if (!assembled) throw Error('Invalid section recipe definitions');
        const { id: _id, ...data } = assembled;
        snapshot = freezeSnapshot({
          ...data,
          // Reuse only byte-identical common declarations; the full plane world and snapshot remain distinct.
          points: shareRecord(data.points, base.points),
          sources: data.sources && base.sources ? shareRecord(data.sources, base.sources) : data.sources,
          figure: stableKey(data.figure) === stableKey(base.figure) ? base.figure : data.figure,
          admission: base.admission,
          section: { ...question, goalCorners: recipe.goalCorners },
          constructors: checked.catalogue,
        });
        if (!SECTION_AUTHORITY.validate(snapshot)) throw Error('Invalid section recipe authority');
        const bytes = estimate(snapshot);
        reserve(key, snapshot);
        snapshots.set(key, snapshot);
        snapshotBytesEstimate += bytes;
        snapshotPeakBytesEstimate = Math.max(snapshotPeakBytesEstimate, snapshotBytesEstimate);
      }
      return { recipe, snapshot, limits: { goalCorners: inventory.goalCorners, auxiliaries: DEFAULT_SECTION_AUXILIARIES } };
    },
    accounting: () =>
      Object.freeze({
        requests,
        reused,
        examined,
        worlds: snapshots.size,
        constructorWorlds: audits.size,
        cacheEstimate: estimateCacheBytes ? ('checked-input-structural' as const) : ('not-requested' as const),
        snapshotBytesEstimate,
        auditBytesEstimate,
        snapshotPeakBytesEstimate,
        auditPeakBytesEstimate,
        ...(cache ? { retainedBytes, retainedPeakBytes, retainedByteCeiling: cache.retainedBytes } : {}),
      }),
    release() {
      audits.clear();
      snapshots.clear();
      snapshotBytesEstimate = 0;
      auditBytesEstimate = 0;
      retainedBytes = 0;
      retainedObjects = new WeakSet();
    },
  });
}

export function prepareSection(
  input: SolveInput,
  kind: SectionPlanRecipe['question']['kind'],
  planners: SectionPlanner | readonly SectionPlanner[],
): SectionPreparation {
  return observePhase('preparation', () => {
    const request = sectionPreparationRequest(input, kind);
    const admitted = request.source;
    if (admitted.status !== 'ready') return admitted;
    const { base, context, question, capability } = admitted;
    const validateRecipe = (recipe: SectionPlanRecipe) => validateSectionRecipeInventory(admitted, recipe);
    const boundaryGeneration = request.boundaries();
    const boundaries = boundaryGeneration.plans;
    const metric =
      kind === 'section' && !input.route
        ? metricSectionAreaRecipes(base, boundaries, context, SECTION_RULES)
        : { recipes: [], generation: [] };
    const planningInput = immutable({
      base,
      context,
      question,
      route: input.route,
      openMetricAreaCycles: metric.recipes.map((recipe) => recipe.cycle),
    });
    const accelerated = (
      legacySectionAreaEnabled() || kind !== 'section' ? (typeof planners === 'function' ? [planners] : planners) : []
    ).flatMap((planner) => planner(planningInput));
    if (new Set(accelerated.map((recipe) => recipe.id)).size !== accelerated.length)
      throw new Error('Section accelerators must supply uniquely named proposals');
    accelerated.forEach(validateRecipe);
    request.assertCurrent();
    const constructionKeys = new Set<string>();
    const constructionSeeds = [...boundaries, ...accelerated].filter((recipe) => {
      const key = sectionConstructionKey(base, recipe);
      if (constructionKeys.has(key)) return false;
      constructionKeys.add(key);
      return true;
    });
    const generated = (legacySectionAreaEnabled() || kind !== 'section' ? constructionSeeds : []).map((recipe) => ({
      boundary: recipe.id,
      ...(kind === 'section' ? generateSectionAreaProposals(base, recipe) : generateSectionKindProposals(base, recipe)),
    }));
    const generation: GenerationStage[] = [
      ...metric.generation,
      {
        id: 'boundary',
        examined: boundaryGeneration.stats.visited,
        generated: boundaryGeneration.stats.generated,
        capHit: boundaryGeneration.stats.capHit,
        limits: boundaryGeneration.stats.limits,
      },
      ...generated.map(({ boundary, generation }) => ({
        id: `goal:${boundary}`,
        examined: generation.examined,
        generated: generation.generated,
        capHit: generation.capHit,
        limits: {
          plans: generation.planBudget,
          constructionsPerFamily: generation.constructionBudgetPerFamily,
          auxiliaries: generation.auxiliaryBudget ?? DEFAULT_SECTION_AUXILIARIES,
        },
      })),
    ];
    const proposed = [...metric.recipes, ...accelerated, ...generated.flatMap((generation) => generation.plans)];
    // Repeated accelerators may discover the same semantic request. Deduplicate the complete
    // proposal, without merging competing snapshots or borrowing another plan's constructions.
    const signatures = new Set<string>();
    let recipes = proposed.filter((recipe) => {
      const { id: _id, ...semantic } = recipe;
      const key = stableKey(semantic);
      if (signatures.has(key)) return false;
      signatures.add(key);
      return true;
    });
    recipes = recipes.map(normalizeSectionBoundaryObligations);
    if (input.route) recipes = recipes.filter((recipe) => recipe.route && routeKey(recipe.route) === routeKey(input.route!));
    if (!recipes.length)
      return {
        status: 'outside-framework',
        reason: input.route ? 'route' : generation.some((stage) => stage.capHit) ? 'generation-budget' : 'configuration',
        generation,
      };
    if (new Set(recipes.map((recipe) => recipe.id)).size !== recipes.length)
      throw new Error('Section proposals must have unique semantic identities');
    let constructorExamined = 0;
    const rejected: Record<string, number> = {};
    const worlds = createSectionWorldInterner(admitted);
    recipes = recipes.filter((recipe) => {
      const audit = worlds.audit(recipe);
      constructorExamined += audit.examined;
      if (!audit.ok) {
        rejected[audit.reason] = (rejected[audit.reason] ?? 0) + 1;
        return false;
      }
      return true;
    });
    generation.push({
      id: 'constructors',
      examined: constructorExamined,
      generated: recipes.length,
      capHit: ['auxiliaries', 'depth', 'enumeration'].some((reason) => rejected[reason]),
      limits: SECTION_CONSTRUCTOR_LIMITS,
      reasons: rejected,
    });
    if (!recipes.length)
      return {
        status: 'outside-framework',
        reason: generation.some((stage) => stage.capHit) ? 'generation-budget' : 'configuration',
        generation,
      };
    const declared = new Set(accelerated.map((recipe) => recipe.id));
    const plans = recipes.map((recipe) => {
      const plan = worlds.plan(recipe);
      if (recipe.metricAreaGraph) {
        const compiled = compileMetricSectionAreaGraph(plan.snapshot, context, recipe, SECTION_RULES);
        generation.push(...compiled.generation);
        return { ...plan, recipe: compiled.recipe, goalGraph: compiled.goalGraph, origin: 'generated' as const };
      }
      return { ...plan, origin: declared.has(recipe.id) ? ('declared' as const) : ('generated' as const) };
    });
    return immutable({ status: 'ready', input, question, context, capability, plans, generation });
  });
}
