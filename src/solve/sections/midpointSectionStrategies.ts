/** Midpoint cuts request school proofs; their finite inventory asserts no incidence or metric. */
import { appendPolygonShapeDemands } from '../planning/polygonShapeDemands';
import { RAD_ONE, radDiv, radFromInt } from '../../math/rad';
import { compare, factKey, immutable, stableKey } from '../claim/identity';
import type { Cycle, LineRef, Placement, ProofContext, ProofSnapshot, Square, Triple } from '../claim/types';
import type { ClaimDemand } from '../planning/demandTypes';
import { metricLine as line, MetricSpine } from '../planning/metricDemands';
import { sectionNativeFaces } from '../rules/sectionIncidence';
import { midpointSectionCycle, SECTION_AUTHORITY, sectionCapability } from '../rules/sectionSources';
import type { SectionPlanner, SectionPlanRecipe, SectionTraceEvent } from './types';

const HALF = radDiv(RAD_ONE, radFromInt(2))!;
const member = (point: string, plane: string): Extract<ClaimDemand, { kind: 'in-plane' }> => ({ kind: 'in-plane', point, plane });
const parallel = (first: LineRef, second: LineRef): ClaimDemand => ({ kind: 'parallel-directions', first, second });
const direction = (line: LineRef, plane: string): ClaimDemand => ({ kind: 'direction-in-plane', line, plane });
const directed = (first: LineRef, second: LineRef): ClaimDemand => ({ kind: 'equal-directed-segments', first, second });
const nc = (triangle: Triple): ClaimDemand => ({ kind: 'noncollinear', triangle });
const shape = (cycle: Square): ClaimDemand => ({ kind: 'shape', cycle, property: 'parallelogram' });
const sameLine = (a: LineRef, b: LineRef) => stableKey(line(...a)) === stableKey(line(...b));
const sameCycle = (a: Cycle, b: Cycle) => factKey({ kind: 'convex-polygon', cycle: a }) === factKey({ kind: 'convex-polygon', cycle: b });

