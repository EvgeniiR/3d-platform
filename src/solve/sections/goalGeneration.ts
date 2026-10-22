import { observePhase } from '../observation';
/** Goal-directed school area proposals; construction snapshots stay independent between alternatives. */
import { radEq, radIsZero } from '../../math/rad';
import { vCross, vDot, vIsZero, vLenSq, vSub } from '../../math/vec3';
import { immutable, isImmutableData, stableKey } from '../claim/identity';
import { polygonFans } from '../claim/polygonFans';
import { polygonChordPartitions } from '../claim/polygonPartitions';
import { resolvePoint } from '../claim/truth';
import type { Cycle, LineRef, ProofSnapshot, Square, Triple } from '../claim/types';
import type { ClaimDemand } from '../planning/demandTypes';
import { MetricSpine, lengthDemand as length, metricLine as line, orthogonalDemand as right } from '../planning/metricDemands';
import {
  appendNativeProjection,
  appendPerpendicularFromNativeProjection,
  appendParallelDirections,
  appendPrismDivisionTransfers,
  parallelDemand,
} from '../planning/schoolConstructions';
import { trapezoidStripLayouts } from '../rules/trapezoidStrip';
import { appendPolygonShapeDemands } from '../planning/polygonShapeDemands';
import { readsByTangent } from '../rules/angleMetric';
import { TriangleCandidateGeometryMemo } from './triangleCandidateGeometry';
import { DEFAULT_SECTION_AUXILIARIES, type SectionPlanRecipe } from './types';

const convex = (cycle: Cycle): ClaimDemand => ({ kind: 'convex-polygon', cycle });
const member = (point: string, plane: string): ClaimDemand => ({ kind: 'in-plane', point, plane });
const on = (point: string, carrier: LineRef): ClaimDemand => ({ kind: 'on-line', point, line: carrier });
const planeFoot = (point: string, plane: string, foot: string): ClaimDemand => ({ kind: 'foot-plane', point, plane, foot });
const metricRequest = (kind: string) =>
  /^(metric\.|length\.|area\.|angle\.|section\.(area-|scale-length))/.test(kind) ||
  ['regular.radius', 'regular.chord', 'regular.central-angle', 'regular.side-altitude', 'construction.foot-line'].includes(kind);

interface ConstructionSeed {
  readonly spine: MetricSpine;
  readonly signature: string;
}
const constructionSeeds = new WeakMap<ProofSnapshot, WeakMap<SectionPlanRecipe, ConstructionSeed>>();

/** Retain construction ancestry; a handwritten metric or area tail is never a prerequisite. */
function constructionSeed(base: ProofSnapshot, recipe: SectionPlanRecipe): ConstructionSeed {
  const reusable = isImmutableData(base) && isImmutableData(recipe);
  let entries = reusable ? constructionSeeds.get(base) : undefined;
  const known = entries?.get(recipe);
  if (known) return known;
  const s = new MetricSpine(base);
  Object.assign(s.planes, recipe.planes);
  const retained = recipe.demands.filter((demand) => !metricRequest(demand.binding.kind));
  const referenced = new Set<string>();
  const collect = (value: unknown): void => {
    if (typeof value === 'string') referenced.add(value);
    else if (Array.isArray(value)) value.forEach(collect);
    else if (value && typeof value === 'object') Object.values(value).forEach(collect);
  };
  collect([retained, recipe.cycle, recipe.goalCorners]);
  for (let previous = -1; previous !== referenced.size;) {
    previous = referenced.size;
    for (const [point, record] of Object.entries(recipe.auxiliaries)) if (referenced.has(point)) collect(record.definition);
  }
  for (const [point, record] of Object.entries(recipe.auxiliaries)) if (referenced.has(point)) s.auxiliaries[point] = record;
  for (const demand of retained) {
    s.add(
      demand.binding,
      demand.binding.kind === 'section.boundary'
        ? [...demand.facts, ...recipe.goalCorners.map((corner) => on(corner.point, corner.edge))]
        : demand.facts,
    );
    for (const fact of demand.facts) if (fact.kind === 'division') s.registerDivision(fact.point, fact.a, fact.b, fact.t);
  }
  appendPrismDivisionTransfers(s, recipe.cycle);
  const signature = stableKey(
    immutable({
      question: recipe.question,
      cycle: recipe.cycle,
      route: recipe.route,
      goalCorners: recipe.goalCorners,
      auxiliaries: s.auxiliaries,
      planes: s.planes,
      demands: s.demands,
    }),
  );
  const result = { spine: s, signature };
  if (reusable) {
    if (!entries) {
      entries = new WeakMap();
      constructionSeeds.set(base, entries);
    }
    entries.set(recipe, result);
  }
  return result;
}

