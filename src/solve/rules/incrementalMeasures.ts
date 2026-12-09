/** General inverse measure roles propose one original theorem at a time; the shared agenda owns all evidence. */
import { projectedDivisionLengthRoles } from './projectionDivisionInverse';
import { parseExact } from '../../math/parse';
import { radEq } from '../../math/rad';
import { vLenSq, vSub } from '../../math/vec3';
import { canonicalLine, stableKey } from '../claim/identity';
import { factShape } from '../claim/factShape';
import { holds } from '../claim/truth';
import { definitionParents, definitionWitnesses } from '../definitions/declarations';
import { affineScaleRoles, baseHeightRoles } from './tetraVolumeRoles';
import { structuralIndex } from '../planning/structure';
import { equilateralTriangle } from '../planning/structure/shapes';
import { acquireIndexedDefinition as acquireMeasureVirtualPoint, acquireSemanticPlane } from './incrementalObjects';
import type { Claim, ClaimPattern, LineRef, ProofSnapshot, RuleBinding, Triple } from '../claim/types';
import { figureVertices } from '../claim/sectionTruth';
import { positionedDivision } from './positionedDivision';
import { equalSegmentObligation } from './metricTransferSchema';
import type { IncrementalGeometryCursor, IncrementalGeometryEvent, IncrementalGeometryView } from './incrementalGeometry';

const length = (segment: LineRef): ClaimPattern => ({ kind: 'length-sq', segment: canonicalLine(segment) });
const on = (point: string, line: LineRef): ClaimPattern => ({ kind: 'on-line', point, line: canonicalLine(line) });
const member = (point: string, plane: string): Extract<Claim, { kind: 'in-plane' }> => ({ kind: 'in-plane', point, plane });
const perpendicular = (first: LineRef, second: LineRef): Extract<Claim, { kind: 'orthogonal-directions' }> => ({
  kind: 'orthogonal-directions',
  first: canonicalLine(first),
  second: canonicalLine(second),
});
const row = (binding: RuleBinding, premises: readonly ClaimPattern[]): IncrementalGeometryEvent => ({
  kind: 'row',
  obligation: { binding, premises, conditions: [] },
});

export { acquireIndexedDefinition as acquireMeasureVirtualPoint } from './incrementalObjects';

