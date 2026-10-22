import { figureCapabilities } from '../rules/figureCapabilities';
import { recipeAlternatives } from '../planning/recipeAlternatives';
/** Finite point-line recipes; geometric predicates select witnesses, while demands prove them. */
import { radEq, radFromRat } from '../../math/rad';
import { rat } from '../../math/rational';
import { vIsZero, vLenSq, vSub } from '../../math/vec3';
import { compare, factKey, stableKey } from '../claim/identity';
import { holds, resolvePoint } from '../claim/truth';
import type { Cycle, FigureSource, LineRef, ProofSnapshot, Square } from '../claim/types';
import { MetricSpine, lengthDemand, metricLine, orthogonalDemand } from '../planning/metricDemands';
import type { ClaimDemand, DistancePlanner, DistanceRecipe } from '../planning/distanceTypes';

const HALF = radFromRat(rat(1, 2));
const sameLine = (a: LineRef, b: LineRef) => stableKey(metricLine(...a)) === stableKey(metricLine(...b));
const onLine = (point: string, line: LineRef): ClaimDemand => ({ kind: 'on-line', point, line });
const inPlane = (point: string, plane: string): ClaimDemand => ({ kind: 'in-plane', point, plane });
const footLine = (point: string, line: LineRef, foot: string): ClaimDemand => ({ kind: 'foot-line', point, line, foot });
const normal = (point: string, foot: string, plane: string): ClaimDemand => ({
  kind: 'line-perp-plane',
  line: metricLine(point, foot),
  plane,
});

function perpendicular(snapshot: ProofSnapshot, first: LineRef, second: LineRef): boolean {
  return holds(snapshot, { kind: 'orthogonal-directions', first, second });
}
function equalArms(spine: MetricSpine, point: string, [a, b]: LineRef): boolean {
  const p = resolvePoint(spine.snapshot, point),
    pa = resolvePoint(spine.snapshot, a),
    pb = resolvePoint(spine.snapshot, b);
  return !!p && !!pa && !!pb && radEq(vLenSq(vSub(p, pa)), vLenSq(vSub(p, pb)));
}
function triangle(spine: MetricSpine, point: string, [a, b]: LineRef): boolean {
  return spine.noncollinear(point, a, b) && spine.ensureLength(a, b) && spine.ensureLength(point, a) && spine.ensureLength(point, b);
}
function readFoot(spine: MetricSpine, point: string, line: LineRef, foot: string): void {
  spine.add({ kind: 'projection.foot-line', point, line, foot }, [onLine(foot, line), orthogonalDemand([point, foot], line)]);
}
/** Converse hypotheses are measured independently; a coordinate right angle is only a candidate. */
function rightAngle(spine: MetricSpine, at: string, a: string, b: string, known: readonly LineRef[] = []): boolean {
  if (!perpendicular(spine.snapshot, [at, a], [at, b])) return false;
  if (spine.orthogonal(metricLine(at, a), metricLine(at, b))) return true;
  const sides: LineRef[] = [
    [at, a],
    [at, b],
    [a, b],
  ];
  if (!sides.every((side) => known.some((line) => sameLine(side, line)) || spine.ensureLength(...side))) return false;
  spine.add(
    { kind: 'metric.pythagoras-converse', at, a, b },
    sides.map((side) => lengthDemand(...side)),
  );
  return true;
}
function isosceles(spine: MetricSpine, point: string, line: LineRef, midpoint: string): boolean {
  const division = spine.division(midpoint);
  if (!division || !radEq(division.t, HALF) || !sameLine([division.a, division.b], line) || !equalArms(spine, point, line)) return false;
  if (!triangle(spine, point, line) || !spine.construct(midpoint)) return false;
  spine.add({ kind: 'metric.isosceles-altitude', vertex: point, a: division.a, b: division.b, midpoint }, [
    division,
    lengthDemand(point, division.a),
    lengthDemand(point, division.b),
    lengthDemand(...line),
  ]);
  return true;
}
function existingFoot(spine: MetricSpine, point: string, line: LineRef, foot: string): boolean {
  if (!spine.membership(foot, { kind: 'line', line })) return false;
  if (!isosceles(spine, point, line, foot)) {
    if (!spine.ensureLength(point, foot)) return false;
    if (!spine.orthogonal(metricLine(point, foot), line)) {
      const end = line.find((end) => end !== foot)!;
      if (!rightAngle(spine, foot, point, end) || !spine.parallelOnLine(metricLine(foot, end), line)) return false;
      if (!sameLine([foot, end], line))
        spine.add(
          { kind: 'parallel.perpendicular-transfer', first: metricLine(foot, end), second: line, normal: metricLine(point, foot) },
          [{ kind: 'parallel-directions', first: metricLine(foot, end), second: line }, orthogonalDemand([point, foot], [foot, end])],
        );
    }
  }
  readFoot(spine, point, line, foot);
  return true;
}

