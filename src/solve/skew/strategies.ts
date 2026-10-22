import { figureCapabilities } from '../rules/figureCapabilities';
import { recipeAlternatives } from '../planning/recipeAlternatives';
/** Finite native skew recipes declare theorem demands; admission and execution stay with the adapter. */
import { planeTriple } from '../claim/planes';
import { compare, immutable, stableKey } from '../claim/identity';
import type { LineRef, ProofContext, ProofSnapshot, Triple } from '../claim/types';
import type { ClaimDemand, DistanceRecipe } from '../planning/distanceTypes';
import { MetricSpine, metricLine as line, lengthDemand as length, orthogonalDemand as orthogonal } from '../planning/metricDemands';
import { appendBoxLateralVolume, BOX_VERTEX_BITS } from '../planning/pointPlaneRecipes';
import type { RouteCode } from '../routes';
import type { SkewQuestion } from './types';
import { boxAxisEdges, squarePyramidEdges } from './nativeEdgeStrategies';
import { prismBaseChordLateralEdge } from './nativePrismStrategies';

interface SkewStrategyInput {
  readonly base: ProofSnapshot;
  readonly context: ProofContext;
  readonly question: SkewQuestion;
  readonly route?: RouteCode;
}
const same = (a: LineRef, b: LineRef) => stableKey(line(...a)) === stableKey(line(...b));
const on = (point: string, carrier: LineRef): ClaimDemand => ({ kind: 'on-line', point, line: carrier });
const member = (point: string, plane: string): ClaimDemand => ({ kind: 'in-plane', point, plane });
const contained = (carrier: LineRef, plane: string): ClaimDemand => ({ kind: 'line-in-plane', line: carrier, plane });
const normal = (carrier: LineRef, plane: string): ClaimDemand => ({ kind: 'line-perp-plane', line: carrier, plane });

/** The median's length and perpendicular are outputs of the same equal-arm theorem. */
function isosceles(plan: MetricSpine, vertex: string, a: string, b: string, midpoint: string): void {
  const division = plan.division(midpoint)!;
  plan.add({ kind: 'metric.isosceles-altitude', vertex, a: division.a, b: division.b, midpoint }, [
    division,
    length(vertex, a),
    length(vertex, b),
    length(a, b),
  ]);
}
function twoDirections(plan: MetricSpine, perpendicular: LineRef, first: LineRef, second: LineRef, plane: string, at: string): boolean {
  if (!plan.contained(first, plane) || !plan.contained(second, plane)) return false;
  if (![first, second].every((carrier) => plan.membership(at, { kind: 'line', line: carrier }))) return false;
  for (const [a, b] of [
    [first, second],
    [second, first],
  ])
    plan.add({ kind: 'perpendicular.two-directions', line: perpendicular, first: a, second: b, plane, intersection: at }, [
      orthogonal(perpendicular, a),
      orthogonal(perpendicular, b),
      contained(a, plane),
      contained(b, plane),
      on(at, a),
      on(at, b),
    ]);
  return true;
}
function readCommon(plan: MetricSpine, first: LineRef, second: LineRef, p: string, q: string): void {
  plan.add({ kind: 'distance.lines-common-perpendicular', first, second, p, q }, [
    on(p, first),
    on(q, second),
    length(p, q),
    orthogonal([p, q], first),
    orthogonal([p, q], second),
  ]);
}

