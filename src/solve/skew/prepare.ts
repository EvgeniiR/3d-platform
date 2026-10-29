/** Source-only skew-distance admission; the general theorem language owns every continuation. */
import { radIsZero } from '../../math/rad';
import { vCross, vDot, vEq, vIsZero, vSub } from '../../math/vec3';
import { canonicalLine, compare, immutable, stableKey } from '../claim/identity';
import type { OrdinaryFamilyTask } from '../claim/ordinaryFamily';
import type { FigureSource, PointDefinition } from '../claim/types';
import type { SolveInput } from '../types';
import { admitOrdinaryDistanceSource, type OrdinaryDistanceSource } from '../planning/ordinaryDistanceSource';
import type { SkewQuestion } from './types';

export type SkewSource = OrdinaryDistanceSource & { readonly question: SkewQuestion };
export interface PreparedSkewTask extends SkewSource {
  readonly ordinary: OrdinaryFamilyTask;
  readonly generation?: readonly import('../planning/generationAccounting').GenerationStage[];
  readonly originalSkewQuestion: SkewQuestion;
  readonly capability: {
    readonly partition: string;
    readonly sourceKind: FigureSource['kind'];
    readonly sourceMode: Extract<FigureSource, { readonly mode: string }>['mode'];
    readonly closureKinds: readonly PointDefinition['kind'][];
    readonly route?: SolveInput['route'];
  };
}
export type SkewPreparation =
  | PreparedSkewTask
  | {
      readonly status: 'outside-framework';
      readonly reason: 'method' | 'route' | 'source-mode' | 'closure' | 'configuration' | 'generation-budget';
      readonly generation?: readonly import('../planning/generationAccounting').GenerationStage[];
      readonly pending?: {
        readonly question: SkewQuestion;
        readonly snapshot: import('../claim/types').ProofSnapshot;
        readonly context: import('../claim/types').ProofContext;
      };
    }
  | { readonly status: 'invalid-input'; readonly reason: 'fields' | 'geometry' | 'point-mismatch' | 'definitions' };

export function prepareSkewSource(input: SolveInput): SkewSource | Exclude<SkewPreparation, PreparedSkewTask> {
  if (input.method && input.method !== 'synthetic' && input.method !== 'volume') return { status: 'outside-framework', reason: 'method' };
  if (input.route) return { status: 'outside-framework', reason: 'route' };
  const first = input.slots.l1,
    second = input.slots.l2;
  if (first?.length !== 2 || second?.length !== 2 || Object.keys(input.unresolved ?? {}).length)
    return { status: 'invalid-input', reason: 'fields' };
  if (input.surfaceError || [first, second].some((line) => line[0].id === line[1].id || vEq(line[0].position, line[1].position)))
    return { status: 'invalid-input', reason: 'geometry' };
  const source = admitOrdinaryDistanceSource(input, [...first, ...second], {}, false);
  if (source.status !== 'ready') return source;
  const normal = vCross(vSub(first[1].position, first[0].position), vSub(second[1].position, second[0].position));
  if (vIsZero(normal) || radIsZero(vDot(normal, vSub(second[0].position, first[0].position))))
    return { status: 'outside-framework', reason: 'configuration' };
  return immutable({
    ...source,
    question: { kind: 'distance-skew-lines', first: [first[0].id, first[1].id], second: [second[0].id, second[1].id] },
  });
}
export function prepareSkew(input: SolveInput): SkewPreparation {
  const prepared = prepareSkewSource(input);
  if (prepared.status !== 'ready') return prepared;
  const { source, question, context, figure } = prepared;
  const [first, second] = [canonicalLine(question.first), canonicalLine(question.second)].sort((a, b) =>
    compare(stableKey(a), stableKey(b)),
  );
  return immutable({
    ...prepared,
    originalSkewQuestion: question,
    ordinary: { source, context, owner: 'ordinary.skew.v1', goal: { kind: 'distance-between-lines-sq', first, second } },
    capability: {
      partition: stableKey([{ kind: question.kind, first, second }, figure]),
      sourceKind: figure.kind,
      sourceMode: ('mode' in figure ? figure.mode : figure.base.given.mode) as PreparedSkewTask['capability']['sourceMode'],
      closureKinds: [...new Set(Object.values(source.points).map((point) => point.definition.kind))].sort(),
    },
  });
}
export function supportsSkew(input: SolveInput): boolean {
  return prepareSkewSource(input).status === 'ready';
}
