import { holds } from '../claim/truth';
import { congruentCornerCutObligation } from './congruentCornerCuts';
import {
  commonAngleAreas,
  incrementalMeasures,
  isoscelesAreaAltitudes,
  projectedTriangleAltitudes,
  projectedVolumeBaseAltitudes,
} from './incrementalMeasures';
import { squarePyramidLateralFace, statedPyramidLateralArea } from './pyramidDimensions';
import { squareFaceDiagonalArea } from './squareFaceDiagonalArea';
import { regularShortChordRole } from './regularShortChords';
import { noncentralDivision } from './equilateralCevians';
import { theoremLength } from './theoremDeclaration';
import { structuralIndex } from '../planning/structure';
import { equilateralTriangle, isoscelesPrismDiagonals } from '../planning/structure/shapes';
import { triangleAreaBackward } from './backwardMetric';
import { polygonFans } from '../claim/polygonFans';
import { planeTriple } from '../claim/planes';
import { compare, factKey, stableKey } from '../claim/identity';
import type {
  BackwardObligation,
  BoundRuleView,
  Claim,
  ClaimPattern,
  ProofSnapshot,
  RuleBinding,
  RuleView,
  Square,
  Triple,
} from '../claim/types';
import { authoredDivisionWitnesses } from '../definitions/declarations';
import { RAD_ONE, radAdd, radEq, radFromRat, radMul, radMulRat, radSign, radSquare, radSub } from '../../math/rad';
import { rat } from '../../math/rational';
import { findClaim, line, makeRule, orthogonal, result, sameLine } from './pilotIncidence';
import type { IncrementalGeometryCursor, IncrementalGeometryView } from './incrementalGeometry';

function length(facts: readonly Claim[], a: string, b: string) {
  return findClaim(facts, 'length-sq', (claim) => sameLine(claim.segment, line(a, b)) && radSign(claim.value) > 0);
}
const area = (triangle: Triple, value: Extract<Claim, { kind: 'triangle-area-sq' }>['value']): Claim => ({
  kind: 'triangle-area-sq',
  triangle,
  value,
});
const validTriangle = (triangle: Triple) => triangle.length === 3 && new Set(triangle).size === 3;

/** Retained planes, explicit requests and proved polygon fans; never coordinate-selected triples. */
function* triangles(view: RuleView): Iterable<Triple> {
  const seen = new Set<string>();
  const emitted = new Set<string>();
  for (const [, record] of (view.requestedTriangleScope ? [] : Object.entries(view.snapshot.planes)).sort(([a], [b]) => compare(a, b))) {
    if (!view.spend()) return;
    if (!('triple' in record)) continue;
    const key = [...record.triple].sort(compare).join('\0');
    if (validTriangle(record.triple) && !seen.has(key)) {
      seen.add(key);
      if (view.requestedTriangles?.length) {
        if (!view.spend()) return;
        const ordered = stableKey(record.triple);
        if (!view.spend()) return;
        emitted.add(ordered);
      }
      yield record.triple;
    }
  }
  for (const triangle of view.requestedTriangles ?? []) {
    if (!view.spend()) return;
    if (!validTriangle(triangle)) continue;
    if (!view.spend()) return;
    const ordered = stableKey(triangle);
    if (!view.spend()) return;
    if (emitted.has(ordered)) continue;
    // Different explicit orders can supply different ordered premise alternatives.
    if (!view.spend()) return;
    emitted.add(ordered);
    yield triangle;
  }
  if (view.requestedTriangleScope) return;
  for (const { claim } of view.facts) {
    if (!view.spend()) return;
    if (claim.kind !== 'convex-polygon') continue;
    for (const fan of polygonFans(claim.cycle, view.spend))
      for (const triangle of fan) {
        const key = [...triangle].sort(compare).join('\0');
        if (!view.spend()) return;
        if (seen.has(key)) continue;
        seen.add(key);
        yield triangle;
      }
  }
}
/** A finite request retains the exact triangle order; it supplies no metric evidence. */
function boundTriangle(view: BoundRuleView, triangle: Triple): boolean {
  if (!validTriangle(triangle)) return false;
  const same = (other: Triple) => other.every((point, at) => point === triangle[at]);
  for (const requested of view.requestedTriangles ?? []) {
    if (!view.spend()) return false;
    if (same(requested)) return true;
  }
  let retained = false;
  for (const id in view.snapshot.planes) {
    if (!view.spend()) return false;
    const record = view.snapshot.planes[id];
    if ('triple' in record && same(record.triple)) retained = true;
  }
  // Pay every plane record before accepting, independently of insertion order.
  if (retained) return true;
  for (const polygon of view.matching('convex-polygon', () => true)) {
    if (polygon.kind !== 'convex-polygon') continue;
    for (const fan of polygonFans(polygon.cycle, view.spend)) for (const candidate of fan) if (same(candidate)) return true;
  }
  return false;
}
function boundLength(view: BoundRuleView, a: string, b: string) {
  return view.matching('length-sq', (claim) => sameLine(claim.segment, line(a, b)) && radSign(claim.value) > 0);
}

