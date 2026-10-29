import { activeCompetitionScope } from '../claim/competitionScope';
import { pointPlaneSquareAxial } from './squareAxialGoals';
/** Source-role distance continuations with open metric, incidence and independence obligations. */
import { parseExact } from '../../math/parse';
import { RAD_ONE, radEq, radIsZero, radSub } from '../../math/rad';
import { canonicalLine, compare, planeId, stableKey } from '../claim/identity';
import { planeTriple } from '../claim/planes';
import { holds } from '../claim/truth';
import type { ClaimPattern, LineRef, ProofContext, ProofSnapshot, RuleRegistry, Square, Tetra, Triple } from '../claim/types';
import { boxCornerVolumeAxes } from '../rules/boxCornersVolume';
import { distanceScheme, contained, length, line, member, on, orthogonal } from '../planning/techniques/distanceSchemes';
import type { StructuralIndex } from '../planning/structure/types';
import {
  defineGoalTechnique,
  techniqueRoleKey,
  TECHNIQUE_LIMITS,
  type GoalTechnique,
  type TechniqueProposal,
  type TechniqueRole,
} from '../planning/techniques/types';
import { prepareProposedGoalPlans, prepareResumableGoalPlans } from '../planning/goalPlan';
import { proposeTechniques, TECHNIQUE_PROPOSAL_WORK } from '../planning/techniques/proposals';