/** A semantic construction core ignores handwritten measurement tails and planner identities. */
export function sectionConstructionKey(base: ProofSnapshot, recipe: SectionPlanRecipe): string {
  return constructionSeed(base, recipe).signature;
}

/** Cached seeds are never exposed: every caller receives independent mutable planning state. */
export function sectionConstructionSpine(base: ProofSnapshot, recipe: SectionPlanRecipe): MetricSpine {
  return constructionSeed(base, recipe).spine.fork();
}

type GenerationAllowance = (() => boolean) & { readonly auxiliaryOmitted?: () => void };

function finish(s: MetricSpine, recipe: SectionPlanRecipe, suffix: string, allowance?: GenerationAllowance): SectionPlanRecipe | null {
  const corners = new Set(recipe.goalCorners.map((c) => c.point));
  if (Object.keys(s.auxiliaries).filter((p) => !corners.has(p)).length > DEFAULT_SECTION_AUXILIARIES) {
    allowance?.auxiliaryOmitted?.();
    return null;
  }
  s.add({ kind: 'section.area-goal', plane: recipe.question.plane, cycle: recipe.cycle }, [
    { kind: 'section-boundary', plane: recipe.question.plane, cycle: recipe.cycle },
    { kind: 'polygon-area-sq', cycle: recipe.cycle },
  ]);
  return immutable({
    ...recipe,
    id: `${recipe.id}.generated.${suffix}`,
    auxiliaries: s.auxiliaries,
    planes: s.planes,
    demands: s.demands,
    ruleIds: [...new Set(s.demands.map((d) => d.binding.kind))],
  });
}

/** Every method owns its length attempts and auxiliary points, including unsuccessful attempts. */
function* triangleMethods(
  seed: MetricSpine,
  t: Triple,
  spend: GenerationAllowance,
  geometry: TriangleCandidateGeometryMemo,
): Iterable<MetricSpine> {
  const candidates = geometry.triangle(() => seed.snapshot, t);
  for (const vertex of t) {
    const [a, b] = t.filter((p) => p !== vertex);
    if (!candidates.right(vertex)) continue;
    if (!spend()) return;
    const s = seed.fork();
    if (!s.orthogonal([vertex, a], [vertex, b]) || !s.ensureLength(vertex, a) || !s.ensureLength(vertex, b)) continue;
    s.add({ kind: 'area.right-triangle', triangle: t, rightVertex: vertex }, [
      right([vertex, a], [vertex, b]),
      length(vertex, a),
      length(vertex, b),
    ]);
    yield s;
  }
  for (const vertex of t) {
    const [a, b] = t.filter((p) => p !== vertex);
    for (const foot of candidates.pointIds()) {
      if (foot === vertex) continue;
      if (!candidates.altitude(vertex, foot)) continue;
      if (!spend()) return;
      const s = seed.fork();
      if (
        !s.membership(foot, { kind: 'line', line: [a, b] }) ||
        !s.orthogonal([vertex, foot], [a, b]) ||
        !s.ensureLength(a, b) ||
        !s.ensureLength(vertex, foot)
      )
        continue;
      s.add({ kind: 'area.base-altitude', triangle: t, vertex, foot }, [
        on(foot, [a, b]),
        right([vertex, foot], [a, b]),
        length(a, b),
        length(vertex, foot),
      ]);
      yield s;
    }
  }
  const equilateral = candidates.equilateral();
  for (const kind of ['area.equilateral', 'area.heron'] as const) {
    if (kind === 'area.equilateral' && !equilateral) continue;
    if (!spend()) return;
    const s = seed.fork();
    if (!t.every((point, i) => s.ensureLength(point, t[(i + 1) % 3]))) continue;
    s.add(
      { kind, triangle: t },
      t.map((point, i) => length(point, t[(i + 1) % 3])),
    );
    yield s;
  }
}