function boxRoles(base: ProofSnapshot, first: LineRef, second: LineRef) {
  const figure = figureCapabilities(base.figure);
  if (figure?.kind !== 'box') return null;
  const vertices = [...figure.bottom, ...figure.top];
  if (![...first, ...second].every((id) => vertices.includes(id))) return null;
  // A box chart is a native corner and an ordering of its three incident edge axes.
  for (const origin of BOX_VERTEX_BITS)
    for (const axes of [
      [0, 1, 2],
      [0, 2, 1],
      [1, 0, 2],
      [1, 2, 0],
      [2, 0, 1],
      [2, 1, 0],
    ]) {
      const vertex = (bits: readonly number[]) =>
        vertices[
          BOX_VERTEX_BITS.findIndex((candidate) => candidate.every((value, axis) => value === (origin[axis] ^ bits[axes.indexOf(axis)])))
        ];
      const a = vertex([0, 0, 0]),
        b = vertex([1, 0, 0]),
        b1 = vertex([1, 0, 1]),
        c1 = vertex([1, 1, 1]),
        d1 = vertex([0, 1, 1]);
      if (!same(first, [a, b1]) || !same(second, [b, c1])) continue;
      return { a, b, b1, c1, d1 };
    }
  return null;
}
function boxAngle(plan: MetricSpine, first: LineRef, second: LineRef, roles: NonNullable<ReturnType<typeof boxRoles>>): boolean {
  const { a, b, b1, c1, d1 } = roles;
  if (!plan.ensureLength(a, b1) || !plan.ensureLength(a, d1) || !plan.ensureLength(b1, d1)) return false;
  const transport: ClaimDemand = { kind: 'equal-directed-segments', first: [a, d1], second: [b, c1] };
  plan.add({ kind: 'section.parallelogram', cycle: [a, b, c1, d1] }, [
    { kind: 'equal-directed-segments', first: [a, b], second: [d1, c1] },
  ]);
  const [u, v] = line(b1, d1);
  plan.add({ kind: 'angle.cosine', at: a, a: u, b: v }, [length(a, u), length(a, v), length(u, v)]);
  if (!plan.membership(a, { kind: 'line', line: first }) || !plan.membership(b1, { kind: 'line', line: first })) return false;
  plan.add({ kind: 'angle.lines', first, second, at: a, a: b1, b: d1 }, [
    on(a, first),
    on(b1, first),
    transport,
    { kind: 'angle', target: { kind: 'rays', at: a, first: b1, second: d1 } },
  ]);
  return true;
}
function boxPlane(base: ProofSnapshot, first: LineRef, second: LineRef): DistanceRecipe | null {
  const roles = boxRoles(base, first, second);
  if (!roles) return null;
  const { a, b, b1, c1, d1 } = roles,
    plan = new MetricSpine(base),
    carrier = line(a, d1),
    plane = plan.carrier([a, b1, d1]);
  if (!appendBoxLateralVolume(plan, b, plane)) return null;
  // The independently required base area already proves this triangle nondegenerate.
  // Its two sides need no numerical angle to certify distinct directions.
  const triangle: Triple = [a, b1, d1];
  plan.add({ kind: 'section.noncollinear-area', triangle }, [{ kind: 'triangle-area-sq', triangle }]);
  plan.add({ kind: 'section.nonparallel', first, second: carrier, triangle }, [{ kind: 'noncollinear', triangle }]);
  plan.add({ kind: 'section.parallelogram', cycle: [a, b, c1, d1] }, [
    { kind: 'equal-directed-segments', first: [a, b], second: [d1, c1] },
  ]);
  const transport: ClaimDemand = { kind: 'equal-directed-segments', first: [a, d1], second: [b, c1] };
  if (!plan.contained(first, plane) || !plan.contained(carrier, plane) || !plan.membership(b, { kind: 'line', line: second })) return null;
  plan.add({ kind: 'distance.lines-plane', first, second, plane, carrier, point: b }, [
    contained(first, plane),
    contained(carrier, plane),
    transport,
    on(b, second),
    { kind: 'not-parallel-directions', first, second: carrier },
    { kind: 'distance-sq', point: b, plane },
  ]);
  return plan.finish('skew.box-parallel-plane');
}

