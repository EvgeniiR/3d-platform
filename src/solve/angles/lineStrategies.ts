import { figureCapabilities } from '../rules/figureCapabilities';
import { planSquareDiagonalPerpendicular } from '../perpendicular/squareDiagonalStrategies';
import { recipeAlternatives } from '../planning/recipeAlternatives';
/** Two finite line-angle recipes; school premises are delegated to the shared metric spine. */
import { radEq, radFromRat } from '../../math/rad';
import { rat } from '../../math/rational';
import { compare, stableKey } from '../claim/identity';
import type { Cycle, LineRef, ProofSnapshot, Square } from '../claim/types';
import { readsByTangent } from '../rules/angleMetric';
import { vLenSq, vSub } from '../../math/vec3';
import { resolvePoint } from '../claim/truth';
import { direction } from '../rules/pilotIncidence';
import { AngleMetricSpine, lengthDemand, metricLine, orthogonalDemand } from './metricDemands';
import type { AnglePlanRecipe, AngleStrategyInput, ClaimDemand, RuleDemand } from './types';

type RayRealization = {
  readonly at: string;
  readonly far: string;
  readonly support: LineRef;
  readonly parallel?: ClaimDemand;
  readonly transport?: RuleDemand;
};
const same = (a: LineRef, b: LineRef) => stableKey(metricLine(...a)) === stableKey(metricLine(...b));
const parallel = (first: LineRef, second: LineRef): ClaimDemand => ({
  kind: 'parallel-directions',
  first: metricLine(...first),
  second: metricLine(...second),
});

