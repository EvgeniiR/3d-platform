/** Source-only point-plane admission, independent of native strategies and theorem enumeration. */
import { planeFromPoints } from '../../geometry/section';
import { immutable, planeId } from '../claim/identity';
import type { OrdinaryFamilyTask } from '../claim/ordinaryFamily';
import type { Triple } from '../claim/types';
import { ordinaryPointPlaneInput } from '../planning/pointPlaneInput';
import { admitOrdinaryDistanceSource, type OrdinaryDistanceSource } from '../planning/ordinaryDistanceSource';
import type { SolveInput } from '../types';

export type PointPlaneArgumentPlan = 'geometry' | 'volume';
export interface PointPlaneRoles {
  readonly target: string;
  readonly targetPlane: string;
}

type PointPlaneScopeReason = 'method' | 'route' | 'template' | 'configuration' | 'plane-form' | 'generation-budget';
type PointPlaneInputReason = 'fields' | 'geometry' | 'point-mismatch' | 'definitions' | 'replay';
export type PointPlaneSource = OrdinaryDistanceSource & {
  readonly question: { readonly kind: 'distance-point-plane'; readonly point: string; readonly plane: string };
};
export function pointPlaneGoal({ point, plane }: PointPlaneSource['question']) {
  return { kind: 'distance-sq' as const, point, plane };
}
export interface PreparedPointPlaneTask extends PointPlaneSource {
  readonly ordinary: OrdinaryFamilyTask;
  readonly generation?: readonly import('../planning/generationAccounting').GenerationStage[];
}
export type PointPlanePreparation =
  | PreparedPointPlaneTask
  | {
      readonly status: 'outside-framework';
      readonly reason: PointPlaneScopeReason;
      readonly generation?: readonly import('../planning/generationAccounting').GenerationStage[];
    }
  | { readonly status: 'invalid-input'; readonly reason: PointPlaneInputReason }
  | { readonly status: 'unsupported-method'; readonly reason: 'pyramid-height-volume' };

export function preparePointPlaneSource(input: SolveInput): PointPlaneSource | Exclude<PointPlanePreparation, PreparedPointPlaneTask> {
  const ordinary = ordinaryPointPlaneInput(input, ['plane']);
  if (typeof ordinary === 'string')
    return ordinary === 'plane-form' ? { status: 'outside-framework', reason: ordinary } : { status: 'invalid-input', reason: ordinary };
  input = ordinary;
  if (input.method && input.method !== 'synthetic' && input.method !== 'volume') return { status: 'outside-framework', reason: 'method' };
  if (input.route) return { status: 'outside-framework', reason: 'route' };
  if (input.planes?.plane) return { status: 'outside-framework', reason: 'plane-form' };
  const point = input.slots.point,
    face = input.slots.plane;
  if (point?.length !== 1 || face?.length !== 3 || Object.keys(input.unresolved ?? {}).length)
    return { status: 'invalid-input', reason: 'fields' };
  if (
    input.surfaceError ||
    new Set(face.map((p) => p.id)).size !== 3 ||
    !planeFromPoints(face[0].position, face[1].position, face[2].position)
  )
    return { status: 'invalid-input', reason: 'geometry' };
  const triple = face.map((p) => p.id) as unknown as Triple,
    plane = planeId(triple);
  const named = input.planeNames?.find(
    (points) => points.length === 3 && new Set(points.map((p) => p.id)).size === 3 && points.every((p) => triple.includes(p.id)),
  );
  const admitted = admitOrdinaryDistanceSource(
    input,
    [...point, ...face],
    { [plane]: { triple, displayOrder: (named ?? face).map((p) => p.id) as unknown as Triple } },
    true,
  );
  if (admitted.status !== 'ready')
    return admitted.status === 'outside-framework'
      ? { status: 'outside-framework', reason: admitted.reason === 'source-mode' ? 'template' : 'configuration' }
      : admitted;
  if (
    input.method === 'volume' &&
    admitted.figure.kind === 'regular-pyramid' &&
    point[0].id === admitted.figure.apex &&
    triple.every((id) => admitted.figure.kind === 'regular-pyramid' && admitted.figure.base.includes(id))
  )
    return { status: 'unsupported-method', reason: 'pyramid-height-volume' };
  return immutable({ ...admitted, question: { kind: 'distance-point-plane', point: point[0].id, plane } });
}
export function preparePointPlane(input: SolveInput): PointPlanePreparation {
  const prepared = preparePointPlaneSource(input);
  if (prepared.status !== 'ready') return prepared;
  const { source, context, question } = prepared,
    carrier = source.planes[question.plane];
  if (!('triple' in carrier)) return { status: 'outside-framework', reason: 'plane-form' };
  return immutable({
    ...prepared,
    ordinary: {
      source,
      context,
      owner: 'ordinary.point-plane.v1',
      goal: pointPlaneGoal(question),
    },
  });
}
export function supportsPointPlane(input: SolveInput): boolean {
  const status = preparePointPlaneSource(input).status;
  return status === 'ready' || status === 'unsupported-method';
}