/** Shared axial witnesses avoid measuring three equal lateral edges independently. */
function triangularAxis(base: ProofSnapshot, first: LineRef, second: LineRef) {
  const figure = figureCapabilities(base.figure);
  if (figure?.kind !== 'regular-pyramid' || figure.base.length !== 3 || !first.every((id) => figure.base.includes(id))) return null;
  const c = figure.base.find((id) => !first.includes(id))!,
    s = figure.apex;
  if (!same(second, [c, s])) return null;
  const plan = new MetricSpine(base),
    [a, b] = first,
    m = plan.addAux({ kind: 'midpoint', a, b }, 'M');
  if (
    !plan.construct(m) ||
    ![
      [a, b],
      [c, a],
      [c, b],
    ].every(([u, v]) => plan.ensureLength(u, v))
  )
    return null;
  isosceles(plan, c, a, b, m);
  const o = plan.centre(figure.base),
    centre: ClaimDemand = { kind: 'polygon-centre', point: o, cycle: figure.base };
  plan.add({ kind: 'pyramid.height-direction', apex: s, centre: o, base: figure.basePlane }, [centre]);
  plan.add({ kind: 'pyramid.stated-height', apex: s, centre: o, base: figure.basePlane }, [centre]);
  const division = plan.division(o)!;
  plan.add({ kind: 'metric.division-length', point: o, a: division.a, b: division.b }, [division, length(c, m)]);
  for (const leg of [line(o, c), line(o, m), first]) {
    if (!plan.contained(leg, figure.basePlane)) return null;
    plan.add({ kind: 'perpendicular.plane-direction', normal: line(s, o), line: leg, plane: figure.basePlane }, [
      normal(line(s, o), figure.basePlane),
      contained(leg, figure.basePlane),
    ]);
  }
  for (const vertex of [c, m]) {
    const [u, v] = line(s, vertex);
    for (const [a, b] of [
      [u, v],
      [v, u],
    ])
      plan.add({ kind: 'metric.pythagoras', at: o, a, b }, [orthogonal([s, o], [o, vertex]), length(s, o), length(o, vertex)]);
  }
  const plane = plan.carrier([c, m, s]);
  if (!twoDirections(plan, first, line(c, m), line(o, s), plane, o)) return null;
  return { plan, a, b, c, s, m, o, plane, basePlane: figure.basePlane };
}
function triangularPyramid(base: ProofSnapshot, first: LineRef, second: LineRef): DistanceRecipe | null {
  const axis = triangularAxis(base, first, second);
  if (!axis) return null;
  const { plan, c, s, m, plane } = axis;
  const h = plan.addAux({ kind: 'foot-line', point: m, line: second }, 'H');
  if (!plan.construct(h)) return null;
  plan.add({ kind: 'metric.foot-line-lengths', point: m, a: second[0], b: second[1], foot: h }, [
    { kind: 'foot-line', point: m, line: second, foot: h },
    length(m, c),
    length(m, s),
    length(c, s),
  ]);
  if (!plan.contained(second, plane) || !plan.membership(m, { kind: 'plane', plane }) || !plan.membership(m, { kind: 'line', line: first }))
    return null;
  plan.add({ kind: 'incidence.point-on-contained-line', point: h, line: second, plane }, [on(h, second), contained(second, plane)]);
  const mh = line(m, h);
  plan.add({ kind: 'incidence.line-in-plane', line: mh, plane }, [member(m, plane), member(h, plane), ...plan.evidence([m, h])]);
  plan.add({ kind: 'perpendicular.plane-direction', normal: first, line: mh, plane }, [normal(first, plane), contained(mh, plane)]);
  readCommon(plan, first, second, m, h);
  return plan.finish('skew.triangular-pyramid-common-perpendicular');
}