/** Admit continuations lazily and give each live alternative one turn per round. */
function* interleave<T>(branches: Iterable<Iterable<T>>): Iterable<T> {
  const source = branches[Symbol.iterator](),
    active: Iterator<T>[] = [];
  let sourceDone = false;
  while (!sourceDone || active.length) {
    if (!sourceDone) {
      const next = source.next();
      if (next.done) sourceDone = true;
      else active.push(next.value[Symbol.iterator]());
    }
    for (let at = 0; at < active.length;) {
      const next = active[at].next();
      if (next.done) active.splice(at, 1);
      else {
        at++;
        yield next.value;
      }
    }
  }
}

function* triangleCombinations(
  seed: MetricSpine,
  triangles: readonly Triple[],
  spend: GenerationAllowance,
  geometry: TriangleCandidateGeometryMemo,
): Iterable<MetricSpine> {
  function* visit(at: number, s: MetricSpine): Iterable<MetricSpine> {
    if (at === triangles.length) {
      yield s;
      return;
    }
    function* branches(): Iterable<Iterable<MetricSpine>> {
      for (const next of triangleMethods(s, triangles[at], spend, geometry)) yield visit(at + 1, next);
    }
    yield* interleave(branches());
  }
  yield* visit(0, seed);
}

function* measuredFans(
  seed: MetricSpine,
  cycle: Cycle,
  spend: GenerationAllowance,
  geometry: TriangleCandidateGeometryMemo,
): Iterable<MetricSpine> {
  function* branches(): Iterable<Iterable<MetricSpine>> {
    for (const triangles of polygonFans(cycle, spend)) {
      function* measured(): Iterable<MetricSpine> {
        for (const s of triangleCombinations(seed, triangles, spend, geometry)) {
          s.add({ kind: 'section.area-fan', cycle, triangles }, [
            convex(cycle),
            ...triangles.map((t): ClaimDemand => ({ kind: 'triangle-area-sq', triangle: t })),
          ]);
          yield s;
        }
      }
      yield measured();
    }
  }
  yield* interleave(branches());
}

/** Right-angle recognition only selects a candidate; its rectangle property is proved from school requests. */
function* rectangles(seed: MetricSpine, cycle: Square, spend: GenerationAllowance): Iterable<MetricSpine> {
  const points = cycle.map((point) => resolvePoint(seed.snapshot, point));
  if (
    points.some((point) => !point) ||
    points.some((point, i) => !radIsZero(vDot(vSub(points[(i + 3) % 4]!, point!), vSub(points[(i + 1) % 4]!, point!))))
  )
    return;
  if (!spend()) return;
  const s = seed.fork(),
    evidence = appendPolygonShapeDemands(s, cycle);
  for (const order of [cycle, [...cycle].reverse()])
    for (let start = 0; start < 4; start++) {
      const r = [...order.slice(start), ...order.slice(0, start)] as unknown as Square;
      s.add({ kind: 'section.area-rectangle', cycle: r }, [
        { kind: 'square', cycle: r },
        { kind: 'shape', cycle: r, property: 'rectangle' },
        length(r[0], r[1]),
        length(r[1], r[2]),
        ...evidence,
      ]);
    }
  yield s;
}

function* parallelograms(seed: MetricSpine, cycle: Square, spend: GenerationAllowance): Iterable<MetricSpine> {
  const p = cycle.map((point) => resolvePoint(seed.snapshot, point));
  if (p.some((point) => !point) || ![0, 1].every((i) => vIsZero(vCross(vSub(p[i]!, p[i + 1]!), vSub(p[(i + 2) % 4]!, p[(i + 3) % 4]!)))))
    return;
  if (!spend()) return;
  const s = seed.fork(),
    evidence = appendPolygonShapeDemands(s, cycle);
  s.add({ kind: 'section.area-parallelogram', cycle }, [
    convex(cycle),
    { kind: 'shape', cycle, property: 'parallelogram' },
    length(cycle[0], cycle[1]),
    length(cycle[1], cycle[2]),
    length(cycle[0], cycle[2]),
    ...evidence,
  ]);
  yield s;
}

