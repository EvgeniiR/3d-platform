import { regularShortChords } from './regularShortChords';
import { squareDiagonalTriangle } from '../claim/trihedralCorner';
import { figureStructure } from '../planning/structure/figureStructure';
import { definitionWitnesses } from '../definitions/declarations';
import { openPolygonMetric } from './polygonMetricProposals';
import { holds } from '../claim/truth';
import { centreId } from '../planning/structure/virtualPoints';
import { theoremLength } from './theoremDeclaration';
import { compare, factKey } from '../claim/identity';
import type { BackwardView, Claim, Cycle, LineRef, RuleView, RuleBinding } from '../claim/types';
import {
  RAD_ONE,
  RAD_ZERO,
  radFromRat,
  radEq,
  radDiv,
  radFromInt,
  radMul,
  radSqrt,
  radMulRat,
  radSign,
  radSub,
  type Rad,
} from '../../math/rad';
import { rat } from '../../math/rational';
import { direction, existence, findClaim, line, makeRule, orthogonal, result, sameLine } from './pilotIncidence';
import { regularCentralAngleClaim } from './regularPolygon';
import { constructionDefinitionMatches, definitionIntroduces, definitionOutputs } from '../definitions/declarations';

const HALF = radFromRat(rat(1n, 2n));
const TWO_THIRDS = radFromRat(rat(2n, 3n));
const regular = (cycle: Cycle): Claim => ({ kind: 'regular-polygon', cycle });
const centre = (point: string, cycle: Cycle): Claim => ({ kind: 'polygon-centre', point, cycle });
const validCycle = (cycle: Cycle) => [3, 4, 6, 8, 12].includes(cycle.length) && new Set(cycle).size === cycle.length;
function division(facts: readonly Claim[], point: string, a: string, b: string, t: Rad) {
  return findClaim(
    facts,
    'division',
    (claim) =>
      claim.point === point &&
      ((claim.a === a && claim.b === b && radEq(claim.t, t)) || (claim.a === b && claim.b === a && radEq(radSub(RAD_ONE, claim.t), t))),
  );
}
function length(facts: readonly Claim[], segment: LineRef) {
  return findClaim(facts, 'length-sq', (claim) => sameLine(claim.segment, segment) && radSign(claim.value) > 0);
}
function divisions(view: RuleView): Extract<Claim, { kind: 'division' }>[] | null {
  const selected: Extract<Claim, { kind: 'division' }>[] = [];
  for (const { claim } of [...view.facts].sort((a, b) => compare(a.key, b.key))) {
    if (!view.spend()) return null;
    if (claim.kind === 'division') selected.push(claim);
  }
  return selected;
}
function sideAt(cycle: Cycle, side: LineRef): number {
  return cycle.findIndex((point, at) => sameLine([point, cycle[(at + 1) % cycle.length]], side));
}

export const constructionDivision = makeRule({
  id: 'construction.division',
  family: 'construction',
  chapter: 'foundations',
  cost: 0,
  print: 'step',
  *bindings(view) {
    for (const [point, record] of Object.entries(view.snapshot.points).sort(([a], [b]) => compare(a, b))) {
      if (!view.spend()) return;
      if (record.definition.kind === 'division')
        yield { kind: 'construction.division', point, a: record.definition.a, b: record.definition.b, t: record.definition.t };
    }
  },
  hypotheses: (snapshot, binding, facts) => existence(snapshot, [binding.a, binding.b], facts),
  conclude(snapshot, binding) {
    const record = snapshot.points[binding.point],
      def = record?.definition;
    if (
      !def ||
      !constructionDefinitionMatches(snapshot, binding.point, { kind: 'division', a: binding.a, b: binding.b, t: binding.t }) ||
      !direction(snapshot, [binding.a, binding.b])
    )
      return null;
    return {
      outputs: definitionOutputs(binding.point, { kind: 'division', a: binding.a, b: binding.b, t: binding.t }),
      introduces: definitionIntroduces(record, binding.point),
    };
  },
});

/** The divisions of a point that its definition states or the checked facts already hold. */
function divisionsOf(view: BackwardView, point: string): Extract<Claim, { kind: 'division' }>[] {
  const record = view.snapshot.points[point];
  const found = new Map<string, Extract<Claim, { kind: 'division' }>>();
  for (const claim of [
    ...(record ? definitionWitnesses(point, record.definition) : []),
    ...(view.factsOfKind?.('division') ?? view.facts ?? []),
  ])
    if (claim.kind === 'division' && claim.point === point) found.set(factKey(claim), claim);
  return [...found.values()];
}