/** Definition witnesses and retained checked shares offer the same division roles. */
function divisionsAt(view: IncrementalGeometryView, point: string): readonly Extract<Claim, { kind: 'division' }>[] {
  const snapshot = view.snapshot(),
    record = snapshot.points[point];
  const candidates = [...(record ? definitionWitnesses(point, record.definition) : []), ...(view.facts?.() ?? [])];
  const seen = new Set<string>();
  return candidates.filter((claim): claim is Extract<Claim, { kind: 'division' }> => {
    if (claim.kind !== 'division' || claim.point !== point) return false;
    const key = stableKey(claim);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Whether the exact positions give the vertex equal distances to both ends of the base. */
export function isoscelesApex(index: ReturnType<typeof structuralIndex>, vertex: string, [a, b]: readonly [string, string]): boolean {
  const [p, q, r] = [vertex, a, b].map((point) => index.position(point));
  return !!p && !!q && !!r && radEq(vLenSq(vSub(p, q)), vLenSq(vSub(p, r)));
}

/**
 * A triangle cut from a corner of a triangle of the figure: the exact positions choose the corner, every share stays a premise. A
 * section offers it for the corners of a projection; a volume scales its base as a whole, in fewer steps.
 */
export function* commonAngleAreas(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const snapshot = view.snapshot();
  if (view.goal.kind !== 'triangle-area-sq' || !snapshot.figure || !snapshot.section) return;
  const triangle = view.goal.triangle;
  const vertices = figureVertices(snapshot.figure);
  for (const at of triangle) {
    if (!vertices.includes(at)) continue;
    const [first, second] = triangle.filter((point) => point !== at);
    for (const a of vertices)
      for (const b of vertices) {
        if (!view.spend()) return;
        if (new Set([at, a, b, first, second]).size !== 5) continue;
        const near = positionedDivision(snapshot, first, at, a),
          far = positionedDivision(snapshot, second, at, b);
        if (near && far)
          yield row({ kind: 'area.common-angle', at, a, b, first, second }, [
            near,
            far,
            { kind: 'triangle-area-sq', triangle: [at, a, b] },
          ]);
      }
  }
}

export const altitudeRow = (triangle: Triple, vertex: string, foot: string, line: LineRef) =>
  row({ kind: 'area.base-altitude', triangle, vertex, foot }, [
    on(foot, line),
    perpendicular([vertex, foot], line),
    length(line),
    length([vertex, foot]),
  ]);
/** The altitude of an isosceles triangle on the midpoint of its base, even where the figure already has a point there: the median theorem reads that midpoint. */
export function* isoscelesAreaAltitudes(view: IncrementalGeometryView): IncrementalGeometryCursor {
  if (view.goal.kind !== 'triangle-area-sq') return;
  const triangle = view.goal.triangle,
    index = structuralIndex(view.snapshot());
  if (equilateralTriangle(index, triangle as unknown as Triple)) return;
  for (const vertex of triangle) {
    if (!view.spend()) return;
    const base = triangle.filter((point) => point !== vertex) as unknown as [string, string];
    if (!isoscelesApex(index, vertex, base)) continue;
    const foot = yield { kind: 'acquire', request: { kind: 'midpoint', a: base[0], b: base[1], preferredName: 'M', structural: true } };
    if (foot && foot !== vertex) yield altitudeRow(triangle, vertex, foot, canonicalLine(base));
  }
}

/** Project the vertex onto an admitted plane through the opposite side. A right angle there
 * and three stated corner edges support a squared-area calculation without evaluating the altitude. */
export function* projectedRightTriangleRoles(
  snapshot: ProofSnapshot,
  triangle: Triple,
  spend: () => boolean,
  requiredProjection?: string,
): Generator<{ vertex: string; projection: string; plane: string; base: LineRef }> {
  const index = structuralIndex(snapshot);
  if (equilateralTriangle(index, triangle)) return;
  const statedLengths = new Set(
    Object.values(snapshot.sources).flatMap(({ claim }) => (claim.kind === 'length-sq' ? [factShape(claim)] : [])),
  );
  for (const vertex of triangle) {
    const base = canonicalLine(triangle.filter((point) => point !== vertex) as [string, string]);
    for (const plane of Object.keys(snapshot.planes)) {
      if (!spend()) return;
      if (!base.every((point) => holds(snapshot, member(point, plane)))) continue;
      const projection = index.foot(vertex, plane);
      if (!projection || triangle.includes(projection) || snapshot.points[projection]?.origin !== 'given') continue;
      if (requiredProjection && projection !== requiredProjection) continue;
      if (![vertex, ...base].every((end) => statedLengths.has(factShape(length([projection, end]))))) continue;
      if (holds(snapshot, perpendicular([projection, base[0]], [projection, base[1]]))) yield { vertex, projection, plane, base };
    }
  }
}

export function* projectedTriangleAltitudes(view: IncrementalGeometryView): IncrementalGeometryCursor {
  if (view.snapshot().section) yield* projectedTriangleAltitudeRows(view);
}

/** Reuse the first volume argument's checked work when replacing its area calculation. */
export function* projectedVolumeBaseAltitudes(view: IncrementalGeometryView): IncrementalGeometryCursor {
  if (view.context?.method !== 'volume' || view.snapshot().section) return;
  const apex = view.requestedGoals?.().find((goal) => goal.kind === 'distance-sq')?.point;
  if (apex) yield* projectedTriangleAltitudeRows(view, apex);
}

function* projectedTriangleAltitudeRows(view: IncrementalGeometryView, requiredProjection?: string): IncrementalGeometryCursor {
  if (view.goal.kind !== 'triangle-area-sq' || !view.rules?.some((rule) => rule.id === 'area.projected-right-triangle')) return;
  const snapshot = view.snapshot();
  const triangle = view.goal.triangle;
  const index = structuralIndex(snapshot);
  for (const { vertex, projection, plane, base } of projectedRightTriangleRoles(snapshot, triangle, view.spend, requiredProjection)) {
    const proposed = index.footOnLine(projection, base);
    const foot = proposed
      ? yield* acquireMeasureVirtualPoint(view, proposed, 'H', undefined, true)
      : yield {
          kind: 'acquire',
          request: {
            kind: 'definition',
            definition: { kind: 'foot-line', point: projection, line: base },
            preferredName: 'H',
            structural: true,
          },
        };
    if (!foot) continue;
    const [a, b] = base;
    yield row({ kind: 'area.projected-right-triangle', triangle, vertex, projection, foot, plane }, [
      { kind: 'foot-plane', point: vertex, foot: projection, plane },
      { kind: 'line-in-plane', line: base, plane },
      { kind: 'foot-line', point: projection, line: base, foot },
      perpendicular([vertex, foot], base),
      perpendicular([projection, a], [projection, b]),
      length(base),
      length([vertex, projection]),
      length([projection, a]),
      length([projection, b]),
    ]);
  }
}

function* triangleAreas(view: IncrementalGeometryView): IncrementalGeometryCursor {
  if (view.goal.kind !== 'triangle-area-sq') return;
  const triangle = view.goal.triangle,
    snapshot = view.snapshot();
  // For a central triangle, the perpendicular from the centre to its side gives the direct apothem argument.
  const regular = (view.factsOfKinds?.('polygon-centre') ?? view.facts?.() ?? []).find(
    (claim) =>
      claim.kind === 'polygon-centre' &&
      [8, 12].includes(claim.cycle.length) &&
      triangle.includes(claim.point) &&
      claim.cycle.some((first, at) => triangle.includes(first) && triangle.includes(claim.cycle[(at + 1) % claim.cycle.length])),
  );
  if (regular?.kind === 'polygon-centre') {
    const base = triangle.filter((point) => point !== regular.point) as [string, string];
    const foot = yield { kind: 'acquire', request: { kind: 'midpoint', a: base[0], b: base[1], preferredName: 'M', structural: true } };
    if (foot) yield altitudeRow(triangle, regular.point, foot, canonicalLine(base));
  }
  // Common-height subdivision opens its parent area; no whole reduction path or metric script is prepared.
  for (const point of triangle) {
    if (!view.spend()) return;
    const record = snapshot.points[point];
    if (!record) continue;
    for (const division of divisionsAt(view, point)) {
      if (division.kind !== 'division') continue;
      const endpoint = [division.a, division.b].find((id) => triangle.includes(id));
      const fixed = triangle.find((id) => id !== point && id !== endpoint);
      if (!endpoint || !fixed || [division.a, division.b].includes(fixed)) continue;
      yield row({ kind: 'area.edge-scale', fixed, a: division.a, b: division.b, point }, [
        division,
        { kind: 'triangle-area-sq', triangle: [fixed, division.a, division.b] },
      ]);
    }
  }
  // Altitude acquisition supplies a definition only; on-line, perpendicularity and both lengths stay open. A foot the figure
  // already has (a given point, then the midpoint of an isosceles base) needs no construction or one cheap one, so those
  // altitudes come first; a foot that must be built waits for its object and would otherwise hold back the later vertices.
  const index = structuralIndex(snapshot);
  // An equilateral triangle has its own area theorem; an altitude would only wait for an object it does not need.
  if (equilateralTriangle(index, triangle as unknown as Triple)) return;
  const altitudes = triangle.map((vertex) => {
    const base = triangle.filter((point) => point !== vertex) as unknown as [string, string];
    const line = canonicalLine(base);
    const proposed = index.footOnLine(vertex, line);
    // The apex of an isosceles triangle drops its altitude on the midpoint of the base.
    const apex = !proposed && isoscelesApex(index, vertex, base);
    const definition = proposed ? (snapshot.points[proposed]?.definition ?? index.virtual.get(proposed)) : undefined;
    const rank = apex ? 1 : !proposed ? 3 : snapshot.points[proposed] ? 0 : definition?.kind === 'midpoint' ? 1 : 2;
    return { vertex, line, base, proposed, apex, rank };
  });
  for (const { vertex, line, base, proposed, apex } of altitudes.sort((first, second) => first.rank - second.rank)) {
    if (!view.spend()) return;
    const foot = apex
      ? yield { kind: 'acquire', request: { kind: 'midpoint', a: base[0], b: base[1], preferredName: 'M', structural: true } }
      : proposed
        ? yield* acquireMeasureVirtualPoint(view, proposed, 'H', undefined, true)
        : yield { kind: 'acquire', request: { kind: 'foot-line', point: vertex, line, preferredName: 'H' } };
    if (!foot || foot === vertex) continue;
    yield altitudeRow(triangle, vertex, foot, line);
  }
}

function* ratios(view: IncrementalGeometryView): IncrementalGeometryCursor {
  if (view.goal.kind !== 'length-ratio-sq' || !view.spend()) return;
  const { numerator, denominator } = view.goal;
  const needed = new Set<string>(),
    visit = (point: string) => {
      if (needed.has(point)) return;
      needed.add(point);
      const definition = view.snapshot().points[point]?.definition;
      if (definition) definitionParents(definition).forEach(visit);
    };
  [...numerator, ...denominator].forEach(visit);
  for (const [source, record] of Object.entries(view.snapshot().sources)) {
    if (!view.spend()) return;
    if (record.claim.kind === 'division' && needed.has(record.claim.point)) yield row({ kind: 'source.admit', source }, []);
  }
  yield row({ kind: 'measure.ratio-lengths', numerator, denominator }, [length(numerator), length(denominator)]);
  for (const [first, second] of [
    [numerator, denominator],
    [denominator, numerator],
  ] as const) {
    if (!view.spend()) return;
    yield row({ kind: 'measure.ratio-scale', numerator, denominator }, [{ kind: 'equal-directed-segments', first, second }]);
  }
  for (const candidate of ratioRelations(view, numerator, denominator))
    yield row({ kind: 'measure.ratio-scale', numerator, denominator }, [candidate.claim]);
  const same = (a: LineRef, b: LineRef) => stableKey(canonicalLine(a)) === stableKey(canonicalLine(b));
  for (const claim of view.facts?.() ?? []) {
    if (!view.spend()) return;
    if (
      (claim.kind === 'directed-scale' || claim.kind === 'equal-directed-segments') &&
      ((same(claim.first, numerator) && same(claim.second, denominator)) ||
        (same(claim.second, numerator) && same(claim.first, denominator)))
    )
      yield row({ kind: 'measure.ratio-scale', numerator, denominator }, [claim]);
  }
}

const checkedScaleMemo = new WeakMap<ProofSnapshot, Map<string, readonly Extract<Claim, { kind: 'directed-scale' }>[]>>();
/**
 * The directed scales one original check admits. A check reads only its binding, its premises and the snapshot, so every
 * length goal that pairs the same division with another segment reads one result instead of running the check again.
 */
function checkedScales(
  view: IncrementalGeometryView,
  snapshot: ProofSnapshot,
  binding: RuleBinding,
  premises: readonly Claim[],
): readonly Extract<Claim, { kind: 'directed-scale' }>[] {
  const memo = checkedScaleMemo.get(snapshot) ?? new Map<string, readonly Extract<Claim, { kind: 'directed-scale' }>[]>();
  checkedScaleMemo.set(snapshot, memo);
  const key = stableKey([binding, premises]);
  let scales = memo.get(key);
  if (!scales) {
    const checked = view.rules?.find((rule) => rule.id === binding.kind)?.check(snapshot, binding, premises);
    scales = (checked?.outputs ?? []).filter(
      (claim): claim is Extract<Claim, { kind: 'directed-scale' }> => claim.kind === 'directed-scale',
    );
    memo.set(key, scales);
  }
  return scales;
}

/** Numerical shares come only from original definition/theorem checks, never coordinate ratios. */
export function* ratioRelations(
  view: IncrementalGeometryView,
  first: LineRef,
  second: LineRef,
  /** Original checks one enumeration has already paid for; a caller pairing one segment with many others shares it. */
  paid: Set<string> = new Set(),
): Iterable<{ claim: Extract<Claim, { kind: 'directed-scale' }>; binding: RuleBinding; premises: readonly Claim[] }> {
  const snapshot = view.snapshot(),
    lines = [first, second] as const;
  const same = (a: LineRef, b: LineRef) => stableKey(canonicalLine(a)) === stableKey(canonicalLine(b));
  const divisions = (point: string) => divisionsAt(view, point);
  const attempt = function* (binding: RuleBinding, premises: readonly Claim[]) {
    const key = stableKey([binding, premises]),
      scales = checkedScales(view, snapshot, binding, premises);
    if (!paid.has(key)) {
      if (!view.spend()) return;
      paid.add(key);
    }
    for (const claim of scales) {
      if ((same(claim.first, first) && same(claim.second, second)) || (same(claim.first, second) && same(claim.second, first)))
        yield { claim, binding, premises };
    }
  };
  for (const point of new Set([...first, ...second]))
    for (const division of divisions(point))
      yield* attempt({ kind: 'section.division-scale', division: { point, a: division.a, b: division.b } }, [division]);
  const converse = view.rules?.find(({ id }) => id === 'section.thales-converse');
  if (converse && !converse.theorem?.forwardFacts) return;
  for (const [inner, outer] of [
    [lines[0], lines[1]],
    [lines[1], lines[0]],
  ] as const)
    for (const left of divisions(inner[0]))
      for (const right of divisions(inner[1])) {
        if (!view.spend()) return;
        const apex = [left.a, left.b].find((point) => [right.a, right.b].includes(point));
        if (!apex) continue;
        const a = left.a === apex ? left.b : left.a,
          b = right.a === apex ? right.b : right.a;
        if (a === b || !same([a, b], outer)) continue;
        yield* attempt({ kind: 'section.thales-converse', apex, first: [a, b], second: inner }, [
          { kind: 'noncollinear', triangle: [apex, a, b] },
          left,
          right,
        ]);
      }
}

function* scaledLengths(view: IncrementalGeometryView): IncrementalGeometryCursor {
  if (view.goal.kind !== 'length-sq') return;
  yield* projectedDivisionLengthRoles(view);
  const first = canonicalLine(view.goal.segment),
    candidates = new Map<string, LineRef>();
  const offer = (line: LineRef) => {
    if (line[0] !== line[1] && stableKey(canonicalLine(line)) !== stableKey(first))
      candidates.set(stableKey(canonicalLine(line)), canonicalLine(line));
  };
  for (const point of first) for (const division of divisionsAt(view, point)) offer([division.a, division.b]);
  for (const left of divisionsAt(view, first[0]))
    for (const right of divisionsAt(view, first[1])) {
      if (!view.spend()) return;
      const apex = [left.a, left.b].find((point) => [right.a, right.b].includes(point));
      if (apex) offer([left.a === apex ? left.b : left.a, right.a === apex ? right.b : right.a]);
    }
  const emitted = new Set<string>();
  const canTransferEquality = view.rules?.some(({ id }) => id === 'metric.equal-segment');
  const emit = function* (
    claim: Extract<Claim, { kind: 'directed-scale' | 'equal-directed-segments' }>,
    second: LineRef,
  ): IncrementalGeometryCursor {
    const key = stableKey([claim, second]);
    if (emitted.has(key) || !view.spend()) return;
    emitted.add(key);
    // A translated segment reads the existing length; only a non-unit share needs a scale calculation.
    const transfer = claim.kind === 'equal-directed-segments' && canTransferEquality && equalSegmentObligation(second, first, claim);
    if (transfer) yield { kind: 'row', obligation: transfer };
    else yield row({ kind: 'section.scale-length', first, second }, [claim, length(second)]);
  };
  for (const claim of view.facts?.() ?? []) {
    if (claim.kind !== 'directed-scale' && claim.kind !== 'equal-directed-segments') continue;
    const same = (line: LineRef) => stableKey(canonicalLine(line)) === stableKey(first);
    if (same(claim.first)) yield* emit(claim, claim.second);
    else if (same(claim.second)) yield* emit(claim, claim.first);
  }
  const paid = new Set<string>();
  for (const second of candidates.values())
    for (const relation of ratioRelations(view, first, second, paid)) {
      yield row(relation.binding, relation.premises);
      yield* emit(relation.claim, second);
    }
}

function* exactScaleRelations(view: IncrementalGeometryView): IncrementalGeometryCursor {
  if (view.goal.kind !== 'directed-scale') return;
  for (const candidate of ratioRelations(view, view.goal.first, view.goal.second))
    if (factShape(candidate.claim) === factShape(view.goal)) yield row(candidate.binding, candidate.premises);
}

/** A requested height cannot also compute the volume from which the volume method recovers it. */
function independentVolumeApices(view: IncrementalGeometryView, tetra: readonly string[]): readonly string[] {
  if (view.context?.method !== 'volume') return tetra;
  const snapshot = view.snapshot();
  const inPlane = (point: string, plane: string) => holds(snapshot, member(point, plane) as Extract<ClaimPattern, { kind: 'in-plane' }>);
  const targets = (view.requestedGoals?.() ?? []).flatMap((goal) => {
    if (goal.kind === 'distance-sq') return [{ plane: goal.plane, point: goal.point }];
    if (goal.kind !== 'angle' || goal.target.kind !== 'line-plane') return [];
    const { plane, line } = goal.target;
    const [a, b] = line.map((point) => inPlane(point, plane));
    return [{ plane, point: a !== b ? line[a ? 1 : 0] : undefined }];
  });
  const sameBase = (apex: string, plane: string) => tetra.filter((point) => point !== apex).every((point) => inPlane(point, plane));
  const circular = (apex: string) => targets.some((target) => target.point === apex && sameBase(apex, target.plane));
  const measuredBase = (apex: string) => targets.some((target) => sameBase(apex, target.plane));
  // This excludes only a known method-ineligible use of the requested height. Other bases,
  // and the unrestricted synthetic method, retain their original theorem proposals.
  return tetra.filter((apex) => !circular(apex)).sort((a, b) => Number(measuredBase(a)) - Number(measuredBase(b)));
}

function* tetrahedra(view: IncrementalGeometryView): IncrementalGeometryCursor {
  if (view.goal.kind !== 'tetra-volume-sq') return;
  const tetra = view.goal.tetra,
    snapshot = view.snapshot(),
    seen = new Set<string>(),
    apices = independentVolumeApices(view, tetra);
  // A height whose foot is a given point needs no construction: it is offered before any apex that waits for an object.
  for (const apex of apices) {
    const base = tetra.filter((point) => point !== apex) as unknown as Triple;
    for (const plane of Object.keys(snapshot.planes)) {
      if (!base.every((point) => holds(snapshot, member(point, plane) as Extract<ClaimPattern, { kind: 'in-plane' }>))) continue;
      for (const foot of Object.keys(snapshot.points)) {
        if (!view.spend()) return;
        if (
          foot === apex ||
          !holds(snapshot, member(foot, plane) as Extract<ClaimPattern, { kind: 'in-plane' }>) ||
          !holds(snapshot, { kind: 'line-perp-plane', line: canonicalLine([apex, foot]), plane })
        )
          continue;
        const binding = { kind: 'volume.base-height' as const, tetra: [apex, ...base] as const, apex, base, basePlane: plane, foot };
        seen.add(stableKey(binding));
        yield row(binding, baseHeightRoles(binding));
      }
    }
  }
  if (view.requestedGoals?.().some(({ kind }) => kind === 'distance-sq')) {
    const index = structuralIndex(snapshot);
    for (const { line, ring, foot: role } of index.structure.normals) {
      if (role !== 'centre' || ring.length !== 3 || !ring.every((vertex) => tetra.includes(vertex))) continue;
      if (!view.spend()) return;
      const apex = apices.find((vertex) => line.includes(vertex) && !ring.includes(vertex));
      const plane = Object.keys(snapshot.planes).find((candidate) => ring.every((vertex) => holds(snapshot, member(vertex, candidate))));
      const centre = index.centre(ring);
      if (!apex || !plane || !centre) continue;
      // The complete triangular base and its stated central axis are available before
      // any replacement by a smaller tetrahedron. Keep all their original proof obligations.
      const foot = yield* acquireMeasureVirtualPoint(view, centre, 'O', undefined, true, true);
      if (!foot) continue;
      const base = ring as Triple;
      const binding = { kind: 'volume.base-height' as const, tetra: [apex, ...base] as const, apex, base, basePlane: plane, foot };
      if (seen.has(stableKey(binding))) continue;
      seen.add(stableKey(binding));
      yield row(binding, baseHeightRoles(binding));
    }
  }
  // Scaling toward the body a tetrahedron was cut from removes divided vertices. Scaling the other way adds one, and a
  // tetrahedron of three divided vertices has a goal for every cut, so that direction stops at two. When the question is
  // itself the volume of a cut tetrahedron, a tetrahedron of no divided vertex met on the way is measured from its own base
  // and height before it is measured from a more divided one, whose measure is what the question asks for. The tetrahedron
  // the question names, and any with a divided vertex, keep the order: a volume offered there comes from its neighbours.
  let scaled = 0;
  const outward: IncrementalGeometryEvent[] = [];
  const asked = (view.requestedGoals?.() ?? []).filter((goal) => goal.kind === 'tetra-volume-sq');
  const deferOutward =
    asked.length > 0 &&
    !asked.some((goal) => stableKey(goal.tetra) === stableKey(tetra)) &&
    tetra.every((id) => divisionsAt(view, id).length === 0);
  const divided = (ids: readonly string[]) => ids.filter((id) => divisionsAt(view, id).length > 0).length;
  for (const point of Object.keys(snapshot.points))
    for (const division of divisionsAt(view, point)) {
      if (!view.spend()) return;
      if (division.kind !== 'division') continue;
      for (const [a, b] of [
        [division.a, division.b],
        [division.b, division.a],
      ] as const)
        for (const vertex of tetra.filter((id) => id === point || id === b)) {
          const fixed = tetra.filter((id) => id !== vertex) as unknown as Triple;
          if (vertex !== point && divided([point, ...fixed]) > 2) continue;
          if (fixed.includes(point) || fixed.includes(b)) continue;
          const existing = Object.keys(view.snapshot().planes).find((plane) =>
            [a, ...fixed].every((id) => holds(view.snapshot(), member(id, plane) as Extract<ClaimPattern, { kind: 'in-plane' }>)),
          );
          const plane = existing ?? (yield* acquireSemanticPlane(view, fixed));
          if (!plane || !holds(view.snapshot(), member(a, plane) as Extract<ClaimPattern, { kind: 'in-plane' }>)) continue;
          const binding = { kind: 'volume.affine-scale' as const, fixed, a, b, point, plane },
            key = stableKey([binding, vertex]);
          if (seen.has(key)) continue;
          seen.add(key);
          const parent = vertex === point ? b : point;
          scaled++;
          const scale = row(binding, affineScaleRoles(binding, plane, division, { kind: 'tetra-volume-sq', tetra: [parent, ...fixed] }));
          if (vertex === point || !deferOutward) yield scale;
          else outward.push(scale);
        }
    }
  // A foot that needs no generic projection is offered for every apex first: a projection onto an arbitrary plane waits
  // for an independent construction, and the cursor of the goal does not reach the next apex until it is built.
  const projected = new Set<string>();
  // A tetrahedron cut from a known body is measured by scaling that body; it needs no projection onto an arbitrary plane.
  for (const generic of [false, true])
    for (const apex of apices) {
      if (generic) yield* outward.splice(0);
      if (generic && scaled) return;
      if (!view.spend()) return;
      const base = tetra.filter((point) => point !== apex) as unknown as Triple;
      const planes = Object.keys(view.snapshot().planes).filter((plane) =>
        base.every((point) => holds(view.snapshot(), member(point, plane) as Extract<ClaimPattern, { kind: 'in-plane' }>)),
      );
      if (!planes.length) {
        const plane = yield* acquireSemanticPlane(view, base);
        if (plane) planes.push(plane);
      }
      for (const plane of planes) {
        if (generic && !projected.has(stableKey([apex, plane]))) continue;
        if (!view.spend()) return;
        const current = view.snapshot(),
          index = structuralIndex(current),
          proposed = index.foot(apex, plane);
        const candidates: string[] = [];
        if (proposed) {
          // A triangular centre may use any median. Prefer a semantically admitted midpoint,
          // while its incidence and normal remain original checked obligations below.
          const definition = index.virtual.get(proposed);
          if (definition?.kind === 'division' && radEq(definition.t, parseExact('2/3'))) {
            const parent = index.virtual.get(definition.b) ?? current.points[definition.b]?.definition;
            const carrier = parent?.kind === 'midpoint' ? [definition.a, parent.a, parent.b] : base;
            for (const point of Object.keys(current.points)) {
              const median = divisionsAt(view, point).find(
                (division) => radEq(division.t, parseExact('1/2')) && carrier.includes(division.a) && carrier.includes(division.b),
              );
              if (!median) continue;
              const vertex = carrier.find((id) => id !== median.a && id !== median.b)!;
              const foot = yield {
                kind: 'acquire',
                request: {
                  kind: 'definition',
                  definition: { kind: 'division', a: vertex, b: point, t: parseExact('2/3') },
                  preferredName: 'O',
                },
              };
              if (foot) candidates.push(foot);
            }
          }
          if (!candidates.length) {
            const foot = yield* acquireMeasureVirtualPoint(view, proposed);
            if (foot) candidates.push(foot);
          }
        }
        for (const foot of Object.keys(view.snapshot().points)) {
          if (!view.spend()) return;
          if (
            !candidates.includes(foot) &&
            foot !== apex &&
            holds(view.snapshot(), member(foot, plane) as Extract<ClaimPattern, { kind: 'in-plane' }>) &&
            holds(view.snapshot(), { kind: 'line-perp-plane', line: canonicalLine([apex, foot]), plane })
          )
            candidates.push(foot);
        }
        if (!candidates.length && !generic) projected.add(stableKey([apex, plane]));
        else if (!candidates.length) {
          const foot = yield { kind: 'acquire', request: { kind: 'plane-projection', point: apex, plane, preferredName: 'H' } };
          if (foot) candidates.push(foot);
        }
        for (const foot of candidates) {
          if (!view.spend()) return;
          if (foot === apex) continue;
          const normal: ClaimPattern = { kind: 'line-perp-plane', line: canonicalLine([apex, foot]), plane };
          if (
            !holds(view.snapshot(), member(foot, plane) as Extract<ClaimPattern, { kind: 'in-plane' }>) ||
            !holds(view.snapshot(), normal as Extract<ClaimPattern, { kind: 'line-perp-plane' }>)
          )
            continue;
          const binding = { kind: 'volume.base-height' as const, tetra: [apex, ...base] as const, apex, base, basePlane: plane, foot };
          if (seen.has(stableKey(binding))) continue;
          yield row(binding, baseHeightRoles(binding));
        }
      }
    }
  yield* outward.splice(0);
}

export function* incrementalMeasures(view: IncrementalGeometryView): IncrementalGeometryCursor {
  if (view.goal.kind === 'length-sq') yield* scaledLengths(view);
  else if (view.goal.kind === 'length-ratio-sq') yield* ratios(view);
  else if (view.goal.kind === 'triangle-area-sq') yield* triangleAreas(view);
  else if (view.goal.kind === 'tetra-volume-sq') yield* tetrahedra(view);
  else if (view.goal.kind === 'directed-scale') yield* exactScaleRelations(view);
}
