import { regularHexagonArea } from './regularHexagonArea';
import { holds } from '../claim/truth';
import { centreId } from '../planning/structure/virtualPoints';
import { openPolygonMetric } from './polygonMetricProposals';
import { incrementalSolidGeometry } from './incrementalSolids';
import { figureCapabilities, tetrahedronRegularityPremises } from './figureCapabilities';
/** Native totals use explicit measured premises; source topology certifies partitions and congruence only. */
import { RAD_ONE, radAdd, radDiv, radEq, radFromInt, radMul, radSign, radSqrt, radSquare } from '../../math/rad';
import { rat } from '../../math/rational';
import { canonicalSurfaceTerms, compare, factKey } from '../claim/identity';
import { figureFaces } from '../claim/sectionTruth';
import type { Claim, Cycle, FigureSource, LineRef, RuleRegistry, Square, Triple, RuleBinding } from '../claim/types';
import { validateFigureSource } from './figureSources';
import { findClaim, line, makeRule, result, sameLine } from './pilotIncidence';
import { nativeOrbits, selectedBodyFaces, selectedBodyVertices } from './solidObligations';

const cycleKey = (cycle: Cycle) => factKey({ kind: 'convex-polygon', cycle });
const sameCycle = (a: Cycle, b: Cycle) => cycleKey(a) === cycleKey(b);
const validCycle = (cycle: Cycle) => cycle.length >= 3 && cycle.length <= 40 && new Set(cycle).size === cycle.length;
const verticesOf = (figure: FigureSource) => [...new Set(figureFaces(figure).flat())].sort(compare);
const sameSet = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && new Set(a).size === a.length && a.every((p) => b.includes(p));
const area = (facts: readonly Claim[], cycle: Cycle) =>
  findClaim(facts, 'polygon-area-sq', (c) => sameCycle(c.cycle, cycle) && radSign(c.value) > 0);
const length = (facts: readonly Claim[], segment: LineRef) =>
  findClaim(facts, 'length-sq', (c) => sameLine(c.segment, segment) && radSign(c.value) > 0);
const faceSet = (a: readonly Cycle[], b: readonly Cycle[]) => sameSet(a.map(cycleKey), b.map(cycleKey));