export const midpointSectionCorners: SectionPlanner = ({ base, context, question, route }) => {
  const cap = sectionCapability(base),
    figure = base.figure;
  if (
    cap?.family !== 'midpoint-section' ||
    (cap.orbit !== 'cube-midpoint-hexagon' && cap.orbit !== 'box-midpoint-hexagon') ||
    figure?.kind !== 'box' ||
    !SECTION_AUTHORITY.validate(base) ||
    route ||
    !['synthetic', 'traces'].includes(context.method) ||
    base.section?.kind !== question.kind ||
    base.section.plane !== question.plane
  )
    return [];
  const s = new MetricSpine(base),
    alpha = question.plane,
    native = sectionNativeFaces(figure),
    { A, B, C, A1, C1, D1, M, N, K } = cap.roles;
  for (const p of cap.anchors) if (!s.construct(p)) return [];
  const goals: Placement[] = cap.boundary.flatMap((slot) => {
    if ('point' in slot) return [];
    const edge = line(...slot.edge),
      point = s.addAux({ kind: 'midpoint', a: edge[0], b: edge[1] }, 'P');
    s.construct(point);
    return [{ point, edge }];
  });
  const proposed = midpointSectionCycle(cap, goals);
  if (!proposed) return [];
  const P = goals.find((p) => sameLine(p.edge, [C1, D1]))!.point,
    Q = goals.find((p) => sameLine(p.edge, [A1, D1]))!.point,
    R = goals.find((p) => sameLine(p.edge, [A, A1]))!.point;
  s.add({ kind: 'section.plane-definition', plane: alpha }, s.evidence(cap.anchors));
  function facePlane(face: Cycle) {
    const plane = s.carrier([face[0], face[1], face[2]]);
    s.add({ kind: 'section.native-face', cycle: face, plane });
    return plane;
  }
  function nativeTriangle(triangle: Triple): boolean {
    const face = native.find((face) => triangle.every((p) => face.includes(p)));
    if (!face) return false;
    facePlane(face);
    s.add({ kind: 'section.noncollinear', cycle: face, triangle }, [{ kind: 'convex-polygon', cycle: face }]);
    return true;
  }
  function midline(apex: string, first: LineRef, second: LineRef, known?: Square) {
    const triangle: Triple = [apex, ...first];
    if (known) s.add({ kind: 'section.noncollinear', cycle: known, triangle }, [{ kind: 'convex-polygon', cycle: known }]);
    else if (!nativeTriangle(triangle)) return false;
    s.add({ kind: 'section.thales-converse', apex, first, second }, [nc(triangle), ...second.map((p) => s.division(p)!)]);
    return true;
  }
  function inDirection(carrier: LineRef) {
    carrier = line(...carrier);
    s.add(
      { kind: 'incidence.line-in-plane', line: carrier, plane: alpha },
      carrier.map((p) => member(p, alpha)),
    );
    s.add({ kind: 'section.direction-contained', line: carrier, plane: alpha }, [{ kind: 'line-in-plane', line: carrier, plane: alpha }]);
  }
  function transfer(carrier: LineRef, reference: LineRef) {
    for (const a of [carrier, [carrier[1], carrier[0]] as LineRef])
      for (const b of [reference, [reference[1], reference[0]] as LineRef])
        s.add({ kind: 'section.direction-transfer', line: a, reference: b, plane: alpha }, [
          parallel(carrier, reference),
          direction(reference, alpha),
        ]);
  }
  function membership(point: string, through: string, along: LineRef) {
    for (const d of [along, [along[1], along[0]] as LineRef])
      s.add({ kind: 'section.parallel-membership', point, through, direction: d, plane: alpha }, [
        member(through, alpha),
        parallel([through, point], along),
        direction(along, alpha),
      ]);
  }
  function parallelogram(cycle: Square) {
    s.add({ kind: 'section.parallelogram', cycle }, [directed([cycle[0], cycle[1]], [cycle[3], cycle[2]])]);
  }
  function midpointTransfer(a: string, b: string, p: string, q: string, h: string, m: string) {
    s.add({ kind: 'parallel.midpoint-transfer', a, b, p, q, h, m }, [directed([a, b], [p, q]), s.division(h)!, s.division(m)!]);
  }
  // The original face midlines supply two directions of the cutting plane.
  if (!midline(B, [A, C], [M, N]) || !midline(C, [B, C1], [N, K])) return [];
  inDirection([M, N]);
  inDirection([N, K]);
  transfer([A, C], [M, N]);
  transfer([B, C1], [N, K]);
  const diagonal: Square = [A, B, C1, D1];
  parallelogram(diagonal);
  transfer([A, D1], [B, C1]);
  // Opposite edge midpoints are transported by equal directed native edges.
  midpointTransfer(A, B, D1, C1, M, P);
  membership(P, M, [A, D1]);
  midpointTransfer(A, A1, C, C1, R, K);
  membership(R, K, [A, C]);
  // One body-diagonal midpoint is enough for the remaining pair. Its second
  // diagonal owner follows from bisection in the diagonal parallelogram.
  const O = s.addAux({ kind: 'midpoint', a: A, b: C1 }, 'O');
  s.construct(O);
  if (!midline(A, [B, C1], [M, O], diagonal)) return [];
  membership(O, M, [B, C1]);
  s.add({ kind: 'section.diagonal-midpoints', cycle: diagonal, point: O }, [shape(diagonal), s.division(O)!]);
  s.registerDivision(O, B, D1, HALF);
  const other: Square = [B, C, D1, A1];
  parallelogram(other);
  if (!midline(D1, [B, A1], [O, Q], other)) return [];
  const on = (point: string, carrier: LineRef): ClaimDemand => ({ kind: 'on-line', point, line: carrier });
  // OQ is parallel to BA1. ON has that same direction: triangle BCD1
  // contains the midpoints N and O, and BA1 is the other diagonal face side.
  if (!midline(B, [C, D1], [N, O], other)) return [];
  inDirection([N, O]);
  transfer([C, D1], [N, O]);
  transfer([B, A1], [C, D1]);
  membership(Q, O, [B, A1]);
  const placements: Placement[] = goals
    .map((g) => g.point)
    .sort((a, b) => compare(factKey(member(a, alpha)), factKey(member(b, alpha))))
    .map((point) => {
      const d = s.division(point)!;
      return { point, edge: line(d.a, d.b) };
    });
  placements.push(
    ...proposed
      .filter((p) => !goals.some((g) => g.point === p))
      .map((p) => s.division(p)!)
      .sort((a, b) => compare(factKey(a), factKey(b)))
      .map((d) => ({ point: d.point, edge: [d.a, d.b] as LineRef })),
  );
  // The boundary policy requires explicit supporting-line evidence for every
  // reached corner; a midpoint definition alone only certifies its division.
  for (const { point, edge } of goals) {
    edge.forEach((p) => s.add({ kind: 'incidence.definition', point: p, carrier: { kind: 'line', line: edge } }));
    s.add({ kind: 'incidence.affine', point, carrier: { kind: 'line', line: edge } }, [
      s.division(point)!,
      ...edge.map((p) => on(p, edge)),
    ]);
  }
  const support = (p: string, f: Cycle) => placements.find((g) => g.point === p)!.edge.every((v) => f.includes(v));
  const chords = native.flatMap((face) => {
    const touched = proposed.filter((p) => support(p, face));
    return touched.length === 2 ? [{ a: touched[0], b: touched[1], face }] : [];
  });
  const cycle: string[] = [],
    faces: Cycle[] = [];
  let current = [...proposed].sort(compare)[0],
    previous: string | undefined;
  while (cycle.length < proposed.length) {
    if (cycle.includes(current)) return [];
    const incident = chords.filter((c) => c.a === current || c.b === current);
    if (incident.length !== 2) return [];
    const next = incident.find((c) => (c.a === current ? c.b : c.a) !== previous)!;
    cycle.push(current);
    faces.push(next.face);
    previous = current;
    current = next.a === current ? next.b : next.a;
  }
  if (current !== cycle[0] || !sameCycle(cycle, proposed)) return [];
  const triangle: Triple = [cycle[0], cycle[1], cycle[2]];
  const separating = native.find(
    (face) =>
      triangle.filter((p) => support(p, face)).length === 2 &&
      triangle.some((p) => {
        const d = s.division(p)!;
        return face.includes(d.a) !== face.includes(d.b);
      }),
  );
  if (!separating) return [];
  const plane = facePlane(separating),
    inside = triangle.filter((p) => support(p, separating)),
    outside = triangle.find((p) => !inside.includes(p))!,
    d = s.division(outside)!,
    a = separating.includes(d.a) ? d.a : d.b,
    b = a === d.a ? d.b : d.a;
  for (const point of inside) {
    const share = s.division(point)!;
    s.add({ kind: 'incidence.affine', point, carrier: { kind: 'plane', plane } }, [share, member(share.a, plane), member(share.b, plane)]);
  }
  s.add({ kind: 'position.native-outside', point: b, plane, face: separating });
  s.add({ kind: 'position.division-outside', point: outside, a, b, plane }, [
    d,
    member(a, plane),
    { kind: 'not-in-plane', point: b, plane },
  ]);
  s.add({ kind: 'incidence.noncollinear-plane', triangle: [inside[0], inside[1], outside], plane }, [
    ...inside.map((p) => member(p, plane)),
    { kind: 'not-in-plane', point: outside, plane },
  ]);
  s.add({ kind: 'section.boundary', plane: alpha, cycle, placements, faces }, [
    ...cycle.map((p) => member(p, alpha)),
    ...cycle.map((p) => s.division(p)!),
    ...goals.map((g) => on(g.point, g.edge)),
    nc(triangle),
  ]);
  const traceEvents: SectionTraceEvent[] = cycle.map((point, i) => {
    const target = cycle[(i + 1) % cycle.length];
    return {
      kind: 'join',
      carrier: facePlane(faces[i]),
      through: [point, target],
      target,
      edge: placements.find((g) => g.point === target)!.edge,
    };
  });
  return [
    immutable({
      id: cap.orbit === 'cube-midpoint-hexagon' ? 'section.midpoint.cube-hexagon.corners' : 'section.midpoint.box-hexagon.corners',
      question,
      cycle,
      goalCorners: goals,
      planes: s.planes,
      auxiliaries: s.auxiliaries,
      demands: s.demands,
      ruleIds: [...new Set(s.demands.map((d) => d.binding.kind))],
      traceEvents,
    }),
  ];
};

