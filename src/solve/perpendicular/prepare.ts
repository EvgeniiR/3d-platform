import { ordinaryPointPlaneInput } from '../planning/pointPlaneInput';
import { constructionGenerationStages } from '../planning/goalConstructions';
import { recipeAlternatives } from '../planning/recipeAlternatives';
import { planTechniques } from '../planning/techniques/plan';
import { budgetConstructionSources, constructPerpendicularGoals, supportedGoalConstructions } from '../planning/goalConstructions';
import { PERPENDICULAR_RULES } from './registry';
import { planeFromPoints } from '../../geometry/section';
import { radEq, radFromRat } from '../../math/rad';
import { rat } from '../../math/rational';
import { vEq } from '../../math/vec3';
import { immutable, planeId, stableKey } from '../claim/identity';
import { proofContext } from '../claim/policy';
import { resolvePoint } from '../claim/truth';
import type { LineRef, PlaneRecord, Triple } from '../claim/types';
import { figureCapabilities } from '../rules/figureCapabilities';
import { checkedFigureSource, createFigureSnapshot, selectedDefinitionClosure } from '../rules/figureSources';
import type { SolveInput } from '../types';
import { planPerpendicular } from './strategies';
import type { PerpendicularKind, PerpendicularPreparation, PerpendicularQuestion } from './types';