function trianglePolygonHypotheses(
  binding: Extract<RuleBinding, { kind: 'area.triangle-polygon' }>,
  facts: readonly Claim[],
): readonly Claim[] | null {
  if (binding.cycle.length !== 3 || !validCycle(binding.cycle)) return null;
  const measured = findClaim(facts, 'triangle-area-sq', (c) => sameSet(c.triangle, binding.cycle) && radSign(c.value) > 0);
  return measured ? [measured] : null;
}
export const areaTrianglePolygon = makeRule({
  id: 'area.triangle-polygon',
  backwardKinds: ['polygon-area-sq'],
  *backward(view) {
    const goal = view.goal;
    if (goal.kind !== 'polygon-area-sq' || goal.cycle.length !== 3 || !view.spend()) return;
    const binding = { kind: 'area.triangle-polygon', cycle: goal.cycle as Triple } as const;
    const premises = trianglePolygonHypotheses(binding, [{ kind: 'triangle-area-sq', triangle: binding.cycle, value: RAD_ONE }]);
    if (premises) yield { binding, premises: premises.map(openPolygonMetric), conditions: [] };
  },
  theorem: {
    inverse: incrementalSolidGeometry,
    outputs: (binding) => {
      return [{ kind: 'polygon-area-sq', cycle: binding.cycle }];
    },
    dependencies: (binding) => ({ points: [...binding.cycle], planes: [] }),
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 0,
  *bindings(view) {
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind === 'triangle-area-sq') yield { kind: 'area.triangle-polygon', cycle: claim.triangle };
    }
  },
  hypotheses: (_snapshot, binding, facts) => trianglePolygonHypotheses(binding, facts),
  conclude(_snapshot, binding, premises) {
    const measured = premises[0];
    return measured.kind === 'triangle-area-sq' ? result({ kind: 'polygon-area-sq', cycle: binding.cycle, value: measured.value }) : null;
  },
});
function regularFanHypotheses(
  binding: Extract<RuleBinding, { kind: 'area.regular-fan' }>,
  facts: readonly Claim[],
): readonly Claim[] | null {
  if (![3, 4, 6, 8, 12].includes(binding.cycle.length) || !validCycle(binding.cycle) || binding.cycle.includes(binding.centre)) return null;
  const triangle: Triple = [binding.centre, binding.cycle[0], binding.cycle[1]];
  const measured = findClaim(facts, 'triangle-area-sq', (c) => sameSet(c.triangle, triangle) && radSign(c.value) > 0);
  return measured
    ? [{ kind: 'regular-polygon', cycle: binding.cycle }, { kind: 'polygon-centre', point: binding.centre, cycle: binding.cycle }, measured]
    : null;
}
export const areaRegularFan = makeRule({
  id: 'area.regular-fan',
  backwardKinds: ['polygon-area-sq'],
  *backward(view) {
    const goal = view.goal;
    // The fan of a polygon with six or more sides is its first measure; a triangle or square has shorter ones, kept for later.
    if (
      goal.kind !== 'polygon-area-sq' ||
      goal.cycle.length >= 6 !== (view.early === true) ||
      !view.spend() ||
      !holds(view.snapshot, { kind: 'regular-polygon', cycle: goal.cycle })
    )
      return;
    const centre = centreId(goal.cycle);
    if (!centre || (goal.cycle.length <= 4 && !view.snapshot.points[centre])) return;
    const binding = { kind: 'area.regular-fan', cycle: goal.cycle, centre } as const;
    // A numeric prototype selects the original hypothesis shape; its value is discarded, never admitted as evidence.
    const premises = regularFanHypotheses(binding, [
      { kind: 'triangle-area-sq', triangle: [centre, goal.cycle[0], goal.cycle[1]], value: RAD_ONE },
    ]);
    if (premises) yield { binding, premises: premises.map(openPolygonMetric), conditions: [] };
  },
  theorem: {
    inverse: incrementalSolidGeometry,
    backwardFacts: ['regular-polygon', 'polygon-centre'],
    backwardEarly: true,
    outputs: (binding) => {
      return [{ kind: 'polygon-area-sq', cycle: binding.cycle }];
    },
    dependencies: (binding) => ({ points: [...binding.cycle, binding.centre], planes: [] }),
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  *bindings(view) {
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind !== 'polygon-centre') continue;
      for (const order of [claim.cycle, [...claim.cycle].reverse()])
        for (let at = 0; at < order.length; at++) {
          if (!view.spend()) return;
          yield { kind: 'area.regular-fan', cycle: [...order.slice(at), ...order.slice(0, at)], centre: claim.point };
        }
    }
  },
  hypotheses: (_snapshot, binding, facts) => regularFanHypotheses(binding, facts),
  conclude(_snapshot, binding, premises) {
    const measured = premises[2];
    return measured.kind === 'triangle-area-sq'
      ? result({ kind: 'polygon-area-sq', cycle: binding.cycle, value: radMul(radFromInt(binding.cycle.length ** 2), measured.value) })
      : null;
  },
});
export const solidTetrahedronVolume = makeRule({
  id: 'solid.tetrahedron-volume',
  theorem: {
    inverse: incrementalSolidGeometry,
    outputs: (binding) => {
      return [{ kind: 'solid-volume-sq', vertices: binding.vertices }];
    },
    dependencies: (binding) => ({ points: [...binding.vertices], planes: [] }),
  },
  family: 'strategy',
  chapter: 'volumes',
  cost: 0,
  *bindings(view) {
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind === 'tetra-volume-sq') yield { kind: 'solid.tetrahedron-volume', vertices: claim.tetra };
    }
  },
  hypotheses(snapshot, binding, facts) {
    const figure = validateFigureSource(snapshot);
    if (!figure || figure.kind === 'parallelogram-base' || !sameSet(binding.vertices, verticesOf(figure)) || binding.vertices.length !== 4)
      return null;
    const measured = findClaim(facts, 'tetra-volume-sq', (c) => sameSet(c.tetra, binding.vertices) && radSign(c.value) > 0);
    return measured ? [measured] : null;
  },
  conclude(_snapshot, binding, premises) {
    const measured = premises[0];
    return measured.kind === 'tetra-volume-sq'
      ? result({ kind: 'solid-volume-sq', vertices: binding.vertices, value: measured.value })
      : null;
  },
});