/** These are precisely the equal/parallel edge groups supplied by the source definitions. */
function nativeGroups(base: ProofSnapshot): readonly (readonly LineRef[])[] {
  const f = figureCapabilities(base.figure);
  if (f?.kind === 'box') {
    const b = f.bottom,
      t = f.top;
    return [
      [
        [b[0], b[1]],
        [b[3], b[2]],
        [t[0], t[1]],
        [t[3], t[2]],
      ],
      [
        [b[0], b[3]],
        [b[1], b[2]],
        [t[0], t[3]],
        [t[1], t[2]],
      ],
      b.map((point, i) => [point, t[i]] as LineRef),
    ];
  }
  return f?.kind === 'regular-prism'
    ? [
        f.bottom.map((point, i) => [point, f.top[i]] as LineRef),
        ...f.bottom.map(
          (point, i) =>
            [
              [point, f.bottom[(i + 1) % f.bottom.length]],
              [f.top[i], f.top[(i + 1) % f.top.length]],
            ] as LineRef[],
        ),
      ]
    : [];
}
function sourceParallel(base: ProofSnapshot, first: LineRef, second: LineRef): boolean {
  return nativeGroups(base).some((group) => group.some((line) => same(line, first)) && group.some((line) => same(line, second)));
}
function options(base: ProofSnapshot, target: LineRef): readonly RayRealization[] {
  const spine = new AngleMetricSpine(base),
    supports = new Map<string, { line: LineRef; relation?: ClaimDemand; transport?: RuleDemand }>();
  supports.set(stableKey(target), { line: target });
  for (const group of nativeGroups(base))
    if (group.some((line) => same(line, target)))
      for (const line of group)
        if (!same(line, target))
          supports.set(stableKey(metricLine(...line)), { line: metricLine(...line), relation: parallel(target, line) });
  // Opposite native edges name a parallelogram; its other sides need the actual theorem.
  if (figureCapabilities(base.figure)?.kind === 'box')
    for (const group of nativeGroups(base))
      for (let i = 0; i < group.length; i++)
        for (let j = i + 1; j < group.length; j++) {
          const [a, b] = group[i],
            [d, c] = group[j];
          const cycle: Square = [a, b, c, d];
          if (new Set(cycle).size !== 4) continue;
          const other: readonly LineRef[] = [
            [a, d],
            [b, c],
          ];
          const match = other.findIndex((line) => same(line, target));
          if (match < 0) continue;
          const support = metricLine(...other[1 - match]);
          if (supports.has(stableKey(support))) continue;
          supports.set(stableKey(support), {
            line: support,
            relation: { kind: 'equal-directed-segments', first: other[0], second: other[1] },
            transport: {
              binding: { kind: 'section.parallelogram', cycle },
              facts: [{ kind: 'equal-directed-segments', first: [a, b], second: [d, c] }],
            },
          });
        }
  for (const point of target) {
    const d = spine.division(point);
    if (d && target.every((id) => spine.onLine(id, [d.a, d.b]))) {
      const line = metricLine(d.a, d.b);
      if (!same(target, line)) supports.set(stableKey(line), { line, relation: parallel(target, line) });
    }
  }
  const found = new Map<string, RayRealization>();
  for (const { line: support, relation, transport } of supports.values()) {
    // Existing selected definitions supply incidence; unrelated coordinate coincidences are excluded.
    const points = Object.keys(base.points)
      .sort(compare)
      .filter((point) => spine.onLine(point, support));
    for (const at of points)
      for (const far of support)
        if (at !== far) {
          const option = { at, far, support, ...(relation ? { parallel: relation } : {}), ...(transport ? { transport } : {}) };
          found.set(stableKey(option), option);
        }
  }
  return [...found.values()].sort((a, b) => compare(stableKey(a), stableKey(b)));
}
function realize(spine: AngleMetricSpine, target: LineRef, ray: RayRealization): readonly ClaimDemand[] | null {
  if (same(target, [ray.at, ray.far])) return [];
  if (ray.transport) spine.add(ray.transport.binding, ray.transport.facts);
  else if (ray.parallel && !sourceParallel(spine.base, target, ray.support)) {
    if (!spine.parallelOnLine(target, ray.support)) return null;
  }
  const membership: ClaimDemand[] = [];
  if (!same([ray.at, ray.far], ray.support))
    for (const point of [ray.at, ray.far]) {
      if (!spine.membership(point, { kind: 'line', line: ray.support })) return null;
      membership.push({ kind: 'on-line', point, line: ray.support });
    }
  if (ray.parallel) return [ray.parallel, ...membership];
  if (!membership.length)
    for (const point of [ray.at, ray.far]) {
      if (!spine.membership(point, { kind: 'line', line: ray.support })) return null;
      membership.push({ kind: 'on-line', point, line: ray.support });
    }
  return membership;
}
function triangle(spine: AngleMetricSpine, at: string, a: string, b: string): boolean {
  [a, b] = [a, b].sort(compare);
  if (new Set([at, a, b]).size !== 3) return false;
  if (!spine.noncollinear(at, a, b)) {
    const d = Object.keys(spine.snapshot.points)
      .sort(compare)
      .map((point) => spine.division(point))
      .find((d) => d && [d.point, d.a, d.b].every((point) => [at, a, b].includes(point)));
    if (!d || !spine.construct(d.point)) return false;
    spine.add({ kind: 'angle.rays-directions', at, a, b }, [d]);
    return true;
  }
  let proved = false;
  for (const right of [at, a, b]) {
    const [u, v] = [at, a, b].filter((point) => point !== right).sort(compare);
    if (!spine.orthogonal(metricLine(right, u), metricLine(right, v))) continue;
    if (spine.ensureLength(right, u) && spine.ensureLength(right, v)) {
      // An angle the answer writes with arctg is read from the two legs by its tangent.
      if (readsByTangent(spine.snapshot, at, a, b, right))
        spine.add({ kind: 'angle.right-tangent', at, a, b, right }, [
          orthogonalDemand([right, u], [right, v]),
          lengthDemand(right, u),
          lengthDemand(right, v),
        ]);
      else
        spine.add({ kind: 'angle.right-ratio', at, a, b, right }, [
          orthogonalDemand([right, u], [right, v]),
          lengthDemand(right, u),
          lengthDemand(right, v),
          lengthDemand(u, v),
        ]);
      proved = true;
    }
  }
  if (spine.ensureLength(at, a) && spine.ensureLength(at, b) && spine.ensureLength(a, b)) {
    const [p, q, r] = [at, a, b].map((point) => resolvePoint(spine.snapshot, point)!);
    const equilateral = radEq(vLenSq(vSub(p, q)), vLenSq(vSub(p, r))) && radEq(vLenSq(vSub(p, q)), vLenSq(vSub(q, r)));
    spine.add({ kind: equilateral ? 'angle.equilateral' : 'angle.cosine', at, a, b }, [
      lengthDemand(at, a),
      lengthDemand(at, b),
      lengthDemand(a, b),
    ]);
    proved = true;
  }
  return proved;
}
function merge(target: AngleMetricSpine, recipe: AnglePlanRecipe): void {
  Object.assign(target.auxiliaries, recipe.auxiliaries);
  Object.assign(target.planes, recipe.planes);
  for (const { binding, facts } of recipe.demands) target.add(binding, facts);
}

