import { inspectSelectedMetricDefinitionClosure } from '../planning/structure/metricGoalCapabilities';
import { ordinaryConstructorFrame } from '../planning/ordinaryConstructorFrame';
import { observePhase } from '../observation';
import { retainedPointPlane, ordinaryPointPlaneInput } from '../planning/pointPlaneInput';
import { figureVertices } from '../claim/sectionTruth';
/** Original-source admission and structural capability selection precede bounded angle search. */
import { planeFromPoints } from '../../geometry/section';
import { vEq } from '../../math/vec3';
import { canonicalPlaneRecord, compare, immutable, planeId, stableKey } from '../claim/identity';
import { proofContext } from '../claim/policy';
import { resolvePoint } from '../claim/truth';
import type { FigureSource, PlaneRecord, ProofContext, ProofSnapshot, Triple } from '../claim/types';
import { checkedFigureSource, createFigureSnapshot as createSourceSnapshot, selectedDefinitionClosure } from '../rules/figureSources';
import type { Pt, SolveInput } from '../types';
import type { AngleKind, AnglePreparation, AngleQuestion } from './types';
import { declareMetricSourcePlanes } from '../planning/structure/metricSourceCapabilities';
import { authoredRelativeDefinition } from '../definitions/declarations';

function nativePoints(source: FigureSource): readonly string[] {
  return figureVertices(source);
}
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
  function line(field: string): readonly [string, string] | null {
    const [a, b] = input.slots[field];
    return a.id !== b.id && !vEq(a.position, b.position) ? [a.id, b.id] : null;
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
    question = { kind, target: { kind: 'lines', first, second } };
  } else if (kind === 'angle-line-plane') {
    const carrier = line('line'),
      face = retained ? retained.id : plane(input.slots.plane);
    if (retained) planes[retained.id] = retained.record;
    if (!carrier || !face) return { status: 'invalid-input', reason: 'geometry' };
    question = { kind, target: { kind: 'line-plane', line: carrier, plane: face } };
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
      readonly source: Exclude<FigureSource, { readonly kind: 'general-prism' | 'general-pyramid' }>;
      readonly native: readonly string[];
      readonly selected: readonly string[];
      readonly parsed: ParsedAngleQuestion;
      readonly base: ProofSnapshot;
      readonly context: ProofContext;
    }
  | Extract<AnglePreparation, { status: 'invalid-input' | 'outside-framework' }>;
export function prepareAngleSource(kind: AngleKind, input: SolveInput): AngleSourcePreparation {
  const ordinary = ordinaryPointPlaneInput(input, kind === 'angle-planes' ? ['plane1', 'plane2'] : []);
  if (typeof ordinary === 'string')
    return ordinary === 'plane-form' ? { status: 'outside-framework', reason: ordinary } : { status: 'invalid-input', reason: ordinary };
  input = ordinary;
  if (input.method && input.method !== 'synthetic' && !(kind === 'angle-line-plane' && input.method === 'volume'))
    return { status: 'outside-framework', reason: 'method' };
  const parsed = readQuestion(kind, input);
  if ('status' in parsed) return parsed;
  if (!input.scene) return { status: 'outside-framework', reason: 'source-mode' };
  const scene = structuredClone(input.scene);
  const source = checkedFigureSource(scene, parsed.planes);
  if (!source || source.kind === 'general-prism' || source.kind === 'general-pyramid')
    return { status: 'outside-framework', reason: 'source-mode' };
  const native = nativePoints(source),
    nativeSet = new Set(native);
  const selected = [...new Set(parsed.points.map((point) => point.id))].sort(compare);
  const closure = allowedAngleClosure(scene, nativeSet, selected);
  if (closure === 'invalid') return { status: 'invalid-input', reason: 'definitions' };
  if (closure === 'outside') return { status: 'outside-framework', reason: 'closure' };
  const base = createFigureSnapshot(scene, selected, parsed.planes, {}, 'definition-arena-v1');
  if (!base) {
    const domain = inspectSelectedMetricDefinitionClosure(scene, selected);
    if (domain?.generation.capHit) return { status: 'outside-framework', reason: 'generation-budget', generation: [domain.generation] };
    return { status: 'invalid-input', reason: 'definitions' };
  }
  for (const point of parsed.points) {
    const position = resolvePoint(base, point.id);
    if (!position || !vEq(position, point.position)) return { status: 'invalid-input', reason: 'point-mismatch' };
  }
  const context = proofContext({
    ...(input.curriculum ? { curriculum: input.curriculum } : {}),
    chapter: input.chapter ?? 'perpendicularity',
    method: input.method === 'volume' ? 'volume' : 'synthetic',
    allowBeyondSyllabus: false,
  });
  return { status: 'ready' as const, input, scene, source, native, selected, parsed, base, context };
}

function allowedAngleClosure(
  scene: NonNullable<SolveInput['scene']>,
  native: ReadonlySet<string>,
  ids: readonly string[],
): 'invalid' | 'outside' | 'allowed' {
  const closure = selectedDefinitionClosure(scene, ids);
  if (!closure) return 'invalid';
  for (const id of closure) {
    const point = scene.points.find((point) => point.id === id)!;
    if (!native.has(id) && !authoredRelativeDefinition(point.def)) return 'outside';
  }
  return 'allowed';
}

/** Source admission and the value-free goal are independent of theorem discovery and presentation. */
export function prepareAngle(kind: AngleKind, input: SolveInput): AnglePreparation {
  return observePhase('preparation', () => {
    const admitted = prepareAngleSource(kind, input);
    if (admitted.status !== 'ready') return admitted;
    if (admitted.input.route) return { status: 'outside-framework', reason: 'route' };
    const { scene, source, selected, parsed, base, context } = admitted;
    const closure = selectedDefinitionClosure(scene, selected)!;
    const closureKinds = [...new Set([...closure].map((id) => base.points[id].definition.kind))].sort(compare);
    return immutable({
      status: 'ready',
      question: parsed.question,
      context,
      incremental: { source: ordinaryConstructorFrame(declareMetricSourcePlanes(base))! },
      capability: {
        partition: stableKey([kind, source.kind, source.mode, parsed.question, closureKinds]),
        sourceKind: source.kind,
        sourceMode: source.mode,
        closureKinds,
      },
    });
  });
}

/** Source admission owns one constructor inventory context before any world is compiled. */
function createFigureSnapshot(...args: Parameters<typeof createSourceSnapshot>) {
  const snapshot = createSourceSnapshot(...args);
  return snapshot ? ordinaryConstructorFrame(snapshot) : null;
}
