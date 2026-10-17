/** Original direct-source admission and native-role capability precede bounded measure search. */
import { vCross, vDot, vEq, vIsZero, vSub } from '../../math/vec3';
import { radIsZero } from '../../math/rad';
import { immutable, planeId, stableKey } from '../claim/identity';
import { proofContext } from '../claim/policy';
import { resolvePoint } from '../claim/truth';
import type { LineRef, PlaneRecord, Tetra, Triple } from '../claim/types';
import { checkedFigureSource, createFigureSnapshot } from '../rules/figureSources';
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
  if (!source || source.kind === 'general-prism' || source.kind === 'general-pyramid')
    return { status: 'outside-framework', reason: 'source-mode' };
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
  if (!base) return { status: 'outside-framework', reason: 'closure' };
  if (!admittedMeasurePoints(base, selected, kind === 'segment-ratio')) return { status: 'outside-framework', reason: 'closure' };
  if (
    points.some((point) => {
      const exact = resolvePoint(base, point.id);
      return !exact || !vEq(exact, point.position);
    })
  )
    return { status: 'invalid-input', reason: 'point-mismatch' };
  const context = proofContext({
    chapter: input.chapter ?? 'perpendicularity',
    method: input.method ?? 'synthetic',
    allowBeyondSyllabus: false,
  });
  const recipes = planMeasure(immutable({ question, base, context, route: input.route }));
  if (!recipes.length) return { status: 'outside-framework', reason: 'configuration' };
  if (recipes.length > 2 || new Set(recipes.map((recipe) => recipe.id)).size !== recipes.length)
    throw Error('Measure recipes need one or two distinct IDs');
  const plans = recipes.map((recipe) => {
    if (Object.keys(recipe.auxiliaries).length > 3) throw Error('Measure recipe exceeds the ordinary auxiliary allowance');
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
    question,
    context,
    plans,
    capability: {
      partition: stableKey([
        kind,
        source.kind,
        source.mode,
        selected.map((id) => (native.includes(id) ? native.indexOf(id) : base.points[id].definition)),
        recipes.map((recipe) => recipe.id),
      ]),
      recipeIds: recipes.map((recipe) => recipe.id),
    },
  });
}
export const supportsMeasure = (kind: MeasureKind, input: SolveInput): boolean => prepareMeasure(kind, input).status === 'ready';
