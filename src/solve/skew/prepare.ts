import { figureVertices } from '../claim/sectionTruth';
/** Original-source verification and finite capability selection precede proof search. */
import { vEq } from '../../math/vec3';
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

import type { SkewQuestion } from './types';
export interface PreparedSkewTask {
  readonly status: 'ready';
  readonly question: SkewQuestion;
  readonly originalSkewQuestion: SkewQuestion;
  readonly context: ProofContext;
  readonly capability: {
    readonly partition: string;
    readonly sourceKind: FigureSource['kind'];
    readonly sourceMode: Extract<FigureSource, { readonly mode: string }>['mode'];
    readonly closureKinds: readonly PointDefinition['kind'][];
    readonly recipeIds: readonly string[];
    readonly route?: SolveInput['route'];
  };
  readonly plans: readonly PreparedDistancePlan[];
}
export type SkewPreparation =
  | PreparedSkewTask
  | { readonly status: 'outside-framework'; readonly reason: 'method' | 'route' | 'source-mode' | 'closure' | 'configuration' }
  | { readonly status: 'invalid-input'; readonly reason: 'fields' | 'geometry' | 'point-mismatch' | 'definitions' };

/** Frozen planner contract: public volume requires an independent B2 recipe. */
const ARGUMENTS = new Map<string, 'geometry' | 'volume'>([
  ['skew.box-parallel-plane', 'geometry'],
  ['skew.triangular-pyramid-common-perpendicular', 'geometry'],
  ['skew.tetrahedron-common-perpendicular', 'geometry'],
  ['skew.box-volume', 'volume'],
  ['skew.triangular-pyramid-volume', 'volume'],
  ['skew.tetrahedron-volume', 'volume'],
]);
export function validSkewRecipe(recipe: DistanceRecipe, context: ProofContext): boolean {
  return (
    ARGUMENTS.get(recipe.id) === recipe.argument &&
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
  const base = createFigureSnapshot(scene, selected, {}, {});
  if (!base) return { status: 'invalid-input', reason: 'definitions' };
  for (const value of [...first, ...second]) {
    const actual = resolvePoint(base, value.id);
    if (!actual || !vEq(actual, value.position)) return { status: 'invalid-input', reason: 'point-mismatch' };
  }
  const question: SkewQuestion = { kind: 'distance-skew-lines', first: [first[0].id, first[1].id], second: [second[0].id, second[1].id] };
  const context = proofContext({
    chapter: input.chapter ?? 'perpendicularity',
    method: input.method ?? 'synthetic',
    allowBeyondSyllabus: false,
  });
  let recipes: readonly DistanceRecipe[] = planSkew(immutable({ question, base, context, route: input.route }));
  if (input.route) recipes = recipes.filter((recipe) => recipe.route && routeKey(recipe.route) === routeKey(input.route!));
  if (!recipes.length) return { status: 'outside-framework', reason: input.route ? 'route' : 'configuration' };
  if (recipes.length > 2 || new Set(recipes.map((recipe) => recipe.id)).size !== recipes.length)
    throw new Error('Skew planner must declare one or two uniquely named recipes');
  const plans: PreparedDistancePlan[] = [];
  for (const recipe of recipes) {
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
    plans.push({ recipe, snapshot });
  }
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
    question,
    originalSkewQuestion: question,
    context,
    plans,
    capability: {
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