/** Exact side and short-diagonal obligations, shared by classification tails. */
export function extendMidpointSectionMetricRecipes(
  base: ProofSnapshot,
  context: ProofContext,
  corner: SectionPlanRecipe,
): readonly SectionPlanRecipe[] {
  const cap = sectionCapability(base);
  if (
    cap?.family !== 'midpoint-section' ||
    cap.orbit !== 'cube-midpoint-hexagon' ||
    !SECTION_AUTHORITY.validate(base) ||
    !['synthetic', 'traces'].includes(context.method) ||
    corner.route ||
    base.section?.kind !== corner.question.kind ||
    base.section.plane !== corner.question.plane ||
    !sameCycle(midpointSectionCycle(cap, corner.goalCorners) ?? [], corner.cycle)
  )
    return [];
  const s = new MetricSpine(base);
  Object.assign(s.planes, corner.planes);
  Object.assign(s.auxiliaries, corner.auxiliaries);
  for (let i = 0; i < corner.cycle.length; i++)
    for (const offset of [1, 2]) if (!s.ensureLength(corner.cycle[i], corner.cycle[(i + offset) % corner.cycle.length])) return [];
  const tail = [...s.demands];
  s.demands.length = 0;
  for (const d of [...corner.demands, ...tail]) s.add(d.binding, d.facts);
  if (Object.keys(s.auxiliaries).length - corner.goalCorners.length > 3 || s.demands.length > 240) return [];
  return [
    immutable({
      ...corner,
      id: `${corner.id}.metrics`,
      planes: s.planes,
      auxiliaries: s.auxiliaries,
      demands: s.demands,
      ruleIds: [...new Set(s.demands.map((d) => d.binding.kind))],
    }),
  ];
}

