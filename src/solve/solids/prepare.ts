import { generateSolidGoals } from './goalGeneration';
import { boundConstructedPlans, constructionStages } from '../planning/sourceGoalGeneration';
/** Original direct dimensions and complete native topology precede bounded search. */
import { vEq } from '../../math/vec3';
import { immutable, planeId, stableKey } from '../claim/identity';
import { proofContext } from '../claim/policy';
import { resolvePoint } from '../claim/truth';
import type { Triple } from '../claim/types';
import { nativeMeasurePoints } from '../measures/recipes';
import { checkedFigureSource, createFigureSnapshot } from '../rules/figureSources';
import { FIGURE_TARGET, type SolveInput } from '../types';
import { planSolid } from './strategies';
import type { SolidKind, SolidPreparation, SolidQuestion, SolidPlanner } from './types';

export function prepareSolid(kind: SolidKind, input: SolveInput, planners: readonly SolidPlanner[] = [planSolid]): SolidPreparation {
  if (kind !== 'solid-volume' && kind !== 'solid-surface-area') return { status: 'outside-framework', reason: 'kind' };
  if (input.method && input.method !== 'synthetic' && !(kind === 'solid-volume' && input.method === 'volume'))
    return { status: 'outside-framework', reason: 'method' };
  if (input.route) return { status: 'outside-framework', reason: 'route' };
  if ((input.targets?.[kind] ?? FIGURE_TARGET) !== FIGURE_TARGET) return { status: 'outside-framework', reason: 'target' };
  if (Object.keys(input.unresolved ?? {}).length || Object.values(input.slots).some((points) => points.length))
    return { status: 'invalid-input', reason: 'fields' };
  if (input.surfaceError) return { status: 'invalid-input', reason: 'geometry' };
  if (!input.scene) return { status: 'outside-framework', reason: 'source-mode' };
  const scene = structuredClone(input.scene),
    source = checkedFigureSource(scene);
  if (!source) return { status: 'outside-framework', reason: 'source-mode' };
  const vertices = nativeMeasurePoints(source),
    cycle =
      source.kind === 'general-prism' || source.kind === 'general-pyramid'
        ? source.base.cycle
        : source.kind === 'box' || source.kind === 'regular-prism'
          ? source.bottom
          : source.kind === 'regular-pyramid'
            ? source.base
            : source.kind === 'regular-octahedron'
              ? source.equator
              : source.vertices.slice(1),
    triple = cycle.slice(0, 3) as unknown as Triple,
    base = createFigureSnapshot(scene, vertices, { [planeId(triple)]: { triple } }, {});
  if (!base) return { status: 'invalid-input', reason: 'definitions' };
  if (
    input.allPoints &&
    (new Set(input.allPoints.map((p) => p.id)).size !== input.allPoints.length ||
      vertices.some((id) => {
        const point = input.allPoints!.find((p) => p.id === id),
          exact = resolvePoint(base, id);
        return !point || !exact || !vEq(point.position, exact);
      }))
  )
    return { status: 'invalid-input', reason: 'point-mismatch' };
  const question: SolidQuestion = immutable({ kind, target: FIGURE_TARGET, vertices }),
    context = proofContext({
      ...(input.curriculum ? { curriculum: input.curriculum } : {}),
      chapter: input.chapter ?? 'perpendicularity',
      method: input.method ?? 'synthetic',
      allowBeyondSyllabus: false,
    }),
    plannerInput = immutable({ question, base, context }),
    generic = generateSolidGoals(plannerInput),
    proposed = [...planners.flatMap((planner) => planner(plannerInput)), ...generic.plans],
    bounded = boundConstructedPlans(proposed),
    recipes = bounded.plans,
    generation = {
      ...generic.generation,
      emitted: recipes.length,
      unsearched: generic.generation.unsearched + bounded.generation.unsearched,
    };
  if (!recipes.length)
    return { status: 'outside-framework', reason: 'configuration', generation: constructionStages('solid-goals', generation) };
  if (new Set(recipes.map((r) => r.id)).size !== recipes.length) throw Error('Solid proposals require unique semantic plan identities');
  const plans = recipes.map((recipe) => {
    for (const [id, plane] of Object.entries(base.planes))
      if (recipe.planes[id] && stableKey(recipe.planes[id]) !== stableKey(plane)) throw Error('Solid recipe rewrites a source plane');
    const snapshot = createFigureSnapshot(
      scene,
      [...vertices, ...recipe.witnesses],
      { ...recipe.planes, ...base.planes },
      recipe.auxiliaries,
    );
    if (!snapshot) throw Error('Solid recipe does not preserve source authority');
    return { recipe, snapshot };
  });
  return immutable({
    status: 'ready',
    generation: constructionStages('solid-goals', generation),
    question,
    context,
    plans,
    capability: {
      partition: stableKey([kind, source.kind, 'mode' in source ? source.mode : source.base.given.mode]),
      recipeIds: recipes.map((r) => r.id),
    },
  });
}