/** One paid centre, with actual diameter incidence rather than an invented second midpoint. */
function diameterReuse(spine: AngleMetricSpine, first: LineRef, second: LineRef): boolean {
  const f = figureCapabilities(spine.base.figure);
  const cycles: readonly Cycle[] = f?.kind === 'regular-prism' ? [f.bottom, f.top] : f?.kind === 'regular-pyramid' ? [f.base] : [];
  const cycle = cycles.find(
    (cycle) =>
      [4, 6, 8, 12].includes(cycle.length) &&
      [first, second].every(
        ([a, b]) => cycle.includes(a) && cycle.includes(b) && Math.abs(cycle.indexOf(a) - cycle.indexOf(b)) === cycle.length / 2,
      ),
  );
  if (!cycle || same(first, second)) return false;
  const at = spine.centre(cycle);
  const evidence: ClaimDemand[] = [];
  for (const carrier of [first, second]) {
    if (spine.onLine(at, carrier)) {
      if (!spine.membership(at, { kind: 'line', line: carrier })) return false;
    } else
      spine.add({ kind: 'regular.diameter-incidence', cycle, centre: at, diameter: carrier }, [
        { kind: 'regular-polygon', cycle },
        { kind: 'polygon-centre', point: at, cycle },
      ]);
    if (!spine.membership(carrier[0], { kind: 'line', line: carrier })) return false;
    evidence.push({ kind: 'on-line', point: at, line: carrier }, { kind: 'on-line', point: carrier[0], line: carrier });
  }
  const [a, b] = [first[0], second[0]];
  spine.add({ kind: 'regular.central-angle', cycle, centre: at, first: a, second: b }, [
    { kind: 'regular-polygon', cycle },
    { kind: 'polygon-centre', point: at, cycle },
  ]);
  spine.add({ kind: 'angle.lines', first, second, at, a, b }, [
    ...evidence,
    { kind: 'angle', target: { kind: 'rays', at, first: a, second: b } },
  ]);
  return true;
}