/** Equality of the native face partition recognizes all three octahedral choices of opposite poles. */
function octaPartition(figure: FigureSource, equator: Square, poles: LineRef): boolean {
  if (
    figure.kind !== 'regular-octahedron' ||
    !validCycle(equator) ||
    equator.length !== 4 ||
    !sameSet([...equator, ...poles], verticesOf(figure))
  )
    return false;
  return faceSet(
    poles.flatMap((pole) => equator.map((p, i) => [pole, p, equator[(i + 1) % 4]])),
    figureFaces(figure),
  );
}
export const solidOctahedronVolume = makeRule({
  id: 'solid.octahedron-volume',
  theorem: {
    inverse: incrementalSolidGeometry,
    outputs: (binding) => {
      return [{ kind: 'solid-volume-sq', vertices: binding.vertices }];
    },
    dependencies: (binding) => ({
      points: [...binding.vertices, ...binding.equator, ...binding.poles, binding.centre],
      planes: [binding.plane],
    }),
  },
  family: 'formula',
  chapter: 'volumes',
  cost: 3,
  print: 'step',
  *bindings(view) {
    const figure = figureCapabilities(view.snapshot.figure);
    if (figure?.kind !== 'regular-octahedron') return;
    const areas: Extract<Claim, { kind: 'polygon-area-sq' }>[] = [],
      normals: Extract<Claim, { kind: 'line-perp-plane' }>[] = [];
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind === 'polygon-area-sq' && claim.cycle.length === 4) areas.push(claim);
      if (claim.kind === 'line-perp-plane') normals.push(claim);
    }
    const vertices = verticesOf(figure);
    for (const measured of areas) {
      const equator: Square = [measured.cycle[0], measured.cycle[1], measured.cycle[2], measured.cycle[3]];
      const other = vertices.filter((p) => !equator.includes(p));
      if (other.length !== 2) continue;
      for (const poles of [
        [other[0], other[1]],
        [other[1], other[0]],
      ] as const)
        for (const normal of normals) {
          if (!view.spend()) return;
          if (!octaPartition(figure, equator, poles) || !normal.line.includes(poles[0])) continue;
          const centre = normal.line[normal.line[0] === poles[0] ? 1 : 0];
          yield { kind: 'solid.octahedron-volume', vertices, equator, poles, centre, plane: normal.plane };
        }
    }
  },
  hypotheses(snapshot, binding, facts) {
    const figure = validateFigureSource(snapshot),
      { vertices, equator, poles, centre, plane } = binding;
    if (!figure || !sameSet(vertices, verticesOf(figure)) || !octaPartition(figure, equator, poles) || vertices.includes(centre))
      return null;
    const measured = area(facts, equator),
      first = length(facts, [poles[0], centre]),
      second = length(facts, [poles[1], centre]);
    if (!measured || !first || !second || !radSqrt(first.value) || !radSqrt(second.value)) return null;
    return [
      measured,
      ...[...equator, centre].map((point): Claim => ({ kind: 'in-plane', point, plane })),
      { kind: 'line-perp-plane', line: line(poles[0], centre), plane },
      first,
      { kind: 'line-perp-plane', line: line(poles[1], centre), plane },
      second,
    ];
  },
  conclude(_snapshot, binding, premises) {
    const measured = premises[0],
      first = premises.at(-3),
      second = premises.at(-1);
    if (measured.kind !== 'polygon-area-sq' || first?.kind !== 'length-sq' || second?.kind !== 'length-sq') return null;
    const height = radAdd(radSqrt(first.value)!, radSqrt(second.value)!);
    return result({
      kind: 'solid-volume-sq',
      vertices: binding.vertices,
      value: radDiv(radMul(measured.value, radSquare(height)), radFromInt(9))!,
    });
  },
});

