import { recipeAlternatives } from '../planning/recipeAlternatives';
import { figureVertices } from '../claim/sectionTruth';
/** Pure native measure subgoals; callers merge declarations before their one competition. */
import { compare, stableKey } from '../claim/identity';
import { planeTriple } from '../claim/planes';
import type { Cycle, FigureSource, LineRef, ProofContext, ProofSnapshot, Tetra, Triple } from '../claim/types';
import { MetricSpine, lengthDemand as length, metricLine as line, orthogonalDemand as orthogonal } from '../planning/metricDemands';
import type { ClaimDemand } from '../planning/demandTypes';
import type { MeasureRecipe } from './types';

export function nativeMeasurePoints(figure: FigureSource): readonly string[] {
  return figureVertices(figure);
}
const same = (a: readonly string[], b: readonly string[]) => stableKey([...a].sort(compare)) === stableKey([...b].sort(compare));
const member = (point: string, plane: string): ClaimDemand => ({ kind: 'in-plane', point, plane });
const normal = (carrier: LineRef, plane: string): ClaimDemand => ({ kind: 'line-perp-plane', line: line(...carrier), plane });
const contained = (carrier: LineRef, plane: string): ClaimDemand => ({ kind: 'line-in-plane', line: line(...carrier), plane });
const on = (point: string, carrier: LineRef): ClaimDemand => ({ kind: 'on-line', point, line: line(...carrier) });

/** Area proposers retain the first registered carrier's actual vertex order. */
export function registeredTriangle(plan: MetricSpine, triangle: Triple): Triple {
  plan.carrier(triangle);
  for (const id of Object.keys(plan.planes).sort(compare)) {
    const registered = planeTriple(plan, id);
    if (registered && same(registered, triangle)) return registered;
  }
  return triangle;
}

function pyramidAltitude(plan: MetricSpine, triangle: Triple): boolean {
  const figure = plan.base.figure;
  if (figure?.kind !== 'regular-pyramid' || figure.base.length !== 4 || !triangle.includes(figure.apex)) return false;
  const [a, b] = triangle.filter((point) => point !== figure.apex);
  if (!figure.base.includes(a) || !figure.base.includes(b) || Math.abs(figure.base.indexOf(a) - figure.base.indexOf(b)) !== 2) return false;
  plan.addAux({ kind: 'midpoint', a, b }, 'O');
  const foot = plan.centre(figure.base),
    carrier = line(a, b),
    height = line(figure.apex, foot);
  const corner = figure.base[(figure.base.indexOf(a) + 1) % 4];
  if (
    !plan.pythagoras(corner, a, b) ||
    !plan.membership(foot, { kind: 'line', line: carrier }) ||
    !plan.contained(carrier, figure.basePlane)
  )
    return false;
  const centre: ClaimDemand = { kind: 'polygon-centre', point: foot, cycle: figure.base };
  plan.add({ kind: 'pyramid.stated-height', apex: figure.apex, centre: foot, base: figure.basePlane }, [centre]);
  plan.add({ kind: 'pyramid.height-direction', apex: figure.apex, centre: foot, base: figure.basePlane }, [centre]);
  plan.add({ kind: 'perpendicular.plane-direction', normal: height, line: carrier, plane: figure.basePlane }, [
    normal(height, figure.basePlane),
    contained(carrier, figure.basePlane),
  ]);
  plan.add({ kind: 'area.base-altitude', triangle, vertex: figure.apex, foot }, [
    on(foot, carrier),
    orthogonal(height, carrier),
    length(a, b),
    length(figure.apex, foot),
  ]);
  return true;
}

/** An endpoint altitude gives a short diagonal without constructing the hexagon centre. */
export function appendHexagonShortChord(plan: MetricSpine, cycle: Cycle, foot: string, vertex: string): boolean {
  if (cycle.length !== 6 || !cycle.includes(foot) || !cycle.includes(vertex)) return false;
  const at = cycle.findIndex((a, index) => {
    const offset = (cycle.indexOf(vertex) - index + 6) % 6;
    return (offset === 3 && cycle[(index + 1) % 6] === foot) || (offset === 4 && a === foot);
  });
  if (at < 0) return false;
  const side = line(cycle[at], cycle[(at + 1) % 6]);
  if (!plan.ensureLength(...side) || !plan.membership(foot, { kind: 'line', line: side })) return false;
  plan.add({ kind: 'regular.side-altitude', cycle, vertex, side, foot }, [
    { kind: 'regular-polygon', cycle },
    length(...side),
    on(foot, side),
  ]);
  return true;
}

