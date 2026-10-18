import { figureFaces } from '../claim/sectionTruth';
/** Direct school sides of the retained MNKP section of a right trihedral tetrahedron. */
import { RAD_ONE, radDiv, radEq, radFromInt, radSign, radSub } from '../../math/rad';
import { factKey } from '../claim/identity';
import type { LineRef, Triple } from '../claim/types';
import type { ClaimDemand } from '../planning/demandTypes';
import { MetricSpine, lengthDemand as length, metricLine as line, orthogonalDemand as orthogonal } from '../planning/metricDemands';
import { appendGeneralHeight } from '../planning/generalMetric';
import type { SectionPlanRecipe } from './types';
type Roles = Readonly<Record<'A' | 'B' | 'C' | 'D' | 'M' | 'N' | 'K', string>>;
const HALF = radDiv(RAD_ONE, radFromInt(2))!;
const same = (a: LineRef, b: LineRef) =>
  factKey({ kind: 'on-line', point: 'x', line: a }) === factKey({ kind: 'on-line', point: 'x', line: b });
const parallel = (first: LineRef, second: LineRef): ClaimDemand => ({ kind: 'parallel-directions', first, second });
const on = (point: string, carrier: LineRef): ClaimDemand => ({ kind: 'on-line', point, line: carrier });
export function appendTetrahedronSectionAreaMetrics(s: MetricSpine, corner: SectionPlanRecipe, r: Roles): boolean {
  const f = s.base.figure,
    { A, B, C, D, M, N, K } = r;
  if (
    corner.cycle.length !== 4 ||
    f?.kind !== 'general-pyramid' ||
    f.templateId !== 'general-tetrahedron' ||
    f.base.kind !== 'triangle' ||
    f.base.given.mode !== 'sas' ||
    f.base.given.angle !== '90' ||
    f.vertical.foot.kind !== 'base-vertex' ||
    f.vertical.foot.point !== A ||
    f.apex !== D ||
    !f.base.cycle.includes(B) ||
    !f.base.cycle.includes(C)
  )
    return false;
  const sourceDivision = (point: string, a: string, b: string) => {
    const d = s.division(point);
    return d && same([d.a, d.b], [a, b]) ? { ...d, a, b, t: d.a === a ? d.t : radSub(RAD_ONE, d.t) } : null;
  };
  const dm = sourceDivision(M, A, B),
    dn = sourceDivision(N, B, C),
    dk = sourceDivision(K, C, D),
    P = corner.goalCorners.find((p) => same(p.edge, [A, D]))?.point;
  const dp = P && sourceDivision(P, A, D);
  if (!dm || !dn || !dk || !P || !dp || !radEq(dm.t, HALF) || !radEq(dk.t, HALF) || radSign(dn.t) <= 0 || radSign(radSub(HALF, dn.t)) <= 0)
    return false;
  for (const edge of [
    [A, B],
    [A, C],
    [A, D],
  ] as const)
    if (!s.ensureLength(...edge)) return false;
  const height = appendGeneralHeight(s);
  if (!height || height.apex !== D || height.foot !== A) return false;
  const base = height.plane,
    U = s.addAux({ kind: 'division', a: B, b: A, t: dn.t }, 'U'),
    V = s.addAux({ kind: 'midpoint', a: A, b: C }, 'V');
  if (!s.construct(U) || !s.construct(V)) return false;
  const du = s.division(U)!,
    dv = s.division(V)!;
  const noncollinear = (triangle: Triple) => {
    const cycle = figureFaces(f).find((face) => face.length === 3 && triangle.every((point) => face.includes(point)))!,
      plane = s.carrier(triangle);
    s.add({ kind: 'section.native-face', cycle, plane });
    s.add({ kind: 'section.noncollinear', cycle, triangle }, [{ kind: 'convex-polygon', cycle }]);
  };
  noncollinear([B, C, A]);
  noncollinear([C, A, D]);
  s.add({ kind: 'section.thales-converse', apex: B, first: [C, A], second: [N, U] }, [
    { kind: 'noncollinear', triangle: [B, C, A] },
    dn,
    du,
  ]);
  s.add({ kind: 'section.scale-length', first: [U, N], second: [A, C] }, [
    { kind: 'directed-scale', first: [N, U], second: [C, A], scale: dn.t },
    length(A, C),
  ]);
  s.add({ kind: 'metric.division-length', point: U, a: B, b: A }, [du, length(A, B)]);
  s.add({ kind: 'metric.division-length', point: V, a: A, b: C }, [dv, length(A, C)]);
  s.add({ kind: 'metric.division-length', point: M, a: A, b: B }, [dm, length(A, B)]);
  s.add({ kind: 'metric.division-length', point: P, a: A, b: D }, [dp, length(A, D)]);
  s.add({ kind: 'section.thales-converse', apex: C, first: [A, D], second: [V, K] }, [
    { kind: 'noncollinear', triangle: [C, A, D] },
    dv,
    dk,
  ]);
  s.add({ kind: 'section.scale-length', first: [V, K], second: [A, D] }, [
    { kind: 'directed-scale', first: [V, K], second: [A, D], scale: HALF },
    length(A, D),
  ]);
  const online = (point: string, carrier: LineRef, d?: Extract<ClaimDemand, { kind: 'division' }>) => {
    if (carrier.includes(point)) s.add({ kind: 'incidence.definition', point, carrier: { kind: 'line', line: line(...carrier) } });
    else {
      for (const end of carrier) s.add({ kind: 'incidence.definition', point: end, carrier: { kind: 'line', line: line(...carrier) } });
      if (!d) throw Error('An offset carrier requires its proved division');
      s.add({ kind: 'incidence.affine', point, carrier: { kind: 'line', line: line(...carrier) } }, [
        d,
        ...carrier.map((p) => on(p, line(...carrier))),
      ]);
    }
  };
  online(U, [A, B], du);
  online(V, [A, C], dv);
  online(P, [A, D], dp);
  if (!s.orthogonal([A, B], [A, C])) return false;
  s.add({ kind: 'parallel.perpendicular-transfer', first: line(A, C), second: line(U, N), normal: line(A, B) }, [
    parallel([U, N], [A, C]),
    orthogonal([A, C], [A, B]),
  ]);
  s.add({ kind: 'projection.foot-line', point: N, line: line(A, B), foot: U }, [on(U, line(A, B)), orthogonal([N, U], [A, B])]);
  s.add({ kind: 'metric.perpendicular-offset-length', corner: A, firstEnd: B, secondEnd: C, first: U, second: V, point: N }, [
    orthogonal([A, B], [A, C]),
    { kind: 'foot-line', point: N, line: line(A, B), foot: U },
    dv,
    { kind: 'directed-scale', first: [N, U], second: [C, A], scale: dn.t },
    length(A, U),
    length(A, V),
    length(U, N),
  ]);
  if (!s.ensureLength(M, U) || !s.parallelOnLine(line(M, U), line(A, B))) return false;
  s.add({ kind: 'parallel.perpendicular-transfer', first: line(A, B), second: line(M, U), normal: line(U, N) }, [
    parallel([M, U], [A, B]),
    orthogonal([A, B], [U, N]),
  ]);
  s.add({ kind: 'metric.pythagoras', at: U, a: M, b: N }, [orthogonal([U, M], [U, N]), length(U, M), length(U, N)]);
  if (!s.pythagoras(A, M, V)) return false;
  s.add({ kind: 'perpendicular.parallel-normal', normal: line(A, D), line: line(V, K), plane: base }, [
    { kind: 'line-perp-plane', line: line(A, D), plane: base },
    parallel([V, K], [A, D]),
  ]);
  for (const carrier of [line(N, V), line(M, V), line(A, C), line(A, B)]) {
    // Each segment lies in the original base; no new projected helper is constructed.
    if (!carrier.every((point) => s.membership(point, { kind: 'plane', plane: base }))) return false;
    s.add(
      { kind: 'incidence.line-in-plane', line: carrier, plane: base },
      carrier.map((point) => ({ kind: 'in-plane', point, plane: base })),
    );
    s.add({ kind: 'perpendicular.plane-direction', normal: line(V, K), line: carrier, plane: base }, [
      { kind: 'line-perp-plane', line: line(V, K), plane: base },
      { kind: 'line-in-plane', line: carrier, plane: base },
    ]);
  }
  s.add({ kind: 'metric.pythagoras', at: V, a: N, b: K }, [orthogonal([V, N], [V, K]), length(V, N), length(V, K)]);
  s.add({ kind: 'metric.pythagoras', at: V, a: M, b: K }, [orthogonal([V, M], [V, K]), length(V, M), length(V, K)]);
  s.add({ kind: 'projection.foot-line', point: K, line: line(A, C), foot: V }, [on(V, line(A, C)), orthogonal([K, V], [A, C])]);
  s.add({ kind: 'metric.perpendicular-offset-length', corner: A, firstEnd: C, secondEnd: D, first: V, second: P, point: K }, [
    orthogonal([A, C], [A, D]),
    { kind: 'foot-line', point: K, line: line(A, C), foot: V },
    dp,
    { kind: 'directed-scale', first: [V, K], second: [A, D], scale: HALF },
    length(A, V),
    length(A, P),
    length(V, K),
  ]);
  if (!s.contained(line(A, B), base)) return false;
  for (const carrier of [line(A, B), line(A, C)])
    s.add({ kind: 'perpendicular.plane-direction', normal: line(A, D), line: carrier, plane: base }, [
      { kind: 'line-perp-plane', line: line(A, D), plane: base },
      { kind: 'line-in-plane', line: carrier, plane: base },
    ]);
  if (!s.parallelOnLine(line(A, M), line(A, B))) return false;
  online(A, [A, D]);
  s.add({ kind: 'parallel.on-line', first: line(A, P), second: line(A, D) }, [on(A, line(A, D)), on(P, line(A, D))]);
  s.add({ kind: 'parallel.perpendicular-transfer', first: line(A, B), second: line(A, M), normal: line(A, D) }, [
    parallel([A, M], [A, B]),
    orthogonal([A, B], [A, D]),
  ]);
  s.add({ kind: 'parallel.perpendicular-transfer', first: line(A, D), second: line(A, P), normal: line(A, M) }, [
    parallel([A, P], [A, D]),
    orthogonal([A, D], [A, M]),
  ]);
  s.add({ kind: 'metric.pythagoras', at: A, a: M, b: P }, [orthogonal([A, M], [A, P]), length(A, M), length(A, P)]);
  const cycle = corner.cycle,
    triangles: Triple[] = [
      [cycle[0], cycle[1], cycle[2]],
      [cycle[0], cycle[2], cycle[3]],
    ];
  for (const triangle of triangles)
    s.add(
      { kind: 'area.heron', triangle },
      triangle.map((point, i) => length(point, triangle[(i + 1) % 3])),
    );
  s.add({ kind: 'section.area-fan', cycle, triangles }, [
    { kind: 'convex-polygon', cycle },
    ...triangles.map((triangle) => ({ kind: 'triangle-area-sq' as const, triangle })),
  ]);
  return Object.keys(s.auxiliaries).filter((id) => !corner.goalCorners.some((p) => p.point === id)).length <= 3;
}
