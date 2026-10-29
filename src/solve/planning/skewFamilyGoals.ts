import { parseExact } from '../../math/parse';
/** Family-owned open skew schemes; structural roles propose constructions, never measured prerequisites. */
import { radDiv, radIsZero } from '../../math/rad';
import { vAdd, vScale, vLenSq, vCross, vDot, vEq, vIsZero, vSub } from '../../math/vec3';
import { canonicalLine, planeId, stableKey } from '../claim/identity';
import type { ClaimPattern, LineRef, ProofSnapshot, Tetra, Triple } from '../claim/types';
import { structuralIndex } from './structure';
import type { StructuralIndex } from './structure/types';
import { distanceScheme, contained, length, line, member, on, orthogonal } from './techniques/distanceSchemes';
import { perpendicularRoles } from './techniques/skewPerpendicular';
import { pointPlane } from './techniques/pointPlane';
import { tetrahedronVolumeBaseHeight, tetrahedronBaseHeightRoles } from './techniques/tetrahedronVolume';
import { defineGoalTechnique, techniqueRoleKey, type GoalTechnique, type TechniqueGoal, type TechniqueRole } from './techniques/types';

const root = (first: LineRef, second: LineRef): ClaimPattern => ({ kind: 'distance-between-lines-sq', first, second });
const pair = (goal: Extract<TechniqueGoal, { kind: 'distance-lines' }>) =>
  [canonicalLine(goal.first), canonicalLine(goal.second)].sort((a, b) => stableKey(a).localeCompare(stableKey(b)));
const directions = (goal: Extract<TechniqueGoal, { kind: 'distance-lines' }>) => {
  const [first, second] = pair(goal);
  return [
    [first, second],
    [second, first],
  ] as const;
};
interface CommonRole extends TechniqueRole {
  readonly first: LineRef;
  readonly second: LineRef;
  readonly point: string;
}
/** Endpoints and the midpoint are the existing finite common-perpendicular construction orbit. */
export const skewCommonGoals = defineGoalTechnique<CommonRole>({
  language: 'goal-graph',
  id: 'skew.common-perpendicular',
  goals: ['distance-lines'],
  argument: 'geometry',
  *roles(goal, index) {
    if (goal.kind !== 'distance-lines') return;
    for (const [first, second] of directions(goal))
      for (const point of [...first, index.midpoint(...first)].filter((p): p is string => !!p)) {
        const foot = index.footOnLine(point, second);
        if (foot === point) continue;
        // Exact geometry only selects an admissible perpendicular candidate; its theorem stays OPEN.
        const p = index.position(point),
          a = index.position(first[0]),
          b = index.position(first[1]),
          c = index.position(second[0]),
          d = index.position(second[1]);
        if (!p || !a || !b || !c || !d) continue;
        const direction = vSub(d, c),
          share = radDiv(vDot(vSub(p, c), direction), vLenSq(direction));
        if (!share) continue;
        const q = foot ? index.position(foot) : vAdd(c, vScale(direction, share));
        if (!q || vEq(p, q) || !radIsZero(vDot(vSub(q, p), vSub(b, a)))) continue;
        yield { key: techniqueRoleKey(...first, ...second, point), constructions: index.virtual.has(point) ? 2 : 1, first, second, point };
      }
  },
  propose(goal, r, index, work) {
    if (goal.kind !== 'distance-lines') return null;
    const s = distanceScheme(index, work),
      p = s.objects.point(r.point, 'M'),
      q = s.altitude(p, r.second),
      dropped = line(p, q);
    const end = r.first.find((id) => id !== p)!;
    const leg = line(p, end);
    s.add(orthogonal(dropped, leg), { kind: 'metric.pythagoras-converse', at: p, a: q, b: end }, [
      length(p, q),
      length(p, end),
      length(q, end),
    ]);
    s.add(orthogonal(dropped, r.first), { kind: 'parallel.perpendicular-transfer', first: leg, second: r.first, normal: dropped }, [
      { kind: 'parallel-directions', first: leg, second: r.first },
      orthogonal(dropped, leg),
    ]);
    const target = root(goal.first, goal.second);
    s.add(target, { kind: 'distance.lines-common-perpendicular', first: r.first, second: r.second, p, q }, [
      on(p, r.first),
      on(q, r.second),
      length(p, q),
      orthogonal(dropped, r.first),
      orthogonal(dropped, r.second),
    ]);
    s.segments.push(leg, line(q, end));
    return s.finish(target);
  },
});

