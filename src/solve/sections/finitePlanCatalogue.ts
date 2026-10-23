/** Explicit prepared-section inventory connection; never prepares plans or acquires missing inference sources. */
import { LENGTH_UNITS } from '../../i18n/locale';
import { resolveScene } from '../../model/resolveScene';
import { vEq } from '../../math/vec3';
import { radEq, type Rad } from '../../math/rad';
import type { CompetitionRequest } from '../claim/competition';
import {
  createFinitePlanCatalogue,
  finiteMetadataEnvelope,
  finiteMetadataInventory,
  type FiniteCatalogueBinding,
  type FinitePlanCatalogue,
} from '../claim/finitePlanCatalogue';
import type { FiniteCompetitionPlan } from '../claim/finiteCompetition';
import { factKey, isImmutableData, stableKey } from '../claim/identity';
import { resolvePoint } from '../claim/truth';
import { givenPlane, planeOfSlot, planeRecordOf } from '../givenPlane';
import { sectionNativeFaces } from '../rules/sectionIncidence';
import type { SectionKindValue } from '../claim/types';
import { freezeConstructorCatalogue } from '../planning/constructorCatalogue';
import { isOwnedInferenceWorkspace } from '../claim/inferenceWorkspace';
import { DEFAULT_SECTION_AUXILIARIES } from './types';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { sectionCompetitionAdmission } from './competitionAdmission';
import { createSectionFinalizer, type SectionFinalization } from './finalize';
import { sectionAreaValue, sectionKindValue } from './goalValue';
import { sectionGoalPolicy } from './goalPolicy';
import type { SectionExplanationProfile } from './sectionPublicationTypes';
import { prepareSectionSource, type PreparedSectionTask } from './prepare';
import { validateSectionRecipeInventory } from './recipeAdmission';
import { SECTION_RULES } from './registry';
import { createSectionRenderPolicy } from './renderPolicy';
import { sectionSearchApproach, sectionSearchPriority } from './searchPriority';
import { sectionSearchClass } from './solve';
import type { Pt, Solution } from '../types';

export interface SectionOuterPublication extends SectionFinalization {
  readonly publicSolution: Solution;
}
export interface SectionFiniteCatalogue {
  readonly request: CompetitionRequest<Rad | SectionKindValue>;
  readonly catalogue: FinitePlanCatalogue;
  readonly generation: PreparedSectionTask['generation'];
  /** Source-only revalidation is explicit and separate from child extraction/replay accounting. */
  readonly admission: {
    readonly source: 'rechecked-current-input';
    readonly internalWork: 'unmeasured';
    readonly metadata: ReturnType<typeof finiteMetadataInventory>;
  };
}