export const areaRightTriangle = makeRule({
  id: 'area.right-triangle',
  theorem: {
    inverse: incrementalMeasures,
    outputKinds: ['triangle-area-sq'],
    reads: ['orthogonal-directions', 'length-sq', 'convex-polygon'],
    outputs: (binding) => {
      return [{ kind: 'triangle-area-sq', triangle: binding.triangle }];
    },
    dependencies: (binding) => ({ points: [...binding.triangle, binding.rightVertex], planes: [] }),
  },
  backward: triangleAreaBackward('area.right-triangle'),
  backwardKinds: ['triangle-area-sq'],
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  *bindings(view) {
    for (const triangle of triangles(view))
      for (const rightVertex of triangle) yield { kind: 'area.right-triangle', triangle, rightVertex };
  },
  bound: {
    domain: (view, binding) => binding.triangle.includes(binding.rightVertex) && boundTriangle(view, binding.triangle),
    *select(view, binding) {
      const [a, b] = binding.triangle.filter((point) => point !== binding.rightVertex);
      const perpendicular = view.lookup(orthogonal(line(binding.rightVertex, a), line(binding.rightVertex, b)));
      if (!perpendicular) return;
      for (const first of boundLength(view, binding.rightVertex, a))
        for (const second of boundLength(view, binding.rightVertex, b)) yield [perpendicular, first, second];
    },
  },
  hypotheses(_snapshot, binding, facts) {
    if (!validTriangle(binding.triangle) || !binding.triangle.includes(binding.rightVertex)) return null;
    const [a, b] = binding.triangle.filter((point) => point !== binding.rightVertex);
    const first = length(facts, binding.rightVertex, a),
      second = length(facts, binding.rightVertex, b);
    return first && second ? [orthogonal(line(binding.rightVertex, a), line(binding.rightVertex, b)), first, second] : null;
  },
  conclude(_snapshot, binding, premises) {
    const first = premises[1],
      second = premises[2];
    if (first.kind !== 'length-sq' || second.kind !== 'length-sq') return null;
    return result(area(binding.triangle, radMulRat(radMul(first.value, second.value), rat(1n, 4n))));
  },
});
export const areaBaseAltitude = makeRule({
  id: 'area.base-altitude',
  theorem: {
    inverse: incrementalMeasures,
    outputKinds: ['triangle-area-sq'],
    reads: ['on-line', 'orthogonal-directions', 'length-sq', 'convex-polygon'],
    outputs: (binding) => {
      return [{ kind: 'triangle-area-sq', triangle: binding.triangle }];
    },
    dependencies: (binding) => ({ points: [...binding.triangle, binding.vertex, binding.foot], planes: [] }),
  },
  backward: triangleAreaBackward('area.base-altitude'),
  backwardKinds: ['triangle-area-sq'],
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  *bindings(view) {
    const byLine = new Map<string, string[]>();
    const perpendiculars = new Set<string>();
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind === 'on-line') {
        const key = line(...claim.line).join('\0');
        byLine.set(key, [...(byLine.get(key) ?? []), claim.point]);
      }
      if (claim.kind === 'orthogonal-directions') perpendiculars.add(factKey(claim));
    }
    for (const triangle of triangles(view))
      for (const vertex of triangle) {
        const [a, b] = triangle.filter((point) => point !== vertex),
          base = line(a, b);
        for (const foot of byLine.get(base.join('\0')) ?? []) {
          if (!view.spend()) return;
          if (foot !== vertex && perpendiculars.has(factKey(orthogonal(line(vertex, foot), base))))
            yield { kind: 'area.base-altitude', triangle, vertex, foot };
        }
      }
  },
  bound: {
    domain: (view, binding) =>
      binding.triangle.includes(binding.vertex) && binding.foot !== binding.vertex && boundTriangle(view, binding.triangle),
    *select(view, binding) {
      const [a, b] = binding.triangle.filter((point) => point !== binding.vertex),
        base = line(a, b);
      const placement = view.lookup({ kind: 'on-line', point: binding.foot, line: base });
      const perpendicular = view.lookup(orthogonal(line(binding.vertex, binding.foot), base));
      if (!placement || !perpendicular) return;
      for (const baseLength of boundLength(view, a, b))
        for (const height of boundLength(view, binding.vertex, binding.foot)) yield [placement, perpendicular, baseLength, height];
    },
  },
  hypotheses(_snapshot, binding, facts) {
    if (!validTriangle(binding.triangle) || !binding.triangle.includes(binding.vertex) || binding.foot === binding.vertex) return null;
    const [a, b] = binding.triangle.filter((point) => point !== binding.vertex),
      base = line(a, b);
    const baseLength = length(facts, a, b),
      height = length(facts, binding.vertex, binding.foot);
    return baseLength && height
      ? [{ kind: 'on-line', point: binding.foot, line: base }, orthogonal(line(binding.vertex, binding.foot), base), baseLength, height]
      : null;
  },
  conclude(_snapshot, binding, premises) {
    const base = premises[2],
      height = premises[3];
    if (base.kind !== 'length-sq' || height.kind !== 'length-sq') return null;
    const value = radMulRat(radMul(base.value, height.value), rat(1n, 4n));
    return radSign(value) > 0 ? result(area(binding.triangle, value)) : null;
  },
});
/** One side-length class supplies all three projected chords of an alternate-vertex prism triangle. */
function alternatePrismTriangle(figure: ProofSnapshot['figure'], triangle: Triple): boolean {
  if (figure?.kind !== 'regular-prism' || figure.bottom.length !== 6) return false;
  if (!triangle.some((point) => figure.bottom.includes(point)) || !triangle.some((point) => figure.top.includes(point))) return false;
  const projected = triangle.map((point) => {
    if (figure.bottom.includes(point)) return point;
    const index = figure.top.indexOf(point);
    return index < 0 ? undefined : figure.bottom[index];
  });
  if (!projected.every((point) => point !== undefined)) return false;
  const [a, b, c] = projected;
  return !!(
    regularShortChordRole(figure.bottom, [a, b]) &&
    regularShortChordRole(figure.bottom, [b, c]) &&
    regularShortChordRole(figure.bottom, [c, a])
  );
}