interface AxialRole extends TechniqueRole {
  readonly first: LineRef;
  readonly second: LineRef;
  readonly c: string;
  readonly apex: string;
  readonly cycle: Triple;
}
function declareTriangularAxis(s: ReturnType<typeof distanceScheme>, r: AxialRole) {
  const [a, b] = r.first,
    c = r.c,
    apex = r.apex;
  const m = s.objects.construct({ kind: 'midpoint', a, b }, 'M'),
    o = s.objects.construct({ kind: 'division', a: c, b: m, t: parseExact('2/3') }, 'O');
  const base = s.objects.plane(r.cycle),
    axial = s.objects.plane([c, m, apex]),
    height = line(apex, o),
    median = line(c, m),
    centre = { kind: 'polygon-centre' as const, point: o, cycle: r.cycle },
    heightNormal = { kind: 'line-perp-plane' as const, line: height, plane: base };
  s.add(heightNormal, { kind: 'pyramid.height-direction', apex, centre: o, base }, [centre]);
  s.add(length(apex, o), { kind: 'pyramid.stated-height', apex, centre: o, base }, [centre]);
  const iso = { kind: 'metric.isosceles-altitude' as const, vertex: c, a, b, midpoint: m },
    hypotheses: ClaimPattern[] = [{ kind: 'division', point: m, a, b, t: parseExact('1/2') }, length(c, a), length(c, b), length(a, b)];
  s.add(length(c, m), iso, hypotheses);
  s.add(orthogonal(median, r.first), iso, hypotheses);
  for (const point of [c, m])
    s.add(length(o, point), { kind: 'metric.division-length', point: o, a: c, b: m }, [
      { kind: 'division', point: o, a: c, b: m, t: parseExact('2/3') },
      length(c, m),
    ]);
  for (const carrier of [median, r.first])
    s.add(orthogonal(height, carrier), { kind: 'perpendicular.plane-direction', normal: height, line: carrier, plane: base }, [
      heightNormal,
      contained(carrier, base),
    ]);
  const normal = { kind: 'line-perp-plane' as const, line: r.first, plane: axial };
  s.add(normal, { kind: 'perpendicular.two-directions', line: r.first, first: median, second: height, plane: axial, intersection: o }, [
    orthogonal(r.first, median),
    orthogonal(r.first, height),
    contained(median, axial),
    contained(height, axial),
    on(o, median),
    on(o, height),
  ]);
  return { m, o, base, axial, height, normal, heightNormal };
}
/** The regular triangular base supplies a shared median and centre before the two-direction criterion. */
export const skewTriangularAxisGoals = defineGoalTechnique<AxialRole>({
  language: 'goal-graph',
  id: 'skew.triangular-axis',
  goals: ['distance-lines'],
  argument: 'geometry',
  *roles(goal, index) {
    if (goal.kind !== 'distance-lines') return;
    for (const [first, second] of directions(goal))
      for (const ring of index.structure.rings) {
        if (!ring.regular || ring.cycle.length !== 3 || !first.every((p) => ring.cycle.includes(p))) continue;
        const c = ring.cycle.find((p) => !first.includes(p))!,
          apex = second.find((p) => p !== c);
        if (
          !apex ||
          !second.includes(c) ||
          !index.structure.normals.some((n) => n.ring.every((p) => ring.cycle.includes(p)) && n.line.includes(apex))
        )
          continue;
        yield { key: techniqueRoleKey(...first, ...second), constructions: 3, first, second, c, apex, cycle: ring.cycle as Triple };
      }
  },
  propose(goal, r, index, work) {
    if (goal.kind !== 'distance-lines') return null;
    const s = distanceScheme(index, work),
      [a, b] = r.first,
      c = r.c,
      apex = r.apex;
    const { m, o, axial, normal } = declareTriangularAxis(s, r);
    const q = s.altitude(m, r.second),
      dropped = line(m, q);
    s.add(orthogonal(r.first, dropped), { kind: 'perpendicular.plane-direction', normal: r.first, line: dropped, plane: axial }, [
      normal,
      contained(dropped, axial),
    ]);
    const target = root(goal.first, goal.second);
    s.add(target, { kind: 'distance.lines-common-perpendicular', first: r.first, second: r.second, p: m, q }, [
      on(m, r.first),
      on(q, r.second),
      length(m, q),
      orthogonal(dropped, r.first),
      orthogonal(dropped, r.second),
    ]);
    s.metricFrame([a, b, c, apex, m, o, q]);
    return s.finish(target);
  },
});