/** One measured foot, reusing semantic endpoints/midpoints only with their actual proof. */
function measuredFoot(spine: MetricSpine, point: string, line: LineRef, chosen?: string): string | null {
  if (chosen) return existingFoot(spine, point, line, chosen) ? chosen : null;
  if (!triangle(spine, point, line)) return null;
  if (equalArms(spine, point, line)) {
    const foot = spine.addAux({ kind: 'midpoint', a: line[0], b: line[1] });
    return existingFoot(spine, point, line, foot) ? foot : null;
  }
  const foot = spine.addAux({ kind: 'foot-line', point, line });
  if (!spine.construct(foot)) return null;
  const [a, b] = line;
  const sides = [lengthDemand(point, a), lengthDemand(point, b), lengthDemand(a, b)];
  spine.add({ kind: 'metric.foot-line-lengths', point, a, b, foot }, [footLine(point, line, foot), ...sides]);
  if (perpendicular(spine.snapshot, [point, a], [point, b]) && spine.orthogonal(metricLine(point, a), metricLine(point, b)))
    spine.add({ kind: 'metric.right-triangle-altitude', at: point, a, b, foot }, [
      orthogonalDemand([point, a], [point, b]),
      ...sides,
      footLine(point, line, foot),
    ]);
  return foot;
}
function footCandidates(snapshot: ProofSnapshot, point: string, line: LineRef): string[] {
  return Object.keys(snapshot.points)
    .sort(compare)
    .filter((foot) => {
      const definition = snapshot.points[foot].definition;
      return (
        (line.includes(foot) || definition.kind === 'midpoint' || (definition.kind === 'division' && radEq(definition.t, HALF))) &&
        holds(snapshot, { kind: 'foot-line', point, line, foot }) &&
        point !== foot
      );
    });
}
function finish(spine: MetricSpine, id: string): DistanceRecipe | null {
  // A finite dependency partition, independently of the executor's unchanged proposal quota.
  return spine.demands.length <= 192 ? spine.finish(id) : null;
}
function distance(spine: MetricSpine, point: string, line: LineRef, foot: string): void {
  spine.add(
    { kind: 'distance.to-line', point, line, foot },
    point === foot ? [onLine(point, line)] : [footLine(point, line, foot), lengthDemand(point, foot)],
  );
}
/** Demand a Pythagorean calculation from already planned legs, without recursively measuring them. */
function measuredRightTriangle(spine: MetricSpine, at: string, a: string, b: string): void {
  const facts = [orthogonalDemand([at, a], [at, b]), lengthDemand(at, a), lengthDemand(at, b)];
  spine.add({ kind: 'metric.pythagoras', at, a, b }, facts);
  spine.add({ kind: 'metric.pythagoras', at, a: b, b: a }, facts);
}