const HALF = parseExact('1/2');
type Division = Extract<ClaimPattern, { kind: 'division' }>;
type Scheme = ReturnType<typeof distanceScheme>;
const distance = (point: string, plane: string): ClaimPattern => ({ kind: 'distance-sq', point, plane });
const targetTriangle = (snapshot: ProofSnapshot, plane: string) => {
  const triple = planeTriple(snapshot, plane);
  return triple;
};
function division(snapshot: ProofSnapshot, point: string): Division | null {
  const d = snapshot.points[point]?.definition;
  return d?.kind === 'division' || d?.kind === 'midpoint'
    ? { kind: 'division', point, a: d.a, b: d.b, t: d.kind === 'midpoint' ? HALF : d.t }
    : null;
}
const edges = (triangle: Triple): LineRef[] => triangle.map((point, i) => line(point, triangle[(i + 1) % 3]));
interface HeightRole {
  readonly apex: string;
  readonly base: Triple;
  readonly plane: Triple;
  readonly foot: string;
}
interface VolumeStep {
  readonly point: string;
  readonly a: string;
  readonly b: string;
  readonly fixed: Triple;
  readonly division: Division;
}
interface VolumeRole extends TechniqueRole {
  readonly zero?: true;
  readonly host: Tetra;
  readonly steps: readonly VolumeStep[];
  readonly height?: HeightRole;
  readonly right?: { readonly vertex: string; readonly ends: Triple };
  readonly box?: readonly [LineRef, LineRef, LineRef];
}
function supportedDistanceSource(index: StructuralIndex, point: string, plane: string): boolean {
  const native = new Set(index.structure.faces.flat()),
    visited = new Set<string>();
  const visit = (id: string): boolean => {
    if (native.has(id) || visited.has(id)) return true;
    visited.add(id);
    const record = index.base.points[id],
      d = record?.definition;
    if (record?.origin === 'auxiliary') return true;
    return !!d && (d.kind === 'midpoint' || d.kind === 'division') && visit(d.a) && visit(d.b);
  };
  const target = planeTriple(index.base, plane);
  return !!target && [point, ...target].every(visit);
}
function* supportingHeights(tetra: Tetra, index: StructuralIndex): Iterable<HeightRole> {
  const carriers = [
    ...new Map(
      [...index.structure.faces, ...index.structure.rings.map((r) => r.cycle)].map((c) => {
        const triple = [c[0], c[1], c[2]] as Triple;
        return [planeId(triple), triple] as const;
      }),
    ).values(),
  ];
  for (const apex of tetra) {
    const base = tetra.filter((p) => p !== apex) as unknown as Triple;
    for (const plane of carriers) {
      const members = index.pointsIn(plane);
      if (!base.every((p) => members.includes(p)) || members.includes(apex)) continue;
      const foot = index.foot(apex, plane);
      if (foot && foot !== apex) yield { apex, base, plane, foot };
    }
  }
}
/** Replacing an authored division is an OPEN volume theorem, not a prior volume calculation. */
function* volumeHosts(
  tetra: Tetra,
  index: StructuralIndex,
  steps: readonly VolumeStep[] = [],
  active = new Set<string>(),
): Iterable<{ host: Tetra; steps: readonly VolumeStep[] }> {
  const key = stableKey([...tetra].sort(compare));
  if (active.has(key)) return;
  const next = new Set(active).add(key);
  yield { host: tetra, steps };
  for (const point of tetra) {
    const d = division(index.base, point);
    if (!d) continue;
    const fixed = tetra.filter((p) => p !== point) as unknown as Triple;
    for (const [a, b] of [
      [d.a, d.b],
      [d.b, d.a],
    ]) {
      if (fixed.includes(b) || !index.pointsIn(fixed).includes(a)) continue;
      yield* volumeHosts([...fixed, b], index, [{ point, a, b, fixed, division: d }, ...steps], next);
    }
  }
}
function homotheticTarget(index: StructuralIndex, point: string, target: Triple): boolean {
  const ds = target.map((p) => division(index.base, p));
  if (ds.some((d) => !d)) return false;
  const apex = [ds[0]!.a, ds[0]!.b].find((p) => ds.every((d) => d!.a === p || d!.b === p));
  if (!apex) return false;
  const images = ds.map((d) => (d!.a === apex ? d!.b : d!.a)),
    shares = ds.map((d) => (d!.a === apex ? d!.t : radSub(RAD_ONE, d!.t)));
  return (
    (point === apex || images.includes(point)) &&
    new Set([apex, ...images, ...target]).size === 7 &&
    !radIsZero(shares[0]) &&
    !radEq(shares[0], RAD_ONE) &&
    shares.every((t) => radEq(t, shares[0])) &&
    [apex, ...images].every((p) => index.structure.faces.some((face) => face.includes(p))) &&
    [
      [0, 1],
      [0, 2],
      [1, 2],
    ].every(([a, b]) => index.structure.faces.some((face) => [apex, images[a], images[b]].every((p) => face.includes(p))))
  );
}
function* distanceVolumeHosts(
  point: string,
  target: Triple,
  index: StructuralIndex,
  steps: readonly VolumeStep[] = [],
  active = new Set<string>(),
): Iterable<{ host: Tetra; steps: readonly VolumeStep[] }> {
  if (active.has(point)) return;
  yield { host: [point, ...target], steps };
  const d = division(index.base, point);
  if (!d) return;
  const next = new Set(active).add(point);
  for (const [a, b] of [
    [d.a, d.b],
    [d.b, d.a],
  ]) {
    if (target.includes(b) || !index.pointsIn(target).includes(a)) continue;
    yield* distanceVolumeHosts(b, target, index, [{ point, a, b, fixed: target, division: d }, ...steps], next);
  }
}
function* independentVolumes(tetra: Tetra, index: StructuralIndex): Iterable<VolumeRole> {
  const target = tetra.slice(1) as unknown as Triple;
  const homothetic = homotheticTarget(index, tetra[0], target),
    native = new Set(index.structure.faces.flat());
  const hosts = homothetic ? volumeHosts(tetra, index) : distanceVolumeHosts(tetra[0], target, index);
  for (const { host, steps } of hosts) {
    if (homothetic && !host.every((point) => native.has(point))) continue;
    const box = boxCornerVolumeAxes(index.base, host);
    if (box) yield { key: techniqueRoleKey(stableKey(host), stableKey(steps), 'box'), constructions: 0, host, steps, box };
    for (const vertex of host) {
      const ends = host.filter((p) => p !== vertex) as unknown as Triple,
        axes = ends.map((p) => line(vertex, p));
      if (
        [
          [0, 1],
          [0, 2],
          [1, 2],
        ].every(([a, b]) => holds(index.base, { kind: 'orthogonal-directions', first: axes[a], second: axes[b] }))
      )
        yield {
          key: techniqueRoleKey(stableKey(host), stableKey(steps), 'right', vertex),
          constructions: 0,
          host,
          steps,
          right: { vertex, ends },
        };
    }
    const heights = [...supportingHeights(host, index)].sort(
      (a, b) => Number(index.virtual.has(a.foot)) - Number(index.virtual.has(b.foot)) || compare(stableKey(a), stableKey(b)),
    );
    for (const height of heights)
      yield {
        key: techniqueRoleKey(stableKey(host), stableKey(steps), height.apex, height.foot, planeId(height.plane)),
        constructions: index.virtual.has(height.foot) ? 1 : 0,
        host,
        steps,
        height,
      };
  }
}
function appendVolume(s: Scheme, role: VolumeRole): void {
  const host = { kind: 'tetra-volume-sq' as const, tetra: role.host };
  if (role.height) {
    const r = role.height,
      foot = s.objects.point(r.foot, 'O'),
      plane = s.objects.plane(r.plane),
      normal = s.normal(line(r.apex, foot), r.plane);
    s.add(host, { kind: 'volume.base-height', tetra: [r.apex, ...r.base], apex: r.apex, base: r.base, basePlane: plane, foot }, [
      { kind: 'triangle-area-sq', triangle: r.base },
      ...r.base.map((p) => member(p, plane)),
      member(foot, plane),
      normal,
      length(r.apex, foot),
    ]);
    s.segments.push(...edges(r.base), line(r.apex, foot));
  } else if (role.right) {
    const { vertex, ends } = role.right,
      axes = ends.map((p) => line(vertex, p));
    s.add(host, { kind: 'volume.trirectangular', vertex, ends }, [
      ...axes.map((a) => length(...a)),
      orthogonal(axes[0], axes[1]),
      orthogonal(axes[0], axes[2]),
      orthogonal(axes[1], axes[2]),
    ]);
    s.segments.push(...axes);
  } else if (role.box) {
    const [x, y, z] = role.box;
    s.add(host, { kind: 'volume.box-corners', tetra: role.host }, [
      orthogonal(x, y),
      orthogonal(x, z),
      orthogonal(y, z),
      length(...x),
      length(...y),
      length(...z),
    ]);
    s.segments.push(x, y, z);
  }
  let current = role.host;
  for (const step of role.steps) {
    const plane = s.objects.plane(step.fixed),
      target = [...step.fixed, step.point] as Tetra;
    s.add(
      { kind: 'tetra-volume-sq', tetra: target },
      { kind: 'volume.affine-scale', fixed: step.fixed, a: step.a, b: step.b, point: step.point },
      [step.division, member(step.a, plane), ...step.fixed.map((p) => member(p, plane)), { kind: 'tetra-volume-sq', tetra: current }],
    );
    current = target;
  }
}
/** Equal-share source divisions supply the same midline metric ancestry as the ordinary homothetic continuation. */
function appendMidlineArea(s: Scheme, index: StructuralIndex, triangle: Triple): ClaimPattern[] {
  const declared: ClaimPattern[] = [];
  for (const [p, q] of edges(triangle)) {
    const first = division(index.base, p),
      second = division(index.base, q);
    if (!first || !second) continue;
    const apex = [first.a, first.b].find((p) => p === second.a || p === second.b);
    if (!apex) continue;
    const a = first.a === apex ? first.b : first.a,
      b = second.a === apex ? second.b : second.a,
      t = first.a === apex ? first.t : radSub(RAD_ONE, first.t),
      u = second.a === apex ? second.t : radSub(RAD_ONE, second.t);
    if (a === b || radIsZero(t) || !radEq(t, u) || !index.structure.faces.some((face) => [apex, a, b].every((p) => face.includes(p))))
      continue;
    const scaled = { kind: 'directed-scale' as const, first: [p, q] as LineRef, second: [a, b] as LineRef, scale: t };
    s.add(scaled, { kind: 'section.thales-converse', apex, first: [a, b], second: [p, q] }, [
      { kind: 'noncollinear', triangle: [apex, a, b] },
      first,
      second,
    ]);
    s.add(length(p, q), { kind: 'section.scale-length', first: [p, q], second: [a, b] }, [scaled, length(a, b)]);
    s.segments.push(line(a, b));
    declared.push(length(p, q));
  }
  if (declared.length === 3) {
    const target = { kind: 'triangle-area-sq' as const, triangle };
    for (const kind of ['area.equilateral', 'area.heron'] as const)
      s.add(
        target,
        { kind, triangle },
        edges(triangle).map((edge) => length(...edge)),
      );
    declared.push(target);
  }
  return declared;
}
function appendAuthoredLength(s: Scheme, index: StructuralIndex, segment: LineRef): ClaimPattern | null {
  for (const point of segment) {
    const d = division(index.base, point),
      other = segment.find((p) => p !== point)!;
    if (!d || !(d.a === other || d.b === other)) continue;
    const target = length(...segment);
    s.add(target, { kind: 'metric.division-length', point, a: d.a, b: d.b }, [d, length(d.a, d.b)]);
    return target;
  }
  return null;
}
/** Includes source-plane supports whose triangle has authored centres or division points. */
export const pointPlaneIndependentVolume = defineGoalTechnique<VolumeRole>({
  language: 'goal-graph',
  id: 'point-plane.independent-volume',
  goals: ['distance-point-plane'],
  argument: 'volume',
  roles(goal, index) {
    const target = goal.kind === 'distance-point-plane' ? targetTriangle(index.base, goal.plane) : null;
    if (goal.kind !== 'distance-point-plane' || !target || !supportedDistanceSource(index, goal.point, goal.plane)) return [];
    if (index.pointsIn(goal.plane).includes(goal.point))
      return [
        { key: techniqueRoleKey('incidence', goal.point), constructions: 0, host: [goal.point, ...target] as Tetra, steps: [], zero: true },
      ];
    return new Set([goal.point, ...target]).size === 4 ? independentVolumes([goal.point, ...target], index) : [];
  },
  propose(goal, role, index, work) {
    if (goal.kind !== 'distance-point-plane') return null;
    const target = targetTriangle(index.base, goal.plane);
    if (!target) return null;
    const s = distanceScheme(index, work);
    if (role.zero) {
      appendDiagonalMembership(s, index, goal.point, goal.plane);
      const root = distance(goal.point, goal.plane);
      s.add(root, { kind: 'distance.zero', point: goal.point, plane: goal.plane }, [member(goal.point, goal.plane)]);
      return s.finish(root);
    }
    appendVolume(s, role);
    // A trirectangular host already supplies the complete corner frame for its lengths.
    // Target divisions keep their open parent metrics without enrolling unrelated solid corners.
    if (role.right) s.metricFrame(role.host);
    const declared = appendMidlineArea(s, index, target);
    for (const segment of s.segments) {
      const target = appendAuthoredLength(s, index, segment);
      if (target) declared.push(target);
    }
    const root = distance(goal.point, goal.plane);
    s.add(root, { kind: 'distance.from-volume', point: goal.point, plane: goal.plane, base: target }, [
      { kind: 'tetra-volume-sq', tetra: [goal.point, ...target] },
      { kind: 'triangle-area-sq', triangle: target },
      ...target.map((p) => member(p, goal.plane)),
    ]);
    s.segments.push(...edges(target));
    return { ...s.finish(root), declaredTargets: declared };
  },
});