function isoscelesAreaRow(triangle: Triple, vertex: string, a: string, b: string): BackwardObligation {
  return {
    binding: { kind: 'area.isosceles', triangle, vertex },
    premises: [theoremLength(a, b), theoremLength(vertex, a), theoremLength(vertex, b)],
    conditions: [],
  };
}

const HALF = radFromRat(rat(1n, 2n));

/** An authored midpoint of a square diagonal supplies the right angle between its radii to adjacent vertices. */
function* squareCentreArea(
  view: IncrementalGeometryView,
  triangle: Triple,
  centre: string,
  index: ReturnType<typeof structuralIndex>,
): IncrementalGeometryCursor {
  if (!triangle.includes(centre)) return;
  const snapshot = view.snapshot();
  const divisions = authoredDivisionWitnesses(centre, snapshot.points[centre]);
  if (!divisions.length) return;
  const [a, b] = triangle.filter((point) => point !== centre);
  for (const { cycle, square } of index.structure.rings) {
    if (!view.spend()) return;
    if (!square || !cycle.includes(a) || !cycle.includes(b) || Math.abs(cycle.indexOf(a) - cycle.indexOf(b)) % 2 !== 1) continue;
    const midpoint = divisions.find(
      (claim) => radEq(claim.t, HALF) && cycle.includes(claim.a) && (cycle.indexOf(claim.a) + 2) % 4 === cycle.indexOf(claim.b),
    );
    if (!midpoint) continue;
    const ring = cycle as Square;
    const centreClaim = { kind: 'polygon-centre', point: centre, cycle: ring } as const;
    yield {
      kind: 'row',
      obligation: {
        binding: { kind: 'regular.centre', centre, cycle: ring },
        premises: [{ kind: 'regular-polygon', cycle: ring }, midpoint],
        conditions: [],
      },
    };
    yield {
      kind: 'row',
      obligation: {
        binding: { kind: 'square.diagonals', square: ring, centre },
        premises: [{ kind: 'square', cycle: ring }, centreClaim],
        conditions: [],
      },
    };
    yield {
      kind: 'row',
      obligation: {
        binding: { kind: 'area.right-triangle', triangle, rightVertex: centre },
        premises: [orthogonal(line(centre, a), line(centre, b)), theoremLength(centre, a), theoremLength(centre, b)],
        conditions: [],
      },
    };
  }
}