function* perpendicularDiagonals(seed: MetricSpine, cycle: Square, spend: GenerationAllowance): Iterable<MetricSpine> {
  const [a, b, c, d] = cycle,
    p = cycle.map((point) => resolvePoint(seed.snapshot, point));
  if (p.some((point) => !point) || !radIsZero(vDot(vSub(p[2]!, p[0]!), vSub(p[3]!, p[1]!)))) return;
  if (!spend()) return;
  const s = seed.fork(),
    evidence = appendPolygonShapeDemands(s, cycle);
  s.add({ kind: 'section.rhombus-diagonals', cycle }, [convex(cycle), { kind: 'shape', cycle, property: 'rhombus' }, ...evidence]);
  s.orthogonal([a, c], [b, d]);
  s.add({ kind: 'section.area-perpendicular-diagonals', cycle }, [convex(cycle), right([a, c], [b, d]), length(a, c), length(b, d)]);
  yield s;
}

function* shapePlans(base: ProofSnapshot, recipe: SectionPlanRecipe, spend: GenerationAllowance): Iterable<SectionPlanRecipe> {
  if (recipe.cycle.length !== 4) return;
  const seed = sectionConstructionSpine(base, recipe);
  for (const [technique, candidates] of [
    ['rectangle', rectangles(seed, recipe.cycle as Square, spend)],
    ['parallelogram', parallelograms(seed, recipe.cycle as Square, spend)],
    ['perpendicular-diagonals', perpendicularDiagonals(seed, recipe.cycle as Square, spend)],
    ['parallel-bases', quadrilaterals(seed, recipe.cycle as Square, spend)],
  ] as const) {
    let variant = 0;
    for (const s of candidates) {
      const complete = finish(s, recipe, `${technique}.${variant++}`, spend);
      if (complete) yield complete;
    }
  }
}

/** Every vertex-rooted fan is available to a child polygon, without a size-specific formula gate. */
function* polygonMetrics(
  seed: MetricSpine,
  cycle: Cycle,
  spend: GenerationAllowance,
  geometry: TriangleCandidateGeometryMemo,
): Iterable<MetricSpine> {
  if (!spend()) return;
  if (cycle.length === 3) {
    yield* triangleMethods(seed, cycle as Triple, spend, geometry);
    return;
  }
  if (cycle.length === 4) {
    yield* rectangles(seed, cycle as Square, spend);
    yield* parallelograms(seed, cycle as Square, spend);
    yield* perpendicularDiagonals(seed, cycle as Square, spend);
    yield* quadrilaterals(seed, cycle as Square, spend);
  }
  yield* measuredFans(seed, cycle, spend, geometry);
}

/** A complete quadrilateral has two possible base pairs and four possible altitude vertices. */
function* quadrilaterals(seed: MetricSpine, cycle: Square, spend: GenerationAllowance): Iterable<MetricSpine> {
  for (let at = 0; at < 4; at++) {
    const bases: readonly [LineRef, LineRef] = [
      [cycle[at], cycle[(at + 1) % 4]],
      [cycle[(at + 2) % 4], cycle[(at + 3) % 4]],
    ];
    const p = bases.flat().map((id) => resolvePoint(seed.snapshot, id));
    if (p.some((v) => !v) || !vIsZero(vCross(vSub(p[1]!, p[0]!), vSub(p[3]!, p[2]!)))) continue;
    const carrier = line(...bases[0]);
    const baseSupport = (s: MetricSpine) => appendParallelDirections(s, ...bases) && bases.every((b) => s.ensureLength(...b));
    const area = (s: MetricSpine, vertex: string, foot: string) =>
      s.add({ kind: 'section.area-parallel-bases', cycle, bases, vertex, foot }, [
        convex(cycle),
        parallelDemand(...bases),
        on(foot, carrier),
        right([vertex, foot], carrier),
        length(...bases[0]),
        length(...bases[1]),
        length(vertex, foot),
      ]);
    for (const vertex of bases[1]) {
      const feet = Object.keys(seed.snapshot.points).filter((foot) => {
        const [a, b, v, h] = [...carrier, vertex, foot].map((id) => resolvePoint(seed.snapshot, id));
        return a && b && v && h && foot !== vertex && vIsZero(vCross(vSub(h, a), vSub(b, a))) && radIsZero(vDot(vSub(a, b), vSub(v, h)));
      });
      // A directly measurable existing altitude never asks for either sloping side.
      for (const foot of feet) {
        if (!spend()) return;
        const s = seed.fork();
        if (
          !baseSupport(s) ||
          !s.membership(foot, { kind: 'line', line: carrier }) ||
          !s.orthogonal([vertex, foot], carrier) ||
          !s.ensureLength(vertex, foot)
        )
          continue;
        area(s, vertex, foot);
        yield s;
      }
      // The three-side identity is a separate construction alternative for every foot.
      for (const existing of feet.length ? feet : [null]) {
        if (!spend()) return;
        const s = seed.fork();
        if (!baseSupport(s) || !s.ensureLength(vertex, carrier[0]) || !s.ensureLength(vertex, carrier[1])) continue;
        let foot = existing;
        if (foot) {
          if (!s.membership(foot, { kind: 'line', line: carrier }) || !s.orthogonal([vertex, foot], carrier)) continue;
          s.add({ kind: 'projection.foot-line', point: vertex, line: carrier, foot }, [on(foot, carrier), right([vertex, foot], carrier)]);
        } else {
          foot = s.addAux({ kind: 'foot-line', point: vertex, line: carrier }, 'H');
          if (!s.construct(foot)) continue;
        }
        s.add({ kind: 'metric.foot-line-lengths', point: vertex, a: carrier[0], b: carrier[1], foot }, [
          { kind: 'foot-line', point: vertex, line: carrier, foot },
          length(...carrier),
          length(vertex, carrier[0]),
          length(vertex, carrier[1]),
        ]);
        area(s, vertex, foot);
        yield s;
      }
    }
  }
}