/** Coordinates validate the scene; native roles and authored point definitions select school criteria. */
export function preparePerpendicular(kind: PerpendicularKind, input: SolveInput): PerpendicularPreparation {
  const ordinary = ordinaryPointPlaneInput(
    input,
    kind === 'prove-line-plane-perpendicular' ? ['plane'] : kind === 'prove-planes-perpendicular' ? ['plane1', 'plane2'] : [],
  );
  if (typeof ordinary === 'string')
    return ordinary === 'plane-form' ? { status: 'outside-framework', reason: ordinary } : { status: 'invalid-input', reason: ordinary };
  input = ordinary;
  if (input.method && input.method !== 'synthetic') return { status: 'outside-framework', reason: 'method' };
  if (input.route) return { status: 'outside-framework', reason: 'route' };
  const fields =
    kind === 'prove-lines-perpendicular'
      ? ['l1', 'l2']
      : kind === 'prove-line-plane-perpendicular'
        ? ['line', 'plane']
        : ['plane1', 'plane2'];
  const sizes = kind === 'prove-lines-perpendicular' ? [2, 2] : kind === 'prove-line-plane-perpendicular' ? [2, 3] : [3, 3];
  if (fields.some((field) => input.planes?.[field] !== undefined)) return { status: 'outside-framework', reason: 'plane-form' };
  if (Object.keys(input.unresolved ?? {}).length || fields.some((field, i) => input.slots[field]?.length !== sizes[i]))
    return { status: 'invalid-input', reason: 'fields' };
  if (input.surfaceError) return { status: 'invalid-input', reason: 'geometry' };
  for (const [i, field] of fields.entries()) {
    const points = input.slots[field];
    if (
      new Set(points.map((p) => p.id)).size !== sizes[i] ||
      (sizes[i] === 2
        ? vEq(points[0].position, points[1].position)
        : !planeFromPoints(points[0].position, points[1].position, points[2].position))
    )
      return { status: 'invalid-input', reason: 'geometry' };
  }
  const planes: Record<string, PlaneRecord> = {};
  const line = (field: string) => input.slots[field].map((p) => p.id) as unknown as LineRef;
  const plane = (field: string) => {
    const triple = input.slots[field].map((p) => p.id) as unknown as Triple;
    const named = input.planeNames?.find(
      (ps) => ps.length === 3 && new Set(ps.map((p) => p.id)).size === 3 && ps.every((p) => triple.includes(p.id)),
    );
    const id = planeId(triple);
    planes[id] ??= { triple, displayOrder: named ? (named.map((p) => p.id) as unknown as Triple) : triple };
    return id;
  };
  const question: PerpendicularQuestion =
    kind === 'prove-lines-perpendicular'
      ? { kind, first: line('l1'), second: line('l2') }
      : kind === 'prove-line-plane-perpendicular'
        ? { kind, line: line('line'), plane: plane('plane') }
        : { kind, first: plane('plane1'), second: plane('plane2') };
  if (!input.scene) return { status: 'outside-framework', reason: 'source-mode' };
  const scene = structuredClone(input.scene),
    source = checkedFigureSource(scene, planes);
  const regular = source && figureCapabilities(source);
  const native: readonly string[] | null =
    !source || !regular
      ? null
      : source.kind === 'box' && source.mode === 'edges'
        ? [...source.bottom, ...source.top]
        : source.kind === 'regular-prism'
          ? [...source.bottom, ...source.top]
          : source.kind === 'regular-pyramid' && source.base.length === 4
            ? [...source.base, source.apex]
            : regular.kind === 'regular-tetrahedron'
              ? [...regular.vertices]
              : null;
  if (!source || !native) return { status: 'outside-framework', reason: 'source-mode' };
  const selected = [...new Set(fields.flatMap((field) => input.slots[field].map((p) => p.id)))].sort();
  const closure = selectedDefinitionClosure(scene, selected);
  if (!closure) return { status: 'invalid-input', reason: 'definitions' };
  const base = createFigureSnapshot(scene, selected, planes, {});
  if (!base) return { status: 'invalid-input', reason: 'definitions' };
  if (
    [...closure].some((id) => {
      if (native.includes(id)) return false;
      const d = base.points[id]?.definition;
      if (source.kind !== 'regular-pyramid') return !d || (d.kind !== 'midpoint' && d.kind !== 'division');
      return !(
        d &&
        (d.kind === 'midpoint' || (d.kind === 'division' && radEq(d.t, radFromRat(rat(1, 2))))) &&
        source.base.includes(d.a) &&
        source.base.includes(d.b) &&
        Math.abs(source.base.indexOf(d.a) - source.base.indexOf(d.b)) === 2
      );
    })
  )
    return { status: 'outside-framework', reason: 'closure' };
  for (const point of [
    ...fields.flatMap((field) => input.slots[field]),
    ...(input.allPoints ?? []).filter((p) => native.includes(p.id) || closure.has(p.id)),
  ]) {
    const actual = resolvePoint(base, point.id);
    if (!actual || !vEq(actual, point.position) || base.points[point.id].name !== point.name)
      return { status: 'invalid-input', reason: 'point-mismatch' };
  }
  const context = proofContext({
    ...(input.curriculum ? { curriculum: input.curriculum } : {}),
    chapter: input.chapter ?? 'perpendicularity',
    method: 'synthetic',
    allowBeyondSyllabus: false,
  });
  const goal =
    question.kind === 'prove-lines-perpendicular'
      ? { kind: 'orthogonal-directions' as const, first: question.first, second: question.second }
      : question.kind === 'prove-line-plane-perpendicular'
        ? { kind: 'line-perp-plane' as const, line: question.line, plane: question.plane }
        : { kind: 'planes-perpendicular' as const, first: question.first, second: question.second };
  const generation = supportedGoalConstructions(constructPerpendicularGoals(base, goal), PERPENDICULAR_RULES);
  const techniques = planTechniques({ kind: 'perpendicular', goal }, base, context, PERPENDICULAR_RULES);
  const proposedRecipes = recipeAlternatives([...planPerpendicular({ base, context, question }), ...techniques.plans, ...generation.plans]);
  const sourceBudget = budgetConstructionSources(proposedRecipes, generation.diagnostics);
  const recipes = sourceBudget.plans;
  if (!recipes.length)
    return {
      status: 'outside-framework',
      reason: sourceBudget.diagnostics.unsearched ? 'generation-budget' : 'configuration',
      generation: [...constructionGenerationStages(sourceBudget.diagnostics), ...techniques.stages],
    };
  const plans = recipes.map((recipe) => {
    const snapshot = createFigureSnapshot(scene, selected, recipe.planes, recipe.auxiliaries);
    if (!snapshot) throw new Error('Invalid native perpendicular recipe');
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
        'mode' in source ? source.mode : null,
        fields.map((field) => input.slots[field].map((p) => native.indexOf(p.id))),
        [...closure].map((id) => native.indexOf(id)).sort((a, b) => a - b),
        sizes,
        recipes.map((r) => r.id),
      ]),
      recipeIds: recipes.map((r) => r.id),
      sourceKind: source.kind,
    },
  });
}
