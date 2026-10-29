import { figureCapabilities } from '../rules/figureCapabilities';
/** Finite native face measurements assembled from checked school theorems. */
import { factKey } from '../claim/identity';
import type { Cycle, Square, Triple } from '../claim/types';
import { appendNativeTriangleArea } from '../measures/recipes';
import type { ClaimDemand } from '../planning/demandTypes';
import { MetricSpine, lengthDemand as length, metricLine as line, orthogonalDemand as orthogonal } from '../planning/metricDemands';

const polygon = (cycle: Cycle): ClaimDemand => ({ kind: 'polygon-area-sq', cycle });

export function appendTrianglePolygon(plan: MetricSpine, cycle: Triple): boolean {
  if (!appendNativeTriangleArea(plan, cycle, 'sides')) return false;
  plan.add({ kind: 'area.triangle-polygon', cycle }, [{ kind: 'triangle-area-sq', triangle: cycle }]);
  return true;
}

/** The native-property leaf checks the original face; dimensions remain independently proved. */
export function appendNativeRectangle(plan: MetricSpine, cycle: Square): boolean {
  plan.add({ kind: 'definition.native-rectangle', cycle });
  if (!plan.ensureLength(cycle[0], cycle[1]) || !plan.ensureLength(cycle[1], cycle[2])) return false;
  plan.add({ kind: 'section.area-rectangle', cycle }, [
    { kind: 'shape', cycle, property: 'rectangle' },
    length(cycle[0], cycle[1]),
    length(cycle[1], cycle[2]),
  ]);
  return true;
}

export function appendRegularArea(plan: MetricSpine, cycle: Cycle, hexagon: 'apothem' | 'equilateral' = 'apothem'): boolean {
  if (cycle.length === 3) return appendTrianglePolygon(plan, cycle as Triple);
  if (cycle.length === 4) {
    const square = cycle as Square,
      key = factKey({ kind: 'square', cycle: square }),
      source = Object.entries(plan.base.sources).find(([, record]) => factKey(record.claim) === key);
    if (source) plan.add({ kind: 'source.admit', source: source[0] });
    if (!plan.ensureLength(cycle[0], cycle[1]) || !plan.ensureLength(cycle[1], cycle[2])) return false;
    plan.add({ kind: 'section.area-rectangle', cycle: square }, [
      { kind: 'square', cycle: square },
      length(cycle[0], cycle[1]),
      length(cycle[1], cycle[2]),
    ]);
    return true;
  }
  if (![6, 8, 12].includes(cycle.length)) return false;
  if (cycle.length === 6 && hexagon === 'equilateral') {
    const centre = plan.radius(cycle, cycle[0]),
      triangle: Triple = [centre, cycle[0], cycle[1]];
    plan.radius(cycle, cycle[1]);
    if (!appendNativeTriangleArea(plan, triangle, 'sides')) return false;
    plan.add({ kind: 'area.regular-fan', cycle, centre }, [
      { kind: 'regular-polygon', cycle },
      { kind: 'polygon-centre', point: centre, cycle },
      { kind: 'triangle-area-sq', triangle },
    ]);
    return true;
  }
  const centre = plan.radius(cycle, cycle[0]),
    midpoint = plan.addAux({ kind: 'midpoint', a: cycle[0], b: cycle[1] }, 'M'),
    triangle: Triple = [centre, cycle[0], cycle[1]];
  if (!plan.construct(midpoint) || !plan.membership(midpoint, { kind: 'line', line: line(cycle[0], cycle[1]) })) return false;
  const facts: ClaimDemand[] = [
    { kind: 'regular-polygon', cycle },
    { kind: 'polygon-centre', point: centre, cycle },
    plan.division(midpoint)!,
    length(cycle[0], cycle[1]),
  ];
  if (cycle.length >= 8) facts.push({ kind: 'angle', target: { kind: 'rays', at: centre, first: cycle[0], second: cycle[1] } });
  plan.add({ kind: 'regular.radius', cycle, centre, vertex: cycle[0], sideMidpoint: midpoint }, facts);
  plan.carrier(triangle);
  plan.add({ kind: 'area.base-altitude', triangle, vertex: centre, foot: midpoint }, [
    { kind: 'on-line', point: midpoint, line: line(cycle[0], cycle[1]) },
    orthogonal([centre, midpoint], [cycle[0], cycle[1]]),
    length(cycle[0], cycle[1]),
    length(centre, midpoint),
  ]);
  plan.add({ kind: 'area.regular-fan', cycle, centre }, [
    { kind: 'regular-polygon', cycle },
    { kind: 'polygon-centre', point: centre, cycle },
    { kind: 'triangle-area-sq', triangle },
  ]);
  return true;
}

/** The lateral altitude is established from two equal slant edges and the side midpoint. */
export function appendPyramidFace(plan: MetricSpine, cycle: Triple): boolean {
  const figure = plan.base.figure;
  if (figure?.kind !== 'regular-pyramid' || cycle[0] !== figure.apex) return false;
  const [vertex, a, b] = cycle,
    midpoint = plan.addAux({ kind: 'midpoint', a, b }, 'M');
  if (
    !plan.construct(midpoint) ||
    !plan.ensureLength(vertex, a) ||
    !plan.ensureLength(vertex, b) ||
    !plan.ensureLength(a, b) ||
    !plan.membership(midpoint, { kind: 'line', line: line(a, b) })
  )
    return false;
  plan.add({ kind: 'metric.isosceles-altitude', vertex, a, b, midpoint }, [
    plan.division(midpoint)!,
    length(vertex, a),
    length(vertex, b),
    length(a, b),
  ]);
  plan.carrier(cycle);
  plan.add({ kind: 'area.base-altitude', triangle: cycle, vertex, foot: midpoint }, [
    { kind: 'on-line', point: midpoint, line: line(a, b) },
    orthogonal([vertex, midpoint], [a, b]),
    length(a, b),
    length(vertex, midpoint),
  ]);
  plan.add({ kind: 'area.triangle-polygon', cycle }, [{ kind: 'triangle-area-sq', triangle: cycle }]);
  return true;
}