/** Prefer an area from right radii or native equal legs before opening an auxiliary altitude. */
function* nativeDistanceVolumeAreas(view: IncrementalGeometryView): IncrementalGeometryCursor {
  if (view.context?.method !== 'volume' || view.goal.kind !== 'triangle-area-sq') return;
  const snapshot = view.snapshot(),
    triangle = view.goal.triangle;
  const root = view.requestedGoals?.().find((pattern): pattern is Extract<ClaimPattern, { kind: 'distance-sq' }> => {
    if (pattern.kind !== 'distance-sq') return false;
    const base = planeTriple(snapshot, pattern.plane);
    return !!base && triangle.every((point) => point === pattern.point || base.includes(point));
  });
  if (!root) return;
  if (yield* statedPyramidLateralArea(view, triangle)) return;
  const lateral = squarePyramidLateralFace(snapshot, root.point, root.plane);
  if (lateral && triangle.every((point) => lateral.includes(point))) {
    yield* isoscelesAreaAltitudes(view);
    return;
  }
  const index = structuralIndex(snapshot);
  yield* squareCentreArea(view, triangle, root.point, index);
  if (equilateralTriangle(index, triangle)) return;
  for (const vertex of triangle) {
    if (!view.spend()) return;
    const [a, b] = triangle.filter((point) => point !== vertex);
    const first = line(vertex, a),
      second = line(vertex, b);
    if (
      !index.structure.equalClasses.some(
        (group) => group.some((side) => sameLine(side, first)) && group.some((side) => sameLine(side, second)),
      ) ||
      holds(snapshot, orthogonal(first, second))
    )
      continue;
    yield { kind: 'row', obligation: isoscelesAreaRow(triangle, vertex, a, b) };
  }
}

