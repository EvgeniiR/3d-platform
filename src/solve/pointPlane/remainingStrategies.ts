import { planeTriple, requirePlaneTriple } from '../claim/planes';
/** Direct-source distance recipes. Coordinates select witnesses; every conclusion requests a theorem. */
import { RAD_ONE, radDiv, radIsZero, radSub } from '../../math/rad';
import { vDot, vEq, vLenSq, vSub } from '../../math/vec3';
import { compare, immutable, stableKey } from '../claim/identity';
import { resolvePoint } from '../claim/truth';
import type { LineRef, ProofSnapshot, Triple } from '../claim/types';
import { MetricSpine, lengthDemand, metricLine, orthogonalDemand } from '../planning/metricDemands';
import { pyramidBaseVolumeRecipe } from '../planning/pyramidVolume';
import type { ClaimDemand, DistancePlanner, DistanceRecipe } from '../planning/distanceTypes';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';

const member = (point: string, plane: string): ClaimDemand => ({ kind: 'in-plane', point, plane });
const on = (point: string, line: LineRef): ClaimDemand => ({ kind: 'on-line', point, line });
const contained = (line: LineRef, plane: string): ClaimDemand => ({ kind: 'line-in-plane', line, plane });
const normal = (line: LineRef, plane: string): ClaimDemand => ({ kind: 'line-perp-plane', line, plane });
const footClaim = (point: string, line: LineRef, foot: string): ClaimDemand => ({ kind: 'foot-line', point, line, foot });