/** The short diagonal and adjacent side of a regular hexagon form an endpoint altitude. */
function hexagonalAltitude(base: ProofSnapshot, point: string, line: LineRef): DistanceRecipe | null {
  const figure = figureCapabilities(base.figure);
  if (figure?.kind !== 'regular-prism' || figure.bottom.length !== 6) return null;
  for (const [cycle, opposite] of [
    [figure.bottom, figure.top],
    [figure.top, figure.bottom],
  ]) {
    const at = cycle.indexOf(point);
    if (at < 0) continue;
    for (const direction of [1, -1]) {
      const vertex = cycle[(at + direction * 2 + 6) % 6],
        projection = cycle[(at - direction + 6) % 6],
        elevated = opposite[(at - direction + 6) % 6];
      if (!sameLine(line, [vertex, elevated])) continue;
      const spine = new MetricSpine(base),
        plane = spine.carrier([cycle[0], cycle[1], cycle[2]]),
        side = metricLine(point, projection),
        diagonal = metricLine(point, vertex);
      if (!spine.ensureLength(...side) || !spine.membership(point, { kind: 'line', line: side })) return null;
      spine.add({ kind: 'regular.side-altitude', cycle, vertex, side, foot: point }, [
        { kind: 'regular-polygon', cycle },
        onLine(point, side),
        lengthDemand(...side),
      ]);
      if (
        !spine.membership(point, { kind: 'line', line: diagonal }) ||
        !spine.contained(diagonal, plane) ||
        !planeFoot(spine, elevated, projection, plane, cycle, false)
      )
        return null;
      readFoot(spine, projection, diagonal, point);
      spine.add({ kind: 'perpendicular.three', point: elevated, projection, foot: point, plane, line: diagonal }, [
        { kind: 'foot-plane', point: elevated, plane, foot: projection },
        inPlane(projection, plane),
        { kind: 'line-in-plane', line: diagonal, plane },
        footLine(projection, diagonal, point),
      ]);
      if (!spine.pythagoras(projection, point, elevated)) return null;
      measuredRightTriangle(spine, point, vertex, elevated);
      const foot = spine.addAux({ kind: 'foot-line', point, line });
      if (!spine.construct(foot)) return null;
      spine.add({ kind: 'metric.right-triangle-altitude', at: point, a: line[0], b: line[1], foot }, [
        orthogonalDemand([point, vertex], [point, elevated]),
        lengthDemand(point, vertex),
        lengthDemand(point, elevated),
        lengthDemand(...line),
        footLine(point, line, foot),
      ]);
      distance(spine, point, line, foot);
      return finish(spine, 'point-line.metric-foot');
    }
  }
  return null;
}