/** Endpoint altitudes of a regular hexagon give its three alternating short diagonals. */
function hexagonAlternateArea(plan: MetricSpine, triangle: Triple): boolean {
  const figure = plan.base.figure;
  if (figure?.kind !== 'regular-prism' || figure.bottom.length !== 6) return false;
  const cycle = [figure.bottom, figure.top].find((cycle) =>
    [0, 1].some((parity) =>
      same(
        triangle,
        cycle.filter((_, index) => index % 2 === parity),
      ),
    ),
  );
  if (!cycle) return false;
  for (const [foot, vertex] of [
    [triangle[0], triangle[1]],
    [triangle[1], triangle[2]],
    [triangle[2], triangle[0]],
  ]) {
    if (!appendHexagonShortChord(plan, cycle, foot, vertex)) return false;
  }
  plan.add({ kind: 'area.equilateral', triangle }, [
    length(triangle[0], triangle[1]),
    length(triangle[1], triangle[2]),
    length(triangle[2], triangle[0]),
  ]);
  return true;
}

/** Append an actual area argument. Failure must discard this candidate spine. */
export function appendNativeTriangleArea(plan: MetricSpine, requested: Triple, argument: 'elementary' | 'sides'): boolean {
  const triangle = registeredTriangle(plan, requested);
  if (argument === 'sides') {
    const [a, b, c] = triangle;
    if (!plan.ensureLength(a, b) || !plan.ensureLength(b, c) || !plan.ensureLength(c, a)) return false;
    for (const kind of ['area.equilateral', 'area.heron'] as const)
      plan.add({ kind, triangle }, [length(a, b), length(b, c), length(c, a)]);
    return true;
  }
  if (hexagonAlternateArea(plan, triangle) || pyramidAltitude(plan, triangle)) return true;
  for (const at of triangle) {
    const [a, b] = triangle.filter((point) => point !== at);
    if (!plan.orthogonal(line(at, a), line(at, b))) continue;
    if (!plan.ensureLength(at, a) || !plan.ensureLength(at, b)) return false;
    plan.add({ kind: 'area.right-triangle', triangle, rightVertex: at }, [orthogonal([at, a], [at, b]), length(at, a), length(at, b)]);
    return true;
  }
  return false;
}

export function nativeTriangleRecipes(base: ProofSnapshot, triangle: Triple, _context: ProofContext): readonly MeasureRecipe[] {
  const recipes: MeasureRecipe[] = [];
  for (const argument of ['elementary', 'sides'] as const) {
    const plan = new MetricSpine(base);
    if (!appendNativeTriangleArea(plan, triangle, argument)) continue;
    const recipe = plan.finish(`measure.triangle.${argument}`);
    if (recipe)
      recipes.push({
        ...recipe,
        argument:
          argument === 'sides' || recipe.demands.some((demand) => demand.binding.kind === 'area.equilateral')
            ? 'side-area'
            : recipe.demands.some((demand) => demand.binding.kind === 'area.base-altitude')
              ? 'base-altitude'
              : 'right-triangle',
      });
  }
  return recipeAlternatives(recipes);
}

function appendBaseHeight(plan: MetricSpine, apex: string, requestedBase: Triple, foot: string, plane: string): boolean {
  const base = registeredTriangle(plan, requestedBase);
  if (![...base, foot].every((point) => plan.membership(point, { kind: 'plane', plane }))) return false;
  plan.add({ kind: 'volume.base-height', tetra: [apex, ...base], apex, base, basePlane: plane, foot }, [
    { kind: 'triangle-area-sq', triangle: base },
    ...base.map((point) => member(point, plane)),
    member(foot, plane),
    normal([apex, foot], plane),
    length(apex, foot),
  ]);
  return true;
}

