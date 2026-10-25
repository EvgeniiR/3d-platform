import { observePhase } from '../observation';
import { constructionGenerationStages } from '../planning/goalConstructions';
import { recipeAlternatives } from '../planning/recipeAlternatives';
import { withoutDisabledRecipes } from '../planning/techniques/legacy';
import { NO_TECHNIQUES, planTechniques } from '../planning/techniques/plan';
import {
  budgetConstructionSources,
  constructPointLineGoals,
  supportedGoalConstructions,
  type GoalConstructionDiagnostics,
} from '../planning/goalConstructions';
import { POINT_LINE_RULES } from './registry';
import { figureVertices } from '../claim/sectionTruth';
/** Original-source verification and finite capability selection precede proof search. */
import { vEq } from '../../math/vec3';
import { resolveScene } from '../../model/resolveScene';
import { canonicalLine, compare, immutable, stableKey } from '../claim/identity';
import { proofContext } from '../claim/policy';
import { resolvePoint } from '../claim/truth';
import type { FigureSource, PointDefinition, ProofContext } from '../claim/types';
import type { DistanceQuestion, DistanceRecipe, PreparedDistancePlan } from '../planning/distanceTypes';
import { checkedFigureSource, createFigureSnapshot, selectedDefinitionClosure } from '../rules/figureSources';
import { routeKey } from '../routes';
import type { SolveInput } from '../types';
import { planPointLine } from './strategies';

export type PointLineQuestion = Extract<DistanceQuestion, { kind: 'distance-point-line' }>;
export interface PreparedPointLineTask {
  readonly status: 'ready';
  readonly generation?: readonly import('../planning/generationAccounting').GenerationStage[];
  readonly question: PointLineQuestion;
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
}
export type PointLinePreparation =
  | PreparedPointLineTask
  | {
      readonly status: 'outside-framework';
      readonly reason: 'method' | 'route' | 'source-mode' | 'closure' | 'configuration' | 'generation-budget';
      readonly generation?: readonly import('../planning/generationAccounting').GenerationStage[];
    }
  | { readonly status: 'invalid-input'; readonly reason: 'fields' | 'geometry' | 'point-mismatch' | 'definitions' };

function nativePoints(source: FigureSource): readonly string[] {
  return figureVertices(source);
}

