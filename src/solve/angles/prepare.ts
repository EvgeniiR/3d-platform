import { observePhase } from '../observation';
import { admitOrdinaryDistanceSource } from '../planning/ordinaryDistanceSource';
import { ordinaryPointPlaneInput, retainedPointPlane } from '../planning/pointPlaneInput';
/** Original-source admission and structural capability selection precede bounded angle search. */
import { planeFromPoints } from '../../geometry/section';
import { vEq } from '../../math/vec3';
import { canonicalLine, canonicalPlaneRecord, immutable, planeId } from '../claim/identity';
import type { FigureSource, PlaneRecord, ProofContext, ProofSnapshot, Triple } from '../claim/types';
import type { Pt, SolveInput } from '../types';
import type { AngleKind, AnglePreparation, AngleQuestion, WrittenLines } from './types';

export interface ParsedAngleQuestion {
  readonly question: AngleQuestion;
  readonly points: readonly Pt[];
  readonly planes: Readonly<Record<string, PlaneRecord>>;
}
type ParseResult = ParsedAngleQuestion | Extract<AnglePreparation, { status: 'invalid-input' | 'outside-framework' }>;
function readQuestion(kind: AngleKind, input: SolveInput): ParseResult {
  const fields =
    kind === 'angle-lines'
      ? ['l1', 'l2']
      : kind === 'angle-line-plane'
        ? ['line', 'plane']
        : kind === 'angle-planes'
          ? ['plane1', 'plane2']
          : ['edge', 'p1', 'p2'];
  const sizes = kind === 'angle-lines' ? [2, 2] : kind === 'angle-line-plane' ? [2, 3] : kind === 'angle-planes' ? [3, 3] : [2, 1, 1];
  const retained = kind === 'angle-line-plane' && input.planes?.plane ? retainedPointPlane(input, 'plane') : null;
  if (fields.some((field) => input.planes?.[field]) && !retained) return { status: 'outside-framework', reason: 'plane-form' };
  if (
    Object.keys(input.unresolved ?? {}).length ||
    fields.some((field, at) => !(retained && field === 'plane') && input.slots[field]?.length !== sizes[at])
  )
    return { status: 'invalid-input', reason: 'fields' };
  if (input.surfaceError) return { status: 'invalid-input', reason: 'geometry' };
  const points = fields.flatMap((field) => (retained && field === 'plane' ? retained.points : input.slots[field]));
  const planes: Record<string, PlaneRecord> = {};
  const written: { -readonly [field in keyof WrittenLines]: WrittenLines[field] } = {};
  /**
   * The endpoints of a line in one order: the line AB is the line BA. The written order is kept for the statement. The edge of a
   * dihedral angle keeps its written direction, which orients the angle.
   */
  function line(field: 'l1' | 'l2' | 'line' | 'edge'): readonly [string, string] | null {
    const [a, b] = input.slots[field];
    if (a.id === b.id || vEq(a.position, b.position)) return null;
    if (field === 'edge') return [a.id, b.id];
    written[field] = [a.id, b.id];
    return canonicalLine([a.id, b.id]);
  }
  function plane(points: readonly Pt[]): string | null {
    if (new Set(points.map((point) => point.id)).size !== 3 || !planeFromPoints(points[0].position, points[1].position, points[2].position))
      return null;
    const triple = points.map((point) => point.id) as unknown as Triple;
    const id = planeId(triple);
    const written = input.planeNames?.find(
      (named) =>
        named.length === 3 && new Set(named.map((point) => point.id)).size === 3 && named.every((point) => triple.includes(point.id)),
    );
    planes[id] ??= canonicalPlaneRecord({ triple, displayOrder: (written ?? points).map((point) => point.id) as unknown as Triple });
    return id;
  }
  let question: AngleQuestion;
  if (kind === 'angle-lines') {
    const first = line('l1'),
      second = line('l2');
    if (!first || !second) return { status: 'invalid-input', reason: 'geometry' };
    question = { kind, target: { kind: 'lines', first, second }, written };
  } else if (kind === 'angle-line-plane') {
    const carrier = line('line'),
      face = retained ? retained.id : plane(input.slots.plane);
    if (retained) planes[retained.id] = retained.record;
    if (!carrier || !face) return { status: 'invalid-input', reason: 'geometry' };
    question = { kind, target: { kind: 'line-plane', line: carrier, plane: face }, written };
  } else if (kind === 'angle-planes') {
    const first = plane(input.slots.plane1),
      second = plane(input.slots.plane2);
    if (!first || !second) return { status: 'invalid-input', reason: 'geometry' };
    question = { kind, target: { kind: 'planes', first, second } };
  } else {
    const edge = line('edge');
    if (!edge || !plane([...input.slots.edge, ...input.slots.p1]) || !plane([...input.slots.edge, ...input.slots.p2]))
      return { status: 'invalid-input', reason: 'geometry' };
    question = { kind, target: { kind: 'dihedral', edge, first: input.slots.p1[0].id, second: input.slots.p2[0].id } };
  }
  return { question, points, planes };
}

/** Parse and authenticate the mathematical family source without enrolling any search backend. */
export type AngleSourcePreparation =
  | {
      readonly status: 'ready';
      readonly input: SolveInput;
      readonly scene: NonNullable<SolveInput['scene']>;
      readonly source: FigureSource;
      readonly native: readonly string[];
      readonly selected: readonly string[];
      readonly parsed: ParsedAngleQuestion;
      readonly base: ProofSnapshot;
      readonly context: ProofContext;
    }
  | Extract<AnglePreparation, { status: 'invalid-input' | 'outside-framework' }>;
export function prepareAngleSource(kind: AngleKind, input: SolveInput, retainedPoints?: readonly string[]): AngleSourcePreparation {
  const ordinary = ordinaryPointPlaneInput(input, kind === 'angle-planes' ? ['plane1', 'plane2'] : []);
  if (typeof ordinary === 'string')
    return ordinary === 'plane-form' ? { status: 'outside-framework', reason: ordinary } : { status: 'invalid-input', reason: ordinary };
  input = ordinary;
  if (input.method && input.method !== 'synthetic' && !(kind === 'angle-line-plane' && input.method === 'volume'))
    return { status: 'outside-framework', reason: 'method' };
  const parsed = readQuestion(kind, input);
  if ('status' in parsed) return parsed;
  const admitted = admitOrdinaryDistanceSource(
    input,
    parsed.points,
    parsed.planes,
    true,
    kind === 'angle-lines' ? { retainedPoints } : undefined,
  );
  if (admitted.status !== 'ready') return admitted;
  const { scene, figure: source, native, selected, base, context } = admitted;

  return { status: 'ready' as const, input, scene, source, native, selected, parsed, base, context };
}

/** Source admission and the value-free goal are independent of theorem discovery and presentation. */
export function prepareAngle(kind: AngleKind, input: SolveInput): AnglePreparation {
  return observePhase('preparation', () => {
    const admitted = prepareAngleSource(kind, input);
    if (admitted.status !== 'ready') return admitted;
    if (admitted.input.route) return { status: 'outside-framework', reason: 'route' };
    const { parsed, base, context } = admitted;
    return immutable({
      status: 'ready',
      question: parsed.question,
      context,
      incremental: { source: base },
    });
  });
}