/** This helper only assembles requests around the shared native/affine metric planner. */
class ProjectionRecipe {
  readonly metric: MetricSpine;
  constructor(base: ProofSnapshot) {
    this.metric = new MetricSpine(base);
  }
  get snapshot() {
    return this.metric.snapshot;
  }
  nonzero(a: string, b: string): boolean {
    const p = resolvePoint(this.snapshot, a),
      q = resolvePoint(this.snapshot, b);
    return !!p && !!q && !vEq(p, q);
  }
  isRight(first: LineRef, second: LineRef): boolean {
    const p = [...first, ...second].map((id) => resolvePoint(this.snapshot, id));
    return p.every(Boolean) && this.nonzero(...first) && this.nonzero(...second) && radIsZero(vDot(vSub(p[1]!, p[0]!), vSub(p[3]!, p[2]!)));
  }
  right(at: string, a: string, b: string): boolean {
    const m = this.metric;
    if (!this.isRight([at, a], [at, b])) return false;
    if (m.orthogonal(metricLine(at, a), metricLine(at, b))) return true;
    // All three independent side derivations precede the converse request.
    if (
      ![
        [at, a],
        [at, b],
        [a, b],
      ].every(([x, y]) => m.ensureLength(x, y))
    )
      return false;
    const [first, second] = metricLine(a, b);
    m.add({ kind: 'metric.pythagoras-converse', at, a: first, b: second }, [lengthDemand(at, a), lengthDemand(at, b), lengthDemand(a, b)]);
    return true;
  }
  membership(point: string, plane: string): boolean {
    const m = this.metric;
    const d = this.snapshot.points[point]?.definition;
    if (planeTriple(this.snapshot, plane)?.includes(point)) return m.membership(point, { kind: 'plane', plane });
    if (d?.kind === 'foot-line' && this.lineIn(d.line, plane)) {
      m.add({ kind: 'incidence.point-on-contained-line', point, line: d.line, plane }, [on(point, d.line), contained(d.line, plane)]);
      return true;
    }
    if (d?.kind === 'translation' && [d.origin, d.from, d.to].every((id) => this.membership(id, plane))) {
      m.add({ kind: 'incidence.translation', point, origin: d.origin, from: d.from, to: d.to, plane }, [
        ...m.evidence([point]),
        ...[d.origin, d.from, d.to].map((id) => member(id, plane)),
      ]);
      return true;
    }
    return m.membership(point, { kind: 'plane', plane });
  }
  onLine(point: string, line: LineRef): boolean {
    const d = this.snapshot.points[point]?.definition;
    if (d?.kind === 'foot-line' && stableKey(metricLine(...d.line)) === stableKey(metricLine(...line))) return this.metric.construct(point);
    return this.metric.membership(point, { kind: 'line', line });
  }
  parallelCarrier(first: LineRef, second: LineRef): boolean {
    if (!first.every((id) => this.onLine(id, second))) return false;
    this.metric.add(
      { kind: 'parallel.on-line', first, second },
      first.map((id) => on(id, second)),
    );
    return true;
  }
  lineIn(line: LineRef, plane: string): boolean {
    if (!line.every((id) => this.membership(id, plane))) return false;
    this.metric.add({ kind: 'incidence.line-in-plane', line, plane }, [
      ...line.map((id) => member(id, plane)),
      lengthDemand(...line),
      ...this.metric.evidence(line),
    ]);
    return true;
  }
  twoDirections(line: LineRef, first: LineRef, second: LineRef, plane: string, intersection: string): boolean {
    const m = this.metric;
    if (
      !this.lineIn(first, plane) ||
      !this.lineIn(second, plane) ||
      !this.onLine(intersection, first) ||
      !this.onLine(intersection, second)
    )
      return false;
    for (const [one, two] of [
      [first, second],
      [second, first],
    ] as const)
      m.add({ kind: 'perpendicular.two-directions', line, first: one, second: two, plane, intersection }, [
        orthogonalDemand(line, first),
        orthogonalDemand(line, second),
        contained(first, plane),
        contained(second, plane),
        on(intersection, first),
        on(intersection, second),
      ]);
    return true;
  }
  measuredFoot(point: string, carrier: LineRef, knownSides = false): string | null {
    const m = this.metric,
      [a, b] = metricLine(...carrier),
      line = metricLine(a, b);
    if (!m.noncollinear(point, a, b)) return null;
    if (
      !knownSides &&
      ![
        [point, a],
        [point, b],
        [a, b],
      ].every(([x, y]) => m.ensureLength(x, y))
    )
      return null;
    // Reuse requires semantic membership and an independent perpendicular proof, not positional aliasing.
    let foot = Object.keys(this.snapshot.points)
      .sort(compare)
      .find(
        (id) => this.isRight([point, id], line) && m.onLine(id, line) && this.onLine(id, line) && this.right(id, point, id === a ? b : a),
      );
    if (foot) {
      const support = metricLine(foot, foot === a ? b : a);
      if (stableKey(support) !== stableKey(line)) {
        if (!this.parallelCarrier(support, line)) return null;
        m.add({ kind: 'parallel.perpendicular-transfer', first: support, second: line, normal: metricLine(point, foot) }, [
          { kind: 'parallel-directions', first: support, second: line },
          orthogonalDemand([point, foot], support),
        ]);
      }
      m.add({ kind: 'projection.foot-line', point, line, foot }, [on(foot, line), orthogonalDemand([point, foot], line)]);
    } else {
      foot = m.addAux({ kind: 'foot-line', point, line }, 'H');
      if (!m.construct(foot)) return null;
    }
    m.add({ kind: 'metric.foot-line-lengths', point, a, b, foot }, [
      footClaim(point, line, foot),
      lengthDemand(a, b),
      lengthDemand(point, a),
      lengthDemand(point, b),
    ]);
    // The share is only a requested theorem output, never a source or a construction definition.
    const p = resolvePoint(this.snapshot, point)!,
      av = resolvePoint(this.snapshot, a)!,
      bv = resolvePoint(this.snapshot, b)!;
    const t = radDiv(vDot(vSub(p, av), vSub(bv, av)), vLenSq(vSub(bv, av)));
    if (!t) return null;
    if (!line.includes(foot)) m.registerDivision(foot, a, b, t);
    return foot;
  }
  read(point: string, foot: string, plane: string): boolean {
    if (!this.membership(foot, plane)) return false;
    const m = this.metric;
    m.add({ kind: 'projection.foot-plane', point, foot, plane }, [member(foot, plane), normal(metricLine(point, foot), plane)]);
    m.add({ kind: 'distance.from-foot', point, foot, plane }, [{ kind: 'foot-plane', point, foot, plane }, lengthDemand(point, foot)]);
    return true;
  }
  finish(id: string, argument: 'geometry' | 'volume' = 'geometry'): DistanceRecipe | null {
    const m = this.metric,
      count = Object.keys(m.auxiliaries).length;
    if (count > (id === 'point-plane.generic-projection' ? 4 : 3)) return null;
    return immutable({
      id,
      argument,
      auxiliaries: m.auxiliaries,
      planes: m.planes,
      witnesses: [],
      ruleIds: [...new Set(m.demands.map((d) => d.binding.kind))].sort(compare),
      demands: m.demands.slice().sort((a, b) => compare(stableKey(a.binding), stableKey(b.binding))),
      ...(count === 4 ? { auxiliaryAllowance: 4 as const } : {}),
    });
  }
}

