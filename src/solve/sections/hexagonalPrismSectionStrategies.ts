/** A regular hexagonal prism cut through one top edge and the opposite bottom edge. */
import { RAD_ONE, radDiv, radFromInt } from '../../math/rad';
import { immutable } from '../claim/identity';
import type { LineRef, Triple } from '../claim/types';
import type { ClaimDemand } from '../planning/demandTypes';
import { lengthDemand as length, orthogonalDemand as orthogonal } from '../planning/metricDemands';
import { sectionCapability, SECTION_AUTHORITY, midpointSectionCycle } from '../rules/sectionSources';
import { appendHexagonChordMetrics } from './nativeSectionMetrics';
import { TraceBoundaryBuilder, member, direction, equal, parallel } from './traceBoundaryBuilder';
import type { SectionPlanner } from './types';

const HALF = radDiv(RAD_ONE, radFromInt(2))!;
const hexagonalPrismSection = (
  { base, context, question, route }: Parameters<SectionPlanner>[0],
  boundaryOnly = false,
): ReturnType<SectionPlanner> => {
  const cap = sectionCapability(base),
    f = base.figure;
  if (
    cap?.family !== 'midpoint-section' ||
    cap.orbit !== 'prism6-opposite-edge-hexagon' ||
    f?.kind !== 'regular-prism' ||
    !SECTION_AUTHORITY.validate(base) ||
    route ||
    !['synthetic', 'traces'].includes(context.method)
  )
    return [];
  const { A, B, C, D, E, F, A1, B1, C1, D1, E1, F1 } = cap.roles;
  const g = new TraceBoundaryBuilder(base, question),
    s = g.s,
    alpha = question.plane;
  const bottom = [A, B, C, D, E, F],
    top = [A1, B1, C1, D1, E1, F1];
  for (const cycle of [bottom, top]) s.add({ kind: 'regular.hexagon-directions', cycle }, [{ kind: 'regular-polygon', cycle }]);
  const O = s.centre(bottom);
  s.add({ kind: 'regular.hexagon-centre-directions', cycle: bottom, centre: O }, [
    { kind: 'regular-polygon', cycle: bottom },
    { kind: 'polygon-centre', point: O, cycle: bottom },
  ]);
  g.register({ kind: 'division', point: O, a: D, b: A, t: HALF });
  const T = s.addAux({ kind: 'midpoint', a: D, b: A1 }, 'T');
  s.construct(T);
  g.register(s.division(T)!);
  g.contain([D, A1], alpha);
  s.add({ kind: 'incidence.affine', point: T, carrier: { kind: 'plane', plane: alpha } }, [
    s.division(T)!,
    member(D, alpha),
    member(A1, alpha),
  ]);
  g.noncollinearTriangle([D, A, A1]);
  s.add({ kind: 'section.thales-converse', apex: D, first: [A, A1], second: [O, T] }, [
    { kind: 'noncollinear', triangle: [D, A, A1] },
    g.share(O, D, A),
    g.share(T, D, A1),
  ]);
  g.inDirection([A1, B1], alpha);
  // The lower opposite edge is parallel to the given upper edge.
  g.transferDirection([A, B], [A1, B1], alpha);
  g.transitive([D, E], [A, B], [A1, B1]);
  g.transferDirection([D, E], [A, B], alpha);
  s.add({ kind: 'section.parallel-membership', point: E, through: D, direction: [A1, B1], plane: alpha }, [
    member(D, alpha),
    parallel([D, E], [A1, B1]),
    direction([A1, B1], alpha),
  ]);
  for (const [vertex, upper, along] of [
    [C, C1, [A, B]],
    [F, F1, [D, E]],
  ] as const) {
    const P = s.addAux({ kind: 'midpoint', a: vertex, b: upper }, 'P');
    s.construct(P);
    g.register(s.division(P)!);
    g.goals.push({ point: P, edge: [vertex, upper] });
    g.online(P, [vertex, upper]);
    const halfVertical: ClaimDemand = { kind: 'directed-scale', first: [vertex, P], second: [vertex, upper], scale: HALF };
    s.add({ kind: 'section.division-scale', division: { point: P, a: vertex, b: upper } }, [s.division(P)!]);
    g.compose([vertex, P], [vertex, upper], [A, A1], halfVertical, equal([vertex, upper], [A, A1]));
    g.compose(
      [O, T],
      [A, A1],
      [vertex, P],
      { kind: 'directed-scale', first: [O, T], second: [A, A1], scale: HALF },
      { kind: 'directed-scale', first: [vertex, P], second: [A, A1], scale: HALF },
    );
    s.add({ kind: 'section.parallelogram', cycle: [O, T, P, vertex] }, [
      { kind: 'directed-scale', first: [O, T], second: [vertex, P], scale: RAD_ONE },
    ]);
    g.transferDirection([T, P], [O, vertex], alpha);
    g.transferDirection([O, vertex], along, alpha);
    // Request both transfers: their dependencies establish the radius direction before TP.
    s.add({ kind: 'section.parallel-membership', point: P, through: T, direction: [O, vertex], plane: alpha }, [
      member(T, alpha),
      parallel([T, P], [O, vertex]),
      direction([O, vertex], alpha),
    ]);
  }
  const proposed = midpointSectionCycle(cap, g.goals);
  if (!proposed) return [];
  const corner = g.finish('section.hexagonal-prism.opposite-edges', proposed);
  if (boundaryOnly) return [corner];
  const P = g.goals.find((goal) => goal.edge.includes(C))!.point,
    Q = g.goals.find((goal) => goal.edge.includes(F))!.point;
  // A complete fan competes through generic area rules; every required length is a
  // right-triangle calculation on a vertical diagonal plane of the prism.
  function diagonal(at: string, first: string, second: string, ring: readonly string[], chord: LineRef): boolean {
    if (!appendHexagonChordMetrics(s, ring, ...chord) || !s.ensureLength(at, second) || !s.orthogonal([at, first], [at, second]))
      return false;
    s.add({ kind: 'metric.pythagoras', at, a: first, b: second }, [
      orthogonal([at, first], [at, second]),
      length(at, first),
      length(at, second),
    ]);
    return true;
  }
  if (!s.ensureLength(A1, B1) || !diagonal(C1, B1, P, top, [C1, B1])) return [];
  if (question.kind === 'section-kind') {
    s.add({ kind: 'section.kind-goal', plane: alpha, cycle: corner.cycle, value: 'polygon' }, [
      { kind: 'section-boundary', plane: alpha, cycle: corner.cycle },
      { kind: 'convex-polygon', cycle: corner.cycle },
      length(A1, B1),
      length(B1, P),
    ]);
    return [
      immutable({
        ...corner,
        id: `${corner.id}.kind`,
        demands: s.demands,
        planes: s.planes,
        auxiliaries: s.auxiliaries,
        ruleIds: [...new Set(s.demands.map((d) => d.binding.kind))],
      }),
    ];
  }
  if (
    !s.ensureLength(A1, B1) ||
    !s.ensureLength(D, E) ||
    !diagonal(C1, B1, P, top, [C1, B1]) ||
    !diagonal(C, D, P, bottom, [C, D]) ||
    !diagonal(F, E, Q, bottom, [F, E]) ||
    !diagonal(F1, A1, Q, top, [F1, A1]) ||
    !diagonal(C1, A1, P, top, [C1, A1]) ||
    !diagonal(D1, A1, D, top, [D1, A1]) ||
    !diagonal(E1, A1, E, top, [E1, A1])
  )
    return [];
  const fan: readonly Triple[] = [
    [A1, B1, P],
    [A1, P, D],
    [A1, D, E],
    [A1, E, Q],
  ];
  for (const triangle of fan)
    s.add(
      { kind: 'area.heron', triangle },
      triangle.map((point, i) => length(point, triangle[(i + 1) % 3])),
    );
  const cycle = corner.cycle;
  s.add({ kind: 'section.area-fan', cycle, triangles: fan }, [
    { kind: 'convex-polygon', cycle },
    ...fan.map((triangle): ClaimDemand => ({ kind: 'triangle-area-sq', triangle })),
  ]);
  s.add({ kind: 'section.area-goal', plane: alpha, cycle }, [
    { kind: 'section-boundary', plane: alpha, cycle },
    { kind: 'polygon-area-sq', cycle },
  ]);
  return [
    immutable({
      ...corner,
      id: `${corner.id}.area-fan`,
      demands: s.demands,
      planes: s.planes,
      auxiliaries: s.auxiliaries,
      ruleIds: [...new Set(s.demands.map((d) => d.binding.kind))],
    }),
  ];
};

export const hexagonalPrismSectionAreaPlanner: SectionPlanner = (input) =>
  input.question.kind === 'section' ? hexagonalPrismSection(input) : [];
export const hexagonalPrismSectionKindPlanner: SectionPlanner = (input) =>
  input.question.kind === 'section-kind' ? hexagonalPrismSection(input) : [];
export const hexagonalPrismSectionCorners: SectionPlanner = (input) => hexagonalPrismSection(input, true);