function tetrahedron(base: ProofSnapshot, first: LineRef, second: LineRef): DistanceRecipe | null {
  const figure = figureCapabilities(base.figure);
  if (figure?.kind !== 'regular-tetrahedron' || ![...first, ...second].every((id) => figure.vertices.includes(id))) return null;
  const plan = new MetricSpine(base),
    [a, b] = first,
    [c, d] = second;
  const m = plan.addAux({ kind: 'midpoint', a, b }, 'M'),
    n = plan.addAux({ kind: 'midpoint', a: c, b: d }, 'N');
  if (!plan.construct(m) || !plan.construct(n)) return null;
  if (
    ![
      [a, b],
      [c, d],
      [c, a],
      [c, b],
      [d, a],
      [d, b],
    ].every(([u, v]) => plan.ensureLength(u, v))
  )
    return null;
  isosceles(plan, c, a, b, m);
  isosceles(plan, d, a, b, m);
  isosceles(plan, m, c, d, n);
  const plane = plan.carrier([c, m, d]),
    mn = line(m, n);
  if (!twoDirections(plan, first, line(c, m), line(d, m), plane, m) || !plan.contained(mn, plane)) return null;
  plan.add({ kind: 'perpendicular.plane-direction', normal: first, line: mn, plane }, [normal(first, plane), contained(mn, plane)]);
  if (!plan.membership(m, { kind: 'line', line: first }) || !plan.membership(n, { kind: 'line', line: second })) return null;
  readCommon(plan, first, second, m, n);
  return plan.finish('skew.tetrahedron-common-perpendicular');
}

