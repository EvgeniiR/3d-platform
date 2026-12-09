/** Source-only point-line admission; theorem and construction acquisition belong to the common runtime. */
import { vEq } from '../../math/vec3';
import { canonicalLine, immutable } from '../claim/identity';
import type { OrdinaryFamilyTask } from '../claim/ordinaryFamily';
import type { SolveInput } from '../types';
import { admitOrdinaryDistanceSource, type OrdinaryDistanceSource } from '../planning/ordinaryDistanceSource';
import type { DistanceQuestion } from '../planning/distanceTypes';

export type PointLineQuestion = Extract<DistanceQuestion, { kind: 'distance-point-line' }>;
export function pointLineGoal({ point, line }: PointLineQuestion) {
  return { kind: 'distance-to-line-sq' as const, point, line };
}
export type PointLineSource = OrdinaryDistanceSource & { readonly question: PointLineQuestion };
export interface PreparedPointLineTask extends PointLineSource {
  readonly ordinary: OrdinaryFamilyTask;
  readonly generation?: readonly import('../planning/generationAccounting').GenerationStage[];
}
export type PointLinePreparation =
  | PreparedPointLineTask
  | {
      readonly status: 'outside-framework';
      readonly reason: 'method' | 'route' | 'source-mode' | 'closure' | 'configuration' | 'generation-budget';
      readonly generation?: readonly import('../planning/generationAccounting').GenerationStage[];
    }
  | { readonly status: 'invalid-input'; readonly reason: 'fields' | 'geometry' | 'point-mismatch' | 'definitions' };

export function preparePointLineSource(input: SolveInput): PointLineSource | Exclude<PointLinePreparation, PreparedPointLineTask> {
  if (input.method && input.method !== 'synthetic') return { status: 'outside-framework', reason: 'method' };
  if (input.route) return { status: 'outside-framework', reason: 'route' };
  const point = input.slots.point,
    line = input.slots.line;
  if (point?.length !== 1 || line?.length !== 2 || Object.keys(input.unresolved ?? {}).length)
    return { status: 'invalid-input', reason: 'fields' };
  if (input.surfaceError || line[0].id === line[1].id || vEq(line[0].position, line[1].position))
    return { status: 'invalid-input', reason: 'geometry' };
  const source = admitOrdinaryDistanceSource(input, [...point, ...line], {}, false);
  if (source.status !== 'ready') return source;
  return immutable({
    ...source,
    question: { kind: 'distance-point-line', point: point[0].id, line: canonicalLine([line[0].id, line[1].id]) },
  });
}
export function preparePointLine(input: SolveInput): PointLinePreparation {
  const prepared = preparePointLineSource(input);
  if (prepared.status !== 'ready') return prepared;
  const { source, question, context } = prepared;
  return immutable({
    ...prepared,
    ordinary: {
      source,
      context,
      owner: 'ordinary.point-line.v1',
      goal: pointLineGoal(question),
    },
  });
}
export function supportsPointLine(input: SolveInput): boolean {
  return preparePointLineSource(input).status === 'ready';
}