interface ReflectionRole extends TechniqueRole {
  readonly cycle: Square;
  readonly apex: string;
}
function* reflectionRoles(point: string, plane: string, index: StructuralIndex): Iterable<ReflectionRole> {
  const target = planeTriple(index.base, plane);
  if (!target) return;
  for (const face of index.structure.faces) {
    if (face.length !== 4 || !face.includes(point)) continue;
    const at = face.indexOf(point),
      cycle = [0, 1, 2, 3].map((i) => face[(at + i) % 4]) as unknown as Square,
      [, b, c, d] = cycle;
    for (const native of index.structure.normals) {
      const normal = native.line.map((p) => index.canonical(p)) as unknown as LineRef;
      if (!normal.includes(c) || !face.every((p) => native.ring.includes(p))) continue;
      const apex = normal.find((p) => p !== c)!;
      if (![b, d, apex].every((p) => target.includes(p))) continue;
      yield { key: techniqueRoleKey(...cycle, apex), constructions: 3, cycle, apex };
    }
  }
}
function declareDiagonal(s: Scheme, cycle: Square, centre: string, plane: string) {
  const [a, b, c, d] = cycle,
    base = s.objects.plane([a, b, d]),
    shape = { kind: 'shape' as const, cycle, property: 'parallelogram' as const };
  s.add({ kind: 'convex-polygon', cycle }, { kind: 'section.native-face', cycle, plane: base }, []);
  s.add(shape, { kind: 'section.shape', cycle, property: 'parallelogram' }, [
    { kind: 'convex-polygon', cycle },
    { kind: 'parallel-directions', first: [a, b], second: [c, d] },
    { kind: 'parallel-directions', first: [b, c], second: [d, a] },
  ]);
  const old = { kind: 'division' as const, point: centre, a, b: c, t: HALF },
    across = { kind: 'division' as const, point: centre, a: b, b: d, t: HALF };
  s.add(across, { kind: 'section.diagonal-midpoints', cycle, point: centre }, [shape, old]);
  s.add(member(centre, plane), { kind: 'incidence.affine', point: centre, carrier: { kind: 'plane', plane } }, [
    across,
    member(b, plane),
    member(d, plane),
  ]);
  return { base, old, across };
}
function appendDiagonalMembership(s: Scheme, index: StructuralIndex, point: string, plane: string) {
  const d = division(index.base, point);
  if (!d || !radEq(d.t, HALF)) return;
  const target = new Set(index.pointsIn(plane));
  for (const face of index.structure.faces) {
    if (face.length !== 4) continue;
    const at = face.indexOf(d.a);
    if (at < 0 || face[(at + 2) % 4] !== d.b) continue;
    const cycle = [0, 1, 2, 3].map((i) => face[(at + i) % 4]) as unknown as Square;
    if (![cycle[1], cycle[3]].every((p) => target.has(p))) continue;
    declareDiagonal(s, cycle, point, plane);
  }
}
/** A central reflection and a perpendicular section share a checked diagonal midpoint. */
function appendReflection(s: Scheme, index: StructuralIndex, point: string, plane: string, r: ReflectionRole) {
  const [a, b, c, d] = r.cycle,
    apex = r.apex,
    o = s.objects.construct({ kind: 'midpoint', a, b: c }, 'O'),
    { base, old, across } = declareDiagonal(s, r.cycle, o, plane);
  const equal = index.equalSegments(line(c, b)).some((pair) => stableKey(canonicalLine(pair)) === stableKey(line(c, d)));
  let h: string;
  if (equal) {
    h = o;
    const binding = { kind: 'metric.isosceles-altitude' as const, vertex: c, a: b, b: d, midpoint: o },
      hypotheses = [across, length(c, b), length(c, d), length(b, d)];
    s.add(length(c, o), binding, hypotheses);
    s.add(orthogonal(line(c, o), line(b, d)), binding, hypotheses);
  } else {
    h = s.objects.construct({ kind: 'foot-line', point: c, line: line(b, d) }, 'H');
    s.add(length(c, h), { kind: 'metric.right-triangle-altitude', at: c, a: b, b: d, foot: h }, [
      orthogonal(line(c, b), line(c, d)),
      length(c, b),
      length(c, d),
      length(b, d),
      { kind: 'foot-line', point: c, line: line(b, d), foot: h },
    ]);
  }
  const section: [string, string, string] = [c, h, apex],
    sectionPlane = s.objects.plane(section),
    height = line(c, apex),
    radial = line(c, h),
    edge = line(b, d),
    heightNormal = s.normal(height, [a, b, d]);
  for (const carrier of [radial, edge])
    s.add(orthogonal(height, carrier), { kind: 'perpendicular.plane-direction', normal: height, line: carrier, plane: base }, [
      heightNormal,
      contained(carrier, base),
    ]);
  const normal = { kind: 'line-perp-plane' as const, line: edge, plane: sectionPlane };
  s.add(normal, { kind: 'perpendicular.two-directions', line: edge, first: radial, second: height, plane: sectionPlane, intersection: c }, [
    orthogonal(edge, radial),
    orthogonal(edge, height),
    contained(radial, sectionPlane),
    contained(height, sectionPlane),
    on(c, radial),
    on(c, height),
  ]);
  const trace = line(h, apex),
    f = s.objects.construct({ kind: 'foot-line', point: c, line: trace }, 'F'),
    altitude = line(c, f),
    planesPerpendicular = { kind: 'planes-perpendicular' as const, first: plane, second: sectionPlane },
    targetNormal = { kind: 'line-perp-plane' as const, line: altitude, plane };
  s.add(planesPerpendicular, { kind: 'perpendicular.planes', first: plane, second: sectionPlane, line: edge }, [
    contained(edge, plane),
    normal,
  ]);
  s.add(targetNormal, { kind: 'perpendicular.plane-section', first: sectionPlane, second: plane, edge: trace, line: altitude, at: f }, [
    planesPerpendicular,
    contained(trace, sectionPlane),
    contained(trace, plane),
    contained(altitude, sectionPlane),
    orthogonal(altitude, trace),
    on(f, trace),
    on(f, altitude),
  ]);
  s.add(length(h, apex), { kind: 'metric.pythagoras', at: c, a: h, b: apex }, [orthogonal(radial, height), length(c, h), length(c, apex)]);
  s.add(length(c, f), { kind: 'metric.right-triangle-altitude', at: c, a: h, b: apex, foot: f }, [
    orthogonal(radial, height),
    length(c, h),
    length(c, apex),
    length(h, apex),
    { kind: 'foot-line', point: c, line: trace, foot: f },
  ]);
  const measured = distance(c, plane);
  s.add(measured, { kind: 'distance.from-foot', point: c, plane, foot: f }, [
    { kind: 'foot-plane', point: c, plane, foot: f },
    length(c, f),
  ]);
  const equality = { kind: 'equal-plane-distances' as const, first: a, second: c, plane };
  s.add(equality, { kind: 'distance.central-symmetry', first: a, second: c, centre: o, plane }, [old, member(o, plane)]);
  s.add(distance(point, plane), { kind: 'distance.equal-transfer', point, other: c, plane }, [equality, measured]);
  s.metricFrame([...r.cycle, apex, o, h, f]);
  return [length(c, h), length(c, f), length(h, apex)];
}
export const pointPlaneReflectedSection = defineGoalTechnique<ReflectionRole>({
  language: 'goal-graph',
  id: 'point-plane.reflected-section',
  goals: ['distance-point-plane'],
  argument: 'geometry',
  roles: (goal, index) => (goal.kind === 'distance-point-plane' ? reflectionRoles(goal.point, goal.plane, index) : []),
  propose(goal, role, index, work) {
    if (goal.kind !== 'distance-point-plane') return null;
    const s = distanceScheme(index, work);
    const declaredTargets = appendReflection(s, index, goal.point, goal.plane, role);
    return { ...s.finish(distance(goal.point, goal.plane)), declaredTargets };
  },
});

