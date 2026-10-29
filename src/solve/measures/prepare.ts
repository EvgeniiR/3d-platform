/** Source admission is independent of theorem discovery, technique proposals and selected proofs. */
import { vCross, vDot, vEq, vIsZero, vSub } from '../../math/vec3';
import { radIsZero } from '../../math/rad';
import { immutable, planeId, stableKey } from '../claim/identity';
import { proofContext } from '../claim/policy';
import { figureVertices } from '../claim/sectionTruth';
import { resolvePoint } from '../claim/truth';
import type { LineRef, PlaneRecord, ProofContext, ProofSnapshot, Tetra, Triple } from '../claim/types';
import { checkedFigureSource, createFigureSnapshot, selectedDefinitionClosure } from '../rules/figureSources';
import { inspectSelectedMetricDefinitionClosure } from '../planning/structure/metricGoalCapabilities';
import { ordinaryConstructorFrame } from '../planning/ordinaryConstructorFrame';
import { declareMetricSourcePlanes, metricSourceCapabilities } from '../planning/structure/metricSourceCapabilities';
import type { SolveInput } from '../types';
import type { MeasureKind, MeasurePreparation, MeasureQuestion } from './types';

export type MeasureSourcePreparation =
  | Exclude<MeasurePreparation, { readonly status: 'ready' }>
  | {
      readonly status: 'ready';
      readonly base: ProofSnapshot;
      readonly context: ProofContext;
      readonly question: MeasureQuestion;
      readonly scene: NonNullable<SolveInput['scene']>;
      readonly selected: readonly string[];
      readonly native: readonly string[];
    };
export function prepareMeasureSource(kind: MeasureKind, input: SolveInput): MeasureSourcePreparation {
  if (input.method && input.method !== 'synthetic') return { status: 'outside-framework', reason: 'method' };
  if (input.route) return { status: 'outside-framework', reason: 'route' };
  const fields =
    kind === 'segment-ratio' ? ['s1', 's2'] : [kind === 'segment-length' ? 'segment' : kind === 'triangle-area' ? 'tri' : 'tetra'];
  const arity = kind === 'segment-ratio' || kind === 'segment-length' ? 2 : kind === 'triangle-area' ? 3 : 4;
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
  const selected = points.map((point) => point.id),
    native = figureVertices(source);
  const question: MeasureQuestion =
    kind === 'segment-ratio'
      ? { kind, numerator: selected.slice(0, 2) as unknown as LineRef, denominator: selected.slice(2) as unknown as LineRef }
      : kind === 'segment-length'
        ? { kind, segment: selected as unknown as LineRef }
        : kind === 'triangle-area'
          ? { kind, triangle: selected as unknown as Triple }
          : { kind, tetra: selected as unknown as Tetra };
  const planes: Record<string, PlaneRecord> =
    question.kind === 'triangle-area' ? { [planeId(question.triangle)]: { triple: question.triangle } } : {};
  const admitted = createFigureSnapshot(scene, selected, planes, {}, 'definition-arena-v1');
  if (!admitted) {
    const stopped = inspectSelectedMetricDefinitionClosure(scene, selected);
    if (stopped?.generation.capHit) return { status: 'outside-framework', reason: 'generation-budget', generation: [stopped.generation] };
    const closure = selectedDefinitionClosure(scene, selected);
    const intersections =
      closure && scene.points.some((point) => closure.has(point.id) && ['cross-lines', 'cross-plane'].includes(point.def.kind));
    return { status: 'outside-framework', reason: intersections ? 'intersection-source' : 'closure' };
  }
  const base = ordinaryConstructorFrame(declareMetricSourcePlanes(admitted));
  if (!base) return { status: 'invalid-input', reason: 'definitions' };
  if (
    points.some((point) => {
      const exact = resolvePoint(base, point.id);
      return !exact || !vEq(exact, point.position);
    })
  )
    return { status: 'invalid-input', reason: 'point-mismatch' };
  const domain = metricSourceCapabilities(base);
  if (!domain.capability)
    return {
      status: 'outside-framework',
      reason: domain.generation.capHit ? 'generation-budget' : 'closure',
      generation: [domain.generation],
    };
  const context = proofContext({
    ...(input.curriculum ? { curriculum: input.curriculum } : {}),
    chapter: input.chapter ?? 'perpendicularity',
    method: 'synthetic',
    allowBeyondSyllabus: false,
  });
  return immutable({ status: 'ready', base, context, question, scene, selected, native });
}

/** Preparation describes the mathematical task; it neither enumerates worlds nor supplies proof chains. */
export function prepareMeasure(kind: MeasureKind, input: SolveInput): MeasurePreparation {
  const source = prepareMeasureSource(kind, input);
  if (source.status !== 'ready') return source;
  return immutable({
    status: 'ready',
    source: source.base,
    question: source.question,
    context: source.context,
    plans: [],
    capability: { partition: stableKey([kind, source.base.figure, source.question]), recipeIds: [] },
  });
}