interface EqualEdgeRole extends TechniqueRole {
  readonly first: LineRef;
  readonly second: LineRef;
}
function* equalEdgeRoles(goal: TechniqueGoal, index: StructuralIndex): Iterable<EqualEdgeRole> {
  if (goal.kind !== 'distance-lines') return;
  const [first, second] = pair(goal),
    vertices = [...first, ...second];
  if (
    index.structure.faces.length !== 4 ||
    !index.structure.faces.every(
      (face) =>
        face.length === 3 &&
        face.every((p) => vertices.includes(p)) &&
        index.structure.rings.some((r) => r.regular && r.cycle.length === 3 && r.cycle.every((p) => face.includes(p))),
    )
  )
    return;
  yield { key: techniqueRoleKey(...first, ...second), constructions: 2, first, second };
}
function equalArmFrame(s: ReturnType<typeof distanceScheme>, first: LineRef, second: LineRef) {
  const [a, b] = first,
    [c, d] = second,
    m = s.objects.construct({ kind: 'midpoint', a, b }, 'M'),
    axial = s.objects.plane([c, m, d]);
  const declared: ClaimPattern[] = [];
  for (const vertex of [c, d]) {
    const med = line(vertex, m),
      hypotheses: ClaimPattern[] = [
        { kind: 'division', point: m, a, b, t: parseExact('1/2') },
        length(vertex, a),
        length(vertex, b),
        length(a, b),
      ],
      binding = { kind: 'metric.isosceles-altitude' as const, vertex, a, b, midpoint: m };
    s.add(length(vertex, m), binding, hypotheses);
    s.add(orthogonal(med, first), binding, hypotheses);
    declared.push(length(vertex, m), orthogonal(med, first));
  }
  const normal = { kind: 'line-perp-plane' as const, line: first, plane: axial };
  s.add(
    normal,
    { kind: 'perpendicular.two-directions', line: first, first: line(c, m), second: line(d, m), plane: axial, intersection: m },
    [
      orthogonal(first, line(c, m)),
      orthogonal(first, line(d, m)),
      contained(line(c, m), axial),
      contained(line(d, m), axial),
      on(m, line(c, m)),
      on(m, line(d, m)),
    ],
  );
  return { a, b, c, d, m, axial, normal, declared };
}
export const skewEqualEdgeGoals = defineGoalTechnique<EqualEdgeRole>({
  language: 'goal-graph',
  id: 'skew.equal-edge-medians',
  goals: ['distance-lines'],
  argument: 'geometry',
  roles: equalEdgeRoles,
  propose(goal, r, index, work) {
    if (goal.kind !== 'distance-lines') return null;
    const s = distanceScheme(index, work),
      { a, b, c, d, m, axial, normal, declared } = equalArmFrame(s, r.first, r.second),
      n = s.objects.construct({ kind: 'midpoint', a: c, b: d }, 'N'),
      dropped = line(m, n),
      hypotheses: ClaimPattern[] = [
        { kind: 'division', point: n, a: c, b: d, t: parseExact('1/2') },
        length(m, c),
        length(m, d),
        length(c, d),
      ],
      binding = { kind: 'metric.isosceles-altitude' as const, vertex: m, a: c, b: d, midpoint: n };
    s.add(length(m, n), binding, hypotheses);
    s.add(orthogonal(dropped, r.second), binding, hypotheses);
    s.add(orthogonal(dropped, r.first), { kind: 'perpendicular.plane-direction', normal: r.first, line: dropped, plane: axial }, [
      normal,
      contained(dropped, axial),
    ]);
    const target = root(r.first, r.second);
    s.add(target, { kind: 'distance.lines-common-perpendicular', first: r.first, second: r.second, p: m, q: n }, [
      on(m, r.first),
      on(n, r.second),
      length(m, n),
      orthogonal(dropped, r.first),
      orthogonal(dropped, r.second),
    ]);
    s.metricFrame([a, b, c, d, m, n]);
    return { ...s.finish(target), declaredTargets: [...declared, length(m, n), orthogonal(dropped, r.second)] };
  },
});
export const skewEqualEdgeVolumeGoals = defineGoalTechnique<EqualEdgeRole>({
  language: 'goal-graph',
  id: 'skew.equal-edge-volume',
  goals: ['distance-lines'],
  argument: 'volume',
  roles: equalEdgeRoles,
  propose(goal, r, index, work) {
    if (goal.kind !== 'distance-lines') return null;
    const s = distanceScheme(index, work),
      { a, b, c, d, m, axial, normal, declared } = equalArmFrame(s, r.first, r.second),
      o = s.objects.construct({ kind: 'division', a: c, b: m, t: parseExact('2/3') }, 'O'),
      triangle = [a, b, c] as Triple,
      base = s.objects.plane(triangle),
      centre = { kind: 'polygon-centre' as const, point: o, cycle: triangle },
      height = line(d, o),
      radial = line(c, o),
      heightNormal = { kind: 'line-perp-plane' as const, line: height, plane: base },
      tetra = [a, b, c, d] as Tetra;
    s.add(centre, { kind: 'regular.centre', cycle: triangle, centre: o, medianMidpoint: m }, [
      { kind: 'regular-polygon', cycle: triangle },
      { kind: 'division', point: m, a, b, t: parseExact('1/2') },
      { kind: 'division', point: o, a: c, b: m, t: parseExact('2/3') },
    ]);
    s.add(heightNormal, { kind: 'pyramid.height-direction', apex: d, centre: o, base }, [centre]);
    s.add(length(c, o), { kind: 'metric.division-length', point: o, a: c, b: m }, [
      { kind: 'division', point: o, a: c, b: m, t: parseExact('2/3') },
      length(c, m),
    ]);
    s.add(orthogonal(height, radial), { kind: 'perpendicular.plane-direction', normal: height, line: radial, plane: base }, [
      heightNormal,
      contained(radial, base),
    ]);
    s.add(length(d, o), { kind: 'metric.pythagoras-leg', at: o, a: c, b: d }, [orthogonal(radial, height), length(o, c), length(c, d)]);
    s.add({ kind: 'triangle-area-sq', triangle }, { kind: 'area.equilateral', triangle }, [length(a, b), length(b, c), length(c, a)]);
    const volume = { kind: 'tetra-volume-sq' as const, tetra };
    s.add(volume, { kind: 'volume.base-height', tetra: [d, ...triangle], apex: d, base: triangle, basePlane: base, foot: o }, [
      { kind: 'triangle-area-sq', triangle },
      ...triangle.map((p) => member(p, base)),
      member(o, base),
      heightNormal,
      length(d, o),
    ]);
    s.add(orthogonal(r.first, r.second), { kind: 'perpendicular.plane-direction', normal: r.first, line: r.second, plane: axial }, [
      normal,
      contained(r.second, axial),
    ]);
    const angle = { kind: 'angle' as const, target: { kind: 'lines' as const, first: r.first, second: r.second } };
    s.add(angle, { kind: 'angle.lines-directions', first: r.first, second: r.second }, [orthogonal(r.first, r.second)]);
    const target = root(r.first, r.second);
    s.add(target, { kind: 'distance.lines-volume', first: r.first, second: r.second }, [
      volume,
      length(...r.first),
      length(...r.second),
      angle,
    ]);
    s.metricFrame([a, b, c, d, m, o]);
    return { ...s.finish(target), declaredTargets: [...declared, length(c, o), length(d, o), { kind: 'triangle-area-sq', triangle }] };
  },
});