function appendFootDistance(s: Scheme, index: StructuralIndex, point: string, plane: string, foot: string) {
  const carrier = line(point, foot),
    members = new Set(index.pointsIn(plane));
  const native = index.structure.normals.some(
    (n) =>
      (n.source === 'box-edge' || n.source === 'prism-lateral') &&
      stableKey(line(...(n.line.map((p) => index.canonical(p)) as [string, string]))) === stableKey(carrier) &&
      n.ring.every((p) => members.has(p)),
  );
  if (!native) {
    s.footDistance(point, plane, foot);
    return;
  }
  // The source definition owns this exact normal; no auxiliary two-direction witness is needed.
  s.add(distance(point, plane), { kind: 'distance.from-foot', point, plane, foot }, [
    { kind: 'foot-plane', point, plane, foot },
    length(point, foot),
  ]);
  s.segments.push(carrier);
}

interface AffineRole extends TechniqueRole {
  readonly textbook: boolean;
}
function appendDistance(
  s: Scheme,
  index: StructuralIndex,
  point: string,
  plane: string,
  textbook: boolean,
  active = new Set<string>(),
  declared: ClaimPattern[] = [],
) {
  if (active.has(point)) return;
  const next = new Set(active).add(point);
  appendDiagonalMembership(s, index, point, plane);
  if (index.pointsIn(plane).includes(point)) s.add(distance(point, plane), { kind: 'distance.zero', point, plane }, [member(point, plane)]);
  const foot = index.foot(point, plane);
  const sourceAxis =
    foot &&
    index.structure.normals.some(
      (n) =>
        stableKey(line(...(n.line.map((p) => index.canonical(p)) as [string, string]))) === stableKey(line(point, foot)) &&
        n.ring.every((p) => index.pointsIn(plane).includes(p)),
    );
  // A coincident structural midpoint does not replace the textbook image's own division definition.
  if (foot && foot !== point && (index.base.points[foot] || s.objects.auxiliaries[foot] || sourceAxis))
    appendFootDistance(s, index, point, plane, foot);
  for (const reflection of reflectionRoles(point, plane, index)) declared.push(...appendReflection(s, index, point, plane, reflection));
  const d = division(index.base, point);
  if (!d) return;
  for (const [a, b] of [
    [d.a, d.b],
    [d.b, d.a],
  ]) {
    if (!index.pointsIn(plane).includes(a)) continue;
    const f = index.foot(b, plane);
    const axialCentre =
      !!f &&
      index.structure.normals.some(
        (normal) =>
          normal.source === 'pyramid-axis' &&
          stableKey(line(...(normal.line.map((p) => index.canonical(p)) as [string, string]))) === stableKey(line(b, f)),
      );
    if (textbook && f && axialCentre) {
      const definition = index.virtual.get(f);
      if (definition?.kind === 'division')
        for (const parent of [definition.a, definition.b]) if (index.virtual.get(parent)?.kind === 'midpoint') s.objects.point(parent, 'N');
      s.objects.point(f, 'O');
    }
    appendDistance(s, index, b, plane, textbook, next, declared);
    s.add(distance(point, plane), { kind: 'distance.share-scale', point, a, b, plane }, [member(a, plane), d, distance(b, plane)]);
    if (!textbook || !f || f === a || f === b) continue;
    const named = s.objects.point(f, axialCentre ? 'O' : 'H'),
      share = d.a === a ? d.t : radSub(RAD_ONE, d.t),
      h = s.objects.construct({ kind: 'division', a, b: named, t: share }, axialCentre ? 'H' : 'K'),
      above = line(b, named),
      parallel = line(point, h);
    const image = { kind: 'division' as const, point: h, a, b: named, t: share };
    s.add(length(point, h), { kind: 'similarity.parallel-division', vertex: a, first: b, second: named, point, image: h }, [
      d,
      image,
      length(b, named),
    ]);
    s.add(
      { kind: 'line-perp-plane', line: parallel, plane },
      { kind: 'perpendicular.parallel-normal', line: parallel, normal: above, plane },
      [
        { kind: 'parallel-directions', first: parallel, second: above },
        { kind: 'line-perp-plane', line: above, plane },
      ],
    );
    s.add(distance(point, plane), { kind: 'distance.from-foot', point, plane, foot: h }, [
      { kind: 'foot-plane', point, plane, foot: h },
      length(point, h),
    ]);
  }
}
/** Authored signed shares retain OPEN parent distances and the independent similar-triangle rival. */
export const pointPlaneAffineGoals = defineGoalTechnique<AffineRole>({
  language: 'goal-graph',
  id: 'point-plane.affine-distance',
  goals: ['distance-point-plane'],
  argument: 'geometry',
  *roles(goal, index) {
    if (goal.kind !== 'distance-point-plane' || !supportedDistanceSource(index, goal.point, goal.plane)) return;
    if (!division(index.base, goal.point) && !index.foot(goal.point, goal.plane) && !index.pointsIn(goal.plane).includes(goal.point))
      return;
    yield { key: 'share', constructions: 0, textbook: false };
    if (division(index.base, goal.point)) yield { key: 'similar-triangles', constructions: 1, textbook: true };
  },
  propose(goal, r, index, work) {
    if (goal.kind !== 'distance-point-plane') return null;
    const s = distanceScheme(index, work);
    const declaredTargets: ClaimPattern[] = [];
    appendDistance(s, index, goal.point, goal.plane, r.textbook, new Set(), declaredTargets);
    if (!s.rows.length) return null;
    return { ...s.finish(distance(goal.point, goal.plane)), declaredTargets };
  },
});