/** Regularity requires proved equal sides and checked interior angles or short diagonals. */
export function extendMidpointSectionKindRecipes(
  base: ProofSnapshot,
  context: ProofContext,
  corner: SectionPlanRecipe,
): readonly SectionPlanRecipe[] {
  const cap = sectionCapability(base);
  if (corner.question.kind !== 'section-kind' || cap?.family !== 'midpoint-section' || cap.orbit !== 'cube-midpoint-hexagon') return [];
  // Retain the complete contour before requesting its structural metric and angle tail.
  const structural = new MetricSpine(base);
  Object.assign(structural.planes, corner.planes);
  Object.assign(structural.auxiliaries, corner.auxiliaries);
  for (const d of corner.demands) structural.add(d.binding, d.facts);
  const structuralFacts = appendPolygonShapeDemands(structural, corner.cycle, 'regular-polygon');
  structural.add({ kind: 'section.kind-goal', plane: corner.question.plane, cycle: corner.cycle, value: 'regular-polygon' }, [
    { kind: 'section-boundary', plane: corner.question.plane, cycle: corner.cycle },
    { kind: 'convex-polygon', cycle: corner.cycle },
    ...structuralFacts,
  ]);
  return [
    immutable({
      ...corner,
      id: `${corner.id}.structural-kind`,
      planes: structural.planes,
      auxiliaries: structural.auxiliaries,
      demands: structural.demands,
      ruleIds: [...new Set(structural.demands.map((d) => d.binding.kind))],
    }),
    ...extendMidpointSectionMetricRecipes(base, context, corner).map((metric) => {
      const s = new MetricSpine(base);
      for (const d of metric.demands) s.add(d.binding, d.facts);
      const cycle = metric.cycle;
      s.add({ kind: 'section.kind-goal', plane: metric.question.plane, cycle, value: 'regular-polygon' }, [
        { kind: 'section-boundary', plane: metric.question.plane, cycle },
        { kind: 'convex-polygon', cycle },
        ...cycle.flatMap((p, i) =>
          [1, 2].map((offset): ClaimDemand => ({ kind: 'length-sq', segment: line(p, cycle[(i + offset) % cycle.length]) })),
        ),
      ]);
      return immutable({
        ...metric,
        id: `${corner.id}.kind`,
        demands: s.demands,
        ruleIds: [...new Set(s.demands.map((d) => d.binding.kind))],
      });
    }),
  ];
}
