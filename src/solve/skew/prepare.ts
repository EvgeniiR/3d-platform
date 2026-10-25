import { constructionGenerationStages } from '../planning/goalConstructions';
import { radIsZero } from '../../math/rad';
import { recipeAlternatives } from '../planning/recipeAlternatives';
import { withoutDisabledRecipes } from '../planning/techniques/legacy';
import { NO_TECHNIQUES, planTechniques } from '../planning/techniques/plan';
import {
  budgetConstructionSources,
  constructSkewGoals,
  supportedGoalConstructions,
  type GoalConstructionDiagnostics,
} from '../planning/goalConstructions';
import { SKEW_RULES } from './registry';
import { figureVertices } from '../claim/sectionTruth';
/** Original-source verification and finite capability selection precede proof search. */
import { vCross, vDot, vEq, vIsZero, vSub } from '../../math/vec3';
import { resolveScene } from '../../model/resolveScene';
import { canonicalLine, compare, immutable, stableKey } from '../claim/identity';
import { proofContext } from '../claim/policy';
import { resolvePoint } from '../claim/truth';
import type { FigureSource, PointDefinition, ProofContext } from '../claim/types';
import type { DistanceRecipe, PreparedDistancePlan } from '../planning/distanceTypes';
import { checkedFigureSource, createFigureSnapshot, selectedDefinitionClosure } from '../rules/figureSources';
import { routeKey } from '../routes';
import type { SolveInput } from '../types';
import { planSkew } from './strategies';
import { planProjectionSkew } from './projectionStrategies';

import type { SkewQuestion } from './types';
export interface PreparedSkewTask {
  readonly status: 'ready';
  readonly generation?: readonly import('../planning/generationAccounting').GenerationStage[];
  readonly question: SkewQuestion;
  readonly originalSkewQuestion: SkewQuestion;
  readonly context: ProofContext;
  readonly capability: {
    readonly generation?: GoalConstructionDiagnostics;
    readonly partition: string;
    readonly sourceKind: FigureSource['kind'];
    readonly sourceMode: Extract<FigureSource, { readonly mode: string }>['mode'];
    readonly closureKinds: readonly PointDefinition['kind'][];
    readonly recipeIds: readonly string[];
    readonly route?: SolveInput['route'];
  };
  readonly plans: readonly PreparedDistancePlan[];
  /** Parallel-plane projection recipes, searched only when the plans above prove nothing. */
  readonly projectionPlans: readonly PreparedDistancePlan[];
}
export type SkewPreparation =
  | PreparedSkewTask
  | {
      readonly status: 'outside-framework';
      readonly reason: 'method' | 'route' | 'source-mode' | 'closure' | 'configuration' | 'generation-budget';
      readonly generation?: readonly import('../planning/generationAccounting').GenerationStage[];
    }
  | { readonly status: 'invalid-input'; readonly reason: 'fields' | 'geometry' | 'point-mismatch' | 'definitions' };

/** The requested proof method constrains its mathematical reading, independently of recipe identity. */
export function validSkewRecipe(recipe: DistanceRecipe, context: ProofContext): boolean {
  const kinds = new Set(recipe.demands.map((demand) => demand.binding.kind));
  const volume = kinds.has('distance.lines-volume');
  const geometry =
    kinds.has('distance.lines-common-perpendicular') || kinds.has('distance.lines-plane') || kinds.has('distance.lines-parallel');
  return (
    (recipe.argument === 'volume' ? volume : geometry && !volume) &&
    (context.method !== 'volume' || recipe.argument === 'volume') &&
    recipe.auxiliaryAllowance === undefined &&
    Object.keys(recipe.auxiliaries).length <= 3 &&
    recipe.demands.every((demand) => recipe.ruleIds.includes(demand.binding.kind))
  );
}

function nativePoints(source: FigureSource): readonly string[] {
  return figureVertices(source);
}