function reuse(base: ProofSnapshot, point: string, plane: string): DistanceRecipe | null {
  const seed = new ProjectionRecipe(base),
    m = seed.metric,
    triple = requirePlaneTriple(base, plane);
  if (seed.membership(point, plane)) {
    m.add({ kind: 'distance.zero', point, plane }, [member(point, plane)]);
    return seed.finish('point-plane.reuse-perpendicular');
  }
  const f = base.figure;
  if (f?.kind === 'regular-pyramid') m.centre(f.base);
  for (const foot of Object.keys(seed.snapshot.points).sort(compare)) {
    const plan = new ProjectionRecipe(base);
    if (f?.kind === 'regular-pyramid') plan.metric.centre(f.base);
    if (!plan.nonzero(point, foot) || !plan.membership(foot, plane)) continue;
    const pair = triple.filter((id) => id !== foot).slice(0, 2);
    if (pair.length !== 2 || !plan.isRight([point, foot], [foot, pair[0]]) || !plan.isRight([point, foot], [foot, pair[1]])) continue;
    if (!pair.every((id) => plan.right(foot, point, id)) || !plan.metric.ensureLength(point, foot)) continue;
    if (!plan.twoDirections(metricLine(point, foot), metricLine(foot, pair[0]), metricLine(foot, pair[1]), plane, foot)) continue;
    if (plan.read(point, foot, plane)) return plan.finish('point-plane.reuse-perpendicular');
  }
  return null;
}

/**
 * The routes to the distance of a division point, offered together and priced by the search (D-100): the foot
 * the point has of its own, the affine scale from a point whose distance is known, and the textbook argument
 * (a parallel to the perpendicular of that point, cut by similar triangles).
 */
function affineReuse(base: ProofSnapshot, point: string, plane: string, active = new Set<string>()): DistanceRecipe | null {
  if (active.has(point)) return null;
  const routes: DistanceRecipe[] = [];
  const direct = reuse(base, point, plane);
  if (direct) routes.push(direct);
  const seed = new ProjectionRecipe(base),
    division = seed.metric.division(point);
  if (division) {
    const next = new Set(active).add(point);
    for (const [a, b] of [
      [division.a, division.b],
      [division.b, division.a],
    ]) {
      const probe = new ProjectionRecipe(base);
      if (!probe.membership(a, plane)) continue;
      const parent = affineReuse(base, b, plane, next);
      if (!parent) continue;
      const found = routes.length;
      const scale = withParent(base, parent);
      if (scale.metric.construct(point)) {
        scale.metric.add({ kind: 'distance.share-scale', point, a, b, plane }, [
          member(a, plane),
          division,
          { kind: 'distance-sq', point: b, plane },
        ]);
        const route = scale.finish('point-plane.reuse-perpendicular');
        if (route) routes.push(route);
      }
      const book = withParent(base, parent);
      const textbook = textbookRoute(book, parent, point, a, b, plane) ? book.finish('point-plane.reuse-perpendicular') : null;
      if (textbook) routes.push(textbook);
      if (routes.length > found) break;
    }
  }
  return unite(base, routes);
}

function withParent(base: ProofSnapshot, parent: DistanceRecipe): ProjectionRecipe {
  const plan = new ProjectionRecipe(base);
  Object.assign(plan.metric.auxiliaries, parent.auxiliaries);
  Object.assign(plan.metric.planes, parent.planes);
  for (const demand of parent.demands) plan.metric.add(demand.binding, demand.facts);
  return plan;
}

/**
 * M on AB with A in the plane and B above a foot F: the parallel to BF through M meets AF in H at M's share, so
 * MH is perpendicular to the plane (a parallel to a perpendicular) and its length follows by similar triangles.
 */