export function createSectionFinitePlanCatalogue(
  task: PreparedSectionTask,
  sources: readonly FiniteCompetitionPlan[],
  options: { readonly id: string; readonly explanationProfile?: SectionExplanationProfile },
): SectionFiniteCatalogue {
  if (
    !options ||
    typeof options !== 'object' ||
    Array.isArray(options) ||
    !Array.isArray(sources) ||
    !isImmutableData(task) ||
    task.plans.length > 256 ||
    sources.length > 256 ||
    !task.input
  )
    throw Error('Section catalogue requires an owned prepared inventory and original input');
  const sourceList: readonly FiniteCompetitionPlan[] = sources;
  finiteMetadataEnvelope(options);
  if (
    task.input.method !== task.context.method ||
    (task.input.targets?.[task.question.kind] !== undefined && task.input.targets[task.question.kind] !== 'figure') ||
    (task.input.targetSlots?.target !== undefined && task.input.targetSlots.target !== 'figure')
  )
    throw Error('Section catalogue original method or target differs from its declared question');
  const scale = task.input.scale;
  if (
    scale &&
    !(
      scale.kind === 'plain' ||
      (scale.kind === 'symbol' && scale.symbol === 'a') ||
      (scale.kind === 'unit' && LENGTH_UNITS.includes(scale.unit))
    )
  )
    throw Error('Section catalogue requires a supported original length scale');
  const metadata = finiteMetadataInventory(task, 'plans');
  finiteMetadataEnvelope(sourceList);
  const admitted = prepareSectionSource(task.input, task.question.kind);
  if (
    admitted.status !== 'ready' ||
    sectionCompetitionAdmission(task) ||
    stableKey(admitted.context) !== stableKey(task.context) ||
    stableKey(admitted.question) !== stableKey(task.question) ||
    stableKey(admitted.capability) !== stableKey(task.capability) ||
    task.plans.some(({ snapshot }) => stableKey(snapshot.admission) !== stableKey(admitted.base.admission))
  )
    throw Error('Section catalogue differs from its current original source/question/context');
  // Every public name/order/view comes from this same original scene, not an independently edited display frame.
  const resolved = resolveScene(admitted.scene);
  const validPoint = (point: Pt) => {
    const actual = resolved.byId.get(point.id);
    return actual?.name === point.name && !!actual.position && vEq(actual.position, point.position);
  };
  const allPoints = task.input.allPoints;
  const given = planeOfSlot(task.input, 'plane');
  if (
    !allPoints ||
    allPoints.length !== resolved.valid.length ||
    new Set(allPoints.map(({ id }) => id)).size !== allPoints.length ||
    !allPoints.every(validPoint) ||
    !Object.values(task.input.slots).flat().every(validPoint) ||
    !(task.input.planeNames ?? []).flat().every(validPoint) ||
    typeof given === 'string' ||
    ![...given.through, ...given.lines.flat(), ...(given.parallelTo ?? [])].every(validPoint)
  )
    throw Error('Section catalogue public point frame differs from its original source');
  const derived = givenPlane(planeRecordOf(given), new Map(allPoints.map((point) => [point.id, point])));
  if (typeof derived === 'string' || stableKey(derived.name) !== stableKey(given.name))
    throw Error('Section catalogue given-plane name differs from its source-bound points');
  const native = [...new Set(sectionNativeFaces(admitted.base.figure!).flat())];
  const faceKeys = sectionNativeFaces(admitted.base.figure!).map((cycle) => factKey({ kind: 'convex-polygon', cycle }));
  const actualFaces = (task.input.faces ?? []).map((face) => {
    const cycle = face.map((point) => native.find((id) => vEq(resolvePoint(admitted.base, id)!, point)));
    return cycle.some((id) => id === undefined) ? null : factKey({ kind: 'convex-polygon', cycle: cycle as string[] });
  });
  if (
    actualFaces.length !== faceKeys.length ||
    new Set(actualFaces).size !== faceKeys.length ||
    actualFaces.some((key) => key === null || !faceKeys.includes(key))
  )
    throw Error('Section catalogue public faces differ from its original source');
  task.plans.forEach(({ recipe, snapshot, limits }) => {
    validateSectionRecipeInventory(admitted, recipe);
    const constructors = freezeConstructorCatalogue(admitted.base, recipe.auxiliaries, recipe.goalCorners);
    if (
      !constructors.ok ||
      stableKey(snapshot.constructors) !== stableKey(constructors.catalogue) ||
      stableKey(snapshot.points) !== stableKey({ ...admitted.base.points, ...recipe.auxiliaries }) ||
      stableKey(snapshot.planes) !== stableKey({ ...recipe.planes, ...admitted.base.planes }) ||
      limits.auxiliaries !== DEFAULT_SECTION_AUXILIARIES ||
      limits.goalCorners !== recipe.goalCorners.length
    )
      throw Error('Section catalogue recipe differs from its exact construction snapshot');
  });
  const byId = new Map(sourceList.map((source) => [source.id, source]));
  if (byId.size !== sourceList.length || sourceList.some(({ id }) => !task.plans.some(({ recipe }) => recipe.id === id)))
    throw Error('Section catalogue has duplicate or foreign source bindings');
  const policy = createSectionRenderPolicy(task.plans.map(({ snapshot }) => snapshot));
  const finalizer = createSectionFinalizer(task, SECTION_RULES, policy, options.explanationProfile);
  const request: CompetitionRequest<Rad | SectionKindValue> = {
    plans: task.plans.map(({ recipe, snapshot }) => ({
      id: recipe.id,
      snapshot,
      rules: SECTION_RULES.filter(({ id }) => id === 'source.admit' || recipe.ruleIds.includes(id)),
      searchClass: sectionSearchClass(recipe),
      searchApproach: sectionSearchApproach(recipe, snapshot),
      searchPriority: sectionSearchPriority(recipe, SECTION_RULES),
      goal: (claim) => (task.question.kind === 'section' ? sectionAreaValue(recipe, claim) : sectionKindValue(recipe, claim)) !== null,
      goalPolicy: sectionGoalPolicy(snapshot, task.context),
      producers: 'first-then-all',
    })),
    context: task.context,
    authority: SECTION_AUTHORITY,
    registry: SECTION_RULES,
    renderPolicy: policy,
    teaching: { domain: task.question.kind, incomplete: 'measured-first' },
    limits: {
      auxiliaries: Math.max(...task.plans.map(({ limits }) => limits.auxiliaries)),
      goalCorners: Math.max(...task.plans.map(({ limits }) => limits.goalCorners)),
    },
    readValue: (plan, claim) => {
      const recipe = task.plans.find(({ recipe }) => recipe.id === plan.id)!.recipe;
      return task.question.kind === 'section' ? sectionAreaValue(recipe, claim) : sectionKindValue(recipe, claim);
    },
    equalValues: (left, right) => (typeof left === 'string' || typeof right === 'string' ? left === right : radEq(left, right)),
    finalize(plan, proof, renderPlan): SectionOuterPublication {
      const finalized = finalizer(plan, proof, renderPlan);
      if (!finalized.publish) throw Error('Missing original section publisher');
      // Actual publication is inside the common reducer, so a publication refusal cannot certify completion.
      return { ...finalized, publicSolution: finalized.publish() };
    },
    gaps: (value) => (value as SectionFinalization).gaps,
  };
  const bindings: FiniteCatalogueBinding[] = task.plans.map(({ recipe }) => {
    const source = byId.get(recipe.id);
    if (!source)
      return { id: recipe.id, pending: 'missing-source', reason: 'No authenticated current inference source for this prepared plan' };
    const plan = request.plans.find(({ id }) => id === recipe.id)!;
    if (
      !isOwnedInferenceWorkspace(source.workspace) ||
      source.workspace.snapshot !== plan.snapshot ||
      !source.workspace.matches(plan.snapshot, task.context, SECTION_RULES, SECTION_AUTHORITY)
    )
      throw Error('Section catalogue source is outside its original plan authority');
    if (source.workspace.edges.length > 24)
      return {
        id: recipe.id,
        pending: 'unsupported-source',
        reason: 'Current source graph exceeds the unchanged 24-template inner envelope',
      };
    if (source.workspace.edges.some(({ rule }) => !plan.rules.some(({ id }) => id === rule)))
      return { id: recipe.id, pending: 'unsupported-source', reason: 'Current source graph exceeds this recipe rule language' };
    return { id: recipe.id, source };
  });
  const catalogue = createFinitePlanCatalogue(request, {
    id: options.id,
    bindings,
    frame: {
      original: task.input,
      question: task.question,
      quantity: {
        kind: task.question.kind === 'section' ? 'section-area' : 'section-kind',
        exponent: task.question.kind === 'section' ? 2 : 0,
        scale: stableKey(task.input.scale ?? null),
      },
      generation: !task.generation ? 'unknown' : task.generation.some(({ capHit }) => capHit) ? 'prefix' : 'complete',
      acquisition: { status: sourceList.length ? 'already-owned' : 'unknown' },
    },
  });
  return Object.freeze({
    request,
    catalogue,
    generation: task.generation,
    admission: Object.freeze({ source: 'rechecked-current-input', internalWork: 'unmeasured', metadata }),
  });
}
