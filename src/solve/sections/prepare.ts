import { observePhase } from '../observation';
import { freezeConstructorCatalogue, SECTION_CONSTRUCTOR_LIMITS } from '../planning/constructorCatalogue';
import { generateSectionAreaProposals, sectionConstructionKey } from './goalGeneration';
import { generateSectionKindProposals } from './kindGoalGeneration';
import { sourceTraceSectionBoundaries } from './sourceTraceSectionStrategies';
import { sectionBoundaryInventory } from '../rules/sectionBoundaryInventory';
/** Bounded section admission from the original task; planners supply requests, not facts. */
import { radIsZero } from '../../math/rad';
import { vCross, vDot, vEq, vIsZero, vSub } from '../../math/vec3';
import { resolveScene } from '../../model/resolveScene';
import { freezeSnapshot, immutable, semanticPlaneId, stableKey } from '../claim/identity';
import { proofContext } from '../claim/policy';
import { figureVertices } from '../claim/sectionTruth';
import { resolvePlane } from '../claim/truth';
import type { ProofContext, ProofSnapshot, Triple } from '../claim/types';
import { planeOfSlot, planeRecordOf } from '../givenPlane';
import { namedPlane } from '../planeNames';
import { checkedFigureSource, createFigureSnapshot, selectedDefinitionClosure } from '../rules/figureSources';
import { SECTION_AUTHORITY, sectionCapability, sectionPlaneRecord, type SectionCapability } from '../rules/sectionSources';
import { routeKey } from '../routes';
import type { SolveInput } from '../types';
import { DEFAULT_SECTION_AUXILIARIES, type SectionPlanner, type SectionPlanRecipe } from './types';
import { validateSectionRecipeInventory } from './recipeAdmission';
import type { GenerationStage } from '../planning/generationAccounting';

interface PreparedSectionPlan {
  readonly recipe: SectionPlanRecipe;
  readonly snapshot: ProofSnapshot;
  readonly limits: { readonly goalCorners: number; readonly auxiliaries: number };
}
export interface PreparedSectionTask {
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
  const ref = planeRecordOf(given),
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
  if (
    [...closure].some(
      (id) => !native.has(id) && !['midpoint', 'on-line', 'ratio'].includes(scene.points.find((p) => p.id === id)!.def.kind),
    )
  )
    return { status: 'outside-framework', reason: 'closure' };
  const plane = semanticPlaneId(record),
    question = { kind, plane };
  const figure = createFigureSnapshot(scene, selected, { [plane]: record }, {});
  if (!figure) return { status: 'invalid-input', reason: 'geometry' };
  const { id: _baseId, ...baseData } = figure;
  const base = freezeSnapshot({
    ...baseData,
    admission: { ...figure.admission!, question: { kind, plane: ref } },
    section: { ...question, goalCorners: [] },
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
  const context = proofContext({
    ...(input.curriculum ? { curriculum: input.curriculum } : {}),
    chapter: input.chapter ?? 'perpendicularity',
    method,
    allowBeyondSyllabus: false,
  });
  return { status: 'ready' as const, base, context, question, capability, inventory, scene, selected };
}

export function prepareSection(
  input: SolveInput,
  kind: SectionPlanRecipe['question']['kind'],
  planners: SectionPlanner | readonly SectionPlanner[],
): SectionPreparation {
  return observePhase('preparation', () => {
    const admitted = prepareSectionSource(input, kind);
    if (admitted.status !== 'ready') return admitted;
    const { base, context, question, capability, inventory, scene, selected } = admitted;
    const validateRecipe = (recipe: SectionPlanRecipe) => validateSectionRecipeInventory({ base, question, inventory }, recipe);
    const planningInput = immutable({ base, context, question, route: input.route });
    const accelerated = (typeof planners === 'function' ? [planners] : planners).flatMap((planner) => planner(planningInput));
    if (new Set(accelerated.map((recipe) => recipe.id)).size !== accelerated.length)
      throw new Error('Section accelerators must supply uniquely named proposals');
    accelerated.forEach(validateRecipe);
    const boundaryGeneration = sourceTraceSectionBoundaries(planningInput);
    const boundaries = boundaryGeneration.plans;
    const constructionKeys = new Set<string>();
    const constructionSeeds = [...boundaries, ...accelerated].filter((recipe) => {
      const key = sectionConstructionKey(base, recipe);
      if (constructionKeys.has(key)) return false;
      constructionKeys.add(key);
      return true;
    });
    const generated = constructionSeeds.map((recipe) => ({
      boundary: recipe.id,
      ...(kind === 'section' ? generateSectionAreaProposals(base, recipe) : generateSectionKindProposals(base, recipe)),
    }));
    const generation: GenerationStage[] = [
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
    const proposed = [...accelerated, ...generated.flatMap((generation) => generation.plans)];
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
    recipes = recipes.map((recipe) => ({
      ...recipe,
      demands: recipe.demands.map((demand) =>
        demand.binding.kind === 'section.boundary'
          ? {
              ...demand,
              facts: [
                ...demand.facts,
                ...recipe.goalCorners.map((goal) => ({ kind: 'on-line' as const, point: goal.point, line: goal.edge })),
              ],
            }
          : demand,
      ),
    }));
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
    const catalogues = new Map<string, NonNullable<ProofSnapshot['constructors']>>();
    recipes = recipes.filter((recipe) => {
      const audit = freezeConstructorCatalogue(base, recipe.auxiliaries, recipe.goalCorners);
      constructorExamined += audit.examined;
      if (!audit.ok) {
        rejected[audit.reason] = (rejected[audit.reason] ?? 0) + 1;
        return false;
      }
      catalogues.set(recipe.id, audit.catalogue);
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
    const snapshots = new Map<string, ProofSnapshot>();
    const plans: PreparedSectionPlan[] = recipes.map((recipe) => {
      validateRecipe(recipe);
      const snapshotKey = stableKey([recipe.auxiliaries, recipe.planes, recipe.goalCorners]);
      const retained = snapshots.get(snapshotKey);
      if (retained)
        return { recipe, snapshot: retained, limits: { goalCorners: inventory.goalCorners, auxiliaries: DEFAULT_SECTION_AUXILIARIES } };
      const assembled = createFigureSnapshot(scene, selected, { ...recipe.planes, ...base.planes }, recipe.auxiliaries);
      if (!assembled) throw new Error('Invalid section recipe definitions');
      const { id: _planId, ...planData } = assembled;
      const snapshot = freezeSnapshot({
        ...planData,
        admission: base.admission,
        section: { ...question, goalCorners: recipe.goalCorners },
        constructors: catalogues.get(recipe.id),
      });
      if (!SECTION_AUTHORITY.validate(snapshot)) throw new Error('Invalid section recipe authority');
      snapshots.set(snapshotKey, snapshot);
      return { recipe, snapshot, limits: { goalCorners: inventory.goalCorners, auxiliaries: DEFAULT_SECTION_AUXILIARIES } };
    });
    return immutable({ status: 'ready', input, question, context, capability, plans, generation });
  });
}