function textbookRoute(plan: ProjectionRecipe, parent: DistanceRecipe, point: string, a: string, b: string, plane: string): boolean {
  const m = plan.metric,
    d = m.division(point);
  const foot = parent.demands.find((demand) => demand.binding.kind === 'distance.from-foot' && demand.binding.point === b)?.binding;
  if (!d || foot?.kind !== 'distance.from-foot' || foot.plane !== plane || foot.foot === a || !plan.nonzero(b, foot.foot)) return false;
  const f = foot.foot,
    share = d.a === a ? d.t : radSub(RAD_ONE, d.t);
  if (!plan.membership(f, plane)) return false;
  const h = m.addAux({ kind: 'division', a, b: f, t: share }, 'H');
  if (h === point || !m.construct(h) || !m.ensureLength(b, f)) return false;
  const above = metricLine(b, f),
    parallel = metricLine(point, h),
    dh = m.division(h);
  if (!dh) return false;
  m.add({ kind: 'similarity.parallel-division', vertex: a, first: b, second: f, point, image: h }, [d, dh, lengthDemand(b, f)]);
  m.add({ kind: 'perpendicular.parallel-normal', line: parallel, normal: above, plane }, [
    { kind: 'parallel-directions', first: parallel, second: above },
    normal(above, plane),
  ]);
  return plan.read(point, h, plane);
}

const RULE_COST = new Map(POINT_PLANE_RULES.map((rule) => [rule.id, rule.cost]));
const demandCost = (recipe: DistanceRecipe) => recipe.demands.reduce((sum, demand) => sum + (RULE_COST.get(demand.binding.kind) ?? 0), 0);
/**
 * One recipe holding every route, so cost decides among them. When the finite auxiliary allowance cannot hold
 * them all, the largest legal set of routes is kept, the cheapest by the summed cost of its rules.
 */
function unite(base: ProofSnapshot, routes: readonly DistanceRecipe[]): DistanceRecipe | null {
  const merge = (chosen: readonly DistanceRecipe[]): DistanceRecipe | null => {
    const plan = new ProjectionRecipe(base);
    for (const route of chosen) {
      Object.assign(plan.metric.auxiliaries, route.auxiliaries);
      Object.assign(plan.metric.planes, route.planes);
      for (const demand of route.demands) plan.metric.add(demand.binding, demand.facts);
    }
    return plan.finish('point-plane.reuse-perpendicular');
  };
  for (let size = routes.length; size > 0; size--) {
    const legal: DistanceRecipe[] = [];
    const pick = (from: number, chosen: DistanceRecipe[]) => {
      if (chosen.length === size) {
        const united = merge(chosen);
        if (united) legal.push(united);
        return;
      }
      for (let i = from; i < routes.length; i++) pick(i + 1, [...chosen, routes[i]]);
    };
    pick(0, []);
    if (legal.length) return legal.sort((x, y) => demandCost(x) - demandCost(y) || compare(stableKey(x), stableKey(y)))[0];
  }
  return null;
}