const BOX_BITS = [
  [0, 0, 0],
  [1, 0, 0],
  [1, 1, 0],
  [0, 1, 0],
  [0, 0, 1],
  [1, 0, 1],
  [1, 1, 1],
  [0, 1, 1],
] as const;
function boxVolume(base: ProofSnapshot, tetra: Tetra): readonly MeasureRecipe[] {
  const figure = base.figure;
  if (figure?.kind !== 'box') return [];
  const vertices = [...figure.bottom, ...figure.top],
    bits = (point: string) => BOX_BITS[vertices.indexOf(point)];
  const recipes: MeasureRecipe[] = [];
  for (const vertex of vertices.filter((point) => tetra.includes(point))) {
    const ends = tetra.filter((point) => point !== vertex).sort(compare) as unknown as Triple;
    if (!ends.every((point) => bits(point).filter((bit, axis) => bit !== bits(vertex)[axis]).length === 1)) continue;
    const plan = new MetricSpine(base);
    if (!ends.every((point) => plan.ensureLength(vertex, point))) continue;
    plan.add({ kind: 'volume.trirectangular', vertex, ends }, [
      ...ends.map((point) => length(vertex, point)),
      orthogonal([vertex, ends[0]], [vertex, ends[1]]),
      orthogonal([vertex, ends[0]], [vertex, ends[2]]),
      orthogonal([vertex, ends[1]], [vertex, ends[2]]),
    ]);
    const recipe = plan.finish('measure.tetra.trirectangular');
    if (recipe) recipes.push({ ...recipe, argument: 'trirectangular' });
  }
  const cornerSets: readonly Tetra[] = [
    [figure.bottom[0], figure.bottom[2], figure.top[1], figure.top[3]],
    [figure.bottom[1], figure.bottom[3], figure.top[0], figure.top[2]],
  ];
  const corner = cornerSets.find((candidate) => same(candidate, tetra));
  if (corner) {
    const plan = new MetricSpine(base),
      a = figure.bottom[0],
      ends = [figure.bottom[1], figure.bottom[3], figure.top[0]];
    if (ends.every((point) => plan.ensureLength(a, point))) {
      const [x, y, z] = ends.map((point) => line(a, point));
      plan.add({ kind: 'volume.box-corners', tetra: corner }, [
        orthogonal(x, y),
        orthogonal(x, z),
        orthogonal(y, z),
        ...ends.map((point) => length(a, point)),
      ]);
      const recipe = plan.finish('measure.tetra.box-corners');
      if (recipe) recipes.push({ ...recipe, argument: 'box-corners' });
    }
  }
  for (const apex of vertices.filter((point) => tetra.includes(point))) {
    const triangle = tetra.filter((point) => point !== apex) as unknown as Triple;
    const axis = [0, 1, 2].find(
      (axis) => triangle.every((point) => bits(point)[axis] === bits(triangle[0])[axis]) && bits(apex)[axis] !== bits(triangle[0])[axis],
    );
    if (axis === undefined) continue;
    const plan = new MetricSpine(base),
      plane = plan.carrier(triangle),
      foot =
        vertices[
          BOX_BITS.findIndex((candidate) => candidate.every((bit, i) => bit === (i === axis ? bits(triangle[0])[i] : bits(apex)[i])))
        ];
    if (
      !appendNativeTriangleArea(plan, triangle, 'elementary') ||
      !plan.ensureLength(apex, foot) ||
      !appendBaseHeight(plan, apex, triangle, foot, plane)
    )
      continue;
    const recipe = plan.finish('measure.tetra.base-height');
    if (recipe) recipes.push({ ...recipe, argument: 'base-height' });
  }
  return recipeAlternatives(recipes);
}

