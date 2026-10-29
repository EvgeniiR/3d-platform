/** Source-only qualitative admission. Discovery owns theorem and construction choices. */
import { figureVertices } from '../claim/sectionTruth';
import { planeFromPoints } from '../../geometry/section';
import { vEq } from '../../math/vec3';
import { auxiliaryId, canonicalLine, compare, immutable, planeId, stableKey } from '../claim/identity';
import { proofContext } from '../claim/policy';
import { holds, resolvePoint } from '../claim/truth';
import type { ClaimPattern, PlaneRecord, PointDefinition, ProofSnapshot, Triple } from '../claim/types';
import { checkedFigureSource, createFigureSnapshot, selectedDefinitionClosure } from '../rules/figureSources';
import { relativeDefinitionEligible } from '../definitions/declarations';
import { ordinaryConstructorFrame } from '../planning/ordinaryConstructorFrame';
import { declareMetricSourcePlanes } from '../planning/structure/metricSourceCapabilities';
import type { Pt, SolveInput } from '../types';
import type { PositionKind, PositionPreparation, PositionQuestion } from './types';

export function preparePositionSource(kind: PositionKind, input: SolveInput): PositionPreparation {
  if (input.method && input.method !== 'synthetic') return { status: 'outside-framework', reason: 'method' };
  if (input.route) return { status: 'outside-framework', reason: 'route' };
  const fields =
    kind === 'prove-segments-concurrent'
      ? ['s1', 's2', 's3']
      : kind === 'prove-line-plane-parallel'
        ? ['line', 'plane']
        : kind === 'prove-planes-parallel'
          ? ['plane1', 'plane2']
          : ['l1', 'l2'];
  const sizes =
    kind === 'prove-segments-concurrent'
      ? [2, 2, 2]
      : kind === 'prove-line-plane-parallel'
        ? [2, 3]
        : kind === 'prove-planes-parallel'
          ? [3, 3]
          : [2, 2];
  if (fields.some((field) => input.planes?.[field])) return { status: 'outside-framework', reason: 'plane-form' };
  if (Object.keys(input.unresolved ?? {}).length || fields.some((field, i) => input.slots[field]?.length !== sizes[i]))
    return { status: 'invalid-input', reason: 'fields' };
  if (input.surfaceError) return { status: 'invalid-input', reason: 'geometry' };
  const records: Record<string, PlaneRecord> = {};
  for (let i = 0; i < fields.length; i++) {
    const points = input.slots[fields[i]];
    if (
      new Set(points.map((point) => point.id)).size !== sizes[i] ||
      (sizes[i] === 2
        ? vEq(points[0].position, points[1].position)
        : !planeFromPoints(points[0].position, points[1].position, points[2].position))
    )
      return { status: 'invalid-input', reason: 'geometry' };
  }
  const line = (field: string) => input.slots[field].map((p) => p.id) as unknown as readonly [string, string];
  if (kind === 'prove-segments-concurrent' && new Set(fields.map((field) => stableKey(canonicalLine(line(field))))).size !== 3)
    return { status: 'invalid-input', reason: 'geometry' };
  const plane = (field: string) => {
    const points = input.slots[field],
      triple = points.map((p) => p.id) as unknown as Triple,
      id = planeId(triple);
    const written = input.planeNames?.find(
      (named) => named.length === 3 && new Set(named.map((p) => p.id)).size === 3 && named.every((p) => triple.includes(p.id)),
    );
    records[id] ??= { triple, displayOrder: (written ?? points).map((p) => p.id) as unknown as Triple };
    return id;
  };
  const question: PositionQuestion =
    kind === 'prove-segments-concurrent'
      ? { kind, segments: [line('s1'), line('s2'), line('s3')] }
      : kind === 'prove-line-plane-parallel'
        ? { kind, line: line('line'), plane: plane('plane') }
        : kind === 'prove-planes-parallel'
          ? { kind, first: plane('plane1'), second: plane('plane2') }
          : { kind, first: line('l1'), second: line('l2') };
  if (!input.scene) return { status: 'outside-framework', reason: 'source-mode' };
  const scene = structuredClone(input.scene),
    source = checkedFigureSource(scene, records);
  if (
    !source ||
    ![
      'box',
      'regular-prism',
      'regular-pyramid',
      'regular-tetrahedron',
      'six-edge-tetrahedron',
      'general-prism',
      'general-pyramid',
    ].includes(source.kind)
  )
    return { status: 'outside-framework', reason: 'source-mode' };
  const native = figureVertices(source),
    points: Pt[] = fields.flatMap((field) => input.slots[field]);
  const selected = [...new Set(points.map((p) => p.id))].sort(compare),
    closure = selectedDefinitionClosure(scene, selected);
  if (!closure) return { status: 'invalid-input', reason: 'definitions' };
  for (let a = 0; a < points.length; a++)
    for (let b = a + 1; b < points.length; b++)
      for (let c = b + 1; c < points.length; c++) {
        const triple: Triple = [points[a].id, points[b].id, points[c].id];
        if (new Set(triple).size === 3 && planeFromPoints(points[a].position, points[b].position, points[c].position))
          records[planeId(triple)] ??= { triple };
      }
  const admitted = createFigureSnapshot(scene, selected, records, {}, 'definition-arena-v1');
  if (!admitted) return { status: 'invalid-input', reason: 'definitions' };
  if ([...closure].some((id) => !native.includes(id) && !relativeDefinitionEligible(admitted.points[id].definition)))
    return { status: 'outside-framework', reason: 'closure' };
  const base = ordinaryConstructorFrame(declareMetricSourcePlanes(admitted));
  if (!base) return { status: 'outside-framework', reason: 'configuration' };
  for (const point of points) {
    const actual = resolvePoint(base, point.id);
    if (!actual || !vEq(actual, point.position)) return { status: 'invalid-input', reason: 'point-mismatch' };
  }
  const context = proofContext({
    ...(input.curriculum ? { curriculum: input.curriculum } : {}),
    chapter: input.chapter ?? 'parallelism',
    method: 'synthetic',
    allowBeyondSyllabus: false,
  });
  const goals = positionGoals(base, question);
  if (
    question.kind !== 'prove-segments-concurrent' &&
    question.kind !== 'lines-position' &&
    !holds(base, goals[0] as import('../claim/types').Claim)
  )
    return { status: 'outside-framework', reason: 'configuration' };
  if (
    question.kind === 'lines-position' &&
    goals.some((goal) => goal.kind === 'line-position' && goal.value === 'coincident' && holds(base, goal))
  )
    return { status: 'outside-framework', reason: 'configuration' };
  return immutable({
    status: 'ready',
    question,
    context,
    source: base,
    goal: goals[0],
    goals,
    plans: [],
    capability: { partition: stableKey([kind, source.kind, question]), recipeIds: [], sourceKind: source.kind },
  });
}

