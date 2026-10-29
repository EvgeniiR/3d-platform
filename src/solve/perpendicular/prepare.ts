/** Source-only perpendicular admission; theorem roles remain open until checked discovery. */
import { ordinaryConstructorFrame } from '../planning/ordinaryConstructorFrame';
import { ordinaryPointPlaneInput } from '../planning/pointPlaneInput';
import { declareMetricSourcePlanes } from '../planning/structure/metricSourceCapabilities';
import { relativeDefinitionEligible } from '../definitions/declarations';
import { planeFromPoints } from '../../geometry/section';
import { vEq } from '../../math/vec3';
import { immutable, planeId, stableKey } from '../claim/identity';
import { proofContext } from '../claim/policy';
import { holds, resolvePoint } from '../claim/truth';
import type { LineRef, PlaneRecord, Triple } from '../claim/types';
import { figureCapabilities } from '../rules/figureCapabilities';
import { checkedFigureSource, createFigureSnapshot, selectedDefinitionClosure } from '../rules/figureSources';
import type { SolveInput } from '../types';
import type { PerpendicularKind, PerpendicularPreparation, PerpendicularQuestion } from './types';

/** Coordinates validate the scene; native roles and authored point definitions select school criteria. */
export function preparePerpendicularSource(kind: PerpendicularKind, input: SolveInput): PerpendicularPreparation {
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
  const selectedPoints = fields.flatMap((field) => input.slots[field]);
  for (let a = 0; a < selectedPoints.length; a++)
    for (let b = a + 1; b < selectedPoints.length; b++)
      for (let c = b + 1; c < selectedPoints.length; c++) {
        const triple: Triple = [selectedPoints[a].id, selectedPoints[b].id, selectedPoints[c].id];
        if (
          new Set(triple).size === 3 &&
          planeFromPoints(selectedPoints[a].position, selectedPoints[b].position, selectedPoints[c].position)
        )
          planes[planeId(triple)] ??= { triple };
      }
  const admitted = createFigureSnapshot(scene, selected, planes, {}, 'definition-arena-v1');
  if (!admitted) return { status: 'invalid-input', reason: 'definitions' };
  if ([...closure].some((id) => !native.includes(id) && !relativeDefinitionEligible(admitted.points[id].definition)))
    return { status: 'outside-framework', reason: 'closure' };
  const base = ordinaryConstructorFrame(declareMetricSourcePlanes(admitted));
  if (!base) return { status: 'outside-framework', reason: 'configuration' };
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
  if (!holds(base, goal)) return { status: 'outside-framework', reason: 'configuration' };
  return immutable({
    status: 'ready',
    question,
    context,
    source: base,
    goal,
    plans: [],
    capability: { partition: stableKey([kind, source.kind, question]), recipeIds: [], sourceKind: source.kind },
  });
}

export function preparePerpendicular(kind: PerpendicularKind, input: SolveInput): PerpendicularPreparation {
  return preparePerpendicularSource(kind, input);
}
