/** The altitude of an edge-level pyramid section, through its actual base projection. */
import { RAD_ONE, radAdd, radDiv, radFromInt, radSign, radSub } from '../../math/rad';
import { immutable } from '../claim/identity';
import type { LineRef, ProofContext, ProofSnapshot, Square, Triple } from '../claim/types';
import type { ClaimDemand } from '../planning/demandTypes';
import { MetricSpine, lengthDemand as length, metricLine as line, orthogonalDemand as orthogonal } from '../planning/metricDemands';
import { SECTION_AUTHORITY, sectionCapability } from '../rules/sectionSources';
import type { SectionPlanRecipe } from './types';

const on = (point: string, carrier: LineRef): ClaimDemand => ({ kind: 'on-line', point, line: carrier });
const member = (point: string, plane: string): ClaimDemand => ({ kind: 'in-plane', point, plane });
const contained = (carrier: LineRef, plane: string): ClaimDemand => ({ kind: 'line-in-plane', line: carrier, plane });
const parallel = (first: LineRef, second: LineRef): ClaimDemand => ({ kind: 'parallel-directions', first, second });
const normal = (carrier: LineRef, plane: string): ClaimDemand => ({ kind: 'line-perp-plane', line: carrier, plane });
const nc = (triangle: Triple): ClaimDemand => ({ kind: 'noncollinear', triangle });