/** A valid authored definition outside the bounded closure is distinct from a broken definition. */
export function prepareSkew(input: SolveInput): SkewPreparation {
  if (input.method && input.method !== 'synthetic' && input.method !== 'volume') return { status: 'outside-framework', reason: 'method' };
  const first = input.slots.l1,
    second = input.slots.l2;
  if (first?.length !== 2 || second?.length !== 2 || Object.keys(input.unresolved ?? {}).length)
    return { status: 'invalid-input', reason: 'fields' };
  if (input.surfaceError || [first, second].some((line) => line[0].id === line[1].id || vEq(line[0].position, line[1].position)))
    return { status: 'invalid-input', reason: 'geometry' };
  if (!input.scene) return { status: 'outside-framework', reason: 'source-mode' };
  const scene = structuredClone(input.scene);
  const source = checkedFigureSource(scene);
  if (!source || source.kind === 'general-prism' || source.kind === 'general-pyramid')
    return { status: 'outside-framework', reason: 'source-mode' };
  const native = nativePoints(source),
    nativeSet = new Set(native),
    selected = [...new Set([...first, ...second].map((value) => value.id))].sort(compare);
  const resolved = resolveScene(scene);
  function closureStatus(ids: readonly string[]): 'invalid' | 'outside' | 'allowed' {
    const closure = selectedDefinitionClosure(scene, ids);
    if (!closure || [...closure].some((id) => !resolved.byId.get(id)?.position)) return 'invalid';
    return [...closure].some(
      (id) => !nativeSet.has(id) && !['midpoint', 'on-line', 'ratio'].includes(scene.points.find((p) => p.id === id)!.def.kind),
    )
      ? 'outside'
      : 'allowed';
  }
  const closure = closureStatus(selected);
  if (closure === 'invalid') return { status: 'invalid-input', reason: 'definitions' };
  for (const value of [...first, ...second])
    if (!vEq(resolved.byId.get(value.id)!.position!, value.position)) return { status: 'invalid-input', reason: 'point-mismatch' };
  if (closure === 'outside') return { status: 'outside-framework', reason: 'closure' };
  const firstDirection = vSub(first[1].position, first[0].position),
    secondDirection = vSub(second[1].position, second[0].position),
    normal = vCross(firstDirection, secondDirection);
  if (vIsZero(normal) || radIsZero(vDot(normal, vSub(second[0].position, first[0].position))))
    return { status: 'outside-framework', reason: 'configuration' };
  const base = createFigureSnapshot(scene, selected, {}, {});
  if (!base) return { status: 'invalid-input', reason: 'definitions' };
  for (const value of [...first, ...second]) {
    const actual = resolvePoint(base, value.id);
    if (!actual || !vEq(actual, value.position)) return { status: 'invalid-input', reason: 'point-mismatch' };
  }
  const question: SkewQuestion = { kind: 'distance-skew-lines', first: [first[0].id, first[1].id], second: [second[0].id, second[1].id] };
  const context = proofContext({
    ...(input.curriculum ? { curriculum: input.curriculum } : {}),
    chapter: input.chapter ?? 'perpendicularity',
    method: input.method ?? 'synthetic',
    allowBeyondSyllabus: false,
  });
  const generation =
    context.method === 'synthetic' && !input.route
      ? supportedGoalConstructions(constructSkewGoals(base, question.first, question.second), SKEW_RULES)
      : undefined;
  const specialized = withoutDisabledRecipes(planSkew(immutable({ question, base, context, route: input.route })));
  if (new Set(specialized.map((recipe) => recipe.id)).size !== specialized.length)
    throw new Error('Skew planner must declare uniquely named recipes');
  // A native planner that matched keeps its reviewed derivation: a further plan would take a share of the search budget it needs.
  const techniques = input.route || specialized.length
    ? NO_TECHNIQUES
    : planTechniques({ kind: 'distance-lines', first: question.first, second: question.second }, base, context, SKEW_RULES);
  let recipes: readonly DistanceRecipe[] = recipeAlternatives([...specialized, ...techniques.plans, ...(generation?.plans ?? [])]);
  if (input.route) recipes = recipes.filter((recipe) => recipe.route && routeKey(recipe.route) === routeKey(input.route!));
  const sourceBudget = budgetConstructionSources(recipes, generation?.diagnostics);
  recipes = sourceBudget.plans;
  // The projection reduction serves the pairs that no other orbit proves; it never competes with a proof they find.
  const projection = input.route ? [] : recipeAlternatives(planProjectionSkew({ base, context, question, route: input.route }));
  const material = (list: readonly DistanceRecipe[]): readonly PreparedDistancePlan[] | SkewPreparation => {
    if (new Set(list.map((recipe) => recipe.id)).size !== list.length) throw new Error('Skew planner must declare uniquely named recipes');
    const found: PreparedDistancePlan[] = [];
    for (const recipe of list) {
      if (!validSkewRecipe(recipe, context)) throw new Error('Invalid bounded skew recipe');
      const witnesses = [...new Set([...selected, ...recipe.witnesses])].sort(compare);
      const status = closureStatus(witnesses);
      if (status === 'invalid') return { status: 'invalid-input', reason: 'definitions' };
      if (status === 'outside') return { status: 'outside-framework', reason: 'closure' };
      for (const [id, record] of Object.entries(base.planes))
        if (recipe.planes[id] && stableKey(recipe.planes[id]) !== stableKey(record))
          throw new Error('Skew recipe rewrites an existing plane');
      const snapshot = createFigureSnapshot(scene, witnesses, { ...recipe.planes, ...base.planes }, recipe.auxiliaries);
      if (!snapshot) return { status: 'invalid-input', reason: 'definitions' };
      found.push({ recipe, snapshot });
    }
    return found;
  };
  if (!recipes.length && !projection.length)
    return {
      status: 'outside-framework',
      reason: input.route ? 'route' : sourceBudget.diagnostics.unsearched ? 'generation-budget' : 'configuration',
      ...(input.route ? {} : { generation: [...constructionGenerationStages(sourceBudget.diagnostics), ...techniques.stages] }),
    };
  const primary = material(recipes.length ? recipes : projection),
    secondary = recipes.length && projection.length ? material(projection) : [];
  for (const found of [primary, secondary]) if (!Array.isArray(found)) return found as SkewPreparation;
  const plans = primary as readonly PreparedDistancePlan[],
    projectionPlans = secondary as readonly PreparedDistancePlan[];
  recipes = plans.map((entry) => entry.recipe);
  const closureIds = selectedDefinitionClosure(scene, selected)!;
  const basePoints = base.points;
  const closureKinds = [...new Set([...closureIds].map((id) => base.points[id].definition.kind))].sort(compare);
  function role(id: string): unknown {
    const at = native.indexOf(id);
    if (at >= 0) return ['native', at];
    const definition = basePoints[id].definition;
    if (definition.kind !== 'division') throw new Error('Unsupported selected skew role');
    return ['division', role(definition.a), role(definition.b), definition.t];
  }
  const recipeIds = recipes.map((recipe) => recipe.id).sort(compare);
  return immutable({
    status: 'ready',
    generation: [...constructionGenerationStages(sourceBudget.diagnostics), ...techniques.stages],
    question,
    originalSkewQuestion: question,
    context,
    plans,
    projectionPlans,
    capability: {
      generation: sourceBudget.diagnostics,
      partition: stableKey([
        'distance-skew-lines',
        source.kind,
        source.mode,
        [question.first, question.second]
          .map(canonicalLine)
          .sort((a, b) => compare(stableKey(a), stableKey(b)))
          .map((line) => line.map(role)),
        closureKinds,
        recipeIds,
      ]),
      sourceKind: source.kind,
      sourceMode: source.mode,
      closureKinds,
      recipeIds,
      route: input.route,
    },
  });
}

export function supportsSkew(input: SolveInput): boolean {
  return prepareSkew(input).status === 'ready';
}
