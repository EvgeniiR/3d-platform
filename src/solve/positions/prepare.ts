import { figureVertices } from '../claim/sectionTruth';
import { boundConstructedPlans, constructionStages } from '../planning/sourceGoalGeneration';
import { generatePositionGoals } from './goalGeneration';
import { withoutDisabledRecipes } from '../planning/techniques/legacy';
import { planTechniques } from '../planning/techniques/plan';
import { POSITION_ADAPTER_RULES } from './registry';
/** Native P0 capability is selected before search and retains its immutable source envelope. */
import { planeFromPoints } from '../../geometry/section';
import { vEq } from '../../math/vec3';
import { compare, immutable, planeId, stableKey } from '../claim/identity';
import { proofContext } from '../claim/policy';
import { resolvePoint } from '../claim/truth';
import type { PlaneRecord, Triple } from '../claim/types';
import { checkedFigureSource, createFigureSnapshot, selectedDefinitionClosure } from '../rules/figureSources';
import type { Pt, SolveInput } from '../types';
import { planPosition } from './strategies';
import { planPositionClosure } from './closureStrategies';
import { planHomotheticPlanes } from './homotheticPlanes';
import { planCommonPoint } from './commonPoint';
import { planSkewDiagonals } from './skewDiagonals';
import { planDiagonalPlanes } from './diagonalPlanes';
import { planPositionConcurrency } from './concurrencyRecipes';
import type { PositionKind, PositionPreparation, PositionQuestion } from './types';