/** The median in an isosceles triangle gives the altitude; its midpoint need not be a new named object. */
export const areaIsosceles = makeRule({
  id: 'area.isosceles',
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  backwardKinds: ['triangle-area-sq'],
  theorem: {
    backwardEarly: true,
    inverse: nativeDistanceVolumeAreas,
    outputKinds: ['triangle-area-sq'],
    outputs: ({ triangle }) => [{ kind: 'triangle-area-sq', triangle }],
    dependencies: ({ triangle }) => ({ points: triangle, planes: [] }),
  },
  *backward(view) {
    if (view.goal.kind !== 'triangle-area-sq') return;
    const triangle = view.goal.triangle;
    const sharedChords = alternatePrismTriangle(view.snapshot.figure, triangle);
    const index = structuralIndex(view.snapshot);
    const distance = view
      .requestedGoals?.()
      .find(
        (root) =>
          root.kind === 'distance-to-line-sq' && triangle.includes(root.point) && root.line.every((point) => triangle.includes(point)),
      );
    for (const vertex of triangle) {
      if (!view.spend()) return;
      const [a, b] = triangle.filter((point) => point !== vertex);
      const cut = noncentralDivision(view.snapshot, vertex);
      const sharedCevians = cut && [a, b].every((apex) => equilateralTriangle(index, [cut.a, cut.b, apex]));
      const sharedLegs = sharedChords && holds(view.snapshot, { kind: 'equal-length', first: [vertex, a], second: [vertex, b] });
      const prismDiagonals = isoscelesPrismDiagonals(index, vertex, [a, b]);
      if (prismDiagonals && distance?.kind === 'distance-to-line-sq' && distance.line.includes(vertex)) {
        // Congruence gives the equality while the target diagonal serves both area and altitude.
        yield {
          binding: { kind: 'area.isosceles', triangle, vertex },
          premises: [
            theoremLength(a, b),
            theoremLength(...distance.line),
            { kind: 'equal-length', first: [vertex, a], second: [vertex, b] },
          ],
          conditions: [],
        };
      }
      // One shared calculation justifies offering this reduction before the usual altitude search.
      if (
        !sharedCevians &&
        !sharedLegs &&
        !prismDiagonals &&
        (holds(view.snapshot, { kind: 'equal-length', first: [a, b], second: [vertex, a] }) ||
          !congruentCornerCutObligation(
            view.snapshot,
            [
              [vertex, a],
              [vertex, b],
            ],
            view.spend,
          ))
      )
        continue;
      yield isoscelesAreaRow(triangle, vertex, a, b);
    }
  },
  *bindings() {},
  hypotheses(_snapshot, { triangle, vertex }, facts) {
    if (!validTriangle(triangle) || !triangle.includes(vertex)) return null;
    const [a, b] = triangle.filter((point) => point !== vertex);
    const base = length(facts, a, b),
      first = length(facts, vertex, a),
      second = length(facts, vertex, b);
    if (!base) return null;
    if (first && second) return radEq(first.value, second.value) ? [base, first, second] : null;
    const leg = first ?? second;
    if (!leg) return null;
    const equal = factKey({ kind: 'equal-length', first: [vertex, a], second: [vertex, b] });
    const equality = findClaim(facts, 'equal-length', (claim) => factKey(claim) === equal);
    return equality ? [base, leg, equality] : null;
  },
  conclude(_snapshot, { triangle }, [base, leg]) {
    if (base.kind !== 'length-sq' || leg.kind !== 'length-sq') return null;
    const halfBaseSquared = radMulRat(base.value, rat(1, 4));
    const altitudeSquared = radSub(leg.value, halfBaseSquared);
    return radSign(altitudeSquared) > 0 ? result(area(triangle, radMul(halfBaseSquared, altitudeSquared))) : null;
  },
});

/** Square of the section altitude by Pythagoras, multiplied by the square of
 * the shared base before the projected altitude is evaluated. */
const areaProjectedRightTriangle = makeRule({
  id: 'area.projected-right-triangle',
  theorem: {
    backwardEarly: true,
    inverse: projectedTriangleAltitudes,
    repairRoles: projectedVolumeBaseAltitudes,
    outputKinds: ['triangle-area-sq'],
    outputs: (binding) => [{ kind: 'triangle-area-sq', triangle: binding.triangle }],
    dependencies: ({ triangle, projection, foot, plane }) => ({
      points: [...triangle, projection, foot],
      planes: [plane],
    }),
  },
  family: 'stereometry',
  chapter: 'perpendicularity',
  cost: 1,
  print: 'step',
  *bindings() {},
  hypotheses(_snapshot, { triangle, vertex, projection, foot, plane }, facts) {
    if (!validTriangle(triangle) || !triangle.includes(vertex) || new Set([...triangle, projection, foot]).size !== 5) return null;
    const [a, b] = triangle.filter((point) => point !== vertex);
    const base = line(a, b);
    const baseLength = length(facts, a, b),
      rise = length(facts, vertex, projection),
      first = length(facts, projection, a),
      second = length(facts, projection, b);
    return baseLength && rise && first && second
      ? [
          { kind: 'foot-plane', point: vertex, plane, foot: projection },
          { kind: 'line-in-plane', line: base, plane },
          { kind: 'foot-line', point: projection, line: base, foot },
          orthogonal(line(vertex, foot), base),
          orthogonal(line(projection, a), line(projection, b)),
          baseLength,
          rise,
          first,
          second,
        ]
      : null;
  },
  conclude(_snapshot, { triangle }, premises) {
    const [base, rise, first, second] = premises.slice(5);
    if (base.kind !== 'length-sq' || rise.kind !== 'length-sq' || first.kind !== 'length-sq' || second.kind !== 'length-sq') return null;
    return result(area(triangle, radMulRat(radAdd(radMul(base.value, rise.value), radMul(first.value, second.value)), rat(1n, 4n))));
  },
});

