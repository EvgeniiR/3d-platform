import { constructionGenerationStages } from '../planning/goalConstructions';
import { recipeAlternatives } from '../planning/recipeAlternatives';
import { NO_TECHNIQUES, planTechniques } from '../planning/techniques/plan';
import { MEASURE_RULES } from './registry';
import { constructMeasureGoals } from './goalConstructions';
import { budgetConstructionSources } from '../planning/goalConstructions';
/** Original direct-source admission and native-role capability precede bounded measure search. */
import { vCross, vDot, vEq, vIsZero, vSub } from '../../math/vec3';
import { radIsZero } from '../../math/rad';
import { immutable, planeId, stableKey } from '../claim/identity';
import { proofContext } from '../claim/policy';
import { resolvePoint } from '../claim/truth';
import type { LineRef, PlaneRecord, Tetra, Triple } from '../claim/types';
import { checkedFigureSource, createFigureSnapshot, selectedDefinitionClosure } from '../rules/figureSources';
import type { SolveInput } from '../types';
import { nativeMeasurePoints } from './recipes';
import { admittedMeasurePoints } from './divisionRecipes';
import { planMeasure } from './strategies';
import type { MeasureKind, MeasurePreparation, MeasureQuestion } from './types';

export function prepareMeasure(kind: MeasureKind, input: SolveInput): MeasurePreparation {
  if (input.method && input.method !== 'synthetic') return { status: 'outside-framework', reason: 'method' };
  if (input.route) return { status: 'outside-framework', reason: 'route' };
  const fields =
      kind === 'segment-ratio' ? ['s1', 's2'] : [kind === 'segment-length' ? 'segment' : kind === 'triangle-area' ? 'tri' : 'tetra'],
    arity = kind === 'segment-ratio' || kind === 'segment-length' ? 2 : kind === 'triangle-area' ? 3 : 4;
  if (fields.some((field) => input.planes?.[field])) return { status: 'outside-framework', reason: 'plane-form' };
  if (Object.keys(input.unresolved ?? {}).length || fields.some((field) => input.slots[field]?.length !== arity))
    return { status: 'invalid-input', reason: 'fields' };
  const groups = fields.map((field) => input.slots[field]),
    points = groups.flat();
  if (input.surfaceError || groups.some((group) => new Set(group.map((point) => point.id)).size !== group.length))
    return { status: 'invalid-input', reason: 'geometry' };
  if (arity === 2 && groups.some((group) => vEq(group[0].position, group[1].position)))
    return { status: 'invalid-input', reason: 'geometry' };
  const cross = arity >= 3 ? vCross(vSub(points[1].position, points[0].position), vSub(points[2].position, points[0].position)) : null;
  if ((cross && vIsZero(cross)) || (points.length === 4 && cross && radIsZero(vDot(cross, vSub(points[3].position, points[0].position)))))
    return { status: 'invalid-input', reason: 'geometry' };
  if (!input.scene) return { status: 'outside-framework', reason: 'source-mode' };
  const scene = structuredClone(input.scene),
    source = checkedFigureSource(scene, {});
  if (!source) return { status: 'outside-framework', reason: 'source-mode' };
  const native = nativeMeasurePoints(source),
    selected = points.map((point) => point.id);
  const question: MeasureQuestion =
    kind === 'segment-ratio'
      ? { kind, numerator: selected.slice(0, 2) as unknown as LineRef, denominator: selected.slice(2) as unknown as LineRef }
      : kind === 'segment-length'
        ? { kind, segment: selected as unknown as LineRef }
        : kind === 'triangle-area'
          ? { kind, triangle: selected as unknown as Triple }
          : { kind, tetra: selected as unknown as Tetra };
  const planes: Record<string, PlaneRecord> = {};
  if (question.kind === 'triangle-area') planes[planeId(question.triangle)] = { triple: question.triangle };
  const base = createFigureSnapshot(scene, selected, planes, {});
  if (!base) {
    const closure = selectedDefinitionClosure(scene, selected);
    const intersections =
      closure &&
      scene.points.some((point) => closure.has(point.id) && (point.def.kind === 'cross-lines' || point.def.kind === 'cross-plane'));
    return { status: 'outside-framework', reason: intersections ? 'intersection-source' : 'closure' };
  }
  if (!admittedMeasurePoints(base, selected, true)) return { status: 'outside-framework', reason: 'closure' };
  if (
    points.some((point) => {
      const exact = resolvePoint(base, point.id);
      return !exact || !vEq(exact, point.position);
    })
  )
    return { status: 'invalid-input', reason: 'point-mismatch' };
  const context = proofContext({
    ...(input.curriculum ? { curriculum: input.curriculum } : {}),
    chapter: input.chapter ?? 'perpendicularity',
    method: input.method ?? 'synthetic',
    allowBeyondSyllabus: false,
  });
  const proposedRecipes = planMeasure(immutable({ question, base, context, route: input.route }));
  const techniques =
    input.route || (question.kind !== 'triangle-area' && question.kind !== 'tetrahedron-volume')
      ? NO_TECHNIQUES
      : planTechniques(
          question.kind === 'triangle-area'
            ? { kind: 'triangle-area', triangle: question.triangle }
            : { kind: 'tetra-volume', tetra: question.tetra },
          base,
          context,
          MEASURE_RULES,
        );
  const generated = constructMeasureGoals(base, question, proposedRecipes.length === 0);
  const attempts = question.kind === 'tetrahedron-volume' ? question.tetra.length : 1;
  const sourceBudget = budgetConstructionSources(
    recipeAlternatives([
      ...proposedRecipes,
      ...techniques.plans.map((plan) => ({ ...plan, argument: 'technique' as const })),
      ...generated,
    ]),
    {
      attempted: attempts,
      emitted: generated.length,
      unsupported: attempts - generated.length,
      unsearched: 0,
      boundary: 'school-construction',
    },
    (recipe) => recipe.auxiliaryAllowance ?? 3,
  );
  const recipes = sourceBudget.plans;
  if (!recipes.length)
    return {
      status: 'outside-framework',
      reason: sourceBudget.diagnostics.unsearched ? 'generation-budget' : 'configuration',
      generation: [...constructionGenerationStages(sourceBudget.diagnostics), ...techniques.stages],
    };
  if (new Set(recipes.map((recipe) => recipe.id)).size !== recipes.length) throw Error('Measure recipes need distinct IDs');
  const plans = recipes.map((recipe) => {
    for (const [id, record] of Object.entries(base.planes))
      if (recipe.planes[id] && stableKey(recipe.planes[id]) !== stableKey(record)) throw Error('Measure recipe rewrites an existing plane');
    const snapshot = createFigureSnapshot(
      scene,
      [...selected, ...recipe.witnesses],
      { ...recipe.planes, ...base.planes },
      recipe.auxiliaries,
    );
    if (!snapshot) throw Error('Measure recipe declarations do not preserve source admission');
    return { recipe, snapshot };
  });
  return immutable({
    status: 'ready',
    generation: [...constructionGenerationStages(sourceBudget.diagnostics), ...techniques.stages],
    question,
    context,
    plans,
    capability: {
      generation: sourceBudget.diagnostics,
      partition: stableKey([
        kind,
        source.kind,
        'mode' in source ? source.mode : source.base.given.mode,
        selected.map((id) => (native.includes(id) ? native.indexOf(id) : base.points[id].definition)),
        recipes.map((recipe) => recipe.id),
      ]),
      recipeIds: recipes.map((recipe) => recipe.id),
    },
  });
}
