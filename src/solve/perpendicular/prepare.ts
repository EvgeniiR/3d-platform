import { planeFromPoints } from '../../geometry/section';
import { vEq } from '../../math/vec3';
import { immutable, planeId, stableKey } from '../claim/identity';
import { proofContext } from '../claim/policy';
import { resolvePoint } from '../claim/truth';
import type { LineRef, PlaneRecord, Triple } from '../claim/types';
import { checkedFigureSource, createFigureSnapshot, selectedDefinitionClosure } from '../rules/figureSources';
import type { SolveInput } from '../types';
import { planPerpendicular } from './strategies';
import type { PerpendicularKind, PerpendicularPreparation, PerpendicularQuestion } from './types';

/** Coordinates validate the authored scene; only native semantic roles select a recipe. */
export function preparePerpendicular(kind: PerpendicularKind, input: SolveInput): PerpendicularPreparation {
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
  if (source?.kind !== 'box' || source.mode !== 'edges') return { status: 'outside-framework', reason: 'source-mode' };
  const native = [...source.bottom, ...source.top];
  const selected = [...new Set(fields.flatMap((field) => input.slots[field].map((p) => p.id)))].sort();
  const closure = selectedDefinitionClosure(scene, selected);
  if (!closure) return { status: 'invalid-input', reason: 'definitions' };
  if ([...closure].some((id) => !native.includes(id))) return { status: 'outside-framework', reason: 'closure' };
  const base = createFigureSnapshot(scene, selected, planes, {});
  if (!base) return { status: 'invalid-input', reason: 'definitions' };
  for (const point of [...fields.flatMap((field) => input.slots[field]), ...(input.allPoints ?? []).filter((p) => native.includes(p.id))]) {
    const actual = resolvePoint(base, point.id);
    if (!actual || !vEq(actual, point.position) || base.points[point.id].name !== point.name)
      return { status: 'invalid-input', reason: 'point-mismatch' };
  }
  const context = proofContext({ chapter: input.chapter ?? 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false });
  const recipes = planPerpendicular({ base, context, question });
  if (!recipes.length) return { status: 'outside-framework', reason: 'configuration' };
  const plans = recipes.map((recipe) => {
    const snapshot = createFigureSnapshot(scene, selected, recipe.planes, {});
    if (!snapshot) throw new Error('Invalid native perpendicular recipe');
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
        fields.map((field) => input.slots[field].map((p) => native.indexOf(p.id))),
        [...closure].map((id) => native.indexOf(id)).sort((a, b) => a - b),
        sizes,
        recipes.map((r) => r.id),
      ]),
      recipeIds: recipes.map((r) => r.id),
      sourceKind: 'box',
    },
  });
}