/** A valid authored definition outside the bounded closure is distinct from a broken definition. */
export function preparePointLine(input: SolveInput): PointLinePreparation {
  return observePhase('preparation', () => {
    if (input.method && input.method !== 'synthetic') return { status: 'outside-framework', reason: 'method' };
    const point = input.slots.point,
      line = input.slots.line;
    if (point?.length !== 1 || line?.length !== 2 || Object.keys(input.unresolved ?? {}).length)
      return { status: 'invalid-input', reason: 'fields' };
    if (input.surfaceError || line[0].id === line[1].id || vEq(line[0].position, line[1].position))
      return { status: 'invalid-input', reason: 'geometry' };
    if (!input.scene) return { status: 'outside-framework', reason: 'source-mode' };
    const scene = structuredClone(input.scene);
    const source = checkedFigureSource(scene);
    if (!source || source.kind === 'general-prism' || source.kind === 'general-pyramid')
      return { status: 'outside-framework', reason: 'source-mode' };
    const native = nativePoints(source),
      nativeSet = new Set(native),
      selected = [...new Set([...point, ...line].map((value) => value.id))].sort(compare);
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
    for (const value of [...point, ...line])
      if (!vEq(resolved.byId.get(value.id)!.position!, value.position)) return { status: 'invalid-input', reason: 'point-mismatch' };
    if (closure === 'outside') return { status: 'outside-framework', reason: 'closure' };
    const base = createFigureSnapshot(scene, selected, {}, {});
    if (!base) return { status: 'invalid-input', reason: 'definitions' };
    for (const value of [...point, ...line]) {
      const actual = resolvePoint(base, value.id);
      if (!actual || !vEq(actual, value.position)) return { status: 'invalid-input', reason: 'point-mismatch' };
    }
    const question: PointLineQuestion = { kind: 'distance-point-line', point: point[0].id, line: canonicalLine([line[0].id, line[1].id]) };
    const context = proofContext({
      ...(input.curriculum ? { curriculum: input.curriculum } : {}),
      chapter: input.chapter ?? 'perpendicularity',
      method: 'synthetic',
      allowBeyondSyllabus: false,
    });
    const generation = supportedGoalConstructions(constructPointLineGoals(base, question.point, question.line), POINT_LINE_RULES);
    const specialized = withoutDisabledRecipes(planPointLine(immutable({ question, base, context, route: input.route })));
    if (new Set(specialized.map((recipe) => recipe.id)).size !== specialized.length)
      throw new Error('Point-line planner must declare uniquely named recipes');
    const techniques = input.route
      ? NO_TECHNIQUES
      : planTechniques({ kind: 'distance-point-line', point: question.point, line: question.line }, base, context, POINT_LINE_RULES);
    let recipes: readonly DistanceRecipe[] = recipeAlternatives([
      ...specialized,
      ...techniques.plans,
      ...(!input.route ? generation.plans : []),
    ]);
    if (input.route) recipes = recipes.filter((recipe) => recipe.route && routeKey(recipe.route) === routeKey(input.route!));
    const sourceBudget = budgetConstructionSources(recipes, generation?.diagnostics);
    recipes = sourceBudget.plans;
    if (!recipes.length)
      return {
        status: 'outside-framework',
        reason: input.route ? 'route' : sourceBudget.diagnostics.unsearched ? 'generation-budget' : 'configuration',
        ...(input.route ? {} : { generation: [...constructionGenerationStages(sourceBudget.diagnostics), ...techniques.stages] }),
      };
    if (new Set(recipes.map((recipe) => recipe.id)).size !== recipes.length)
      throw new Error('Point-line planner must declare uniquely named recipes');
    const plans: PreparedDistancePlan[] = [];
    for (const recipe of recipes) {
      if (
        recipe.argument !== 'geometry' ||
        recipe.auxiliaryAllowance !== undefined ||
        recipe.demands.some((demand) => !recipe.ruleIds.includes(demand.binding.kind))
      )
        throw new Error('Invalid bounded point-line recipe');
      const witnesses = [...new Set([...selected, ...recipe.witnesses])].sort(compare);
      const status = closureStatus(witnesses);
      if (status === 'invalid') return { status: 'invalid-input', reason: 'definitions' };
      if (status === 'outside') return { status: 'outside-framework', reason: 'closure' };
      for (const [id, record] of Object.entries(base.planes))
        if (recipe.planes[id] && stableKey(recipe.planes[id]) !== stableKey(record))
          throw new Error('Point-line recipe rewrites an existing plane');
      const snapshot = createFigureSnapshot(scene, witnesses, { ...recipe.planes, ...base.planes }, recipe.auxiliaries);
      if (!snapshot) return { status: 'invalid-input', reason: 'definitions' };
      plans.push({ recipe, snapshot });
    }
    const closureIds = selectedDefinitionClosure(scene, selected)!;
    const basePoints = base.points;
    const closureKinds = [...new Set([...closureIds].map((id) => base.points[id].definition.kind))].sort(compare);
    function role(id: string): unknown {
      const at = native.indexOf(id);
      if (at >= 0) return ['native', at];
      const definition = basePoints[id].definition;
      if (definition.kind !== 'division') throw new Error('Unsupported selected point-line role');
      return ['division', role(definition.a), role(definition.b), definition.t];
    }
    const recipeIds = recipes.map((recipe) => recipe.id).sort(compare);
    return immutable({
      status: 'ready',
      generation: [...constructionGenerationStages(sourceBudget.diagnostics), ...techniques.stages],
      question,
      context,
      plans,
      capability: {
        generation: sourceBudget.diagnostics,
        partition: stableKey([
          'distance-point-line',
          source.kind,
          source.mode,
          role(question.point),
          question.line.map(role),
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
  });
}

export function supportsPointLine(input: SolveInput): boolean {
  return preparePointLine(input).status === 'ready';
}