function diagonalIncidence(point: string, plane: string, index: StructuralIndex): boolean {
  const d = division(index.base, point);
  if (!d || !radEq(d.t, HALF)) return false;
  const members = new Set(index.pointsIn(plane));
  return index.structure.faces.some((face) => {
    const at = face.indexOf(d.a);
    return face.length === 4 && at >= 0 && face[(at + 2) % 4] === d.b && members.has(face[(at + 1) % 4]) && members.has(face[(at + 3) % 4]);
  });
}
/** Ordinary remaining profiles retain their original enrollment; native owners use the complete catalogue above. */
export const pointPlaneOrdinaryVolume = defineGoalTechnique<VolumeRole>({
  ...pointPlaneIndependentVolume,
  id: 'point-plane.ordinary-volume',
  *roles(goal, index) {
    if (goal.kind !== 'distance-point-plane' || !supportedDistanceSource(index, goal.point, goal.plane)) return;
    const target = targetTriangle(index.base, goal.plane);
    if (!target) return;
    const general = index.structure.normals.some((n) => n.source === 'general-height');
    for (const role of pointPlaneIndependentVolume.roles(goal, index) as Iterable<VolumeRole>) {
      if (role.zero) {
        if (diagonalIncidence(goal.point, goal.plane, index)) yield role;
        continue;
      }
      if (general) {
        if (!role.steps.length && role.height && index.structure.faces.some((face) => role.height!.base.every((p) => face.includes(p))))
          yield role;
        continue;
      }
      if (role.box && !role.steps.length) {
        yield role;
        continue;
      }
      if (homotheticTarget(index, goal.point, target)) {
        yield role;
        continue;
      }
      const parent = role.host.find((p) => !target.includes(p));
      if (parent && [...reflectionRoles(parent, goal.plane, index)].length) yield role;
    }
  },
});
export const POINT_PLANE_ORDINARY_VOLUME_GOALS: readonly GoalTechnique[] = [pointPlaneOrdinaryVolume];