/** Kept as the public entry; optional historical planner arguments never grant discovery or source authority. */
export function preparePosition(
  kind: PositionKind,
  input: SolveInput,
  _options: {
    planners?: readonly ((input: import('./types').PositionPlannerInput) => readonly import('./types').PositionRecipe[])[];
    concurrencyPlanners?: readonly (typeof import('./concurrencyRecipes').planPositionConcurrency)[];
  } = {},
): PositionPreparation {
  return preparePositionSource(kind, input);
}

function positionGoals(snapshot: ProofSnapshot, question: PositionQuestion): ClaimPattern[] {
  if (question.kind === 'prove-segments-concurrent') {
    const [a, b] = question.segments[0];
    return [{ kind: 'segments-concurrent', segments: question.segments, point: auxiliaryId({ kind: 'midpoint', a, b }) }];
  }
  if (question.kind === 'prove-line-plane-parallel') return [{ kind: 'line-plane-parallel', line: question.line, plane: question.plane }];
  if (question.kind === 'prove-planes-parallel') return [{ kind: 'planes-parallel', first: question.first, second: question.second }];
  const { first, second } = question;
  if (question.kind === 'prove-lines-parallel') return [{ kind: 'line-position', first, second, value: 'parallel' }];
  if (question.kind === 'prove-lines-skew') return [{ kind: 'line-position', first, second, value: 'skew' }];
  // A virtual role may screen a requested classification, but supplies neither an admitted object nor evidence.
  const virtual: readonly PointDefinition[] = [
    { kind: 'midpoint', a: first[0], b: first[1] },
    { kind: 'line-intersection', first, second },
  ];
  const candidates: ClaimPattern[] = [
    { kind: 'line-position', first, second, value: 'parallel' },
    { kind: 'line-position', first, second, value: 'skew' },
    { kind: 'line-position', first, second, value: 'coincident' },
    ...[...Object.keys(snapshot.points), ...virtual.map(auxiliaryId)].map((point): ClaimPattern => ({
      kind: 'line-position',
      first,
      second,
      value: 'intersecting',
      point,
    })),
  ];
  const possible = candidates.filter((claim) => {
    if (holds(snapshot, claim as import('../claim/types').Claim)) return true;
    if (claim.kind !== 'line-position' || claim.value !== 'intersecting') return false;
    const definition = virtual.find((definition) => auxiliaryId(definition) === claim.point);
    return (
      !!definition && holds({ ...snapshot, points: { ...snapshot.points, [claim.point]: { origin: 'auxiliary', definition } } }, claim)
    );
  });
  return possible.length ? possible : candidates;
}