export const areaEquilateral = makeRule({
  id: 'area.equilateral',
  theorem: {
    inverse: incrementalMeasures,
    outputKinds: ['triangle-area-sq'],
    reads: ['length-sq', 'convex-polygon'],
    outputs: (binding) => {
      return [{ kind: 'triangle-area-sq', triangle: binding.triangle }];
    },
    dependencies: (binding) => ({ points: [...binding.triangle], planes: [] }),
  },
  backward: triangleAreaBackward('area.equilateral'),
  backwardKinds: ['triangle-area-sq'],
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  *bindings(view) {
    for (const triangle of triangles(view)) yield { kind: 'area.equilateral', triangle };
  },
  hypotheses(_snapshot, binding, facts) {
    if (!validTriangle(binding.triangle)) return null;
    const [a, b, c] = binding.triangle;
    const first = length(facts, a, b),
      second = length(facts, b, c),
      third = length(facts, c, a);
    // Three positive equal measured sides imply a nondegenerate equilateral triangle.
    return first && second && third && radEq(first.value, second.value) && radEq(first.value, third.value) ? [first, second, third] : null;
  },
  conclude(_snapshot, binding, premises) {
    const side = premises[0];
    return side.kind === 'length-sq' ? result(area(binding.triangle, radMulRat(radSquare(side.value), rat(3n, 16n)))) : null;
  },
});
/**
 * Last resort: priced above the half-base-times-altitude route, which the curriculum teaches first. That route
 * costs the midpoint of the base 2, the altitude of the isosceles triangle 1, Pythagoras 1 and the half-product 1,
 * so Heron stands one above their sum.
 */
export const areaHeron = makeRule({
  id: 'area.heron',
  theorem: {
    inverse: incrementalMeasures,
    outputKinds: ['triangle-area-sq'],
    reads: ['length-sq', 'convex-polygon'],
    outputs: (binding) => {
      return [{ kind: 'triangle-area-sq', triangle: binding.triangle }];
    },
    dependencies: (binding) => ({ points: [...binding.triangle], planes: [] }),
  },
  backward: triangleAreaBackward('area.heron'),
  backwardKinds: ['triangle-area-sq'],
  family: 'formula',
  chapter: 'planimetry',
  cost: 6,
  print: 'step',
  *bindings(view) {
    for (const triangle of triangles(view)) yield { kind: 'area.heron', triangle };
  },
  hypotheses(_snapshot, binding, facts) {
    if (!validTriangle(binding.triangle)) return null;
    const [a, b, c] = binding.triangle;
    const first = length(facts, a, b),
      second = length(facts, b, c),
      third = length(facts, c, a);
    return first && second && third ? [first, second, third] : null;
  },
  conclude(_snapshot, binding, premises) {
    const [first, second, third] = premises;
    if (first.kind !== 'length-sq' || second.kind !== 'length-sq' || third.kind !== 'length-sq') return null;
    const x = first.value,
      y = second.value,
      z = third.value;
    const pairProducts = radAdd(radAdd(radMul(x, y), radMul(y, z)), radMul(z, x));
    const squares = radAdd(radAdd(radSquare(x), radSquare(y)), radSquare(z));
    const value = radMulRat(radSub(radMulRat(pairProducts, rat(2n)), squares), rat(1n, 16n));
    return radSign(value) > 0 ? result(area(binding.triangle, value)) : null;
  },
});
type CommonAngle = Extract<RuleBinding, { kind: 'area.common-angle' }>;
const commonAngleDivision = (facts: readonly Claim[], point: string, at: string, end: string) =>
  findClaim(
    facts,
    'division',
    (claim) => claim.point === point && ((claim.a === at && claim.b === end) || (claim.a === end && claim.b === at)),
  );