function heightVolume(plan: MetricSpine, apex: string, triangle: Triple, plane: string, foot: string): boolean {
  if (![...triangle, foot].every((point) => plan.membership(point, { kind: 'plane', plane }))) return false;
  plan.add({ kind: 'volume.base-height', tetra: [apex, ...triangle], apex, base: triangle, basePlane: plane, foot }, [
    { kind: 'triangle-area-sq', triangle },
    ...triangle.map((point) => member(point, plane)),
    member(foot, plane),
    normal(line(apex, foot), plane),
    length(apex, foot),
  ]);
  return true;
}
function readVolume(plan: MetricSpine, first: LineRef, second: LineRef, id: string): DistanceRecipe | null {
  // Both selected carriers must be declared for the shared finite proposer hints.
  if (![first, second].every((carrier) => plan.membership(carrier[0], { kind: 'line', line: carrier }))) return null;
  plan.add({ kind: 'distance.lines-volume', first, second }, [
    { kind: 'tetra-volume-sq', tetra: [...first, ...second] },
    length(...first),
    length(...second),
    { kind: 'angle', target: { kind: 'lines', first, second } },
  ]);
  const recipe = plan.finish(id);
  return recipe ? immutable({ ...recipe, argument: 'volume' }) : null;
}
function boxVolume(base: ProofSnapshot, first: LineRef, second: LineRef): DistanceRecipe | null {
  const roles = boxRoles(base, first, second);
  if (!roles) return null;
  const plan = new MetricSpine(base),
    { a, b, b1, c1 } = roles;
  const triangle: Triple = [b, b1, c1],
    plane = plan.carrier(triangle);
  if (!boxAngle(plan, first, second, roles) || ![[b, b1], [b1, c1], [a, b], [...second]].every(([u, v]) => plan.ensureLength(u, v)))
    return null;
  plan.add({ kind: 'area.right-triangle', triangle, rightVertex: b1 }, [orthogonal([b, b1], [b1, c1]), length(b, b1), length(b1, c1)]);
  if (!heightVolume(plan, a, triangle, plane, b)) return null;
  return readVolume(plan, first, second, 'skew.box-volume');
}
function triangularVolume(base: ProofSnapshot, first: LineRef, second: LineRef): DistanceRecipe | null {
  const axis = triangularAxis(base, first, second);
  if (!axis) return null;
  const { plan, a, b, c, s, o, plane, basePlane } = axis,
    triangle = planeTriple(plan.snapshot, basePlane)!;
  plan.add({ kind: 'area.equilateral', triangle }, [length(a, b), length(a, c), length(b, c)]);
  if (!heightVolume(plan, s, triangle, basePlane, o) || !plan.contained(second, plane)) return null;
  plan.add({ kind: 'perpendicular.plane-direction', normal: first, line: second, plane }, [normal(first, plane), contained(second, plane)]);
  plan.add({ kind: 'angle.lines-directions', first, second }, [orthogonal(first, second)]);
  return readVolume(plan, first, second, 'skew.triangular-pyramid-volume');
}
function tetrahedronVolume(base: ProofSnapshot, first: LineRef, second: LineRef): DistanceRecipe | null {
  const figure = figureCapabilities(base.figure);
  if (figure?.kind !== 'regular-tetrahedron' || ![...first, ...second].every((id) => figure.vertices.includes(id))) return null;
  const plan = new MetricSpine(base),
    [a, b] = first,
    [c, d] = second;
  const m = plan.addAux({ kind: 'midpoint', a, b }, 'M');
  if (
    !plan.construct(m) ||
    ![
      [a, b],
      [a, c],
      [b, c],
      [a, d],
      [b, d],
      [c, d],
    ].every(([u, v]) => plan.ensureLength(u, v))
  )
    return null;
  isosceles(plan, c, a, b, m);
  isosceles(plan, d, a, b, m);
  const triangle = figure.vertices.filter((vertex) => vertex !== d) as unknown as Triple,
    basePlane = plan.carrier(triangle),
    o = plan.centre(triangle);
  plan.add({ kind: 'pyramid.height-direction', apex: d, centre: o, base: basePlane }, [
    { kind: 'polygon-centre', point: o, cycle: triangle },
  ]);
  const division = plan.division(o)!;
  plan.add({ kind: 'metric.division-length', point: o, a: division.a, b: division.b }, [division, length(c, m)]);
  const oc = line(o, c),
    height = line(o, d);
  if (!plan.contained(oc, basePlane)) return null;
  plan.add({ kind: 'perpendicular.plane-direction', normal: height, line: oc, plane: basePlane }, [
    normal(height, basePlane),
    contained(oc, basePlane),
  ]);
  plan.add({ kind: 'metric.pythagoras-leg', at: o, a: c, b: d }, [orthogonal(oc, height), length(o, c), length(c, d)]);
  plan.add({ kind: 'area.equilateral', triangle }, [length(a, b), length(a, c), length(b, c)]);
  if (!heightVolume(plan, d, triangle, basePlane, o)) return null;
  const axial = plan.carrier([c, m, d]);
  if (!twoDirections(plan, first, line(c, m), line(d, m), axial, m) || !plan.contained(second, axial)) return null;
  plan.add({ kind: 'perpendicular.plane-direction', normal: first, line: second, plane: axial }, [
    normal(first, axial),
    contained(second, axial),
  ]);
  plan.add({ kind: 'angle.lines-directions', first, second }, [orthogonal(first, second)]);
  return readVolume(plan, first, second, 'skew.tetrahedron-volume');
}

/** Only declared native orbits enter search; other legacy partitions stay outside. */
export function planSkew({ base, context, question, route }: SkewStrategyInput): readonly DistanceRecipe[] {
  if (
    !['synthetic', 'volume'].includes(context.method) ||
    route ||
    !figureCapabilities(base.figure) ||
    !base.admission ||
    question.kind !== 'distance-skew-lines'
  )
    return [];
  const pair = [line(...question.first), line(...question.second)].sort((a, b) => compare(stableKey(a), stableKey(b)));
  if (new Set(pair.flat()).size !== 4) return [];
  const recipes: (DistanceRecipe | null)[] = [];
  for (const [first, second] of [pair, [...pair].reverse()]) {
    if (context.method !== 'volume')
      recipes.push(
        boxAxisEdges(base, first, second),
        squarePyramidEdges(base, first, second),
        prismBaseChordLateralEdge(base, first, second),
        boxPlane(base, first, second),
        triangularPyramid(base, first, second),
        tetrahedron(base, first, second),
      );
    recipes.push(boxVolume(base, first, second), triangularVolume(base, first, second), tetrahedronVolume(base, first, second));
  }
  return recipeAlternatives(recipes);
}