function* fanPlans(
  base: ProofSnapshot,
  recipe: SectionPlanRecipe,
  spend: GenerationAllowance,
  geometry: TriangleCandidateGeometryMemo,
): Iterable<SectionPlanRecipe> {
  const seed = sectionConstructionSpine(base, recipe);
  const alternatives = [
    measuredFans(seed, recipe.cycle, spend, geometry),
    measuredFans(seed.fork(true), recipe.cycle, spend, geometry),
  ].map((branch) => branch[Symbol.iterator]());
  const done = [false, false],
    variants = [0, 0];
  while (done.some((value) => !value))
    for (let at = 0; at < alternatives.length; at++) {
      if (done[at]) continue;
      const next = alternatives[at].next();
      if (next.done) {
        done[at] = true;
        continue;
      }
      const complete = finish(next.value, recipe, `${at ? 'fan-congruent' : 'fan'}.${variants[at]++}`, spend);
      if (complete) yield complete;
    }
}

function* partitionPlans(
  base: ProofSnapshot,
  recipe: SectionPlanRecipe,
  spend: GenerationAllowance,
  geometry: TriangleCandidateGeometryMemo,
): Iterable<SectionPlanRecipe> {
  function* chord(
    partition: { readonly cycle: Cycle; readonly parts: readonly [Cycle, Cycle] },
    current: number,
  ): Iterable<SectionPlanRecipe> {
    if (!spend()) return;
    const seed = sectionConstructionSpine(base, recipe);
    seed.add({ kind: 'section.polygon-partition', ...partition }, [convex(recipe.cycle)]);
    function* visit(at: number, s: MetricSpine): Iterable<MetricSpine> {
      if (!spend()) return;
      if (at === partition.parts.length) {
        yield s;
        return;
      }
      function* branches(): Iterable<Iterable<MetricSpine>> {
        for (const next of polygonMetrics(s, partition.parts[at], spend, geometry)) yield visit(at + 1, next);
      }
      yield* interleave(branches());
    }
    let variant = 0;
    for (const s of visit(0, seed)) {
      s.add({ kind: 'section.area-partition', ...partition }, [
        { kind: 'polygon-partition', ...partition },
        ...partition.parts.map((part): ClaimDemand =>
          part.length === 3 ? { kind: 'triangle-area-sq', triangle: part as Triple } : { kind: 'polygon-area-sq', cycle: part },
        ),
      ]);
      const complete = finish(s, recipe, `partition.${current}.${variant++}`, spend);
      if (complete) yield complete;
    }
  }
  // Combinatorial chord descriptions allocate no geometry. Their lazy metric
  // continuations take turns, so one chord cannot fill the candidate allowance.
  const choices = [...polygonChordPartitions(recipe.cycle)].map((partition, index) => chord(partition, index)[Symbol.iterator]());
  const done = choices.map(() => false);
  while (done.some((finished) => !finished)) {
    for (let at = 0; at < choices.length; at++) {
      if (done[at]) continue;
      const next = choices[at].next();
      if (next.done) done[at] = true;
      else yield next.value;
    }
  }
}