/** A square pyramid's apothem uses its centre-to-side radius, not two lateral edges. */
function squareApothem(base: ProofSnapshot, point: string, line: LineRef): DistanceRecipe | null {
  const figure = figureCapabilities(base.figure);
  if (figure?.kind !== 'regular-pyramid' || figure.base.length !== 4 || point !== figure.apex) return null;
  const at = figure.base.indexOf(line[0]);
  if (at < 0) return null;
  const direction = [1, -1].find((step) => figure.base[(at + step + 4) % 4] === line[1]);
  if (!direction) return null;
  const square = [0, 1, 2, 3].map((i) => figure.base[(at + direction * i + 4) % 4]) as unknown as Square,
    spine = new MetricSpine(base),
    plane = figure.basePlane,
    centre = spine.addAux({ kind: 'midpoint', a: square[0], b: square[2] }, 'O'),
    foot = spine.addAux({ kind: 'midpoint', a: line[0], b: line[1] }),
    centreClaim: ClaimDemand = { kind: 'centre', point: centre, square };
  if (!spine.construct(centre) || !spine.construct(foot) || !spine.ensureLength(...line)) return null;
  // The native square is an atomic given; the regular-base rule deliberately does not duplicate it.
  const squareSource = Object.entries(base.sources).find(
    ([, source]) => factKey(source.claim) === factKey({ kind: 'square', cycle: square }),
  );
  if (squareSource) spine.add({ kind: 'source.admit', source: squareSource[0] });
  spine.add({ kind: 'square.centre', square: figure.base as Square, centre }, [{ kind: 'square', cycle: square }, spine.division(centre)!]);
  spine.add({ kind: 'square.midpoint-radius', square, centre, midpoint: foot }, [
    { kind: 'square', cycle: square },
    centreClaim,
    spine.division(foot)!,
    lengthDemand(...line),
  ]);
  spine.add({ kind: 'pyramid.height-direction', apex: point, centre, base: plane }, [centreClaim]);
  spine.add({ kind: 'pyramid.stated-height', apex: point, centre, base: plane }, [centreClaim]);
  if (
    !spine.membership(centre, { kind: 'plane', plane }) ||
    !spine.membership(foot, { kind: 'line', line }) ||
    !spine.contained(line, plane) ||
    !spine.contained(metricLine(centre, foot), plane)
  )
    return null;
  spine.add({ kind: 'projection.foot-plane', point, plane, foot: centre }, [inPlane(centre, plane), normal(point, centre, plane)]);
  readFoot(spine, centre, line, foot);
  spine.add({ kind: 'perpendicular.three', point, projection: centre, foot, plane, line }, [
    { kind: 'foot-plane', point, plane, foot: centre },
    inPlane(centre, plane),
    { kind: 'line-in-plane', line, plane },
    footLine(centre, line, foot),
  ]);
  spine.add({ kind: 'perpendicular.plane-direction', normal: metricLine(point, centre), line: metricLine(centre, foot), plane }, [
    normal(point, centre, plane),
    { kind: 'line-in-plane', line: metricLine(centre, foot), plane },
  ]);
  measuredRightTriangle(spine, centre, point, foot);
  distance(spine, point, line, foot);
  return finish(spine, 'point-line.three-perpendiculars');
}

function metricPlan(base: ProofSnapshot, point: string, line: LineRef): DistanceRecipe | null {
  if (holds(base, { kind: 'on-line', point, line })) {
    const spine = new MetricSpine(base);
    if (!spine.membership(point, { kind: 'line', line })) return null;
    distance(spine, point, line, point);
    return finish(spine, 'point-line.metric-foot');
  }
  for (const candidate of [...footCandidates(base, point, line), undefined]) {
    const spine = new MetricSpine(base);
    const foot = measuredFoot(spine, point, line, candidate);
    if (!foot) continue;
    distance(spine, point, line, foot);
    const plan = finish(spine, 'point-line.metric-foot');
    if (plan) return plan;
  }
  return null;
}