function projection(base: ProofSnapshot, point: string, plane: string, triple: Triple): DistanceRecipe | null {
  const plan = new ProjectionRecipe(base),
    m = plan.metric,
    [a, b, c] = triple,
    ab = metricLine(a, b);
  // All six edges belong to the admitted metric closure before any projection is promised.
  if (
    ![
      [a, b],
      [c, a],
      [c, b],
      [point, a],
      [point, b],
      [point, c],
    ].every(([x, y]) => m.ensureLength(x, y))
  )
    return null;
  const e = plan.measuredFoot(c, ab, true),
    f = plan.measuredFoot(point, ab, true);
  if (!e || !f) return null;
  let k = c;
  const generic = e !== f;
  if (generic) {
    if (!plan.nonzero(e, f)) return null; // Equal coordinates do not identify unrelated definitions.
    k = m.addAux({ kind: 'translation', origin: f, from: e, to: c }, 'K');
    if (!m.construct(k)) return null;
    const ef = metricLine(e, f),
      fk = metricLine(f, k),
      ce = metricLine(c, e),
      ck = metricLine(c, k);
    m.add({ kind: 'metric.division-pair', first: ef[0], second: ef[1], a: ab[0], b: ab[1] }, [
      ...[e, f].map((id) => (ab.includes(id) ? on(id, ab) : m.division(id)!)),
      lengthDemand(...ab),
    ]);
    const translation: ClaimDemand = { kind: 'equal-directed-segments', first: [f, k], second: [e, c] };
    const complementary: ClaimDemand = { kind: 'equal-directed-segments', first: [c, k], second: [e, f] };
    m.add({ kind: 'metric.equal-segment', first: ce, second: fk }, [translation, lengthDemand(...ce)]);
    m.add({ kind: 'metric.equal-segment', first: ef, second: ck }, [complementary, lengthDemand(...ef)]);
    m.add({ kind: 'parallel.perpendicular-transfer', first: ce, second: fk, normal: ab }, [translation, orthogonalDemand(ce, ab)]);
    const section = m.carrier([point, f, k]);
    if (!plan.twoDirections(ab, metricLine(point, f), fk, section, f) || !plan.lineIn(metricLine(point, k), section)) return null;
    m.add({ kind: 'perpendicular.plane-direction', normal: ab, line: metricLine(point, k), plane: section }, [
      normal(ab, section),
      contained(metricLine(point, k), section),
    ]);
    if (!plan.parallelCarrier(ef, ab)) return null;
    m.add({ kind: 'parallel.perpendicular-transfer', first: ab, second: ef, normal: metricLine(point, k) }, [
      { kind: 'parallel-directions', first: ef, second: ab },
      orthogonalDemand(ab, metricLine(point, k)),
    ]);
    m.add({ kind: 'parallel.perpendicular-transfer', first: ef, second: ck, normal: metricLine(point, k) }, [
      complementary,
      orthogonalDemand(ef, metricLine(point, k)),
    ]);
    m.add({ kind: 'metric.pythagoras-leg', at: k, a: c, b: point }, [
      orthogonalDemand([k, point], [k, c]),
      lengthDemand(point, c),
      lengthDemand(k, c),
    ]);
  }
  const edge = metricLine(f, k),
    section = m.carrier([point, f, k]);
  const h = plan.measuredFoot(point, edge, true);
  if (!h || !plan.nonzero(point, h)) return null;
  if (!generic && !plan.twoDirections(ab, metricLine(point, f), edge, section, f)) return null;
  if (!plan.lineIn(ab, plane) || !plan.lineIn(edge, plane) || !plan.lineIn(edge, section) || !plan.lineIn(metricLine(point, h), section))
    return null;
  m.add({ kind: 'perpendicular.planes', first: plane, second: section, line: ab }, [contained(ab, plane), normal(ab, section)]);
  plan.onLine(h, edge);
  plan.onLine(h, metricLine(point, h));
  m.add({ kind: 'perpendicular.plane-section', first: section, second: plane, edge, line: metricLine(point, h), at: h }, [
    { kind: 'planes-perpendicular', first: plane, second: section },
    contained(edge, section),
    contained(edge, plane),
    contained(metricLine(point, h), section),
    orthogonalDemand([point, h], edge),
    on(h, edge),
    on(h, metricLine(point, h)),
    member(h, section),
  ]);
  return plan.read(point, h, plane) ? plan.finish(generic ? 'point-plane.generic-projection' : 'point-plane.perpendicular-section') : null;
}