function cubeMetrics(figure: Extract<FigureSource, { kind: 'box' }>, facts: readonly Claim[]) {
  const edges: LineRef[] = [
    [figure.bottom[0], figure.bottom[1]],
    [figure.bottom[0], figure.bottom[3]],
    [figure.bottom[0], figure.top[0]],
  ];
  const metrics = edges.map((edge) => length(facts, edge));
  if (metrics.some((metric) => !metric)) return null;
  const proved = metrics.filter((metric) => metric !== undefined);
  return proved.every((metric) => radEq(metric.value, proved[0].value)) ? proved : null;
}
export const areaNativeCongruentFaces = makeRule({
  id: 'area.native-congruent-faces',
  theorem: {
    inverse: incrementalSolidGeometry,
    outputs: (binding) => {
      return binding.faces.map((cycle) => ({ kind: 'polygon-area-sq', cycle }));
    },
    dependencies: (binding) => ({ points: [...binding.representative, ...binding.faces.flat()], planes: [] }),
  },
  family: 'stereometry',
  chapter: 'polyhedra',
  cost: 1,
  print: 'step',
  *bindings(view) {
    const figure = figureCapabilities(view.snapshot.figure);
    if (!figure) return;
    const measured: Extract<Claim, { kind: 'polygon-area-sq' }>[] = [];
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind === 'polygon-area-sq') measured.push(claim);
    }
    const known = new Set(measured.map((claim) => cycleKey(claim.cycle)));
    for (const representative of measured)
      for (const orbit of nativeOrbits(figure)) {
        if (!view.spend()) return;
        if (!orbit.some((face) => sameCycle(face, representative.cycle))) continue;
        const others: Cycle[] = [];
        for (const face of orbit) {
          if (!view.spend()) return;
          if (sameCycle(face, representative.cycle) || known.has(cycleKey(face))) continue;
          others.push(face);
          yield { kind: 'area.native-congruent-faces', representative: representative.cycle, faces: [representative.cycle, face] };
        }
        if (others.length > 1)
          yield { kind: 'area.native-congruent-faces', representative: representative.cycle, faces: [representative.cycle, ...others] };
      }
  },
  hypotheses(snapshot, binding, facts) {
    const figure = figureCapabilities(validateFigureSource(snapshot)),
      { representative, faces } = binding;
    if (
      !figure ||
      faces.length < 2 ||
      !faces.every(validCycle) ||
      new Set(faces.map(cycleKey)).size !== faces.length ||
      faces.filter((face) => sameCycle(face, representative)).length !== 1
    )
      return null;
    const native = figureFaces(figure);
    if (faces.some((face) => !native.some((candidate) => sameCycle(candidate, face)))) return null;
    const orbit = nativeOrbits(figure).find((orbit) => faces.every((face) => orbit.some((candidate) => sameCycle(candidate, face))));
    const measured = area(facts, representative);
    if (!orbit || !measured) return null;
    if (figure.kind === 'box' && orbit.length === 6) {
      const metrics = cubeMetrics(figure, facts);
      return metrics ? [measured, ...metrics] : null;
    }
    return [measured, ...tetrahedronRegularityPremises(snapshot)];
  },
  conclude(_snapshot, binding, premises) {
    const measured = premises[0];
    return measured.kind === 'polygon-area-sq'
      ? result(
          ...binding.faces
            .filter((face) => !sameCycle(face, binding.representative))
            .map((cycle): Claim => ({ kind: 'polygon-area-sq', cycle, value: measured.value })),
        )
      : null;
  },
});
export const solidSurfaceSum = makeRule({
  id: 'solid.surface-sum',
  theorem: {
    inverse: incrementalSolidGeometry,
    outputs: (binding) => {
      return [{ kind: 'solid-surface-area', vertices: binding.vertices }];
    },
    dependencies: (binding) => ({ points: [...binding.vertices, ...binding.faces.flat()], planes: [] }),
  },
  family: 'formula',
  chapter: 'polyhedra',
  cost: 1,
  print: 'step',
  *bindings(view) {
    for (const binding of view.requestedBindings ?? []) {
      if (!view.spend()) return;
      if (binding.kind === 'solid.surface-sum') yield binding;
    }
    const figure = figureCapabilities(view.snapshot.figure);
    if (!figure || figure.kind === 'parallelogram-base') return;
    const faces = figureFaces(figure);
    for (const _face of faces) if (!view.spend()) return;
    yield { kind: 'solid.surface-sum', vertices: verticesOf(figure), faces };
  },
  hypotheses(snapshot, binding, facts) {
    if (!binding.faces.every(validCycle)) return null;
    const figure = validateFigureSource(snapshot);
    if (!figure || figure.kind === 'parallelogram-base') return null;
    if (sameSet(binding.vertices, verticesOf(figure)) && faceSet(binding.faces, figureFaces(figure))) {
      const areas = binding.faces.map((face) => area(facts, face));
      return areas.every((measured) => measured !== undefined) ? areas : null;
    }
    // A selected body: its certified shape lists the exterior faces; every other face of a partition is internal.
    const body = facts.find((fact) => {
      const faces = selectedBodyFaces(fact);
      return !!faces && sameSet(binding.vertices, selectedBodyVertices(fact)) && faceSet(binding.faces, faces);
    });
    if (!body) return null;
    const areas = binding.faces.map((face) => area(facts, face));
    return areas.every((measured) => measured !== undefined) ? [body, ...(areas as Claim[])] : null;
  },
  conclude(_snapshot, binding, premises) {
    const terms = canonicalSurfaceTerms(
      premises.flatMap((claim) => (claim.kind === 'polygon-area-sq' ? [{ coefficient: rat(1n), radicand: claim.value }] : [])),
    );
    return terms?.length ? result({ kind: 'solid-surface-area', vertices: binding.vertices, terms }) : null;
  },
});
export const SOLID_MEASURE_RULES: RuleRegistry = Object.freeze([
  regularHexagonArea,
  areaTrianglePolygon,
  areaRegularFan,
  solidTetrahedronVolume,
  solidOctahedronVolume,
  areaNativeCongruentFaces,
  solidSurfaceSum,
]);