/** Endpoint altitudes of a native regular hexagon lift through its prism normal. */
function hexagonPrismPerpendicularReuse(base: ProofSnapshot, first: LineRef, second: LineRef): AnglePlanRecipe | null {
  const f = figureCapabilities(base.figure);
  if (f?.kind !== 'regular-prism' || f.bottom.length !== 6) return null;
  for (const [cycle, other] of [
    [f.bottom, f.top],
    [f.top, f.bottom],
  ])
    for (let i = 0; i < 6; i++) {
      const side = metricLine(cycle[i], cycle[(i + 1) % 6]);
      for (const [offset, endpoint] of [
        [3, 1],
        [4, 0],
      ]) {
        const projection = cycle[(i + offset) % 6],
          point = other[(i + offset) % 6],
          foot = cycle[(i + endpoint) % 6];
        const oblique = metricLine(point, foot);
        if (!((same(first, side) && same(second, oblique)) || (same(first, oblique) && same(second, side)))) continue;
        const spine = new AngleMetricSpine(base),
          plane = spine.carrier([cycle[0], cycle[1], cycle[2]]);
        if (
          !spine.ensureLength(...side) ||
          !spine.membership(foot, { kind: 'line', line: side }) ||
          !spine.membership(projection, { kind: 'plane', plane }) ||
          !spine.contained(side, plane)
        )
          continue;
        spine.add({ kind: 'regular.side-altitude', cycle, vertex: projection, side, foot }, [
          { kind: 'regular-polygon', cycle },
          { kind: 'on-line', point: foot, line: side },
          lengthDemand(...side),
        ]);
        spine.add({ kind: 'projection.foot-line', point: projection, line: side, foot }, [
          { kind: 'on-line', point: foot, line: side },
          orthogonalDemand([projection, foot], side),
        ]);
        spine.add({ kind: 'projection.foot-plane', point, foot: projection, plane }, [
          { kind: 'in-plane', point: projection, plane },
          { kind: 'line-perp-plane', line: metricLine(point, projection), plane },
        ]);
        spine.add({ kind: 'perpendicular.three', point, projection, foot, plane, line: side }, [
          { kind: 'foot-plane', point, plane, foot: projection },
          { kind: 'in-plane', point: projection, plane },
          { kind: 'line-in-plane', line: side, plane },
          { kind: 'foot-line', point: projection, line: side, foot },
        ]);
        spine.add({ kind: 'angle.lines-directions', first: oblique, second: side }, [orthogonalDemand(oblique, side)]);
        return spine.finish('lines.reuse');
      }
    }
  return null;
}

/** An authored face median and a native side form a right triangle with two measured sides. */
function tetrahedronMedianReuse(base: ProofSnapshot, first: LineRef, second: LineRef): AnglePlanRecipe | null {
  const f = figureCapabilities(base.figure);
  if (f?.kind !== 'regular-tetrahedron') return null;
  for (const [median, edge] of [
    [first, second],
    [second, first],
  ]) {
    const vertex = median.find((point) => edge.includes(point));
    if (!vertex || !f.vertices.includes(vertex)) continue;
    const point = median.find((id) => id !== vertex)!,
      endpoint = edge.find((id) => id !== vertex)!;
    const spine = new AngleMetricSpine(base),
      division = spine.division(point);
    if (
      !division ||
      !radEq(division.t, radFromRat(rat(1, 2))) ||
      ![division.a, division.b].includes(endpoint) ||
      [division.a, division.b].includes(vertex) ||
      ![division.a, division.b].every((id) => f.vertices.includes(id))
    )
      continue;
    const carrier = metricLine(division.a, division.b),
      half = metricLine(endpoint, point);
    if (
      !spine.construct(point) ||
      !spine.ensureLength(...carrier) ||
      !carrier.every((id) => spine.ensureLength(vertex, id)) ||
      !spine.parallelOnLine(half, carrier)
    )
      continue;
    spine.add({ kind: 'metric.isosceles-altitude', vertex, a: division.a, b: division.b, midpoint: point }, [
      division,
      lengthDemand(vertex, division.a),
      lengthDemand(vertex, division.b),
      lengthDemand(...carrier),
    ]);
    spine.add({ kind: 'parallel.perpendicular-transfer', first: carrier, second: half, normal: median }, [
      parallel(half, carrier),
      orthogonalDemand(carrier, median),
    ]);
    const [a, b] = [point, endpoint].sort(compare);
    spine.add({ kind: 'angle.right-ratio', at: vertex, a, b, right: point }, [
      orthogonalDemand(median, half),
      lengthDemand(...median),
      lengthDemand(...edge),
    ]);
    spine.add({ kind: 'angle.lines', first: a === point ? median : edge, second: a === point ? edge : median, at: vertex, a, b }, [
      { kind: 'angle', target: { kind: 'rays', at: vertex, first: a, second: b } },
    ]);
    return spine.finish('lines.reuse');
  }
  return null;
}