export function extendPyramidProjectedHeightRecipe(
  base: ProofSnapshot,
  context: ProofContext,
  corner: SectionPlanRecipe,
): SectionPlanRecipe | null {
  const cap = sectionCapability(base),
    f = base.figure;
  if (
    cap?.family !== 'parallel-face-section' ||
    cap.orbit !== 'pyramid-edge-level' ||
    f?.kind !== 'regular-pyramid' ||
    f.base.length !== 4 ||
    f.mode !== 'side-height' ||
    !SECTION_AUTHORITY.validate(base) ||
    corner.route ||
    !['synthetic', 'traces'].includes(context.method) ||
    corner.question.kind !== 'section' ||
    base.section?.kind !== 'section' ||
    corner.question.plane !== base.section.plane ||
    corner.cycle.length !== 4 ||
    corner.goalCorners.length !== 1
  )
    return null;
  const { A, B, C, D, S, K: M } = cap.roles,
    N = corner.goalCorners[0].point,
    boundary = corner.demands.find((d) => d.binding.kind === 'section.boundary'),
    division = boundary?.facts.find((d) => d.kind === 'division' && d.point === M);
  if (division?.kind !== 'division') return null;
  const t = division.a === S ? division.t : radSub(RAD_ONE, division.t);
  if (radSign(t) <= 0 || radSign(radSub(RAD_ONE, t)) <= 0) return null;
  const s = new MetricSpine(base),
    square: Square = [A, B, C, D],
    floor = f.basePlane;
  Object.assign(s.planes, corner.planes);
  Object.assign(s.auxiliaries, corner.auxiliaries);
  for (const d of corner.demands) s.add(d.binding, d.facts);
  // Keep O on the particular diagonal used below, independently of the template's lettering.
  const O = s.addAux({ kind: 'midpoint', a: A, b: C }, 'O');
  if (!s.construct(O)) return null;
  s.add({ kind: 'regular.centre', cycle: square, centre: O }, [{ kind: 'regular-polygon', cycle: square }, s.division(O)!]);
  s.add({ kind: 'pyramid.stated-height', apex: S, centre: O, base: floor }, [{ kind: 'polygon-centre', point: O, cycle: square }]);
  s.add({ kind: 'pyramid.height-direction', apex: S, centre: O, base: floor }, [{ kind: 'polygon-centre', point: O, cycle: square }]);
  const T = s.addAux({ kind: 'division', a: O, b: C, t }, 'T');
  if (!s.construct(T) || !s.membership(O, { kind: 'plane', plane: floor }) || !s.membership(T, { kind: 'plane', plane: floor }))
    return null;
  const td = s.division(T)!;
  // SOC is a real vertical triangle: O,C lie in the base and S lies outside it.
  s.add({ kind: 'position.native-outside', point: S, plane: floor, face: square });
  s.add({ kind: 'incidence.noncollinear-plane', triangle: [C, O, S], plane: floor }, [
    member(C, floor),
    member(O, floor),
    { kind: 'not-in-plane', point: S, plane: floor },
  ]);
  s.add({ kind: 'section.thales-converse', apex: C, first: [S, O], second: [M, T] }, [nc([C, S, O]), division, td]);
  const mt = line(M, T),
    so = line(S, O);
  s.add({ kind: 'section.scale-length', first: [M, T], second: [S, O] }, [
    { kind: 'directed-scale', first: [M, T], second: [S, O], scale: radSub(RAD_ONE, t) },
    length(S, O),
  ]);
  s.add({ kind: 'perpendicular.parallel-normal', line: mt, normal: so, plane: floor }, [parallel(mt, so), normal(so, floor)]);
  s.add({ kind: 'projection.foot-plane', point: M, plane: floor, foot: T }, [member(T, floor), normal(mt, floor)]);
  // AT = AO + OT: this is a checked composition of two directed divisions.
  const r = radDiv(radAdd(RAD_ONE, t), radFromInt(2))!;
  s.add(
    {
      kind: 'section.division-solve',
      equations: [
        { point: O, a: A, b: C },
        { point: T, a: O, b: C },
      ],
      target: { point: T, a: A, b: C },
    },
    [s.division(O)!, td],
  );
  const acDivision: ClaimDemand = { kind: 'division', point: T, a: A, b: C, t: r };
  for (const p of [A, C]) s.add({ kind: 'incidence.definition', point: p, carrier: { kind: 'line', line: line(A, C) } });
  s.add({ kind: 'incidence.affine', point: T, carrier: { kind: 'line', line: line(A, C) } }, [
    acDivision,
    on(A, line(A, C)),
    on(C, line(A, C)),
  ]);
  if (!s.contained(line(A, B), floor) || !s.contained(line(B, C), floor)) return null;
  s.add({ kind: 'section.direction-contained', line: line(B, C), plane: floor }, [contained(line(B, C), floor)]);
  s.add({ kind: 'section.noncollinear', cycle: square, triangle: [A, C, B] }, [{ kind: 'convex-polygon', cycle: square }]);
  s.add({ kind: 'section.nonparallel', first: line(A, B), second: line(B, C), triangle: [A, C, B] }, [nc([A, C, B])]);
  const definition = { kind: 'parallel-intersection' as const, through: T, direction: line(B, C), carrier: line(A, B) },
    H = s.addAux(definition, 'H');
  s.add(
    {
      kind: 'construction.parallel-intersection',
      point: H,
      through: T,
      direction: definition.direction,
      carrier: definition.carrier,
      plane: floor,
    },
    [
      member(T, floor),
      { kind: 'direction-in-plane', line: line(B, C), plane: floor },
      contained(line(A, B), floor),
      { kind: 'not-parallel-directions', first: line(A, B), second: line(B, C) },
    ],
  );
  s.add({ kind: 'section.thales', apex: A, first: [C, B], second: [T, H] }, [
    nc([A, C, B]),
    on(T, line(A, C)),
    on(H, line(A, B)),
    parallel([T, H], [C, B]),
    acDivision,
  ]);
  if (!s.ensureLength(A, B) || !s.ensureLength(B, C)) return null;
  s.add({ kind: 'section.scale-length', first: [T, H], second: [C, B] }, [
    { kind: 'directed-scale', first: [T, H], second: [C, B], scale: r },
    length(C, B),
  ]);
  s.add({ kind: 'parallel.perpendicular-transfer', first: line(B, C), second: line(T, H), normal: line(A, B) }, [
    parallel([T, H], [B, C]),
    orthogonal([B, C], [A, B]),
  ]);
  s.add({ kind: 'projection.foot-line', point: T, line: line(A, B), foot: H }, [on(H, line(A, B)), orthogonal([T, H], [A, B])]);
  s.add({ kind: 'perpendicular.three', point: M, projection: T, foot: H, plane: floor, line: line(A, B) }, [
    { kind: 'foot-plane', point: M, plane: floor, foot: T },
    member(T, floor),
    contained(line(A, B), floor),
    { kind: 'foot-line', point: T, line: line(A, B), foot: H },
  ]);
  s.add({ kind: 'incidence.line-in-plane', line: line(T, H), plane: floor }, [member(T, floor), member(H, floor)]);
  s.add({ kind: 'perpendicular.plane-direction', normal: mt, line: line(T, H), plane: floor }, [
    normal(mt, floor),
    contained(line(T, H), floor),
  ]);
  s.add({ kind: 'metric.pythagoras', at: T, a: M, b: H }, [orthogonal(mt, line(T, H)), length(M, T), length(T, H)]);
  s.add({ kind: 'section.scale-length', first: [M, N], second: [C, D] }, [
    { kind: 'directed-scale', first: [M, N], second: [C, D], scale: t },
    length(C, D),
  ]);
  if (!s.ensureLength(C, D)) return null;
  s.add({ kind: 'parallel.transitive', first: [M, N], via: [C, D], second: [A, B] }, [parallel([M, N], [C, D]), parallel([C, D], [A, B])]);
  const cycle = corner.cycle as Square;
  s.add({ kind: 'section.area-parallel-bases', cycle, bases: [line(A, B), line(M, N)], vertex: M, foot: H }, [
    { kind: 'convex-polygon', cycle },
    parallel([A, B], [M, N]),
    on(H, line(A, B)),
    orthogonal([M, H], [A, B]),
    length(A, B),
    length(M, N),
    length(M, H),
  ]);
  s.add({ kind: 'section.area-goal', plane: corner.question.plane, cycle }, [
    { kind: 'section-boundary', plane: corner.question.plane, cycle },
    { kind: 'polygon-area-sq', cycle },
  ]);
  if (s.demands.length > 320 || Object.keys(s.auxiliaries).filter((p) => p !== N).length > 3) return null;
  // The recipe adds no source facts and no macro theorem. Every leg and auxiliary is replayed and priced.
  return immutable({
    ...corner,
    id: `${corner.id}.projected-height`,
    planes: s.planes,
    auxiliaries: s.auxiliaries,
    demands: s.demands,
    ruleIds: [...new Set(s.demands.map((d) => d.binding.kind))],
  });
}