function planes(figure: FigureSource): readonly Cycle[] {
  switch (figure.kind) {
    case 'general-prism':
    case 'general-pyramid':
      return [];
    case 'box':
    case 'regular-prism':
      return [
        figure.bottom,
        figure.top,
        ...figure.bottom.map((point, at) => [
          point,
          figure.bottom[(at + 1) % figure.bottom.length],
          figure.top[(at + 1) % figure.bottom.length],
          figure.top[at],
        ]),
      ];
    case 'regular-pyramid':
      return [figure.base];
    case 'six-edge-tetrahedron':
    case 'regular-tetrahedron':
      return figure.vertices.map((omitted) => figure.vertices.filter((point) => point !== omitted));
    case 'regular-octahedron': {
      const [a, b, c, d] = figure.equator,
        [p, q] = figure.poles;
      return [figure.equator, [p, a, q, c], [p, b, q, d]];
    }
  }
}
function nativeNormal(figure: FigureSource, cycle: Cycle, line: LineRef): boolean {
  if (figure.kind !== 'box' && figure.kind !== 'regular-prism') return false;
  const vertical = figure.bottom.some((point, at) => sameLine(line, [point, figure.top[at]]));
  if (figure.kind === 'regular-prism')
    return vertical && [figure.bottom, figure.top].some((face) => cycle.every((point) => face.includes(point)));
  return vertical || [figure.bottom, figure.top].some((face) => face.some((point, at) => sameLine(line, [point, face[(at + 1) % 4]])));
}
/** A normal is native, a regular pyramid's centre height, or a proved two-direction criterion. */
function planeFoot(spine: MetricSpine, point: string, foot: string, plane: string, cycle: Cycle, centred: boolean): boolean {
  const figure = figureCapabilities(spine.base.figure)!;
  if (!holds(spine.snapshot, { kind: 'foot-plane', point, foot, plane }) || !spine.membership(foot, { kind: 'plane', plane })) return false;
  if (centred && (figure.kind === 'regular-pyramid' || figure.kind === 'regular-tetrahedron')) {
    const centre: ClaimDemand = { kind: 'polygon-centre', point: foot, cycle };
    spine.add({ kind: 'pyramid.height-direction', apex: point, centre: foot, base: plane }, [centre]);
    if (figure.kind === 'regular-pyramid') {
      if (!spine.pyramidHeight(foot)) return false;
    } else if (!spine.ensureLength(point, foot)) return false;
  } else if (nativeNormal(figure, cycle, [point, foot])) {
    if (!spine.ensureLength(point, foot)) return false;
  } else {
    const d = spine.division(foot);
    const iso = !!d && isosceles(spine, point, metricLine(d.a, d.b), foot);
    if (!iso && !spine.ensureLength(point, foot)) return false;
    const first = iso
      ? metricLine(d!.a, d!.b)
      : metricLine(
          foot,
          cycle.find((p) => p !== foot)!,
        );
    const other = cycle.find((p) => spine.noncollinear(first[0], first[1], p));
    if (!other) return false;
    const second = metricLine(foot, other);
    if (
      (!iso &&
        !rightAngle(
          spine,
          foot,
          point,
          first.find((p) => p !== foot)!,
          [[point, foot]],
        )) ||
      !rightAngle(spine, foot, point, other, [[point, foot]])
    )
      return false;
    if (![first, second].every((line) => spine.contained(line, plane) && spine.membership(foot, { kind: 'line', line }))) return false;
    spine.add({ kind: 'perpendicular.two-directions', line: metricLine(point, foot), first, second, plane, intersection: foot }, [
      orthogonalDemand([point, foot], first),
      orthogonalDemand([point, foot], second),
      { kind: 'line-in-plane', line: first, plane },
      { kind: 'line-in-plane', line: second, plane },
      onLine(foot, first),
      onLine(foot, second),
    ]);
  }
  spine.add({ kind: 'projection.foot-plane', point, plane, foot }, [inPlane(foot, plane), normal(point, foot, plane)]);
  return true;
}
function threePlan(base: ProofSnapshot, point: string, line: LineRef): DistanceRecipe | null {
  for (const cycle of planes(figureCapabilities(base.figure)!)
    .slice()
    .sort((a, b) => compare(stableKey(a), stableKey(b)))) {
    // Native endpoints or their authored affine closure must lie in this declared plane.
    const probe = new MetricSpine(base),
      plane = probe.carrier([cycle[0], cycle[1], cycle[2]]);
    if (!line.every((p) => probe.membership(p, { kind: 'plane', plane }))) continue;
    const candidates = Object.keys(base.points)
      .sort(compare)
      .filter((foot) => holds(probe.snapshot, { kind: 'foot-plane', point, plane, foot }));
    const f = figureCapabilities(base.figure)!;
    const centreEligible =
      (f.kind === 'regular-pyramid' && point === f.apex) ||
      (f.kind === 'regular-tetrahedron' && !cycle.includes(point) && f.vertices.includes(point)) ||
      (f.kind === 'regular-octahedron' && !cycle.includes(point) && [...f.equator, ...f.poles].includes(point));
    for (const candidate of [...candidates, ...(centreEligible ? [undefined] : [])]) {
      // Each attempted witness gets an isolated finite declaration, never another search.
      const setup = () => {
        const spine = new MetricSpine(base),
          plane = spine.carrier([cycle[0], cycle[1], cycle[2]]);
        const centre = centreEligible ? spine.centre(cycle) : undefined;
        const projection = candidate ?? centre!;
        if (!planeFoot(spine, point, projection, plane, cycle, projection === centre) || !spine.contained(line, plane)) return null;
        return { spine, plane, projection };
      };
      const initial = setup();
      if (!initial) continue;
      const { projection } = initial;
      const onCarrier = holds(initial.spine.snapshot, { kind: 'on-line', point: projection, line });
      const feet = onCarrier ? [projection] : [...footCandidates(initial.spine.snapshot, projection, line), undefined];
      for (const chosen of feet) {
        const state = setup();
        if (!state) continue;
        const { spine, plane } = state;
        let foot: string | null;
        if (onCarrier) {
          foot = projection;
          if (!spine.membership(foot, { kind: 'line', line })) continue;
          spine.add({ kind: 'perpendicular.plane-direction', normal: metricLine(point, foot), line, plane }, [
            normal(point, foot, plane),
            { kind: 'line-in-plane', line, plane },
          ]);
          readFoot(spine, point, line, foot);
        } else {
          foot = measuredFoot(spine, projection, line, chosen);
          if (!foot) continue;
          spine.add({ kind: 'incidence.point-on-contained-line', point: foot, line, plane }, [
            onLine(foot, line),
            { kind: 'line-in-plane', line, plane },
          ]);
          const inPlaneLine = metricLine(projection, foot);
          spine.add({ kind: 'incidence.line-in-plane', line: inPlaneLine, plane }, [
            inPlane(projection, plane),
            inPlane(foot, plane),
            lengthDemand(projection, foot),
            ...spine.evidence([projection, foot]),
          ]);
          spine.add({ kind: 'perpendicular.plane-direction', normal: metricLine(point, projection), line: inPlaneLine, plane }, [
            normal(point, projection, plane),
            { kind: 'line-in-plane', line: inPlaneLine, plane },
          ]);
          spine.add({ kind: 'perpendicular.three', point, projection, foot, plane, line }, [
            { kind: 'foot-plane', point, plane, foot: projection },
            inPlane(projection, plane),
            { kind: 'line-in-plane', line, plane },
            footLine(projection, line, foot),
          ]);
          for (const [a, b] of [
            [point, foot],
            [foot, point],
          ])
            spine.add({ kind: 'metric.pythagoras', at: projection, a, b }, [
              orthogonalDemand([point, projection], inPlaneLine),
              lengthDemand(point, projection),
              lengthDemand(projection, foot),
            ]);
        }
        distance(spine, point, line, foot);
        const plan = finish(spine, 'point-line.three-perpendiculars');
        if (plan) return plan;
      }
    }
  }
  return null;
}

export const planPointLine: DistancePlanner = ({ question, base, context, route }) => {
  if (
    question.kind !== 'distance-point-line' ||
    context.method !== 'synthetic' ||
    route ||
    !figureCapabilities(base.figure) ||
    !base.admission
  )
    return [];
  const line = metricLine(...question.line),
    point = question.point;
  // The selected closure is finite; unsupported/deep recurrences never become an admission promise.
  if (Object.keys(base.points).length > 64 || ![point, ...line].every((p) => !!resolvePoint(base, p))) return [];
  const [a, b] = line.map((p) => resolvePoint(base, p)!);
  if (vIsZero(vSub(a, b))) return [];
  const metric = [hexagonalAltitude(base, point, line), metricPlan(base, point, line)];
  if (holds(base, { kind: 'on-line', point, line })) return recipeAlternatives(metric);
  return recipeAlternatives([...metric, squareApothem(base, point, line), threePlan(base, point, line)]);
};