interface VolumeRole extends TechniqueRole {
  readonly role?: TechniqueRole;
  readonly axial?: AxialRole;
}
/** An independently obtained endpoint tetrahedron volume and an OPEN angle give the line distance. */
export const skewVolumeGoals = defineGoalTechnique<VolumeRole>({
  language: 'goal-graph',
  id: 'skew.independent-volume',
  goals: ['distance-lines'],
  argument: 'volume',
  *roles(goal, index) {
    if (goal.kind !== 'distance-lines') return;
    const [first, second] = pair(goal),
      tetra = [...first, ...second] as Tetra;
    const axial = [...skewTriangularAxisGoals.roles(goal, index)] as AxialRole[];
    if (axial.length) {
      for (const role of axial) yield { key: role.key, constructions: 2, axial: role };
      return;
    }
    for (const role of tetrahedronBaseHeightRoles(tetra, index)) yield { key: role.key, constructions: role.constructions, role };
  },
  propose(goal, r, index, work) {
    if (goal.kind !== 'distance-lines') return null;
    const [first, second] = pair(goal),
      tetra = [...first, ...second] as Tetra;
    if (r.axial) {
      const s = distanceScheme(index, work),
        r0 = r.axial,
        { m, o, base, axial, heightNormal, normal } = declareTriangularAxis(s, r0);
      const angle = { kind: 'angle' as const, target: { kind: 'lines' as const, first, second } };
      s.add(orthogonal(r0.first, r0.second), { kind: 'perpendicular.plane-direction', normal: r0.first, line: r0.second, plane: axial }, [
        normal,
        contained(r0.second, axial),
      ]);
      s.add(angle, { kind: 'angle.lines-directions', first, second }, [orthogonal(first, second)]);
      const triangle = r0.cycle,
        volume = { kind: 'tetra-volume-sq' as const, tetra };
      s.add({ kind: 'triangle-area-sq', triangle }, { kind: 'area.equilateral', triangle }, [
        length(triangle[0], triangle[1]),
        length(triangle[1], triangle[2]),
        length(triangle[2], triangle[0]),
      ]);
      s.add(
        volume,
        { kind: 'volume.base-height', tetra: [r0.apex, ...triangle], apex: r0.apex, base: triangle, basePlane: base, foot: o },
        [
          { kind: 'triangle-area-sq', triangle },
          ...triangle.map((p) => member(p, base)),
          member(o, base),
          heightNormal,
          length(r0.apex, o),
        ],
      );
      const target = root(first, second);
      s.add(target, { kind: 'distance.lines-volume', first, second }, [volume, length(...first), length(...second), angle]);
      s.metricFrame([...tetra, m, o]);
      const proposal = s.finish(target);
      return { ...proposal, formulaTargets: [...(proposal.formulaTargets ?? []), length(r0.c, m), length(o, r0.c), length(o, m)] };
    }
    if (!r.role) return null;
    const volume = tetrahedronVolumeBaseHeight.propose({ kind: 'tetra-volume', tetra }, r.role, index, work);
    if (!volume) return null;
    const s = distanceScheme(index, work),
      angle = { kind: 'angle' as const, target: { kind: 'lines' as const, first, second } };
    // A normal to a containing plane proves the right angle without measuring the common perpendicular.
    for (const witness of perpendicularRoles(first, second, index)) {
      const plane = s.objects.plane(witness.plane);
      s.normal(witness.normal, witness.plane);
      s.add(
        orthogonal(witness.normal, witness.carrier),
        { kind: 'perpendicular.plane-direction', normal: witness.normal, line: witness.carrier, plane },
        [{ kind: 'line-perp-plane', line: witness.normal, plane }, contained(witness.carrier, plane)],
      );
    }
    s.add(angle, { kind: 'angle.lines-directions', first, second }, [orthogonal(first, second)]);
    // A native parallel segment transports the second direction to a triangle at an endpoint of the first.
    for (const [one, two] of directions(goal))
      for (const at of one)
        for (const from of two)
          for (const to of two) {
            if (from === to) continue;
            const a = one.find((p) => p !== at)!;
            for (const b of index.domain) {
              if (!work.spend()) return null;
              if (b === at || b === a) continue;
              const positions = [at, b, from, to].map((p) => index.position(p));
              if (positions.some((p) => !p) || !vEq(vSub(positions[1]!, positions[0]!), vSub(positions[3]!, positions[2]!))) continue;
              const transport = { kind: 'equal-directed-segments' as const, first: [at, b] as LineRef, second: [from, to] as LineRef };
              const cycle = [at, from, to, b] as const;
              s.add(transport, { kind: 'section.parallelogram', cycle }, [
                { kind: 'equal-directed-segments', first: [at, from], second: [b, to] },
              ]);
              s.add(angle, { kind: 'angle.lines', first: one, second: two, at, a, b }, [
                transport,
                { kind: 'angle', target: { kind: 'rays', at, first: a, second: b } },
              ]);
              s.segments.push(line(at, a), line(at, b), line(a, b));
            }
          }
    const target = root(first, second);
    s.add(target, { kind: 'distance.lines-volume', first, second }, [
      { kind: 'tetra-volume-sq', tetra },
      length(...first),
      length(...second),
      angle,
    ]);
    const proposal = s.finish(target);
    return {
      ...proposal,
      auxiliaries: { ...volume.auxiliaries, ...proposal.auxiliaries },
      planes: { ...volume.planes, ...proposal.planes },
      rows: [...volume.rows, ...proposal.rows],
      normalGoals: [...(volume.normalGoals ?? []), ...(proposal.normalGoals ?? [])],
      metricFrame: [...new Set([...(volume.metricFrame ?? []), ...(proposal.metricFrame ?? []), ...tetra])],
    };
  },
});