function boxVolume(base: ProofSnapshot, point: string, plane: string): DistanceRecipe | null {
  const f = base.figure;
  if (f?.kind !== 'box') return null;
  const triangle = requirePlaneTriple(base, plane),
    tetra = [point, ...triangle] as const;
  const bits = [
    [0, 0, 0],
    [1, 0, 0],
    [1, 1, 0],
    [0, 1, 0],
    [0, 0, 1],
    [1, 0, 1],
    [1, 1, 1],
    [0, 1, 1],
  ];
  const ids = [...f.bottom, ...f.top],
    indices = tetra.map((id) => ids.indexOf(id));
  if (
    new Set(tetra).size !== 4 ||
    indices.some((i) => i < 0) ||
    indices.some((i, at) => indices.slice(at + 1).some((j) => bits[i].filter((value, k) => value !== bits[j][k]).length !== 2))
  )
    return null;
  const plan = new ProjectionRecipe(base),
    m = plan.metric;
  const edges: LineRef[] = [
    [f.bottom[0], f.bottom[1]],
    [f.bottom[0], f.bottom[3]],
    [f.bottom[0], f.top[0]],
  ];
  const sides: LineRef[] = [
    [triangle[0], triangle[1]],
    [triangle[0], triangle[2]],
    [triangle[1], triangle[2]],
  ];
  if (![...edges, ...sides].every(([a, b]) => m.ensureLength(a, b))) return null;
  const nativeTetra = ([f.bottom[0], f.bottom[2], f.top[1], f.top[3]].includes(point)
    ? [f.bottom[0], f.bottom[2], f.top[1], f.top[3]]
    : [f.bottom[1], f.bottom[3], f.top[0], f.top[2]]) as unknown as typeof tetra;
  m.add({ kind: 'volume.box-corners', tetra: nativeTetra }, [
    orthogonalDemand(edges[0], edges[1]),
    orthogonalDemand(edges[0], edges[2]),
    orthogonalDemand(edges[1], edges[2]),
    ...edges.map((edge) => lengthDemand(...edge)),
  ]);
  m.add(
    { kind: 'area.heron', triangle },
    sides.map((edge) => lengthDemand(...edge)),
  );
  m.add(
    { kind: 'area.equilateral', triangle },
    sides.map((edge) => lengthDemand(...edge)),
  );
  triangle.forEach((id) => m.membership(id, { kind: 'plane', plane }));
  m.add({ kind: 'distance.from-volume', point, plane, base: nativeTetra.filter((id) => id !== point) as unknown as Triple }, [
    { kind: 'tetra-volume-sq', tetra },
    { kind: 'triangle-area-sq', triangle },
    ...triangle.map((id) => member(id, plane)),
  ]);
  return plan.finish('point-plane.box-corners', 'volume');
}

/** One finite geometry witness and one independently justified volume argument, never a search retry. */
export const remainingPointPlaneStrategies: DistancePlanner = ({ question, base, context, route }) => {
  if (
    question.kind !== 'distance-point-plane' ||
    context.method === 'traces' ||
    route ||
    !base.figure ||
    !planeTriple(base, question.plane)
  )
    return [];
  const figure = base.figure;
  if (figure.kind === 'general-prism' || figure.kind === 'general-pyramid') return [];
  const native = new Set(
    figure.kind === 'box' || figure.kind === 'regular-prism'
      ? [...figure.bottom, ...figure.top]
      : figure.kind === 'regular-pyramid'
        ? [...figure.base, figure.apex]
        : figure.kind === 'regular-octahedron'
          ? [...figure.equator, ...figure.poles]
          : figure.vertices,
  );
  if (
    Object.entries(base.points).some(
      ([id, record]) => !native.has(id) && record.definition.kind !== 'midpoint' && record.definition.kind !== 'division',
    )
  )
    return [];
  const { point, plane } = question,
    triangle = [...requirePlaneTriple(base, plane)].sort(compare) as unknown as Triple;
  const volume =
    boxVolume(base, point, plane) ??
    (base.figure.kind === 'regular-pyramid' && point === base.figure.apex ? pyramidBaseVolumeRecipe(base, plane) : null);
  if (context.method === 'volume') return volume ? [volume] : [];
  let geometry = affineReuse(base, point, plane);
  // General authored-plane closure remains outside this finite activation partition.
  // The native box projection has an independently certified volume competitor.
  if (!geometry && volume?.id === 'point-plane.box-corners' && [point, ...triangle].every((id) => native.has(id))) {
    const candidates = triangle
      .map((c) => {
        const [a, b] = triangle.filter((id) => id !== c);
        return projection(base, point, plane, [a, b, c]);
      })
      .filter((value): value is DistanceRecipe => !!value);
    geometry =
      candidates.sort(
        (a, b) =>
          Number(a.id === 'point-plane.generic-projection') - Number(b.id === 'point-plane.generic-projection') ||
          Object.keys(a.auxiliaries).length - Object.keys(b.auxiliaries).length ||
          compare(stableKey(a), stableKey(b)),
      )[0] ?? null;
  }
  return [...(geometry ? [geometry] : []), ...(volume ? [volume] : [])];
};