export const regularCentre = makeRule({
  id: 'regular.centre',
  theorem: {
    forwardFacts: true,
    outputKinds: ['polygon-centre'],
    reads: ['regular-polygon', 'division'],
    backwardEarly: true,
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  backwardKinds: ['polygon-centre'],
  /** A centre that the figure defines as a division asks for exactly the divisions its hypotheses read. */
  *backward(view) {
    const goal = view.goal;
    if (goal.kind !== 'polygon-centre' || !validCycle(goal.cycle)) return;
    const { cycle, point } = goal;
    const polygon = regular(cycle);
    const roots = view.requestedGoals?.() ?? [];
    if (cycle.length !== 3) {
      if (!roots.some((root) => root.kind === 'polyhedron-volume-sq')) return;
      // A selected volume can need the centre to prove a height even when the base area uses its sides.
      const definition = view.snapshot.points[point]?.definition;
      if (!definition || !view.spend()) return;
      const witnesses = definitionWitnesses(point, definition);
      for (let at = 0; at < cycle.length / 2; at++) {
        const midpoint = division(witnesses, point, cycle[at], cycle[at + cycle.length / 2], HALF);
        if (!midpoint) continue;
        yield {
          binding: { kind: 'regular.centre', cycle, centre: point },
          premises: [polygon, midpoint],
          conditions: [],
        };
        return;
      }
      return;
    }
    if (!roots.some((root) => root.kind === 'tetra-volume-sq' || root.kind === 'distance-sq')) return;
    for (const d of divisionsOf(view, point)) {
      if (!view.spend()) return;
      for (const midpoint of [d.a, d.b])
        for (let at = 0; at < 3; at++) {
          if (!view.spend()) return;
          if (!division([d], goal.point, cycle[at], midpoint, TWO_THIRDS)) continue;
          const median = divisionsOf(view, midpoint).find((m) => division([m], midpoint, cycle[(at + 1) % 3], cycle[(at + 2) % 3], HALF));
          if (!median) continue;
          yield {
            binding: { kind: 'regular.centre', cycle, centre: goal.point, medianMidpoint: midpoint },
            premises: [
              polygon,
              { kind: 'division', point: median.point, a: median.a, b: median.b, t: median.t },
              { kind: 'division', point: goal.point, a: d.a, b: d.b, t: d.t },
            ],
            conditions: [],
          };
        }
    }
  },
  *bindings(view) {
    const candidates = divisions(view);
    if (!candidates) return;
    const byPoint = new Map<string, Extract<Claim, { kind: 'division' }>[]>();
    for (const claim of candidates) byPoint.set(claim.point, [...(byPoint.get(claim.point) ?? []), claim]);
    for (const { claim } of [...view.facts].sort((a, b) => compare(a.key, b.key))) {
      if (!view.spend()) return;
      if (claim.kind !== 'regular-polygon' || !validCycle(claim.cycle)) continue;
      const { cycle } = claim;
      for (const d of candidates) {
        if (!view.spend()) return;
        // Only a division that the theorem's own hypotheses can read is proposed: the centre halves a diagonal of an even
        // polygon, or cuts a median of a triangle at two thirds from the vertex.
        if (cycle.length !== 3) {
          const diagonal = cycle.some(
            (_, at) => at < cycle.length / 2 && !!division([d], d.point, cycle[at], cycle[at + cycle.length / 2], HALF),
          );
          if (diagonal) yield { kind: 'regular.centre', cycle, centre: d.point };
        } else
          for (const endpoint of [d.a, d.b]) {
            if (!view.spend()) return;
            const halves = byPoint.get(endpoint);
            if (!halves) continue;
            const median = cycle.some(
              (vertex, at) =>
                !!division([d], d.point, vertex, endpoint, TWO_THIRDS) &&
                !!division(halves, endpoint, cycle[(at + 1) % 3], cycle[(at + 2) % 3], HALF),
            );
            if (median) yield { kind: 'regular.centre', cycle, centre: d.point, medianMidpoint: endpoint };
          }
      }
    }
  },
  bound: {
    domain: (_view, { cycle, medianMidpoint }) =>
      validCycle(cycle) && (cycle.length === 3 ? !!medianMidpoint : medianMidpoint === undefined),
    *select(view, { cycle, centre: point, medianMidpoint: midpoint }) {
      const polygon = view.lookup(regular(cycle));
      if (!polygon) return;
      if (cycle.length === 3) {
        for (let at = 0; at < 3; at++) {
          if (!view.spend()) return;
          for (const median of view.matching('division', (d) => !!division([d], midpoint!, cycle[(at + 1) % 3], cycle[(at + 2) % 3], HALF)))
            for (const ratio of view.matching('division', (d) => !!division([d], point, cycle[at], midpoint!, TWO_THIRDS)))
              yield [polygon, median, ratio];
        }
      } else {
        for (let at = 0; at < cycle.length / 2; at++) {
          if (!view.spend()) return;
          for (const d of view.matching('division', (d) => !!division([d], point, cycle[at], cycle[at + cycle.length / 2], HALF)))
            yield [polygon, d];
        }
      }
    },
  },
  hypotheses(_snapshot, binding, facts) {
    const { cycle, centre: point, medianMidpoint: midpoint } = binding;
    if (!validCycle(cycle) || (cycle.length !== 3 && midpoint !== undefined)) return null;
    if (cycle.length === 3) {
      if (!midpoint) return null;
      for (let at = 0; at < 3; at++) {
        const median = division(facts, midpoint, cycle[(at + 1) % 3], cycle[(at + 2) % 3], HALF);
        const ratio = division(facts, point, cycle[at], midpoint, TWO_THIRDS);
        if (median && ratio) return [regular(cycle), median, ratio];
      }
    } else
      for (let at = 0; at < cycle.length / 2; at++) {
        const d = division(facts, point, cycle[at], cycle[at + cycle.length / 2], HALF);
        if (d) return [regular(cycle), d];
      }
    return null;
  },
  conclude: (_snapshot, binding) => result(centre(binding.centre, binding.cycle)),
});

function radiusHypotheses(binding: Extract<RuleBinding, { kind: 'regular.radius' }>, facts: readonly Claim[]): readonly Claim[] | null {
  const { cycle, centre: point, vertex, sideMidpoint: midpoint } = binding;
  if (!validCycle(cycle) || !cycle.includes(vertex)) return null;
  const at = midpoint ? cycle.findIndex((a, i) => division(facts, midpoint, a, cycle[(i + 1) % cycle.length], HALF)) : 0;
  if (at < 0) return null;
  const side = length(facts, line(cycle[at], cycle[(at + 1) % cycle.length]));
  if (!side) return null;
  const angle = cycle.length >= 8 ? regularCentralAngleClaim(cycle, point, cycle[at], cycle[(at + 1) % cycle.length]) : null;
  if (cycle.length >= 8 && !angle) return null;
  return [
    regular(cycle),
    centre(point, cycle),
    ...(midpoint ? [division(facts, midpoint, cycle[at], cycle[(at + 1) % cycle.length], HALF)!] : []),
    ...(angle ? [angle] : []),
    side,
  ];
}
export const regularRadius = makeRule({
  id: 'regular.radius',
  backwardKinds: ['length-sq'],
  *backward(view) {
    const goal = view.goal;
    if (goal.kind !== 'length-sq') return;
    const rings = new Map(
      figureStructure(view.snapshot.figure)
        .rings.filter((ring) => ring.stated)
        .map((ring) => [factKey(regular(ring.cycle)), ring.cycle]),
    );
    // Checked section rings join the same radius roles as native rings, including facts learned after acquisition.
    for (const claim of view.factsOfKind?.('regular-polygon') ?? view.facts ?? []) {
      if (!view.spend()) return;
      if (claim.kind === 'regular-polygon') rings.set(factKey(claim), claim.cycle);
    }
    for (const cycle of rings.values()) {
      // Even rings get an early role; the ordinary scan also resumes roles of a newly proved regular section.
      if (view.early && cycle.length < 4) continue;
      if (!view.spend()) return;
      for (const [point, endpoint] of [goal.segment, [goal.segment[1], goal.segment[0]]] as const) {
        if (!view.spend() || cycle.includes(point)) continue;
        if (!(point === centreId(cycle) && !view.snapshot.points[point]) && !holds(view.snapshot, centre(point, cycle))) continue;
        const record = view.snapshot.points[endpoint];
        const midpoint =
          record &&
          definitionWitnesses(endpoint, record.definition).find(
            (claim) => claim.kind === 'division' && sideAt(cycle, [claim.a, claim.b]) >= 0,
          );
        if (!cycle.includes(endpoint) && !midpoint) continue;
        const binding = {
          kind: 'regular.radius',
          cycle,
          centre: point,
          vertex: cycle.includes(endpoint) ? endpoint : cycle[0],
          ...(midpoint ? { sideMidpoint: endpoint } : {}),
        } as const;
        const facts: Claim[] = [];
        if (midpoint) facts.push(midpoint);
        // Prototypes select numeric ports from the very same hypothesis schema; values are discarded.
        for (let at = 0; at < cycle.length; at++)
          facts.push({ kind: 'length-sq', segment: [cycle[at], cycle[(at + 1) % cycle.length]], value: RAD_ONE });
        const premises = radiusHypotheses(binding, facts);
        if (premises)
          yield {
            binding,
            premises: premises.map((claim) =>
              claim.kind === 'angle' ? { kind: 'angle' as const, target: claim.target } : openPolygonMetric(claim),
            ),
            conditions: [],
          };
      }
    }
  },
  theorem: {
    reads: ['regular-polygon', 'polygon-centre', 'division', 'angle', 'length-sq'],
    backwardFacts: ['regular-polygon', 'polygon-centre', 'division'],
    backwardEarly: true,
    outputKinds: ['length-sq', 'orthogonal-directions'],
    outputs: (binding) => {
      // The side-midpoint cooutputs depend on its exact definition; keep that footprint conservative.
      return binding.sideMidpoint ? undefined : [theoremLength(binding.centre, binding.vertex)];
    },
    dependencies: (binding) => ({
      points: [...binding.cycle, binding.centre, binding.vertex, ...(binding.sideMidpoint ? [binding.sideMidpoint] : [])],
      planes: [],
    }),
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  *bindings(view) {
    const candidates = divisions(view);
    if (!candidates) return;
    for (const { claim } of [...view.facts].sort((a, b) => compare(a.key, b.key))) {
      if (!view.spend()) return;
      if (claim.kind !== 'polygon-centre' || !validCycle(claim.cycle)) continue;
      for (const vertex of claim.cycle) {
        yield { kind: 'regular.radius', cycle: claim.cycle, centre: claim.point, vertex };
        for (const d of candidates) {
          if (!view.spend()) return;
          if (sideAt(claim.cycle, [d.a, d.b]) >= 0 && radEq(d.t, HALF))
            yield { kind: 'regular.radius', cycle: claim.cycle, centre: claim.point, vertex, sideMidpoint: d.point };
        }
      }
    }
  },
  hypotheses: (_snapshot, binding, facts) => radiusHypotheses(binding, facts),
  conclude(_snapshot, binding, premises) {
    const side = premises.at(-1)!;
    if (side.kind !== 'length-sq') return null;
    const n = binding.cycle.length;
    // Equilateral median (3), square diagonal (4), six equilateral central triangles (6).
    let radius: Rad;
    if (n >= 8) {
      const angle = premises.at(-2)!;
      if (angle.kind !== 'angle') return null;
      const magnitude = radSqrt(angle.value.cosSquared);
      if (!magnitude) return null;
      const cosine = radMul(radFromInt(angle.value.cosSign), magnitude);
      // Equal radii in the central triangle: side² = 2 R² (1 − cos θ).
      const quotient = radDiv(side.value, radMul(radFromInt(2), radSub(RAD_ONE, cosine)));
      if (!quotient || radSign(quotient) <= 0) return null;
      radius = quotient;
    } else radius = radMulRat(side.value, n === 3 ? rat(1n, 3n) : n === 4 ? rat(1n, 2n) : rat(1n));
    const outputs: Claim[] = [{ kind: 'length-sq', segment: line(binding.centre, binding.vertex), value: radius }];
    if (binding.sideMidpoint) {
      const d = premises[2];
      if (d.kind !== 'division') return null;
      outputs.push(orthogonal(line(binding.centre, binding.sideMidpoint), line(d.a, d.b)), {
        kind: 'length-sq',
        segment: line(binding.centre, binding.sideMidpoint),
        value: radSub(radius, radMulRat(side.value, rat(1n, 4n))),
      });
    }
    return result(...outputs);
  },
});

/** Square perpendicular sides, or median/Pythagoras in the equilateral triangles of a regular hexagon. */
function altitude(cycle: Cycle, vertex: string, side: LineRef) {
  const at = sideAt(cycle, side),
    v = cycle.indexOf(vertex),
    n = cycle.length;
  if (at < 0 || v < 0 || ![3, 4, 6].includes(n)) return null;
  const offset = (v - at + n) % n;
  if (offset < 2) return null;
  if (n === 3) return { a: cycle[at], b: cycle[(at + 1) % n], t: HALF, factor: rat(3n, 4n) };
  if (n === 4) return { a: cycle[at], b: cycle[(at + 1) % n], t: offset === 2 ? RAD_ONE : RAD_ZERO, factor: rat(1n) };
  const shares = [0, 0, 3, 2, 0, -1]; // twice the directed side share; offsets 0/1 are excluded.
  return {
    a: cycle[at],
    b: cycle[(at + 1) % n],
    t: radFromRat(rat(BigInt(shares[offset]), 2n)),
    factor: offset === 3 || offset === 4 ? rat(3n) : rat(3n, 4n),
  };
}
/** Where the perpendicular from a vertex of a regular triangle, square or hexagon meets the line of a side: a share of that side. */
export function regularAltitudeFoot(cycle: Cycle, vertex: string, side: LineRef): { a: string; b: string; t: Rad } | null {
  const specification = validCycle(cycle) ? altitude(cycle, vertex, side) : null;
  return specification ? { a: specification.a, b: specification.b, t: specification.t } : null;
}
export const regularSideAltitude = makeRule({
  id: 'regular.side-altitude',
  backwardKinds: ['length-sq'],
  *backward(view) {
    const goal = view.goal;
    if (goal.kind !== 'length-sq') return;
    const rings = view.factsOfKind?.('regular-polygon') ?? view.facts ?? [];
    for (const claim of rings) {
      if (!view.spend()) return;
      if (claim.kind !== 'regular-polygon' || ![4, 6].includes(claim.cycle.length)) continue;
      const cycle = claim.cycle;
      for (const [vertex, foot] of [goal.segment, [goal.segment[1], goal.segment[0]]] as const) {
        if (!view.spend()) return;
        const at = cycle.indexOf(foot);
        if (at < 0 || !cycle.includes(vertex)) continue;
        for (const start of [(at + cycle.length - 1) % cycle.length, at]) {
          if (!view.spend()) return;
          const side = line(cycle[start], cycle[(start + 1) % cycle.length]),
            spec = altitude(cycle, vertex, side);
          if (!spec || ![vertex, ...side].every((point) => view.snapshot.points[point]?.origin === 'given')) continue;
          const endpoint = radEq(spec.t, RAD_ONE) ? spec.b : radEq(spec.t, RAD_ZERO) ? spec.a : null;
          if (endpoint !== foot) continue;
          yield {
            binding: { kind: 'regular.side-altitude', cycle, vertex, side, foot },
            conditions: [],
            premises: [claim, { kind: 'on-line', point: foot, line: side }, { kind: 'length-sq', segment: side }],
          };
        }
      }
    }
  },
  theorem: {
    backwardEarly: true,
    backwardFacts: ['regular-polygon'],
    outputKinds: ['orthogonal-directions', 'length-sq'],
    outputs: (binding) => {
      return [orthogonal(line(binding.vertex, binding.foot), binding.side), theoremLength(binding.vertex, binding.foot)];
    },
    dependencies: (binding) => ({ points: [...binding.cycle, binding.vertex, ...binding.side, binding.foot], planes: [] }),
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  *bindings(view) {
    const candidates = divisions(view);
    if (!candidates) return;
    for (const { claim } of [...view.facts].sort((a, b) => compare(a.key, b.key))) {
      if (!view.spend()) return;
      if (claim.kind !== 'regular-polygon' || ![3, 4, 6].includes(claim.cycle.length)) continue;
      for (let at = 0; at < claim.cycle.length; at++) {
        const side = line(claim.cycle[at], claim.cycle[(at + 1) % claim.cycle.length]);
        for (const vertex of claim.cycle) {
          if (!view.spend()) return;
          const specification = altitude(claim.cycle, vertex, side);
          if (!specification) continue;
          const endpoint = radEq(specification.t, RAD_ONE) ? specification.b : radSign(specification.t) === 0 ? specification.a : null;
          if (endpoint) yield { kind: 'regular.side-altitude', cycle: claim.cycle, vertex, side, foot: endpoint };
          for (const d of candidates) {
            if (!view.spend()) return;
            if (division([d], d.point, specification.a, specification.b, specification.t))
              yield { kind: 'regular.side-altitude', cycle: claim.cycle, vertex, side, foot: d.point };
          }
        }
      }
    }
  },
  hypotheses(snapshot, binding, facts) {
    if (!validCycle(binding.cycle)) return null;
    const spec = altitude(binding.cycle, binding.vertex, binding.side);
    if (!spec) return null;
    const metric = length(facts, binding.side);
    const endpoint = (radEq(spec.t, RAD_ONE) && binding.foot === spec.b) || (radSign(spec.t) === 0 && binding.foot === spec.a);
    const d = endpoint ? null : division(facts, binding.foot, spec.a, spec.b, spec.t);
    const established = existence(snapshot, [binding.vertex, ...binding.side, binding.foot], facts);
    if (!metric || (!endpoint && !d) || !established) return null;
    const support = [...new Map([...(d ? [d] : []), ...established].map((claim) => [factKey(claim), claim])).values()];
    const [a, b, c] = binding.cycle;
    const squares = binding.cycle.length === 3 ? squareDiagonalTriangle([a, b, c], facts) : undefined;
    return [...(squares ?? [regular(binding.cycle)]), ...support, { kind: 'on-line', point: binding.foot, line: binding.side }, metric];
  },
  conclude(_snapshot, binding, premises) {
    const metric = premises.at(-1)!,
      spec = altitude(binding.cycle, binding.vertex, binding.side);
    return metric.kind === 'length-sq' && spec
      ? result(orthogonal(line(binding.vertex, binding.foot), binding.side), {
          kind: 'length-sq',
          segment: line(binding.vertex, binding.foot),
          value: radMulRat(metric.value, spec.factor),
        })
      : null;
  },
});

/** A median bisects the sixty-degree vertex angle in an equilateral triangle. */
export const equilateralMedianAngle = makeRule({
  id: 'angle.equilateral-median',
  theorem: {
    backwardEarly: true,
    backwardFacts: ['division'],
    outputKinds: ['angle'],
    reads: ['regular-polygon', 'division'],
    outputs: ({ at, side, midpoint }) => [{ kind: 'angle', target: { kind: 'rays', at, first: side, second: midpoint } }],
    dependencies: ({ at, side, other, midpoint }) => ({ points: [at, side, other, midpoint], planes: [] }),
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  backwardKinds: ['angle'],
  *backward(view) {
    if (view.goal.kind !== 'angle' || view.goal.target.kind !== 'rays') return;
    const { at, first, second } = view.goal.target;
    for (const [midpoint, side] of [
      [first, second],
      [second, first],
    ]) {
      for (const d of divisionsOf(view, midpoint)) {
        if (!view.spend()) return;
        if (!radEq(d.t, HALF) || (side !== d.a && side !== d.b)) continue;
        const other = side === d.a ? d.b : d.a;
        const cycle = [at, side, other];
        const polygon = { kind: 'regular-polygon' as const, cycle };
        if (new Set([...cycle, midpoint]).size !== 4 || !holds(view.snapshot, polygon)) continue;
        yield { binding: { kind: 'angle.equilateral-median', at, side, other, midpoint }, premises: [polygon, d], conditions: [] };
      }
    }
  },
  *bindings(view) {
    for (const candidate of view.requestedBindings ?? []) {
      if (!view.spend()) return;
      if (candidate.kind === 'angle.equilateral-median') yield candidate;
    }
  },
  hypotheses(_snapshot, { at, side, other, midpoint }) {
    if (new Set([at, side, other, midpoint]).size !== 4) return null;
    return [regular([at, side, other]), { kind: 'division', point: midpoint, a: side, b: other, t: HALF }];
  },
  conclude: (_snapshot, { at, side, midpoint }) =>
    result({
      kind: 'angle',
      target: { kind: 'rays', at, first: side, second: midpoint },
      value: { cosSign: 1, cosSquared: radFromRat(rat(3, 4)) },
    }),
});

export const REGULAR_METRIC_RULES = [
  constructionDivision,
  regularCentre,
  regularRadius,
  regularShortChords,
  regularSideAltitude,
  equilateralMedianAngle,
] as const;