/** Two isosceles altitudes and converse Pythagoras establish the actual octahedron height. */
function octahedronVolume(base: ProofSnapshot, tetra: Tetra): readonly MeasureRecipe[] {
  const figure = base.figure;
  if (figure?.kind !== 'regular-octahedron') return [];
  const apex = tetra.find((point) => figure.poles.includes(point));
  const triangle = tetra.filter((point) => figure.equator.includes(point)) as unknown as Triple;
  if (!apex || triangle.length !== 3) return [];
  const plan = new MetricSpine(base),
    plane = plan.carrier(triangle);
  if (!appendNativeTriangleArea(plan, triangle, 'elementary')) return [];
  const pair = figure.equator
    .map((a, i) => [a, figure.equator[(i + 2) % 4]] as const)
    .find((pair) => pair.every((point) => triangle.includes(point)))!;
  const [a, b] = pair,
    corner = triangle.find((point) => !pair.includes(point))!;
  const foot = plan.addAux({ kind: 'midpoint', a, b }, 'H');
  if (!plan.construct(foot) || !plan.pythagoras(corner, a, b)) return [];
  for (const vertex of [corner, apex]) {
    if (!plan.ensureLength(vertex, a) || !plan.ensureLength(vertex, b)) return [];
    plan.add({ kind: 'metric.isosceles-altitude', vertex, a, b, midpoint: foot }, [
      plan.division(foot)!,
      length(vertex, a),
      length(vertex, b),
      length(a, b),
    ]);
  }
  if (!plan.ensureLength(apex, corner)) return [];
  const [firstVertex, secondVertex] = line(apex, corner);
  plan.add({ kind: 'metric.pythagoras-converse', at: foot, a: firstVertex, b: secondVertex }, [
    length(foot, apex),
    length(foot, corner),
    length(apex, corner),
  ]);
  const height = line(apex, foot),
    directions = [line(a, b), line(foot, corner)];
  for (const carrier of directions)
    if (!plan.contained(carrier, plane) || !plan.membership(foot, { kind: 'line', line: carrier })) return [];
  for (const [first, second] of [directions, [...directions].reverse()])
    plan.add({ kind: 'perpendicular.two-directions', line: height, first, second, plane, intersection: foot }, [
      orthogonal(height, first),
      orthogonal(height, second),
      contained(first, plane),
      contained(second, plane),
      on(foot, first),
      on(foot, second),
    ]);
  if (!appendBaseHeight(plan, apex, triangle, foot, plane)) return [];
  const recipe = plan.finish('measure.tetra.isosceles-height');
  return recipe ? [{ ...recipe, argument: 'base-height' }] : [];
}

/** Base-height requests on the existing regular base; no computed height is admitted as given. */
export function nativeTetrahedronRecipes(base: ProofSnapshot, tetra: Tetra, context: ProofContext): readonly MeasureRecipe[] {
  const figure = base.figure;
  if (!figure) return [];
  if (figure.kind === 'box') return boxVolume(base, tetra);
  if (figure.kind === 'regular-octahedron') return octahedronVolume(base, tetra);
  const candidates: { apex: string; triangle: Triple; cycle: Cycle; foot: string | null }[] = [];
  if (figure.kind === 'regular-prism' && [3, 6].includes(figure.bottom.length))
    for (const [cycle, other] of [
      [figure.bottom, figure.top],
      [figure.top, figure.bottom],
    ] as const) {
      const triangle = tetra.filter((point) => cycle.includes(point));
      const apex = tetra.find((point) => other.includes(point));
      if (triangle.length === 3 && apex)
        candidates.push({ apex, triangle: triangle as unknown as Triple, cycle, foot: cycle[other.indexOf(apex)] });
    }
  if (figure.kind === 'regular-pyramid' && [3, 4].includes(figure.base.length) && tetra.includes(figure.apex)) {
    const triangle = tetra.filter((point) => point !== figure.apex);
    if (triangle.every((point) => figure.base.includes(point)))
      candidates.push({ apex: figure.apex, triangle: triangle as unknown as Triple, cycle: figure.base, foot: null });
  }
  const recipes: MeasureRecipe[] = [];
  for (const candidate of candidates)
    for (const argument of ['elementary', 'sides'] as const) {
      const plan = new MetricSpine(base),
        plane = plan.carrier(candidate.triangle);
      if (!appendNativeTriangleArea(plan, candidate.triangle, argument)) continue;
      const foot = candidate.foot ?? plan.centre(candidate.cycle);
      if (candidate.foot) {
        if (!plan.ensureLength(candidate.apex, foot)) continue;
      } else {
        const centre: ClaimDemand = { kind: 'polygon-centre', point: foot, cycle: candidate.cycle };
        plan.add({ kind: 'pyramid.stated-height', apex: candidate.apex, centre: foot, base: plane }, [centre]);
        plan.add({ kind: 'pyramid.height-direction', apex: candidate.apex, centre: foot, base: plane }, [centre]);
      }
      if (!appendBaseHeight(plan, candidate.apex, candidate.triangle, foot, plane)) continue;
      const recipe = plan.finish(`measure.tetra.base-height.${argument}`);
      if (recipe) recipes.push({ ...recipe, argument: 'base-height' });
    }
  void context;
  return recipeAlternatives(recipes);
}