export function preparePosition(
  kind: PositionKind,
  input: SolveInput,
  options: {
    planners?: readonly ((input: import('./types').PositionPlannerInput) => readonly import('./types').PositionRecipe[])[];
    concurrencyPlanners?: readonly (typeof planPositionConcurrency)[];
  } = {},
): PositionPreparation {
  if (input.method && input.method !== 'synthetic') return { status: 'outside-framework', reason: 'method' };
  if (input.route) return { status: 'outside-framework', reason: 'route' };
  const fields =
    kind === 'prove-segments-concurrent'
      ? ['s1', 's2', 's3']
      : kind === 'prove-line-plane-parallel'
        ? ['line', 'plane']
        : kind === 'prove-planes-parallel'
          ? ['plane1', 'plane2']
          : ['l1', 'l2'];
  const sizes =
    kind === 'prove-segments-concurrent'
      ? [2, 2, 2]
      : kind === 'prove-line-plane-parallel'
        ? [2, 3]
        : kind === 'prove-planes-parallel'
          ? [3, 3]
          : [2, 2];
  if (fields.some((field) => input.planes?.[field])) return { status: 'outside-framework', reason: 'plane-form' };
  if (Object.keys(input.unresolved ?? {}).length || fields.some((field, i) => input.slots[field]?.length !== sizes[i]))
    return { status: 'invalid-input', reason: 'fields' };
  if (input.surfaceError) return { status: 'invalid-input', reason: 'geometry' };
  const records: Record<string, PlaneRecord> = {};
  for (let i = 0; i < fields.length; i++) {
    const points = input.slots[fields[i]];
    if (
      new Set(points.map((point) => point.id)).size !== sizes[i] ||
      (sizes[i] === 2
        ? vEq(points[0].position, points[1].position)
        : !planeFromPoints(points[0].position, points[1].position, points[2].position))
    )
      return { status: 'invalid-input', reason: 'geometry' };
  }
  const line = (field: string) => input.slots[field].map((p) => p.id) as unknown as readonly [string, string];
  const plane = (field: string) => {
    const points = input.slots[field],
      triple = points.map((p) => p.id) as unknown as Triple,
      id = planeId(triple);
    const written = input.planeNames?.find(
      (named) => named.length === 3 && new Set(named.map((p) => p.id)).size === 3 && named.every((p) => triple.includes(p.id)),
    );
    records[id] ??= { triple, displayOrder: (written ?? points).map((p) => p.id) as unknown as Triple };
    return id;
  };
  const question: PositionQuestion =
    kind === 'prove-segments-concurrent'
      ? { kind, segments: [line('s1'), line('s2'), line('s3')] }
      : kind === 'prove-line-plane-parallel'
        ? { kind, line: line('line'), plane: plane('plane') }
        : kind === 'prove-planes-parallel'
          ? { kind, first: plane('plane1'), second: plane('plane2') }
          : { kind, first: line('l1'), second: line('l2') };
  if (!input.scene) return { status: 'outside-framework', reason: 'source-mode' };
  const scene = structuredClone(input.scene),
    source = checkedFigureSource(scene, records);
  if (
    !source ||
    ![
      'box',
      'regular-prism',
      'regular-pyramid',
      'regular-tetrahedron',
      'six-edge-tetrahedron',
      'general-prism',
      'general-pyramid',
    ].includes(source.kind)
  )
    return { status: 'outside-framework', reason: 'source-mode' };
  const native = figureVertices(source),
    points: Pt[] = fields.flatMap((field) => input.slots[field]);
  const selected = [...new Set(points.map((p) => p.id))].sort(compare),
    closure = selectedDefinitionClosure(scene, selected);
  if (!closure) return { status: 'invalid-input', reason: 'definitions' };
  if (
    [...closure].some(
      (id) =>
        !native.includes(id) && !['midpoint', 'ratio', 'on-line'].includes(scene.points.find((point) => point.id === id)?.def.kind ?? ''),
    )
  )
    return { status: 'outside-framework', reason: 'closure' };
  const base = createFigureSnapshot(scene, selected, records, {});
  if (!base) return { status: 'invalid-input', reason: 'definitions' };
  for (const point of points) {
    const actual = resolvePoint(base, point.id);
    if (!actual || !vEq(actual, point.position)) return { status: 'invalid-input', reason: 'point-mismatch' };
  }
  const context = proofContext({
    ...(input.curriculum ? { curriculum: input.curriculum } : {}),
    chapter: input.chapter ?? 'parallelism',
    method: 'synthetic',
    allowBeyondSyllabus: false,
  });
  const generic = generatePositionGoals(base, question);
  const accelerated =
    question.kind === 'prove-segments-concurrent'
      ? (options.concurrencyPlanners ?? [planPositionConcurrency]).flatMap((planner) =>
          planner(immutable({ base, segments: question.segments, context })),
        )
      : (
          options.planners ?? [
            planPosition,
            planPositionClosure,
            planHomotheticPlanes,
            planCommonPoint,
            planSkewDiagonals,
            planDiagonalPlanes,
          ]
        ).flatMap((planner) => planner(immutable({ base, question, context })));
  const techniques = planTechniques({ kind: 'position', question }, base, context, POSITION_ADAPTER_RULES);
  const bounded = boundConstructedPlans(withoutDisabledRecipes([...accelerated, ...techniques.plans, ...generic.plans])),
    recipes = bounded.plans;
  const generation = {
    ...generic.generation,
    emitted: recipes.length,
    unsearched: generic.generation.unsearched + bounded.generation.unsearched,
  };
  if (!recipes.length) return { status: 'outside-framework', reason: 'configuration' };
  if (new Set(recipes.map((r) => r.id)).size !== recipes.length) throw new Error('Invalid position plan competition');
  const plans = recipes.map((recipe) => {
    if (
      recipe.argument !== 'geometry' ||
      recipe.auxiliaryAllowance !== undefined ||
      recipe.demands.some((d) => !recipe.ruleIds.includes(d.binding.kind))
    )
      throw new Error('Invalid native position recipe');
    for (const [id, record] of Object.entries(base.planes))
      if (stableKey(recipe.planes[id]) !== stableKey(record)) throw new Error('Position recipe rewrites an original plane');
    const snapshot = createFigureSnapshot(scene, selected, recipe.planes, recipe.auxiliaries);
    if (!snapshot) throw new Error('Native position recipe has invalid source definitions');
    return { recipe, snapshot };
  });
  return immutable({
    status: 'ready',
    generation: [...constructionStages('position-goals', generation), ...techniques.stages],
    question,
    context,
    plans,
    capability: {
      partition: stableKey([
        kind,
        source.kind,
        'mode' in source ? source.mode : source.base.given.mode,
        points.map((p) => native.indexOf(p.id)),
        recipes.map((r) => r.id),
      ]),
      recipeIds: recipes.map((r) => r.id),
      sourceKind: source.kind,
    },
  });
}