/** Parallel-strip factoring uses one full height, independently of the two local altitudes. */
function* stripPlans(base: ProofSnapshot, recipe: SectionPlanRecipe, spend: GenerationAllowance): Iterable<SectionPlanRecipe> {
  let index = 0;
  for (const partition of polygonChordPartitions(recipe.cycle))
    for (const layout of trapezoidStripLayouts(partition.cycle, partition.parts)) {
      for (const first of layout.bases[0])
        for (const second of layout.bases[2]) {
          if (!spend()) return;
          const variant = index++,
            s = sectionConstructionSpine(base, recipe),
            transversal: LineRef = [first, second];
          const [a, b, u, v] = [...layout.bases[0], ...transversal].map((point) => resolvePoint(s.snapshot, point));
          if (!a || !b || !u || !v || !radIsZero(vDot(vSub(a, b), vSub(u, v)))) continue;
          const [outer, , opposite] = layout.bases.map((segment) => segment.map((point) => resolvePoint(s.snapshot, point)));
          if (
            outer.some((point) => !point) ||
            opposite.some((point) => !point) ||
            !radEq(vLenSq(vSub(outer[1]!, outer[0]!)), vLenSq(vSub(opposite[1]!, opposite[0]!)))
          )
            continue;
          if (
            !appendParallelDirections(s, layout.bases[0], layout.bases[1]) ||
            !appendParallelDirections(s, layout.bases[1], layout.bases[2]) ||
            !appendPerpendicularFromNativeProjection(s, transversal, layout.bases[0]) ||
            !s.membership(first, { kind: 'line', line: layout.bases[0] }) ||
            !s.membership(second, { kind: 'line', line: layout.bases[2] }) ||
            ![...layout.bases, transversal].every((segment) => s.ensureLength(...segment))
          )
            continue;
          s.add({ kind: 'section.polygon-partition', ...partition }, [convex(recipe.cycle)]);
          s.add({ kind: 'section.area-trapezoid-strip', ...layout, transversal }, [
            convex(recipe.cycle),
            { kind: 'polygon-partition', ...partition },
            parallelDemand(layout.bases[0], layout.bases[1]),
            parallelDemand(layout.bases[1], layout.bases[2]),
            on(first, layout.bases[0]),
            on(second, layout.bases[2]),
            right(transversal, layout.bases[0]),
            ...[...layout.bases, transversal].map((segment) => length(...segment)),
          ]);
          const complete = finish(s, recipe, `strip.${variant}`, spend);
          if (complete) yield complete;
        }
    }
}

/** Derive a linear dihedral from a projected right triangle at an existing common edge. */
function* inclinationMethods(
  seed: MetricSpine,
  recipe: SectionPlanRecipe,
  plane: string,
  projected: Cycle,
  spend: GenerationAllowance,
): Iterable<MetricSpine> {
  const common = recipe.cycle.filter((p, i) => p === projected[i]);
  for (let i = 0; i < common.length; i++)
    for (let j = i + 1; j < common.length; j++) {
      const edge: LineRef = [common[i], common[j]];
      for (let k = 0; k < recipe.cycle.length; k++) {
        const far = recipe.cycle[k],
          foot = projected[k];
        if (far === foot) continue;
        for (const at of edge) {
          const [a, b, c, d] = [edge[0], edge[1], at, foot].map((id) => resolvePoint(seed.snapshot, id));
          if (!a || !b || !c || !d || at === foot || !radIsZero(vDot(vSub(a, b), vSub(c, d)))) continue;
          if (!spend()) return;
          const s = seed.fork();
          if (!s.orthogonal(edge, [at, foot]) || !s.membership(at, { kind: 'line', line: edge })) continue;
          s.add({ kind: 'projection.foot-line', point: foot, line: edge, foot: at }, [on(at, edge), right([foot, at], edge)]);
          s.contained(edge, plane);
          s.add({ kind: 'perpendicular.three', point: far, projection: foot, foot: at, plane, line: edge }, [
            planeFoot(far, plane, foot),
            member(foot, plane),
            { kind: 'line-in-plane', line: edge, plane },
            { kind: 'foot-line', point: foot, line: edge, foot: at },
          ]);
          if (!s.ensureLength(at, foot) || !s.ensureLength(foot, far)) continue;
          if (!s.orthogonal([at, foot], [foot, far])) continue;
          const kind = readsByTangent(s.snapshot, at, far, foot, foot) ? 'angle.right-tangent' : 'angle.right-ratio';
          s.add({ kind, at, a: far, b: foot, right: foot }, [right([foot, at], [foot, far]), length(at, foot), length(foot, far)]);
          const ray: ClaimDemand = { kind: 'angle', target: { kind: 'rays', at, first: far, second: foot } };
          s.add({ kind: 'angle.linear-dihedral', edge, first: far, second: foot, firstFoot: at, secondFoot: at, translated: foot }, [
            on(at, edge),
            right([at, far], edge),
            right([at, foot], edge),
            ray,
          ]);
          const alpha = recipe.question.plane;
          s.add({ kind: 'angle.planes', first: alpha, second: plane, edge, firstSide: far, secondSide: foot }, [
            ...edge.flatMap((p) => [member(p, alpha), member(p, plane)]),
            member(far, alpha),
            member(foot, plane),
            { kind: 'angle', target: { kind: 'dihedral', edge, first: far, second: foot } },
          ]);
          yield s;
        }
      }
    }
}