/** The median from each endpoint spans a plane perpendicular to the common base. */
function medianPlanePerpendicular(spine: AngleMetricSpine, baseEnds: LineRef, vertices: LineRef, midpoint: string): boolean {
  const [b, d] = baseEnds,
    [a, far] = vertices,
    diagonal = metricLine(...baseEnds),
    space = metricLine(...vertices);
  const division = spine.division(midpoint)!;
  // Preserve the admitted median orientation expected by the original theorem proposer.
  for (const vertex of [a, far])
    spine.add({ kind: 'metric.isosceles-altitude', vertex, a: division.a, b: division.b, midpoint }, [
      division,
      lengthDemand(vertex, b),
      lengthDemand(vertex, d),
      lengthDemand(b, d),
    ]);
  if (!spine.noncollinear(a, midpoint, far)) return false;
  const plane = spine.carrier([a, midpoint, far]),
    one = metricLine(a, midpoint),
    two = metricLine(midpoint, far);
  if (
    ![one, two, space].every((line) => spine.contained(line, plane)) ||
    ![one, two].every((line) => spine.membership(midpoint, { kind: 'line', line }))
  )
    return false;
  spine.add({ kind: 'perpendicular.two-directions', line: diagonal, first: one, second: two, plane, intersection: midpoint }, [
    orthogonalDemand(diagonal, one),
    orthogonalDemand(diagonal, two),
    { kind: 'line-in-plane', line: one, plane },
    { kind: 'line-in-plane', line: two, plane },
    { kind: 'on-line', point: midpoint, line: one },
    { kind: 'on-line', point: midpoint, line: two },
  ]);
  spine.add({ kind: 'perpendicular.plane-direction', normal: diagonal, line: space, plane }, [
    { kind: 'line-perp-plane', line: diagonal, plane },
    { kind: 'line-in-plane', line: space, plane },
  ]);
  spine.add({ kind: 'angle.lines-directions', first: diagonal, second: space }, [orthogonalDemand(diagonal, space)]);
  return true;
}

/** Opposite native edges of a regular tetrahedron need only two isosceles altitudes. */
function tetrahedronPerpendicularReuse(base: ProofSnapshot, first: LineRef, second: LineRef): AnglePlanRecipe | null {
  const f = figureCapabilities(base.figure);
  if (
    f?.kind !== 'regular-tetrahedron' ||
    new Set([...first, ...second]).size !== 4 ||
    ![...first, ...second].every((point) => f.vertices.includes(point))
  )
    return null;
  const spine = new AngleMetricSpine(base);
  const half = radFromRat(rat(1, 2));
  // Either target edge can carry the common median. Prefer an admitted existing definition.
  const existing = Object.keys(base.points)
    .sort(compare)
    .map((point) => spine.division(point))
    .find((division) => division && radEq(division.t, half) && [first, second].some((line) => same(line, [division.a, division.b])));
  const diagonal = existing && same(second, [existing.a, existing.b]) ? second : first;
  const space = same(diagonal, first) ? second : first;
  const midpoint = spine.addAux({ kind: 'midpoint', a: diagonal[0], b: diagonal[1] }, 'H');
  if (
    !spine.construct(midpoint) ||
    !spine.ensureLength(...diagonal) ||
    !space.every((vertex) => diagonal.every((point) => spine.ensureLength(vertex, point)))
  )
    return null;
  return medianPlanePerpendicular(spine, diagonal, space, midpoint) ? spine.finish('lines.reuse') : null;
}

