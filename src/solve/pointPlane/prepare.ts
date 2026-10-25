import { nativeTransversalDistances } from './transversalStrategies';
import { figureCapabilities } from '../rules/figureCapabilities';
import { observePhase } from '../observation';
import { ordinaryPointPlaneInput } from '../planning/pointPlaneInput';
import { constructionGenerationStages } from '../planning/goalConstructions';
import { recipeAlternatives } from '../planning/recipeAlternatives';
import { disabledRecipe } from '../planning/techniques/legacy';
import { NO_TECHNIQUES, planTechniques } from '../planning/techniques/plan';
import {
  budgetConstructionSources,
  constructPointPlaneGoals,
  supportedGoalConstructions,
  type GoalConstructionDiagnostics,
} from '../planning/goalConstructions';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
/** Source admission and semantic capability selection happen before bounded proof search. */
import { planeFromPoints } from '../../geometry/section';
import { radEq } from '../../math/rad';
import { vEq } from '../../math/vec3';
import { immutable, planeId } from '../claim/identity';
import { resolvePoint } from '../claim/truth';
import type { ProofContext, ProofSnapshot, Triple } from '../claim/types';
import { checkedFigureSource, createFigureSnapshot, selectedDefinitionClosure } from '../rules/figureSources';
import type { SolveInput } from '../types';
import type { DistanceRecipe } from '../planning/distanceTypes';
import { remainingPointPlaneStrategies } from './remainingStrategies';
import {
  matchPointPlaneStrategy,
  pointPlaneCarriers,
  type PointPlaneArgumentPlan,
  type PointPlaneRoles,
  type PointPlaneStrategy,
} from './strategies';

export type PointPlaneScopeReason = 'method' | 'route' | 'template' | 'configuration' | 'plane-form' | 'generation-budget';
type PointPlaneInputReason = 'fields' | 'geometry' | 'point-mismatch' | 'definitions' | 'replay';
export interface PreparedPointPlane {
  readonly status: 'ready';
  readonly argumentPlan: PointPlaneArgumentPlan;
  readonly snapshot: ProofSnapshot;
  readonly strategy: PointPlaneStrategy;
  readonly roles: PointPlaneRoles;
  readonly context: ProofContext;
  readonly recipe?: DistanceRecipe;
}
export interface PreparedPointPlaneTask {
  readonly generation?: readonly import('../planning/generationAccounting').GenerationStage[];
  readonly status: 'ready';
  readonly context: ProofContext;
  readonly strategy: PointPlaneStrategy;
  readonly plans: readonly PreparedPointPlane[];
}
export type PointPlanePreparation =
  | PreparedPointPlaneTask
  | {
      readonly status: 'outside-framework';
      readonly reason: PointPlaneScopeReason;
      readonly generation?: readonly import('../planning/generationAccounting').GenerationStage[];
    }
  | { readonly status: 'invalid-input'; readonly reason: PointPlaneInputReason };