function* projectionPlans(
  base: ProofSnapshot,
  recipe: SectionPlanRecipe,
  spend: GenerationAllowance,
  geometry: TriangleCandidateGeometryMemo,
): Iterable<SectionPlanRecipe> {
  const f = base.figure;
  if (f?.kind !== 'regular-prism' && f?.kind !== 'box') return;
  for (const [index, target] of [f.bottom, f.top].entries()) {
    if (!spend()) return;
    const seed = sectionConstructionSpine(base, recipe),
      plane = seed.carrier([target[0], target[1], target[2]]);
    seed.add({ kind: 'section.native-face', cycle: target, plane });
    const projected = recipe.cycle.map((p) => appendNativeProjection(seed, p, plane, target));
    if (projected.some((p) => !p) || new Set(projected).size !== projected.length || projected.length < 3) continue;
    const cycle = projected as string[],
      wholeFace = cycle.length === target.length && target.every((p) => cycle.includes(p));
    let inclinationIndex = 0;
    for (const s of inclinationMethods(seed, recipe, plane, cycle, spend)) {
      const inclinationId = inclinationIndex++;
      const alpha = recipe.question.plane;
      const correspondences: ClaimDemand[] = [
        convex(recipe.cycle),
        ...recipe.cycle.flatMap((p, i) => [member(p, alpha), member(cycle[i], plane)]),
        ...recipe.cycle.flatMap((p, i) => (p === cycle[i] ? [] : [planeFoot(p, plane, cycle[i])])),
        { kind: 'angle', target: { kind: 'planes', first: alpha, second: plane } },
      ];
      if (!wholeFace) {
        s.add({ kind: 'polygon.projection-convex', cycle: recipe.cycle, projected: cycle, first: alpha, second: plane }, correspondences);
        let variant = 0;
        for (const measured of polygonMetrics(s, cycle, spend, geometry)) {
          measured.add({ kind: 'section.area-projection', cycle: recipe.cycle, projected: cycle, first: alpha, second: plane }, [
            ...correspondences,
            convex(cycle),
            { kind: 'polygon-area-sq', cycle },
          ]);
          const complete = finish(measured, recipe, `projection.${index}.${inclinationId}.${variant++}`, spend);
          if (complete) yield complete;
        }
        continue;
      }
      const regularTarget = f.kind === 'regular-prism';
      function* targetMetrics(): Iterable<MetricSpine> {
        if (regularTarget) {
          const centre = s.centre(target);
          s.radius(target, target[0]);
          s.radius(target, target[1]);
          const t: Triple = [centre, target[0], target[1]];
          for (const measured of triangleMethods(s, t, spend, geometry)) {
            measured.add({ kind: 'area.regular-fan', cycle: target, centre }, [
              { kind: 'regular-polygon', cycle: target },
              { kind: 'polygon-centre', point: centre, cycle: target },
              { kind: 'triangle-area-sq', triangle: t },
            ]);
            yield measured;
          }
        } else {
          if (!s.ensureLength(target[0], target[1]) || !s.ensureLength(target[1], target[2])) return;
          s.add({ kind: 'section.area-rectangle', cycle: target as Square }, [
            { kind: 'shape', cycle: target, property: 'rectangle' },
            length(target[0], target[1]),
            length(target[1], target[2]),
          ]);
          yield s;
        }
      }
      let variant = 0;
      for (const measured of targetMetrics()) {
        measured.add({ kind: 'section.area-projection', cycle: recipe.cycle, projected: cycle, first: alpha, second: plane }, [
          convex(recipe.cycle),
          convex(target),
          ...recipe.cycle.map((p) => member(p, alpha)),
          ...cycle.map((p) => member(p, plane)),
          ...recipe.cycle.flatMap((p, i) => (p === cycle[i] ? [] : [planeFoot(p, plane, cycle[i])])),
          { kind: 'polygon-area-sq', cycle: target },
          { kind: 'angle', target: { kind: 'planes', first: alpha, second: plane } },
        ]);
        const complete = finish(measured, recipe, `projection.${index}.${inclinationId}.${variant++}`, spend);
        if (complete) yield complete;
      }
    }
  }
}

