import { RAD_ONE, radDiv, radSub, radNeg, radEq } from '../../math/rad';
/** School metric tails over independently proved retained section boundaries. */
import { auxiliaryId, factKey, immutable } from '../claim/identity';
import type { LineRef, ProofContext, ProofSnapshot, Square, Triple } from '../claim/types';
import type { ClaimDemand } from '../planning/demandTypes';
import { lengthDemand as length, metricLine as line, orthogonalDemand as orthogonal } from '../planning/metricDemands';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { traceSectionCapability } from '../rules/sectionTraceSources';
import { appendTetrahedronSectionAreaMetrics } from './sectionTetrahedronAreaMetrics';
import { TraceBoundaryBuilder } from './traceBoundaryBuilder';
import type { SectionPlanRecipe } from './types';
const convex = (cycle: readonly string[]): ClaimDemand => ({ kind: 'convex-polygon', cycle });
const parallel = (first: LineRef, second: LineRef): ClaimDemand => ({ kind: 'parallel-directions', first, second });
const contained = (carrier: LineRef, plane: string): ClaimDemand => ({ kind: 'line-in-plane', line: line(...carrier), plane });
export function extendRetainedTraceSectionAreaRecipes(
  base: ProofSnapshot,
  context: ProofContext,
  corner: SectionPlanRecipe,
): readonly SectionPlanRecipe[] {
  const record = base.planes[corner.question.plane],
    cap = record && traceSectionCapability(base, record);
  if (
    !cap ||
    !SECTION_AUTHORITY.validate(base) ||
    !['synthetic', 'traces'].includes(context.method) ||
    corner.question.kind !== 'section' ||
    base.section?.kind !== 'section' ||
    base.section.plane !== corner.question.plane
  )
    return [];
  const geometry = new TraceBoundaryBuilder(base, corner.question),
    s = geometry.s,
    cycle = corner.cycle;
  Object.assign(s.planes, corner.planes);
  Object.assign(s.auxiliaries, corner.auxiliaries);
  const boundary = corner.demands.find((d) => d.binding.kind === 'section.boundary');
  if (!boundary) return [];
  for (const d of boundary.facts) if (d.kind === 'division') geometry.register(d);
  const goal = (a: string, b: string) =>
    corner.goalCorners.find(
      (g) => factKey({ kind: 'on-line', point: 'x', line: g.edge }) === factKey({ kind: 'on-line', point: 'x', line: [a, b] }),
    )?.point;
  const retained = corner.demands.flatMap((d) => d.facts);
  const shape = (square: Square) => {
    s.add({ kind: 'section.parallelogram', cycle: square }, [
      convex(square),
      ...retained.filter((d) => ['parallel-directions', 'equal-directed-segments', 'directed-scale'].includes(d.kind)),
    ]);
  };
  if (cap.orbit === 'tetrahedron-three-edge-menelaus') {
    if (cycle.length !== 4) return [];
    if (!appendTetrahedronSectionAreaMetrics(s, corner, cap.roles)) return [];
  } else if (cap.orbit === 'prism-two-parallel-lines') {
    const { A, B, C, C1, N } = cap.roles,
      P = goal(B, C);
    if (!P || cycle.length !== 3) return [];
    const d = s.division(P);
    if (!d) return [];
    if (!s.ensureLength(A, B) || !s.ensureLength(A, C) || !s.ensureLength(B, C)) return [];
    s.add({ kind: 'metric.isosceles-altitude', vertex: A, a: B, b: C, midpoint: P }, [d, length(A, B), length(A, C), length(B, C)]);
    const face = s.carrier([B, C, C1]),
      ap = line(A, P),
      bc = line(B, C),
      vertical = line(C, C1);
    s.add({ kind: 'section.native-face', cycle: [B, C, C1, cap.roles.B1], plane: face });
    if (!s.contained(bc, face) || !s.contained(vertical, face) || !s.orthogonal(ap, vertical)) return [];
    for (const carrier of [bc, vertical]) s.add({ kind: 'incidence.definition', point: C, carrier: { kind: 'line', line: carrier } });
    s.add({ kind: 'perpendicular.two-directions', line: ap, first: bc, second: vertical, plane: face, intersection: C }, [
      orthogonal(ap, bc),
      orthogonal(ap, vertical),
      contained(bc, face),
      contained(vertical, face),
      { kind: 'on-line', point: C, line: bc },
      { kind: 'on-line', point: C, line: vertical },
    ]);
    if (!s.contained([P, N], face) || !s.pythagoras(C, P, N)) return [];
    s.add({ kind: 'perpendicular.plane-direction', normal: ap, line: line(P, N), plane: face }, [
      { kind: 'line-perp-plane', line: ap, plane: face },
      contained([P, N], face),
    ]);
    const triangle = cycle as Triple;
    s.add({ kind: 'area.right-triangle', triangle, rightVertex: P }, [orthogonal(ap, [P, N]), length(A, P), length(P, N)]);
    s.add({ kind: 'section.area-fan', cycle, triangles: [triangle] }, [convex(cycle), { kind: 'triangle-area-sq', triangle }]);
  } else if (cap.orbit === 'box-three-edge-trapezoid') {
    const { A, B, D, A1, D1, K, L, M } = cap.roles,
      P = goal(A, D);
    if (!P || cycle.length !== 4) return [];
    if (!s.pythagoras(D1, K, L) || !s.pythagoras(D, P, M)) return [];
    const t = geometry.share(K, A1, D1).t,
      dp = geometry.share(P, A, D),
      coincident = radEq(t, dp.t),
      K0 = coincident ? P : s.addAux({ kind: 'division', a: A, b: D, t }, 'K₀');
    if (!coincident && !s.construct(K0)) return [];
    const original = coincident ? dp : s.division(K0)!;
    geometry.register(original);
    const dk = geometry.share(K, A1, D1);
    for (const kind of ['parallel.midpoint-transfer', 'section.parallel-division-transfer'] as const)
      s.add({ kind, a: A1, b: D1, p: A, q: D, h: K, m: K0 }, [
        { kind: 'equal-directed-segments', first: [A1, D1], second: [A, D] },
        dk,
        original,
      ]);
    if (!s.ensureLength(A, A1)) return [];
    s.add({ kind: 'metric.equal-segment', first: line(A, A1), second: line(K, K0) }, [
      { kind: 'equal-directed-segments', first: [K, K0], second: [A1, A] },
      length(A, A1),
    ]);
    const bottom = geometry.plane([A, B, D]),
      vertical = line(K, K0);
    geometry.inPlane(K0, bottom);
    s.add({ kind: 'perpendicular.parallel-normal', normal: line(A, A1), line: vertical, plane: bottom }, [
      { kind: 'line-perp-plane', line: line(A, A1), plane: bottom },
      parallel(vertical, [A, A1]),
    ]);
    s.add({ kind: 'projection.foot-plane', point: K, foot: K0, plane: bottom }, [
      { kind: 'in-plane', point: K0, plane: bottom },
      { kind: 'line-perp-plane', line: vertical, plane: bottom },
    ]);
    let H = P;
    const carrier = line(P, M);
    geometry.contain(carrier, bottom);
    if (coincident) {
      s.add({ kind: 'perpendicular.plane-direction', normal: vertical, line: carrier, plane: bottom }, [
        { kind: 'line-perp-plane', line: vertical, plane: bottom },
        contained(carrier, bottom),
      ]);
    } else {
      const share = radDiv(radSub(t, RAD_ONE), radSub(dp.t, RAD_ONE));
      if (!share) return [];
      geometry.solveDivision({ point: K0, a: D, b: P }, share, [original, dp]);
      geometry.online(K0, [D, P]);
      if (!s.ensureLength(K0, P) || !s.ensureLength(D, M)) return [];
      const definition = { kind: 'foot-line' as const, point: K0, line: carrier };
      H = auxiliaryId(definition);
      s.auxiliaries[H] = { origin: 'auxiliary', definition, preferredName: 'H' };
      s.add({ kind: 'construction.foot-line', point: K0, line: carrier, foot: H }, [
        geometry.share(K0, D, P),
        { kind: 'on-line', point: P, line: line(A, D) },
      ]);
      geometry.noncollinearTriangle([D, P, M]);
      s.add({ kind: 'metric.right-triangle-offset-altitude', point: K0, a: P, b: M, right: D, foot: H }, [
        { kind: 'noncollinear', triangle: [D, P, M] },
        { kind: 'on-line', point: K0, line: [P, D] },
        orthogonal([D, P], [D, M]),
        { kind: 'foot-line', point: K0, line: carrier, foot: H },
        length(K0, P),
        length(D, M),
        length(P, M),
      ]);
      geometry.contain(carrier, bottom);
      s.add({ kind: 'incidence.point-on-contained-line', point: H, line: carrier, plane: bottom }, [
        { kind: 'on-line', point: H, line: carrier },
        contained(carrier, bottom),
      ]);
      s.add({ kind: 'incidence.line-in-plane', line: line(K0, H), plane: bottom }, [
        { kind: 'in-plane', point: K0, plane: bottom },
        { kind: 'in-plane', point: H, plane: bottom },
      ]);
      s.add({ kind: 'perpendicular.plane-direction', normal: vertical, line: line(K0, H), plane: bottom }, [
        { kind: 'line-perp-plane', line: vertical, plane: bottom },
        contained([K0, H], bottom),
      ]);
      s.add({ kind: 'metric.pythagoras', at: K0, a: K, b: H }, [orthogonal(vertical, [K0, H]), length(K, K0), length(K0, H)]);
      s.add({ kind: 'perpendicular.three', point: K, projection: K0, foot: H, plane: bottom, line: carrier }, [
        { kind: 'foot-plane', point: K, foot: K0, plane: bottom },
        { kind: 'in-plane', point: K0, plane: bottom },
        contained(carrier, bottom),
        { kind: 'foot-line', point: K0, line: carrier, foot: H },
      ]);
    }
    if (coincident) geometry.online(H, carrier);
    s.add({ kind: 'section.area-parallel-bases', cycle: cycle as Square, bases: [carrier, [K, L]], vertex: K, foot: H }, [
      convex(cycle),
      parallel(carrier, [K, L]),
      { kind: 'on-line', point: H, line: carrier },
      orthogonal([K, H], carrier),
      length(P, M),
      length(K, L),
      length(K, H),
    ]);
  } else if (cap.orbit === 'box-vertex-parallel-diagonal') {
    const { A, B, A1, C, D1, C1, M } = cap.roles,
      P = goal(A, B);
    if (!P || cycle.length !== 4) return [];
    const square: Square = [A1, M, C, P];
    shape(square);
    s.add({ kind: 'section.parallelogram', cycle: square }, [
      { kind: 'directed-scale', first: [C, P], second: [A1, M], scale: radNeg(RAD_ONE) },
    ]);
    if (!s.pythagoras(D1, A1, M) || !s.pythagoras(A, A1, P) || !s.pythagoras(B, A1, C) || !s.ensureLength(A, D1)) return [];
    s.add({ kind: 'parallel.midpoint-transfer', a: A, b: B, p: D1, q: C1, h: P, m: M }, [
      { kind: 'equal-directed-segments', first: [A, B], second: [D1, C1] },
      geometry.share(P, A, B),
      geometry.share(M, D1, C1),
    ]);
    s.add({ kind: 'metric.equal-segment', first: line(A, D1), second: line(P, M) }, [
      { kind: 'equal-directed-segments', first: [P, M], second: [A, D1] },
      length(A, D1),
    ]);
    s.add({ kind: 'section.shape', cycle: square, property: 'rhombus' }, [
      convex(square),
      { kind: 'shape', cycle: square, property: 'parallelogram' },
      length(A1, M),
      length(A1, P),
    ]);
    s.add({ kind: 'section.rhombus-diagonals', cycle: square }, [convex(square), { kind: 'shape', cycle: square, property: 'rhombus' }]);
    s.add({ kind: 'section.area-perpendicular-diagonals', cycle: square }, [
      convex(square),
      orthogonal([A1, C], [M, P]),
      length(A1, C),
      length(M, P),
    ]);
  } else {
    const { D1, A, A1, B, B1, C, C1 } = cap.roles,
      R = goal(C, C1),
      P = goal(B, B1),
      Q = goal(A, A1);
    if (!R || !P || !Q || cycle.length !== 4) return [];
    const square: Square = [D1, R, P, Q];
    s.add({ kind: 'section.scale-compose', first: [Q, P], via: [cap.roles.K, C], second: [D1, R] }, [
      { kind: 'directed-scale', first: [P, Q], second: [C, cap.roles.K], scale: RAD_ONE },
      { kind: 'directed-scale', first: [D1, R], second: [C, cap.roles.K], scale: radNeg(RAD_ONE) },
    ]);
    s.add({ kind: 'section.parallelogram', cycle: square }, [{ kind: 'directed-scale', first: [Q, P], second: [D1, R], scale: RAD_ONE }]);
    if (!s.pythagoras(C1, D1, R) || !s.pythagoras(B1, D1, P) || !s.ensureLength(B, C)) return [];
    const dp = geometry.share(P, B, B1),
      U = s.addAux({ kind: 'division', a: C, b: C1, t: dp.t }, 'U');
    if (!s.construct(U)) return [];
    const du = s.division(U)!;
    geometry.register(du);
    for (const kind of ['parallel.midpoint-transfer', 'section.parallel-division-transfer'] as const)
      s.add({ kind, a: B, b: B1, p: C, q: C1, h: P, m: U }, [{ kind: 'equal-directed-segments', first: [B, B1], second: [C, C1] }, dp, du]);
    s.add({ kind: 'metric.equal-segment', first: line(B, C), second: line(P, U) }, [
      { kind: 'equal-directed-segments', first: [P, U], second: [B, C] },
      length(B, C),
    ]);
    geometry.subparallel([R, U], [C, C1]);
    s.add({ kind: 'parallel.perpendicular-transfer', first: line(B, C), second: line(P, U), normal: line(C, C1) }, [
      parallel([B, C], [P, U]),
      orthogonal([B, C], [C, C1]),
    ]);
    s.add({ kind: 'parallel.perpendicular-transfer', first: line(C, C1), second: line(R, U), normal: line(P, U) }, [
      parallel([C, C1], [R, U]),
      orthogonal([C, C1], [P, U]),
    ]);
    if (!s.ensureLength(R, U)) return [];
    s.add({ kind: 'metric.pythagoras', at: U, a: P, b: R }, [orthogonal([U, P], [U, R]), length(P, U), length(U, R)]);
    s.add({ kind: 'section.area-parallelogram', cycle: square }, [
      convex(square),
      { kind: 'shape', cycle: square, property: 'parallelogram' },
      length(D1, R),
      length(R, P),
      length(D1, P),
    ]);
  }
  s.add({ kind: 'section.area-goal', plane: corner.question.plane, cycle }, [
    { kind: 'section-boundary', plane: corner.question.plane, cycle },
    { kind: 'polygon-area-sq', cycle },
  ]);
  const tail = s.demands.slice();
  s.demands.length = 0;
  for (const d of [...corner.demands, ...tail]) s.add(d.binding, d.facts);
  const goals = new Set(corner.goalCorners.map((g) => g.point));
  if (Object.keys(s.auxiliaries).filter((p) => !goals.has(p)).length > 3 || s.demands.length > 320) return [];
  return [
    immutable({
      ...corner,
      id: `${corner.id}.area`,
      auxiliaries: s.auxiliaries,
      planes: s.planes,
      demands: s.demands,
      ruleIds: [...new Set(s.demands.map((d) => d.binding.kind))],
    }),
  ];
}