/** Explicit pins stay outside until an adapter maps their mathematical carrier semantics. */
export function preparePointPlane(input: SolveInput): PointPlanePreparation {
  return observePhase('preparation', () => {
    const ordinary = ordinaryPointPlaneInput(input, ['plane']);
    if (typeof ordinary === 'string')
      return ordinary === 'plane-form' ? { status: 'outside-framework', reason: ordinary } : { status: 'invalid-input', reason: ordinary };
    input = ordinary;
    if (input.method && input.method !== 'synthetic' && input.method !== 'volume') return { status: 'outside-framework', reason: 'method' };
    if (input.route) return { status: 'outside-framework', reason: 'route' };
    if (input.planes?.plane) return { status: 'outside-framework', reason: 'plane-form' };
    const target = input.slots.point,
      face = input.slots.plane;
    if (target?.length !== 1 || face?.length !== 3 || Object.keys(input.unresolved ?? {}).length)
      return { status: 'invalid-input', reason: 'fields' };
    if (
      input.surfaceError ||
      new Set(face.map((point) => point.id)).size !== 3 ||
      !planeFromPoints(face[0].position, face[1].position, face[2].position)
    )
      return { status: 'invalid-input', reason: 'geometry' };
    if (!input.scene) return { status: 'outside-framework', reason: 'template' };
    // A fresh immutable copy is the authority even if a caller mutates an imported Scene in place.
    const scene = structuredClone(input.scene);
    const source = checkedFigureSource(scene);
    if (!source || source.kind === 'general-prism' || source.kind === 'general-pyramid')
      return { status: 'outside-framework', reason: 'template' };
    const selected = [...new Set([...target, ...face].map((point) => point.id))].sort();
    const closure = selectedDefinitionClosure(scene, selected);
    if (!closure) return { status: 'invalid-input', reason: 'definitions' };
    const triple = face.map((point) => point.id) as unknown as Triple;
    // Retirement seam: `withDisabledRecipes(['point-plane.native-strategy.<id>'])` drops a native strategy from the synthetic method.
    const matched = matchPointPlaneStrategy(figureCapabilities(source)!, scene, closure, target[0].id, triple);
    const strategy = matched && input.method !== 'volume' && disabledRecipe(`point-plane.native-strategy.${matched.id}`) ? null : matched;
    // Written order changes labels, never carrier identity or strategy eligibility.
    const named = input.planeNames?.find(
      (value) =>
        value.length === 3 && new Set(value.map((point) => point.id)).size === 3 && value.every((point) => triple.includes(point.id)),
    );
    const displayOrder = (named ?? face).map((point) => point.id) as unknown as Triple;
    const method = input.method === 'volume' ? 'volume' : 'synthetic';
    const context: ProofContext = {
      ...(input.curriculum ? { curriculum: input.curriculum } : {}),
      chapter: input.chapter ?? 'perpendicularity',
      method,
      allowBeyondSyllabus: false,
    };
    const validation = createFigureSnapshot(scene, selected, {}, {});
    // Without a native strategy a figure the snapshot cannot admit is left to the other solvers, not refused.
    if (!validation)
      return strategy ? { status: 'invalid-input', reason: 'definitions' } : { status: 'outside-framework', reason: 'configuration' };
    for (const point of [...target, ...face]) {
      const position = resolvePoint(validation, point.id);
      if (!position || !vEq(position, point.position)) return { status: 'invalid-input', reason: 'point-mismatch' };
    }
    const genericPlane = planeId(triple),
      genericBase = createFigureSnapshot(scene, selected, { [genericPlane]: { triple, displayOrder } }, {});
    const generation =
      method === 'synthetic' && genericBase
        ? supportedGoalConstructions(constructPointPlaneGoals(genericBase, target[0].id, genericPlane), POINT_PLANE_RULES)
        : undefined;
    // A question the native strategies recognise keeps its reviewed derivations: another plan would only take a share of their search budget.
    const techniques =
      genericBase && !strategy
        ? planTechniques(
            { kind: 'distance-point-plane', point: target[0].id, plane: genericPlane },
            genericBase,
            context,
            POINT_PLANE_RULES,
          )
        : NO_TECHNIQUES;
    if (!strategy) {
      const targetPlane = planeId(triple);
      const planes = { [targetPlane]: { triple, displayOrder } };
      const base = createFigureSnapshot(scene, selected, planes, {});
      if (!base) return { status: 'outside-framework', reason: 'configuration' };
      const proposedRecipes = recipeAlternatives([
        ...remainingPointPlaneStrategies({
          question: { kind: 'distance-point-plane', point: target[0].id, plane: targetPlane },
          base,
          context,
        }),
        ...techniques.plans,
        ...(generation?.plans ?? []),
      ]);
      const sourceBudget = budgetConstructionSources(proposedRecipes, generation?.diagnostics, (recipe) => recipe.auxiliaryAllowance ?? 3);
      const recipes = sourceBudget.plans;
      const remaining: PointPlaneStrategy = { id: 'remaining-direct', base: triple };
      const plans: PreparedPointPlane[] = [];
      for (const recipe of recipes) {
        const snapshot = createFigureSnapshot(
          scene,
          [...selected, ...recipe.witnesses],
          { ...base.planes, ...recipe.planes },
          recipe.auxiliaries,
        );
        if (!snapshot) continue;
        plans.push({
          status: 'ready',
          argumentPlan: recipe.argument,
          snapshot,
          strategy: remaining,
          roles: { target: target[0].id, targetPlane },
          context,
          recipe,
        });
      }
      if (!plans.length)
        return {
          status: 'outside-framework',
          reason: sourceBudget.diagnostics.unsearched ? 'generation-budget' : 'configuration',
          generation: [...constructionGenerationStages(sourceBudget.diagnostics), ...techniques.stages],
        };
      return immutable({
        status: 'ready',
        context,
        strategy: remaining,
        plans,
        generation: [...constructionGenerationStages(sourceBudget.diagnostics), ...techniques.stages],
      });
    }
    if (strategy.id === 'box-corner' && strategy.top && genericBase) {
      const recipes = nativeTransversalDistances(genericBase, target[0].id, genericPlane, method);
      const plans: PreparedPointPlane[] = [];
      for (const recipe of recipes) {
        if (!recipe) continue;
        const snapshot = createFigureSnapshot(scene, [...selected, ...recipe.witnesses], recipe.planes, recipe.auxiliaries);
        if (!snapshot) return { status: 'invalid-input', reason: 'definitions' };
        plans.push({
          status: 'ready',
          argumentPlan: recipe.argument,
          snapshot,
          strategy,
          roles: { target: target[0].id, targetPlane: genericPlane },
          context,
          recipe,
        });
      }
      if (source.kind === 'box' && source.edges.every((edge) => radEq(edge, source.edges[0]))) {
        // Preserve the independently derived equal-edge argument and its native presentation.
        const proposed = pointPlaneCarriers(strategy, source, scene, closure, target[0].id, triple, displayOrder, 'volume');
        const snapshot = createFigureSnapshot(scene, selected, proposed.planes, proposed.auxiliaries);
        if (!snapshot) return { status: 'invalid-input', reason: 'definitions' };
        plans.push({ status: 'ready', argumentPlan: 'volume', snapshot, strategy, roles: proposed.roles, context });
      }
      return plans.length
        ? immutable({ status: 'ready', context, strategy, plans })
        : { status: 'outside-framework', reason: 'configuration' };
    }
    // These box recipes already use the same volume argument for either public method.
    const identical = ['box-corner', 'box-diagonal', 'box-intercepts'].includes(strategy.id);
    const argumentPlans: readonly PointPlaneArgumentPlan[] =
      method === 'volume'
        ? strategy.id === 'tetrahedron-height'
          ? []
          : ['volume']
        : identical
          ? ['volume']
          : strategy.id === 'tetrahedron-height'
            ? ['geometry']
            : ['geometry', 'volume'];
    const plans: PreparedPointPlane[] = [];
    let omittedSources = 0;
    for (const argumentPlan of argumentPlans) {
      const proposed = pointPlaneCarriers(
        strategy,
        figureCapabilities(source)!,
        scene,
        closure,
        target[0].id,
        triple,
        displayOrder,
        argumentPlan,
      );
      if (Object.keys(proposed.auxiliaries).length > 3) {
        omittedSources++;
        continue;
      }
      const snapshot = createFigureSnapshot(scene, selected, proposed.planes, proposed.auxiliaries);
      if (!snapshot) return { status: 'invalid-input', reason: 'definitions' };
      plans.push({ status: 'ready', argumentPlan, snapshot, strategy, roles: proposed.roles, context });
    }
    for (const recipe of [...techniques.plans, ...(generation?.plans ?? [])]) {
      const snapshot = createFigureSnapshot(scene, [...selected, ...recipe.witnesses], recipe.planes, recipe.auxiliaries);
      if (!snapshot) continue;
      plans.push({
        status: 'ready',
        argumentPlan: 'geometry',
        snapshot,
        strategy,
        roles: { target: target[0].id, targetPlane: genericPlane },
        context,
        recipe,
      });
    }
    const diagnostics: GoalConstructionDiagnostics = {
      ...(generation?.diagnostics ?? { attempted: 0, emitted: 0, unsupported: 0, unsearched: 0, boundary: 'school-construction' }),
      unsearched: (generation?.diagnostics.unsearched ?? 0) + omittedSources,
      sourceBudget: { attempted: plans.length + omittedSources, emitted: plans.length, unsearched: omittedSources, auxiliaries: 3 },
    };
    if (!plans.length && argumentPlans.length)
      return {
        status: 'outside-framework',
        reason: diagnostics.unsearched ? 'generation-budget' : 'configuration',
        generation: [...constructionGenerationStages(diagnostics), ...techniques.stages],
      };
    return immutable({
      status: 'ready',
      context,
      strategy,
      plans,
      generation: [...constructionGenerationStages(diagnostics), ...techniques.stages],
    });
  });
}

/** A search failure never changes the pre-search capability domain. */
export function supportsPointPlane(input: SolveInput): boolean {
  return preparePointPlane(input).status === 'ready';
}