/** Two isosceles altitudes span the plane perpendicular to the native face diagonal. */
function boxPerpendicularReuse(base: ProofSnapshot, first: LineRef, second: LineRef): AnglePlanRecipe | null {
  const f = figureCapabilities(base.figure);
  if (f?.kind !== 'box') return null;
  const bottom = f.bottom,
    top = f.top;
  const opposite = new Map([
    ...bottom.map((p, i) => [p, top[(i + 2) % 4]] as const),
    ...top.map((p, i) => [p, bottom[(i + 2) % 4]] as const),
  ]);
  const faces = [bottom, top, ...bottom.map((p, i) => [p, bottom[(i + 1) % 4], top[(i + 1) % 4], top[i]])];
  for (const face of faces)
    for (let i = 0; i < 4; i++) {
      const a = face[i],
        b = face[(i + 1) % 4],
        d = face[(i + 3) % 4],
        far = opposite.get(a)!;
      const diagonal = metricLine(b, d),
        space = metricLine(a, far);
      if (!((same(first, diagonal) && same(second, space)) || (same(second, diagonal) && same(first, space)))) continue;
      // Only admitted native side values select this orbit; both equal-arm premises are replayed below.
      const side = (u: string, v: string) =>
        Object.values(base.sources)
          .map((s) => s.claim)
          .find((claim) => claim.kind === 'length-sq' && same(claim.segment, [u, v]));
      const ab = side(a, b),
        ad = side(a, d);
      if (ab?.kind !== 'length-sq' || ad?.kind !== 'length-sq' || !radEq(ab.value, ad.value)) continue;
      const spine = new AngleMetricSpine(base),
        midpoint = spine.addAux({ kind: 'midpoint', a: b, b: d }, 'M');
      if (!spine.construct(midpoint)) continue;
      if (
        ![
          [a, b],
          [a, d],
          [b, d],
          [far, b],
          [far, d],
        ].every(([u, v]) => spine.ensureLength(u, v))
      )
        continue;
      if (!medianPlanePerpendicular(spine, [b, d], [a, far], midpoint)) continue;
      return spine.finish('lines.reuse');
    }
  return null;
}

/**
 * Two lines that are the diagonals of a parallelogram of the figure meet at the midpoint of both. A box gives the parallelogram
 * `[a, b, c, d]` by two equal parallel edges `ab` and `dc`; the angle stands in the triangle of the half-diagonals and a side.
 * A face of the figure is not proved a parallelogram this way (its other pair of sides is a definition too), so it keeps the
 * translation.
 */
function parallelogramDiagonals(base: ProofSnapshot, first: LineRef, second: LineRef): AnglePlanRecipe | null {
  if (figureCapabilities(base.figure)?.kind !== 'box') return null;
  const groups = nativeGroups(base);
  const native = (edge: LineRef) => groups.some((group) => group.some((line) => same(line, edge)));
  for (const group of groups)
    for (let i = 0; i < group.length; i++)
      for (let j = 0; j < group.length; j++) {
        if (i === j) continue;
        const [a, b] = group[i],
          [d, c] = group[j];
        const cycle: Square = [a, b, c, d];
        if (new Set(cycle).size !== 4) continue;
        const face = native([a, d]) && native([b, c]);
        const ac = metricLine(a, c),
          bd = metricLine(b, d);
        if (!((same(first, ac) && same(second, bd)) || (same(first, bd) && same(second, ac)))) continue;
        const spine = new AngleMetricSpine(base);
        if (!spine.noncollinear(a, b, c)) continue;
        const o = spine.addAux({ kind: 'midpoint', a, b: c }, 'O');
        if (!spine.construct(o)) continue;
        if (face) spine.add({ kind: 'definition.native-rectangle', cycle });
        else spine.add({ kind: 'section.parallelogram', cycle }, [{ kind: 'equal-directed-segments', first: [a, b], second: [d, c] }]);
        spine.add({ kind: 'section.diagonal-midpoints', cycle, point: o }, [
          { kind: 'shape', cycle, property: face ? 'rectangle' : 'parallelogram' },
          spine.division(o)!,
        ]);
        // The registered division of the first diagonal is the one `MetricSpine.division()` returns, so the order matters.
        if (
          !spine.membership(o, { kind: 'line', line: ac }) ||
          !spine.membership(a, { kind: 'line', line: ac }) ||
          !spine.ensureLength(o, a)
        )
          continue;
        spine.registerDivision(o, b, d, radFromRat(rat(1, 2)));
        if (
          !spine.membership(o, { kind: 'line', line: bd }) ||
          !spine.membership(b, { kind: 'line', line: bd }) ||
          !spine.ensureLength(o, b)
        )
          continue;
        if (!triangle(spine, o, a, b)) continue;
        const [x, y] = [a, b].sort(compare);
        const [lx, ly] = x === a ? [ac, bd] : [bd, ac];
        spine.add({ kind: 'angle.lines', first: lx, second: ly, at: o, a: x, b: y }, [
          { kind: 'on-line', point: o, line: lx },
          { kind: 'on-line', point: x, line: lx },
          { kind: 'on-line', point: o, line: ly },
          { kind: 'on-line', point: y, line: ly },
          { kind: 'angle', target: { kind: 'rays', at: o, first: x, second: y } },
        ]);
        const recipe = spine.finish('lines.reuse');
        if (recipe) return recipe;
      }
  return null;
}