interface PlaneRole extends TechniqueRole {
  readonly first: LineRef;
  readonly second: LineRef;
  readonly carrier: LineRef;
  readonly triple: Triple;
  readonly point: string;
  readonly technique: GoalTechnique;
  readonly role: TechniqueRole;
  readonly volume: boolean;
}
function planeIndex(index: StructuralIndex, triple: Triple): StructuralIndex {
  const id = planeId(triple);
  return structuralIndex({ ...index.base, planes: { ...index.base.planes, [id]: { triple } } } as ProofSnapshot);
}
function* planeRoles(
  goal: Extract<TechniqueGoal, { kind: 'distance-lines' }>,
  index: StructuralIndex,
  volume: boolean,
): Iterable<PlaneRole> {
  for (const [first, second] of directions(goal))
    for (const p of first)
      for (const d of index.domain) {
        if (first.includes(d)) continue;
        const positions = [p, d, ...second].map((point) => index.position(point));
        if (positions.some((p) => !p) || !vIsZero(vCross(vSub(positions[1]!, positions[0]!), vSub(positions[3]!, positions[2]!)))) continue;
        const triple = [...first, d] as Triple,
          plane = planeId(triple),
          carrier = line(p, d),
          staged = planeIndex(index, triple);
        for (const point of second) {
          const technique = volume ? tetrahedronVolumeBaseHeight : pointPlane;
          const request: TechniqueGoal = volume
            ? { kind: 'tetra-volume', tetra: [point, ...triple] }
            : { kind: 'distance-point-plane', point, plane };
          for (const role of volume
            ? tetrahedronBaseHeightRoles((request as Extract<TechniqueGoal, { kind: 'tetra-volume' }>).tetra, staged)
            : technique.roles(request, staged))
            yield {
              key: techniqueRoleKey(...first, ...second, ...triple, point, role.key),
              constructions: role.constructions,
              first,
              second,
              carrier,
              triple,
              point,
              technique,
              role,
              volume,
            };
        }
      }
}
function parallelPlaneGoals(volume: boolean): GoalTechnique {
  return defineGoalTechnique<PlaneRole>({
    language: 'goal-graph',
    id: volume ? 'skew.parallel-plane-volume' : 'skew.parallel-plane-projection',
    goals: ['distance-lines'],
    argument: 'geometry',
    roles: (goal, index) => (goal.kind === 'distance-lines' ? planeRoles(goal, index, volume) : []),
    propose(goal, r, index, work) {
      if (goal.kind !== 'distance-lines') return null;
      const staged = planeIndex(index, r.triple),
        plane = planeId(r.triple),
        tetra = [r.point, ...r.triple] as Tetra;
      const request: TechniqueGoal = volume ? { kind: 'tetra-volume', tetra } : { kind: 'distance-point-plane', point: r.point, plane };
      const continuation = r.technique.propose(request, r.role, staged, work);
      if (!continuation) return null;
      const s = distanceScheme(staged, work),
        distance = { kind: 'distance-sq' as const, point: r.point, plane };
      Object.assign(s.objects.planes, { [plane]: { triple: r.triple } });
      if (volume)
        s.add(distance, { kind: 'distance.from-volume', point: r.point, plane, base: r.triple }, [
          { kind: 'tetra-volume-sq', tetra },
          { kind: 'triangle-area-sq', triangle: r.triple },
          ...r.triple.map((p) => member(p, plane)),
        ]);
      s.parallel(r.second, r.carrier);
      const nonparallel = { kind: 'not-parallel-directions' as const, first: r.first, second: r.carrier };
      s.add(nonparallel, { kind: 'section.nonparallel', first: r.first, second: r.carrier, triangle: r.triple }, [
        { kind: 'noncollinear', triangle: r.triple },
      ]);
      const target = root(goal.first, goal.second);
      for (const relation of s.parallelEvidence(r.second, r.carrier)) {
        if (relation.kind === 'equal-directed-segments') {
          const [a, b] = relation.first,
            [c, d] = relation.second;
          s.add(relation, { kind: 'section.parallelogram', cycle: [a, c, d, b] }, [
            { kind: 'equal-directed-segments', first: [a, c], second: [b, d] },
          ]);
        }
        s.add(target, { kind: 'distance.lines-plane', first: r.first, second: r.second, plane, carrier: r.carrier, point: r.point }, [
          contained(r.first, plane),
          contained(r.carrier, plane),
          relation,
          on(r.point, r.second),
          nonparallel,
          distance,
        ]);
      }
      const proposal = s.finish(target);
      return {
        ...proposal,
        auxiliaries: { ...continuation.auxiliaries, ...proposal.auxiliaries },
        planes: { ...continuation.planes, ...proposal.planes },
        rows: [...continuation.rows, ...proposal.rows],
        normalGoals: [...(continuation.normalGoals ?? []), ...(proposal.normalGoals ?? [])],
        formulaTargets: [...(continuation.formulaTargets ?? []), ...(proposal.formulaTargets ?? [])],
        metricFrame: [...new Set([...(continuation.metricFrame ?? []), ...(proposal.metricFrame ?? []), ...tetra])],
      };
    },
  });
}
export const skewParallelPlaneVolumeGoals = parallelPlaneGoals(true);
export const skewParallelPlaneProjectionGoals = parallelPlaneGoals(false);
export const SKEW_FAMILY_GOALS: readonly GoalTechnique[] = [
  skewCommonGoals,
  skewEqualEdgeGoals,
  skewTriangularAxisGoals,
  skewVolumeGoals,
  skewParallelPlaneVolumeGoals,
];
