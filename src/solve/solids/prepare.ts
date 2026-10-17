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
import type { SolidKind, SolidPreparation, SolidQuestion } from './types';

export function prepareSolid(kind: SolidKind, input: SolveInput): SolidPreparation {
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
  if (!source || source.kind === 'general-prism' || source.kind === 'general-pyramid')
    return { status: 'outside-framework', reason: 'source-mode' };
  const vertices = nativeMeasurePoints(source),
    cycle =
      source.kind === 'box' || source.kind === 'regular-prism'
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
      chapter: input.chapter ?? 'perpendicularity',
      method: input.method ?? 'synthetic',
      allowBeyondSyllabus: false,
    }),
    recipes = planSolid(immutable({ question, base, context }));
  if (!recipes.length) return { status: 'outside-framework', reason: 'configuration' };
  if (recipes.length > 2 || new Set(recipes.map((r) => r.id)).size !== recipes.length)
    throw Error('Solid recipes require at most two distinct plans');
  const plans = recipes.map((recipe) => {
    if (Object.keys(recipe.auxiliaries).length > 3) throw Error('Solid recipe exceeds the ordinary auxiliary allowance');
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
    question,
    context,
    plans,
    capability: { partition: stableKey([kind, source.kind, source.mode]), recipeIds: recipes.map((r) => r.id) },
  });
}
export const supportsSolid = (kind: SolidKind, input: SolveInput): boolean => prepareSolid(kind, input).status === 'ready';