/** Capability follows finite semantic carriers and independent metric recipes, before search. */
export function planLines(input: AngleStrategyInput): readonly AnglePlanRecipe[] {
  if (
    input.question.kind !== 'angle-lines' ||
    input.context.method !== 'synthetic' ||
    input.route ||
    !figureCapabilities(input.base.figure)
  )
    return [];
  const { base } = input;
  const [first, second] = [metricLine(...input.question.target.first), metricLine(...input.question.target.second)].sort((a, b) =>
    compare(stableKey(a), stableKey(b)),
  );
  if (!direction(base, first) || !direction(base, second)) return [];
  const reuse = new AngleMetricSpine(base);
  let hasReuse = false;
  if (same(first, second) && reuse.parallelOnLine(first, second)) {
    if (!first.every((point) => reuse.membership(point, { kind: 'line', line: second }))) return [];
    reuse.add(
      { kind: 'parallel.on-line', first, second },
      first.map((point): ClaimDemand => ({ kind: 'on-line', point, line: second })),
    );
    reuse.add({ kind: 'angle.lines-directions', first, second }, [parallel(first, second)]);
    hasReuse = true;
  } else if (sourceParallel(base, first, second)) {
    reuse.add({ kind: 'angle.lines-directions', first, second }, [parallel(first, second)]);
    hasReuse = true;
  } else if (first.every((point) => reuse.onLine(point, second)) && reuse.parallelOnLine(first, second)) {
    reuse.add({ kind: 'angle.lines-directions', first, second }, [parallel(first, second)]);
    hasReuse = true;
  } else if (second.every((point) => reuse.onLine(point, first)) && reuse.parallelOnLine(second, first)) {
    reuse.add({ kind: 'angle.lines-directions', first, second }, [parallel(first, second)]);
    hasReuse = true;
  }
  if (reuse.orthogonal(first, second)) {
    reuse.add({ kind: 'angle.lines-directions', first, second }, [orthogonalDemand(first, second)]);
    hasReuse = true;
  }
  const nativePerpendicular = recipeAlternatives([
    hexagonPrismPerpendicularReuse(base, first, second),
    tetrahedronMedianReuse(base, first, second),
    tetrahedronPerpendicularReuse(base, first, second),
    boxPerpendicularReuse(base, first, second),
  ]);
  const nativeDiameter = diameterReuse(reuse, first, second);
  hasReuse ||= nativeDiameter;
  const existingPointRealizations: AnglePlanRecipe[] = [];
  const secondByOrigin = new Map<string, RayRealization[]>();
  for (const ray of options(base, second)) secondByOrigin.set(ray.at, [...(secondByOrigin.get(ray.at) ?? []), ray]);
  for (const ray1 of options(base, first))
    for (const ray2 of secondByOrigin.get(ray1.at) ?? []) {
      const spine = new AngleMetricSpine(base),
        at = ray1.at;
      const [r1, r2, l1, l2] = ray1.far < ray2.far ? [ray1, ray2, first, second] : [ray2, ray1, second, first];
      const evidence1 = realize(spine, l1, r1),
        evidence2 = realize(spine, l2, r2);
      if (!evidence1 || !evidence2 || !triangle(spine, at, r1.far, r2.far)) continue;
      spine.add({ kind: 'angle.lines', first: l1, second: l2, at, a: r1.far, b: r2.far }, [
        ...evidence1,
        ...evidence2,
        { kind: 'angle', target: { kind: 'rays', at, first: r1.far, second: r2.far } },
      ]);
      const recipe = spine.finish('lines.reuse');
      // A complete argument through existing points competes independently of other ray realizations.
      if (recipe && !Object.keys(recipe.auxiliaries).length)
        existingPointRealizations.push({ ...recipe, id: `lines.rays.${existingPointRealizations.length}` });
      if (!recipe || new Set([...Object.keys(reuse.auxiliaries), ...Object.keys(recipe.auxiliaries)]).size > 3) continue;
      merge(reuse, recipe);
      hasReuse = true;
    }
  const structural = planSquareDiagonalPerpendicular({
    base,
    context: input.context,
    question: { kind: 'prove-lines-perpendicular', first, second },
  }).map((recipe): AnglePlanRecipe => ({
    ...recipe,
    id: `lines.${recipe.id}`,
    ruleIds: [...recipe.ruleIds, 'angle.lines-directions'],
    demands: [...recipe.demands, { binding: { kind: 'angle.lines-directions', first, second }, facts: [orthogonalDemand(first, second)] }],
  }));
  const plans: AnglePlanRecipe[] = [...structural, ...nativePerpendicular];
  const diagonals = parallelogramDiagonals(base, first, second);
  if (diagonals) plans.push(diagonals);
  const reused = hasReuse ? reuse.finish('lines.reuse') : null;
  if (reused) plans.push(reused);
  // The finite role orbit has eight choices; complete alternatives compete by checked proof cost.
  const roles = [
    [first, second],
    [second, first],
  ].flatMap(([one, two]) =>
    [one, [one[1], one[0]] as LineRef].flatMap((line1) => [two, [two[1], two[0]] as LineRef].map((line2) => ({ line1, line2 }))),
  );
  for (const {
    line1: [origin, vertex],
    line2: [from, to],
  } of roles) {
    if (new Set([origin, vertex, from, to]).size !== 4) continue;
    const spine = new AngleMetricSpine(base);
    if (!spine.noncollinear(origin, from, to)) continue;
    const point = spine.addAux({ kind: 'translation', origin, from, to }, 'X');
    const midpoint = spine.addAux({ kind: 'midpoint', a: origin, b: to }, 'M');
    if (
      !spine.construct(point) ||
      !spine.construct(midpoint) ||
      !spine.noncollinear(vertex, from, point) ||
      !spine.noncollinear(origin, vertex, point)
    )
      continue;
    if (
      ![
        [vertex, midpoint],
        [vertex, from],
        [from, midpoint],
        [origin, vertex],
        [from, to],
      ].every(([a, b]) => spine.ensureLength(a, b))
    )
      continue;
    const equality: ClaimDemand = { kind: 'equal-directed-segments', first: [origin, point], second: [from, to] };
    spine.add({ kind: 'metric.translation-length', point, origin, from, to, vertex, midpoint }, [
      equality,
      spine.division(midpoint)!,
      lengthDemand(vertex, midpoint),
      lengthDemand(vertex, from),
      lengthDemand(from, midpoint),
    ]);
    spine.add({ kind: 'metric.equal-segment', first: metricLine(from, to), second: metricLine(origin, point) }, [
      equality,
      lengthDemand(from, to),
    ]);
    const [a, b] = [vertex, point].sort(compare);
    spine.add({ kind: 'angle.cosine', at: origin, a, b }, [lengthDemand(origin, a), lengthDemand(origin, b), lengthDemand(a, b)]);
    const [l1, l2] = a === vertex ? [metricLine(origin, vertex), metricLine(from, to)] : [metricLine(from, to), metricLine(origin, vertex)];
    spine.add({ kind: 'angle.lines', first: l1, second: l2, at: origin, a, b }, [
      equality,
      { kind: 'angle', target: { kind: 'rays', at: origin, first: a, second: b } },
    ]);
    const recipe = spine.finish('lines.translate');
    if (recipe) {
      plans.push(recipe);
    }
  }
  return recipeAlternatives([...existingPointRealizations, ...plans]);
}