const shareFrom = (claim: Extract<Claim, { kind: 'division' }>, at: string) => (claim.a === at ? claim.t : radSub(RAD_ONE, claim.t));
/** Triangles with a common angle have areas in the ratio of the products of the sides of that angle. */
export const areaCommonAngle = makeRule({
  id: 'area.common-angle',
  theorem: {
    inverse: commonAngleAreas,
    backwardEarly: true,
    outputKinds: ['triangle-area-sq'],
    reads: ['division', 'triangle-area-sq'],
    outputs: (binding) => [{ kind: 'triangle-area-sq', triangle: [binding.at, binding.first, binding.second] as Triple }],
    dependencies: (binding) => ({ points: [binding.at, binding.a, binding.b, binding.first, binding.second], planes: [] }),
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  *bindings(view) {
    for (const binding of view.requestedBindings ?? []) {
      if (!view.spend()) return;
      if (binding.kind === 'area.common-angle') yield binding;
    }
  },
  hypotheses(_snapshot, binding: CommonAngle, facts) {
    const { at, a, b, first, second } = binding;
    const triangle: Triple = [at, a, b];
    if (!validTriangle(triangle) || new Set([at, a, b, first, second]).size !== 5) return null;
    const near = commonAngleDivision(facts, first, at, a),
      far = commonAngleDivision(facts, second, at, b);
    const metric = findClaim(
      facts,
      'triangle-area-sq',
      (claim) => radSign(claim.value) > 0 && factKey(claim) === factKey(area(triangle, claim.value)),
    );
    if (!near || !far || !metric || radSign(shareFrom(near, at)) <= 0 || radSign(shareFrom(far, at)) <= 0) return null;
    return [near, far, metric];
  },
  conclude(_snapshot, { at, first, second }, premises) {
    const [near, far, metric] = premises;
    if (near.kind !== 'division' || far.kind !== 'division' || metric.kind !== 'triangle-area-sq') return null;
    return result(area([at, first, second], radMul(radSquare(radMul(shareFrom(near, at), shareFrom(far, at))), metric.value)));
  },
});
export const areaEdgeScale = makeRule({
  id: 'area.edge-scale',
  theorem: {
    inverse: incrementalMeasures,
    outputKinds: ['triangle-area-sq'],
    reads: ['division', 'triangle-area-sq'],
    outputs: (binding) =>
      [binding.a, binding.b].map((endpoint) => ({
        kind: 'triangle-area-sq',
        triangle: [binding.fixed, endpoint, binding.point] as Triple,
      })),
    dependencies: (binding) => ({ points: [binding.fixed, binding.a, binding.b, binding.point], planes: [] }),
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  *bindings(view) {
    const byEdge = new Map<string, Extract<Claim, { kind: 'triangle-area-sq' }>[]>();
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind !== 'triangle-area-sq' || !validTriangle(claim.triangle)) continue;
      for (let at = 0; at < 3; at++) {
        const key = line(claim.triangle[at], claim.triangle[(at + 1) % 3]).join('\0');
        byEdge.set(key, [...(byEdge.get(key) ?? []), claim]);
      }
    }
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind !== 'division') continue;
      for (const metric of byEdge.get(line(claim.a, claim.b).join('\0')) ?? []) {
        if (!view.spend()) return;
        const fixed = metric.triangle.find((point) => point !== claim.a && point !== claim.b)!;
        yield { kind: 'area.edge-scale', fixed, a: claim.a, b: claim.b, point: claim.point };
      }
    }
  },
  hypotheses(_snapshot, binding, facts) {
    const triangle: Triple = [binding.fixed, binding.a, binding.b];
    if (!validTriangle(triangle) || triangle.includes(binding.point)) return null;
    const d = findClaim(
      facts,
      'division',
      (claim) =>
        claim.point === binding.point &&
        ((claim.a === binding.a && claim.b === binding.b) || (claim.a === binding.b && claim.b === binding.a)),
    );
    const metric = findClaim(
      facts,
      'triangle-area-sq',
      (claim) => radSign(claim.value) > 0 && factKey(claim) === factKey(area(triangle, claim.value)),
    );
    return d && metric ? [d, metric] : null;
  },
  conclude(_snapshot, binding, premises) {
    const d = premises[0],
      metric = premises[1];
    if (d.kind !== 'division' || metric.kind !== 'triangle-area-sq') return null;
    const t = d.a === binding.a ? d.t : radSub(RAD_ONE, d.t),
      other = radSub(RAD_ONE, t);
    return result(
      area([binding.fixed, binding.a, binding.point], radMul(radSquare(t), metric.value)),
      area([binding.fixed, binding.b, binding.point], radMul(radSquare(other), metric.value)),
    );
  },
});

export const TRIANGLE_AREA_RULES = [
  areaRightTriangle,
  areaBaseAltitude,
  areaIsosceles,
  areaProjectedRightTriangle,
  areaEquilateral,
  squareFaceDiagonalArea,
  areaHeron,
  areaEdgeScale,
  areaCommonAngle,
] as const;