export const POINT_PLANE_REMAINING_GOALS: readonly GoalTechnique[] = [
  pointPlaneAffineGoals,
  pointPlaneReflectedSection,
  pointPlaneSquareAxial,
];
export const POINT_PLANE_VOLUME_GOALS: readonly GoalTechnique[] = [pointPlaneIndependentVolume];
/** One bounded admission of the family-owned geometry and independent-volume declarations. */
export function prepareRemainingPointPlanePlans(
  source: ProofSnapshot,
  point: string,
  plane: string,
  context: ProofContext,
  rules: RuleRegistry,
  materialize: (proposal: TechniqueProposal) => ProofSnapshot | null,
  reserved = 0,
  workLimit = TECHNIQUE_PROPOSAL_WORK,
) {
  if (activeCompetitionScope()?.generation)
    return prepareResumableGoalPlans(
      { kind: 'distance-point-plane', point, plane },
      source,
      context,
      rules,
      materialize,
      {
        publisher: { id: 'ordinary-point-plane', goalPolicy: 'point-plane-method', presentation: 'distance', requiredChapters: [] },
        constructors: { auxiliaries: 3, depth: 3, enumeration: 64 },
        expansionDepth: 6,
      },
      'distance',
      [...POINT_PLANE_REMAINING_GOALS, ...POINT_PLANE_ORDINARY_VOLUME_GOALS],
      context.method === 'synthetic' ? [context, { ...context, method: 'volume' }] : [context],
    );
  const goal = { kind: 'distance-point-plane' as const, point, plane },
    geometry =
      context.method === 'synthetic'
        ? proposeTechniques(goal, source, context, TECHNIQUE_LIMITS, workLimit, POINT_PLANE_REMAINING_GOALS)
        : null,
    volume = proposeTechniques(
      goal,
      source,
      { ...context, method: 'volume' },
      TECHNIQUE_LIMITS,
      Math.max(0, workLimit - (geometry?.workStage.examined ?? 0)),
      POINT_PLANE_ORDINARY_VOLUME_GOALS,
    );
  const proposed = geometry
    ? {
        ...geometry,
        proposals: [...geometry.proposals, ...volume.proposals],
        stage: {
          ...geometry.stage,
          examined: geometry.stage.examined + volume.stage.examined,
          generated: geometry.stage.generated + volume.stage.generated,
          capHit: geometry.stage.capHit || volume.stage.capHit,
        },
        workStage: {
          ...geometry.workStage,
          examined: geometry.workStage.examined + volume.workStage.examined,
          generated: geometry.workStage.generated + volume.workStage.generated,
          capHit: geometry.workStage.capHit || volume.workStage.capHit,
        },
      }
    : volume;
  return prepareProposedGoalPlans(
    proposed,
    source,
    context,
    rules,
    materialize,
    {
      publisher: { id: 'ordinary-point-plane', goalPolicy: 'point-plane-method', presentation: 'distance', requiredChapters: [] },
      constructors: { auxiliaries: 3, depth: 3, enumeration: 64 },
      expansionDepth: 6,
    },
    'distance',
    reserved,
  );
}