export interface SectionGeneration {
  readonly plans: readonly SectionPlanRecipe[];
  readonly generation: {
    readonly generated: number;
    readonly examined: number;
    readonly planBudget: number;
    readonly constructionBudgetPerFamily: number;
    readonly capHit: boolean;
    readonly auxiliaryBudget?: number;
    readonly auxiliaryCapHit?: boolean;
  };
}

/** Round-robin lazy construction: one technique cannot spend another technique's allowance. */
export function generateSectionAreaProposals(
  base: ProofSnapshot,
  recipe: SectionPlanRecipe,
  options: { readonly plans?: number; readonly constructionsPerFamily?: number } = {},
): SectionGeneration {
  return observePhase('construction-generation', () => {
    const planBudget = options.plans ?? 96,
      constructionBudgetPerFamily = options.constructionsPerFamily ?? 256;
    if (
      !Number.isInteger(planBudget) ||
      planBudget < 1 ||
      !Number.isInteger(constructionBudgetPerFamily) ||
      constructionBudgetPerFamily < 1
    )
      throw Error('Section generation budgets must be positive integers');
    if (recipe.question.kind !== 'section')
      return { plans: [recipe], generation: { generated: 1, examined: 0, planBudget, constructionBudgetPerFamily, capHit: false } };
    let auxiliaryCapHit = false;
    const work = [0, 0, 0, 0, 0],
      exhausted = [false, false, false, false, false];
    const spend = (family: number): GenerationAllowance =>
      Object.assign(
        () => {
          if (work[family] >= constructionBudgetPerFamily) {
            exhausted[family] = true;
            return false;
          }
          work[family]++;
          return true;
        },
        {
          auxiliaryOmitted: () => {
            auxiliaryCapHit = true;
          },
        },
      );

    const geometry = new TriangleCandidateGeometryMemo(base, constructionBudgetPerFamily);
    const groups = [
      stripPlans(base, recipe, spend(0)),
      shapePlans(base, recipe, spend(1)),
      partitionPlans(base, recipe, spend(2), geometry),
      projectionPlans(base, recipe, spend(3), geometry),
      fanPlans(base, recipe, spend(4), geometry),
    ].map((plans) => plans[Symbol.iterator]());
    const done = [false, false, false, false, false],
      plans: SectionPlanRecipe[] = [],
      signatures = new Set<string>();
    while (plans.length < planBudget && done.some((finished) => !finished)) {
      for (let family = 0; family < groups.length && plans.length < planBudget; family++) {
        if (done[family]) continue;
        const next = groups[family].next();
        if (next.done) {
          done[family] = true;
          continue;
        }
        const signature = stableKey([next.value.auxiliaries, next.value.demands]);
        if (signatures.has(signature)) continue;
        signatures.add(signature);
        plans.push(next.value);
      }
    }
    return immutable({
      plans,
      generation: {
        generated: plans.length,
        examined: work.reduce((a, b) => a + b, 0),
        planBudget,
        constructionBudgetPerFamily,
        capHit: auxiliaryCapHit || exhausted.some(Boolean) || done.some((finished) => !finished),
        auxiliaryBudget: DEFAULT_SECTION_AUXILIARIES,
        auxiliaryCapHit,
      },
    });
  });
}