/** Reuse the octagonal base's centre and side midpoint to prove the lateral altitude. */
export function appendPyramidApothemFace(plan: MetricSpine, cycle: Triple): boolean {
  const figure = plan.base.figure;
  if (
    figure?.kind !== 'regular-pyramid' ||
    ![3, 8].includes(figure.base.length) ||
    cycle[0] !== figure.apex ||
    cycle[1] !== figure.base[0] ||
    cycle[2] !== figure.base[1]
  )
    return false;
  const [vertex, a, b] = cycle,
    midpoint = plan.addAux({ kind: 'midpoint', a, b }, 'M'),
    centre = plan.centre(figure.base),
    plane = plan.carrier(figure.base.slice(0, 3) as unknown as Triple),
    side = line(a, b),
    normal = line(vertex, centre),
    apothem = line(centre, midpoint);
  // The preceding regular-base area recipe supplies OM and OM perpendicular to AB.
  // Do not ask the generic metric spine for SM: that would select the old slant-edge route.
  if (
    !plan.construct(midpoint) ||
    !plan.membership(midpoint, { kind: 'line', line: side }) ||
    !plan.contained(apothem, plane) ||
    !plan.contained(side, plane)
  )
    return false;
  const centreFact: ClaimDemand = { kind: 'polygon-centre', point: centre, cycle: figure.base };
  if (figure.base.length === 3) {
    if (!plan.ensureLength(a, b)) return false;
    plan.add({ kind: 'regular.radius', cycle: figure.base, centre, vertex: a, sideMidpoint: midpoint }, [
      { kind: 'regular-polygon', cycle: figure.base },
      centreFact,
      plan.division(midpoint)!,
      length(a, b),
    ]);
  }
  plan.add({ kind: 'pyramid.stated-height', apex: vertex, centre, base: plane }, [centreFact]);
  plan.add({ kind: 'pyramid.height-direction', apex: vertex, centre, base: plane }, [centreFact]);
  plan.add({ kind: 'perpendicular.plane-direction', normal, line: apothem, plane }, [
    { kind: 'line-perp-plane', line: normal, plane },
    { kind: 'line-in-plane', line: apothem, plane },
  ]);
  for (const [first, second] of [
    [vertex, midpoint],
    [midpoint, vertex],
  ] as const)
    plan.add({ kind: 'metric.pythagoras', at: centre, a: first, b: second }, [
      orthogonal(normal, apothem),
      length(vertex, centre),
      length(centre, midpoint),
    ]);
  plan.add({ kind: 'projection.foot-plane', point: vertex, foot: centre, plane }, [
    { kind: 'in-plane', point: centre, plane },
    { kind: 'line-perp-plane', line: normal, plane },
  ]);
  plan.add({ kind: 'projection.foot-line', point: centre, foot: midpoint, line: side }, [
    { kind: 'on-line', point: midpoint, line: side },
    orthogonal(apothem, side),
  ]);
  plan.add({ kind: 'perpendicular.three', point: vertex, projection: centre, foot: midpoint, plane, line: side }, [
    { kind: 'foot-plane', point: vertex, foot: centre, plane },
    { kind: 'in-plane', point: centre, plane },
    { kind: 'line-in-plane', line: side, plane },
    { kind: 'foot-line', point: centre, foot: midpoint, line: side },
  ]);
  plan.carrier(cycle);
  plan.add({ kind: 'area.base-altitude', triangle: cycle, vertex, foot: midpoint }, [
    { kind: 'on-line', point: midpoint, line: side },
    orthogonal([vertex, midpoint], side),
    length(a, b),
    length(vertex, midpoint),
  ]);
  plan.add({ kind: 'area.triangle-polygon', cycle }, [{ kind: 'triangle-area-sq', triangle: cycle }]);
  return true;
}

/** Ordered face data match the shared proposer; the leaf independently validates the orbit. */
export function appendCongruentFaces(plan: MetricSpine, faces: readonly Cycle[], extra: readonly ClaimDemand[] = []): void {
  const representative = faces[0];
  if (faces.length > 1) plan.add({ kind: 'area.native-congruent-faces', representative, faces }, [polygon(representative), ...extra]);
}

/** The source apothem and base inradius determine the altitude without an extra named side foot. */
export function appendPyramidHeight(plan: MetricSpine, centre: string): boolean {
  const f = figureCapabilities(plan.base.figure);
  if (f?.kind !== 'regular-pyramid') return false;
  if (f.mode !== 'side-apothem' || ![3, 4, 6].includes(f.base.length)) return plan.pyramidHeight(centre);
  if (!plan.ensureLength(f.base[0], f.base[1])) return false;
  const origin: ClaimDemand = { kind: 'polygon-centre', point: centre, cycle: f.base },
    normal: ClaimDemand = { kind: 'line-perp-plane', line: line(f.apex, centre), plane: f.basePlane };
  plan.add({ kind: 'pyramid.height-direction', apex: f.apex, centre, base: f.basePlane }, [origin]);
  plan.add({ kind: 'pyramid.apothem-height', apex: f.apex, centre, base: f.basePlane }, [
    { kind: 'regular-polygon', cycle: f.base },
    origin,
    normal,
    length(f.base[0], f.base[1]),
  ]);
  plan.registerLength(f.apex, centre);
  return true;
}
