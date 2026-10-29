import {
  AREA_CONSTRUCTION,
  AREA_INSPECTION,
  areaState,
  areaPolygonFans,
  areaPolygonChords,
  nextAreaValue,
  type AreaGenerationEffects,
  type AreaIterator,
  type AreaSequence,
} from './areaProposalSteps';
import { observePhase } from '../observation';
/** Goal-directed school area proposals; construction snapshots stay independent between alternatives. */
import { radEq, radIsZero } from '../../math/rad';
import { vCross, vDot, vIsZero, vLenSq, vSub } from '../../math/vec3';
import { factKey, immutable, isImmutableData, stableKey } from '../claim/identity';
import { resolvePoint } from '../claim/truth';
import type { Cycle, LineRef, ProofSnapshot, RuleBinding, Square, Triple } from '../claim/types';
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
import { appendIsoscelesBaseAltitudeArea } from '../planning/isoscelesArea';
import { planarAltitudeRequests, retainedPlanarAltitude } from '../planning/planeProjection';
import {
  appendSlantHeight,
  triangleAreaPlaneAltitude,
  triangleAreaThreePerpendiculars,
} from '../planning/techniques/imperativeTriangleArea';
import { readsByTangent } from '../rules/angleMetric';
import { TriangleCandidateGeometryMemo } from './triangleCandidateGeometry';
import { DEFAULT_SECTION_AUXILIARIES, type SectionPlanRecipe } from './types';
const convex = (cycle: Cycle): Extract<ClaimDemand, { kind: 'convex-polygon' }> => ({ kind: 'convex-polygon', cycle });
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
function constructionSeed(base: ProofSnapshot, recipe: SectionPlanRecipe, cache = true): ConstructionSeed {
  const reusable = cache && isImmutableData(base) && isImmutableData(recipe);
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
/** Final preparation obligations are appended once for every complete proposal, including accelerators. */
export function normalizeSectionBoundaryObligations(recipe: SectionPlanRecipe): SectionPlanRecipe {
  return immutable({
    ...recipe,
    demands: recipe.demands.map((demand) =>
      demand.binding.kind === 'section.boundary'
        ? { ...demand, facts: [...demand.facts, ...recipe.goalCorners.map((corner) => on(corner.point, corner.edge))] }
        : demand,
    ),
  });
}
/** A semantic construction core ignores handwritten measurement tails and planner identities. */
export function sectionConstructionKey(base: ProofSnapshot, recipe: SectionPlanRecipe, cache = true): string {
  return constructionSeed(base, recipe, cache).signature;
}
/** Cached seeds are never exposed: every caller receives independent mutable planning state. */
export function sectionConstructionSpine(base: ProofSnapshot, recipe: SectionPlanRecipe): MetricSpine {
  return constructionSeed(base, recipe).spine.fork();
}
function finish(s: MetricSpine, recipe: SectionPlanRecipe, suffix: string, allowance?: AreaGenerationEffects): SectionPlanRecipe | null {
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
function* triangleMethods(seed: MetricSpine, t: Triple, geometry: TriangleCandidateGeometryMemo): AreaSequence<MetricSpine> {
  yield AREA_INSPECTION;
  const candidates = geometry.triangle(() => seed.snapshot, t);
  for (const vertex of t) {
    yield AREA_INSPECTION;
    const [a, b] = t.filter((p) => p !== vertex);
    if (!candidates.right(vertex)) continue;
    if (!(yield AREA_CONSTRUCTION)) return;
    yield areaState(1);
    const s = seed.fork();
    if (!s.orthogonal([vertex, a], [vertex, b]) || !s.ensureLength(vertex, a) || !s.ensureLength(vertex, b)) continue;
    s.add({ kind: 'area.right-triangle', triangle: t, rightVertex: vertex }, [
      right([vertex, a], [vertex, b]),
      length(vertex, a),
      length(vertex, b),
    ]);
    yield { kind: 'value', value: s };
  }
  for (const vertex of t) {
    yield AREA_INSPECTION;
    const [a, b] = t.filter((p) => p !== vertex);
    if (planarAltitudeRequests(seed, vertex, [a, b]).length) {
      if (!(yield AREA_CONSTRUCTION)) return;
      yield areaState(1);
      const reused = seed.fork(),
        altitude = retainedPlanarAltitude(reused, vertex, [a, b]);
      if (altitude && reused.ensureLength(a, b)) {
        reused.add({ kind: 'area.base-altitude', triangle: t, vertex, foot: altitude.foot }, [length(a, b), ...altitude.premises]);
        yield { kind: 'value', value: reused };
      }
    }
    for (const foot of candidates.pointIds()) {
      yield AREA_INSPECTION;
      if (foot === vertex) continue;
      if (!candidates.altitude(vertex, foot)) continue;
      if (!(yield AREA_CONSTRUCTION)) return;
      yield areaState(1);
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
      yield { kind: 'value', value: s };
    }
  }
  const equilateral = candidates.equilateral();
  // Equal sides: the median to the base is the altitude, so the midpoint of the base is constructed and Heron stays unused.
  let median = false;
  for (const vertex of t) {
    yield AREA_INSPECTION;
    if (equilateral || candidates.right(vertex) || !candidates.isosceles(vertex)) continue;
    if (!(yield AREA_CONSTRUCTION)) return;
    yield areaState(1);
    const s = seed.fork();
    if (!appendIsoscelesBaseAltitudeArea(s, t, vertex)) continue;
    median = true;
    yield { kind: 'value', value: s };
  }
  // The structural index also names virtual feet and centres: these checked
  // techniques serve section triangles just as they serve standalone area goals.
  for (const technique of [triangleAreaPlaneAltitude, triangleAreaThreePerpendiculars]) {
    const goal = { kind: 'triangle-area' as const, triangle: t };
    let examined = 0;
    for (const role of technique.roles(goal, seed.index)) {
      yield AREA_INSPECTION;
      if (examined++ >= 4) break;
      if (!(yield AREA_CONSTRUCTION)) return;
      yield areaState(1);
      const s = seed.fork(false, true);
      if (s.guarded((fork) => technique.append(goal, role, fork))) yield { kind: 'value', value: s };
    }
  }
  for (const kind of ['area.equilateral', 'area.heron'] as const) {
    yield AREA_INSPECTION;
    if (kind === 'area.equilateral' && !equilateral) continue;
    if (kind === 'area.heron' && median) continue;
    if (!(yield AREA_CONSTRUCTION)) return;
    yield areaState(1);
    const s = seed.fork();
    if (!t.every((point, i) => s.ensureLength(point, t[(i + 1) % 3]))) continue;
    s.add(
      { kind, triangle: t },
      t.map((point, i) => length(point, t[(i + 1) % 3])),
    );
    yield { kind: 'value', value: s };
  }
}
/** Admit continuations lazily and give each live alternative one turn per round. */
function* interleave<T>(branches: AreaSequence<AreaSequence<T>>): AreaSequence<T> {
  yield AREA_INSPECTION;
  const source = branches[Symbol.iterator](),
    active: AreaIterator<T>[] = [];
  let sourceDone = false;
  while (!sourceDone || active.length) {
    yield AREA_INSPECTION;
    if (!sourceDone) {
      const next = yield* nextAreaValue(source);
      if (next.done) sourceDone = true;
      else active.push(next.value[Symbol.iterator]());
    }
    for (let at = 0; at < active.length;) {
      yield AREA_INSPECTION;
      const next = yield* nextAreaValue(active[at]);
      if (next.done) active.splice(at, 1);
      else {
        at++;
        yield { kind: 'value', value: next.value };
      }
    }
  }
}
function* triangleCombinations(
  seed: MetricSpine,
  triangles: readonly Triple[],
  geometry: TriangleCandidateGeometryMemo,
): AreaSequence<MetricSpine> {
  yield AREA_INSPECTION;
  function* visit(at: number, s: MetricSpine): AreaSequence<MetricSpine> {
    yield AREA_INSPECTION;
    if (at === triangles.length) {
      yield { kind: 'value', value: s };
      return;
    }
    function* branches(): AreaSequence<AreaSequence<MetricSpine>> {
      yield AREA_INSPECTION;
      {
        const steps1 = triangleMethods(s, triangles[at], geometry)[Symbol.iterator]();
        for (;;) {
          yield AREA_INSPECTION;
          const next1 = yield* nextAreaValue(steps1);
          if (next1.done) break;
          const next = next1.value;
          yield { kind: 'value', value: visit(at + 1, next) };
        }
      }
    }
    yield* interleave(branches());
  }
  yield* visit(0, seed);
}
function* measuredFans(seed: MetricSpine, cycle: Cycle, geometry: TriangleCandidateGeometryMemo): AreaSequence<MetricSpine> {
  yield AREA_INSPECTION;
  function* branches(): AreaSequence<AreaSequence<MetricSpine>> {
    yield AREA_INSPECTION;
    {
      const steps2 = areaPolygonFans(cycle)[Symbol.iterator]();
      for (;;) {
        yield AREA_INSPECTION;
        const next2 = yield* nextAreaValue(steps2);
        if (next2.done) break;
        const triangles = next2.value;
        function* measured(): AreaSequence<MetricSpine> {
          yield AREA_INSPECTION;
          {
            const steps3 = triangleCombinations(seed, triangles, geometry)[Symbol.iterator]();
            for (;;) {
              yield AREA_INSPECTION;
              const next3 = yield* nextAreaValue(steps3);
              if (next3.done) break;
              const s = next3.value;
              s.add({ kind: 'section.area-fan', cycle, triangles }, [
                convex(cycle),
                ...triangles.map((t): ClaimDemand => ({ kind: 'triangle-area-sq', triangle: t })),
              ]);
              yield { kind: 'value', value: s };
            }
          }
        }
        yield { kind: 'value', value: measured() };
      }
    }
  }
  yield* interleave(branches());
}
/** Right-angle recognition only selects a candidate; its rectangle property is proved from school requests. */
function* rectangles(seed: MetricSpine, cycle: Square): AreaSequence<MetricSpine> {
  yield AREA_INSPECTION;
  const points = cycle.map((point) => resolvePoint(seed.snapshot, point));
  if (
    points.some((point) => !point) ||
    points.some((point, i) => !radIsZero(vDot(vSub(points[(i + 3) % 4]!, point!), vSub(points[(i + 1) % 4]!, point!))))
  )
    return;
  if (!(yield AREA_CONSTRUCTION)) return;
  yield areaState(1);
  const s = seed.fork(),
    evidence = appendPolygonShapeDemands(s, cycle);
  for (const order of [cycle, [...cycle].reverse()]) {
    yield AREA_INSPECTION;
    for (let start = 0; start < 4; start++) {
      yield AREA_INSPECTION;
      const r = [...order.slice(start), ...order.slice(0, start)] as unknown as Square;
      s.add({ kind: 'section.area-rectangle', cycle: r }, [
        { kind: 'square', cycle: r },
        { kind: 'shape', cycle: r, property: 'rectangle' },
        length(r[0], r[1]),
        length(r[1], r[2]),
        ...evidence,
      ]);
    }
  }
  yield { kind: 'value', value: s };
}
function* parallelograms(seed: MetricSpine, cycle: Square): AreaSequence<MetricSpine> {
  yield AREA_INSPECTION;
  const p = cycle.map((point) => resolvePoint(seed.snapshot, point));
  if (p.some((point) => !point) || ![0, 1].every((i) => vIsZero(vCross(vSub(p[i]!, p[i + 1]!), vSub(p[(i + 2) % 4]!, p[(i + 3) % 4]!)))))
    return;
  if (!(yield AREA_CONSTRUCTION)) return;
  yield areaState(1);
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
  yield { kind: 'value', value: s };
}
function* perpendicularDiagonals(seed: MetricSpine, cycle: Square): AreaSequence<MetricSpine> {
  yield AREA_INSPECTION;
  const [a, b, c, d] = cycle,
    p = cycle.map((point) => resolvePoint(seed.snapshot, point));
  if (p.some((point) => !point) || !radIsZero(vDot(vSub(p[2]!, p[0]!), vSub(p[3]!, p[1]!)))) return;
  if (!(yield AREA_CONSTRUCTION)) return;
  yield areaState(1);
  const s = seed.fork(),
    evidence = appendPolygonShapeDemands(s, cycle);
  s.add({ kind: 'section.rhombus-diagonals', cycle }, [convex(cycle), { kind: 'shape', cycle, property: 'rhombus' }, ...evidence]);
  s.orthogonal([a, c], [b, d]);
  s.add({ kind: 'section.area-perpendicular-diagonals', cycle }, [convex(cycle), right([a, c], [b, d]), length(a, c), length(b, d)]);
  yield { kind: 'value', value: s };
}
function* shapePlans(base: ProofSnapshot, recipe: SectionPlanRecipe, effects: AreaGenerationEffects): AreaSequence<SectionPlanRecipe> {
  yield AREA_INSPECTION;
  if (recipe.cycle.length !== 4) return;
  yield areaState(2);
  const seed = effects.spine(base, recipe);
  for (const [technique, candidates] of [
    ['rectangle', rectangles(seed, recipe.cycle as Square)],
    ['parallelogram', parallelograms(seed, recipe.cycle as Square)],
    ['perpendicular-diagonals', perpendicularDiagonals(seed, recipe.cycle as Square)],
    ['parallel-bases', quadrilaterals(seed, recipe.cycle as Square)],
  ] as const) {
    yield AREA_INSPECTION;
    let variant = 0;
    const candidateSteps = candidates[Symbol.iterator]();
    for (;;) {
      yield AREA_INSPECTION;
      const next = yield* nextAreaValue(candidateSteps);
      if (next.done) break;
      const s = next.value;
      yield AREA_INSPECTION;
      const complete = finish(s, recipe, `${technique}.${variant++}`, effects);
      if (complete) yield { kind: 'value', value: complete };
    }
  }
}
/** A native rectangle with corner triangles removed has an area before any fan is measured. */
function* rectangleCornerCuts(seed: MetricSpine, cycle: Cycle): AreaSequence<MetricSpine> {
  for (const face of seed.structure.faces) {
    yield AREA_INSPECTION;
    if (face.length !== 4) continue;
    const rectangle = face as Square;
    const cuts: Extract<RuleBinding, { kind: 'section.area-corner-cuts' }>['cuts'][number][] = [];
    for (let corner = 0; corner < 4; corner++) {
      if (cycle.includes(face[corner])) continue;
      const previous: LineRef = [face[(corner + 3) % 4], face[corner]],
        next: LineRef = [face[corner], face[(corner + 1) % 4]];
      const incoming = cycle.filter((p) => !face.includes(p) && seed.onLine(p, previous)),
        outgoing = cycle.filter((p) => !face.includes(p) && seed.onLine(p, next));
      if (incoming.length !== 1 || outgoing.length !== 1) break;
      cuts.push({ corner: corner as 0 | 1 | 2 | 3, incoming: incoming[0], outgoing: outgoing[0] });
    }
    if (!cuts.length) continue;
    const outline = face.flatMap((p, i) => {
      const cut = cuts.find((cut) => cut.corner === i);
      return cut ? [cut.incoming, cut.outgoing] : [p];
    });
    if (factKey(convex(outline)) !== factKey(convex(cycle))) continue;
    if (!(yield AREA_CONSTRUCTION)) return;
    yield areaState(1);
    const s = seed.fork();
    const shape = appendPolygonShapeDemands(s, rectangle);
    if (!s.ensureLength(face[0], face[1]) || !s.ensureLength(face[1], face[2])) continue;
    s.add({ kind: 'section.area-rectangle', cycle: rectangle }, [
      { kind: 'shape', cycle: rectangle, property: 'rectangle' },
      length(face[0], face[1]),
      length(face[1], face[2]),
      ...shape,
    ]);
    const placements: ClaimDemand[] = [],
      areas: ClaimDemand[] = [];
    let valid = true;
    for (const cut of cuts) {
      const at = face[cut.corner],
        triangle: Triple = [at, cut.incoming, cut.outgoing];
      const divisions = [cut.incoming, cut.outgoing].map((p) => s.division(p));
      if (
        divisions.some((d) => !d) ||
        !s.orthogonal([at, cut.incoming], [at, cut.outgoing]) ||
        !s.ensureLength(at, cut.incoming) ||
        !s.ensureLength(at, cut.outgoing)
      ) {
        valid = false;
        break;
      }
      s.add({ kind: 'area.right-triangle', triangle, rightVertex: at }, [
        right([at, cut.incoming], [at, cut.outgoing]),
        length(at, cut.incoming),
        length(at, cut.outgoing),
      ]);
      placements.push(...(divisions as ClaimDemand[]));
      areas.push({ kind: 'triangle-area-sq', triangle });
    }
    if (!valid) continue;
    s.add({ kind: 'section.area-corner-cuts', rectangle, outline: cycle, cuts }, [
      { kind: 'shape', cycle: rectangle, property: 'rectangle' },
      { kind: 'polygon-area-sq', cycle: rectangle },
      ...placements,
      ...areas,
    ]);
    yield { kind: 'value', value: s };
  }
}
/** Every vertex-rooted fan is available to a child polygon, without a size-specific formula gate. */
function* polygonMetrics(seed: MetricSpine, cycle: Cycle, geometry: TriangleCandidateGeometryMemo): AreaSequence<MetricSpine> {
  yield AREA_INSPECTION;
  if (!(yield AREA_CONSTRUCTION)) return;
  if (cycle.length === 3) {
    yield* triangleMethods(seed, cycle as Triple, geometry);
    return;
  }
  if (cycle.length === 4) {
    yield* rectangles(seed, cycle as Square);
    yield* parallelograms(seed, cycle as Square);
    yield* perpendicularDiagonals(seed, cycle as Square);
    yield* quadrilaterals(seed, cycle as Square);
  }
  yield* rectangleCornerCuts(seed, cycle);
  yield* measuredFans(seed, cycle, geometry);
}
/** A complete quadrilateral has two possible base pairs and four possible altitude vertices. */
function* quadrilaterals(seed: MetricSpine, cycle: Square): AreaSequence<MetricSpine> {
  yield AREA_INSPECTION;
  for (let at = 0; at < 4; at++) {
    yield AREA_INSPECTION;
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
      yield AREA_INSPECTION;
      const feet: string[] = [];
      for (const foot of Object.keys(seed.snapshot.points)) {
        yield AREA_INSPECTION;
        yield AREA_INSPECTION;
        const [a, b, v, h] = [...carrier, vertex, foot].map((id) => resolvePoint(seed.snapshot, id));
        if (a && b && v && h && foot !== vertex && vIsZero(vCross(vSub(h, a), vSub(b, a))) && radIsZero(vDot(vSub(a, b), vSub(v, h))))
          feet.push(foot);
      }
      // A directly measurable existing altitude never asks for either sloping side.
      for (const foot of feet) {
        yield AREA_INSPECTION;
        if (!(yield AREA_CONSTRUCTION)) return;
        yield areaState(1);
        const s = seed.fork();
        if (
          !baseSupport(s) ||
          !s.membership(foot, { kind: 'line', line: carrier }) ||
          !s.orthogonal([vertex, foot], carrier) ||
          !s.ensureLength(vertex, foot)
        )
          continue;
        area(s, vertex, foot);
        yield { kind: 'value', value: s };
      }
      // The three-side identity is a separate construction alternative for every foot.
      for (const existing of feet.length ? feet : [null]) {
        yield AREA_INSPECTION;
        if (!(yield AREA_CONSTRUCTION)) return;
        yield areaState(1);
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
        yield { kind: 'value', value: s };
      }
    }
  }
}
function* fanPlans(
  base: ProofSnapshot,
  recipe: SectionPlanRecipe,
  effects: AreaGenerationEffects,
  geometry: TriangleCandidateGeometryMemo,
): AreaSequence<SectionPlanRecipe> {
  yield AREA_INSPECTION;
  yield areaState(2);
  const seed = effects.spine(base, recipe);
  yield areaState(1);
  const alternatives = [measuredFans(seed, recipe.cycle, geometry), measuredFans(seed.fork(true), recipe.cycle, geometry)].map((branch) =>
    branch[Symbol.iterator](),
  );
  const done = [false, false],
    variants = [0, 0];
  while (done.some((value) => !value)) {
    yield AREA_INSPECTION;
    for (let at = 0; at < alternatives.length; at++) {
      yield AREA_INSPECTION;
      if (done[at]) continue;
      const next = yield* nextAreaValue(alternatives[at]);
      if (next.done) {
        done[at] = true;
        continue;
      }
      yield AREA_INSPECTION;
      const complete = finish(next.value, recipe, `${at ? 'fan-congruent' : 'fan'}.${variants[at]++}`, effects);
      if (complete) yield { kind: 'value', value: complete };
    }
  }
}
function* partitionPlans(
  base: ProofSnapshot,
  recipe: SectionPlanRecipe,
  effects: AreaGenerationEffects,
  geometry: TriangleCandidateGeometryMemo,
): AreaSequence<SectionPlanRecipe> {
  yield AREA_INSPECTION;
  function* chord(
    partition: {
      readonly cycle: Cycle;
      readonly parts: readonly [Cycle, Cycle];
    },
    current: number,
  ): AreaSequence<SectionPlanRecipe> {
    yield AREA_INSPECTION;
    if (!(yield AREA_CONSTRUCTION)) return;
    yield areaState(2);
    const seed = effects.spine(base, recipe);
    seed.add({ kind: 'section.polygon-partition', ...partition }, [convex(recipe.cycle)]);
    function* visit(at: number, s: MetricSpine): AreaSequence<MetricSpine> {
      yield AREA_INSPECTION;
      if (!(yield AREA_CONSTRUCTION)) return;
      if (at === partition.parts.length) {
        yield { kind: 'value', value: s };
        return;
      }
      function* branches(): AreaSequence<AreaSequence<MetricSpine>> {
        yield AREA_INSPECTION;
        {
          const steps4 = polygonMetrics(s, partition.parts[at], geometry)[Symbol.iterator]();
          for (;;) {
            yield AREA_INSPECTION;
            const next4 = yield* nextAreaValue(steps4);
            if (next4.done) break;
            const next = next4.value;
            yield { kind: 'value', value: visit(at + 1, next) };
          }
        }
      }
      yield* interleave(branches());
    }
    let variant = 0;
    {
      const steps5 = visit(0, seed)[Symbol.iterator]();
      for (;;) {
        yield AREA_INSPECTION;
        const next5 = yield* nextAreaValue(steps5);
        if (next5.done) break;
        const s = next5.value;
        s.add({ kind: 'section.area-partition', ...partition }, [
          { kind: 'polygon-partition', ...partition },
          ...partition.parts.map((part): ClaimDemand =>
            part.length === 3 ? { kind: 'triangle-area-sq', triangle: part as Triple } : { kind: 'polygon-area-sq', cycle: part },
          ),
        ]);
        yield AREA_INSPECTION;
        const complete = finish(s, recipe, `partition.${current}.${variant++}`, effects);
        if (complete) yield { kind: 'value', value: complete };
      }
    }
  }
  // Combinatorial chord descriptions allocate no geometry. Their lazy metric
  // continuations take turns, so one chord cannot fill the candidate allowance.
  const choices: AreaIterator<SectionPlanRecipe>[] = [];
  const partitions = areaPolygonChords(recipe.cycle);
  for (let index = 0; ; index++) {
    yield AREA_INSPECTION;
    const next = yield* nextAreaValue(partitions);
    if (next.done) break;
    choices.push(chord(next.value, index)[Symbol.iterator]());
  }
  const done = choices.map(() => false);
  while (done.some((finished) => !finished)) {
    yield AREA_INSPECTION;
    for (let at = 0; at < choices.length; at++) {
      yield AREA_INSPECTION;
      if (done[at]) continue;
      const next = yield* nextAreaValue(choices[at]);
      if (next.done) done[at] = true;
      else yield { kind: 'value', value: next.value };
    }
  }
}
/** Parallel-strip factoring uses one full height, independently of the two local altitudes. */
function* stripPlans(base: ProofSnapshot, recipe: SectionPlanRecipe, effects: AreaGenerationEffects): AreaSequence<SectionPlanRecipe> {
  yield AREA_INSPECTION;
  let index = 0;
  {
    const steps6 = areaPolygonChords(recipe.cycle)[Symbol.iterator]();
    for (;;) {
      yield AREA_INSPECTION;
      const next6 = yield* nextAreaValue(steps6);
      if (next6.done) break;
      const partition = next6.value;
      for (const layout of trapezoidStripLayouts(partition.cycle, partition.parts)) {
        yield AREA_INSPECTION;
        for (const first of layout.bases[0]) {
          yield AREA_INSPECTION;
          for (const second of layout.bases[2]) {
            yield AREA_INSPECTION;
            if (!(yield AREA_CONSTRUCTION)) return;
            yield areaState(2);
            const variant = index++,
              s = effects.spine(base, recipe),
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
            yield AREA_INSPECTION;
            const complete = finish(s, recipe, `strip.${variant}`, effects);
            if (complete) yield { kind: 'value', value: complete };
          }
        }
      }
    }
  }
}
/** Derive a linear dihedral from a projected right triangle at an existing common edge. */
function* inclinationMethods(seed: MetricSpine, recipe: SectionPlanRecipe, plane: string, projected: Cycle): AreaSequence<MetricSpine> {
  yield AREA_INSPECTION;
  const common = recipe.cycle.filter((p, i) => p === projected[i]);
  for (let i = 0; i < common.length; i++) {
    yield AREA_INSPECTION;
    for (let j = i + 1; j < common.length; j++) {
      yield AREA_INSPECTION;
      const edge: LineRef = [common[i], common[j]];
      for (let k = 0; k < recipe.cycle.length; k++) {
        yield AREA_INSPECTION;
        const far = recipe.cycle[k],
          foot = projected[k];
        if (far === foot) continue;
        for (const existing of [...edge, null]) {
          yield AREA_INSPECTION;
          if (existing) {
            const [a, b, c, d] = [edge[0], edge[1], existing, foot].map((id) => resolvePoint(seed.snapshot, id));
            if (!a || !b || !c || !d || existing === foot || !radIsZero(vDot(vSub(a, b), vSub(c, d)))) continue;
          }
          if (!(yield AREA_CONSTRUCTION)) return;
          yield areaState(1);
          const s = seed.fork();
          // A common edge need not meet its projected altitude at an endpoint.
          // The same three-perpendiculars construction supplies that missing foot.
          const at = existing ?? appendSlantHeight(s, far, edge, foot);
          if (!at) continue;
          if (existing && (!s.orthogonal(edge, [at, foot]) || !s.membership(at, { kind: 'line', line: edge }))) continue;
          if (existing) s.add({ kind: 'projection.foot-line', point: foot, line: edge, foot: at }, [on(at, edge), right([foot, at], edge)]);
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
          yield { kind: 'value', value: s };
        }
      }
    }
  }
}
function* projectionPlans(
  base: ProofSnapshot,
  recipe: SectionPlanRecipe,
  effects: AreaGenerationEffects,
  geometry: TriangleCandidateGeometryMemo,
): AreaSequence<SectionPlanRecipe> {
  yield AREA_INSPECTION;
  const f = base.figure;
  if (f?.kind !== 'regular-prism' && f?.kind !== 'box') return;
  for (const [index, target] of [f.bottom, f.top].entries()) {
    yield AREA_INSPECTION;
    if (!(yield AREA_CONSTRUCTION)) return;
    yield areaState(2);
    const seed = effects.spine(base, recipe),
      plane = seed.carrier([target[0], target[1], target[2]]);
    seed.add({ kind: 'section.native-face', cycle: target, plane });
    const projected = recipe.cycle.map((p) => appendNativeProjection(seed, p, plane, target));
    if (projected.some((p) => !p) || new Set(projected).size !== projected.length || projected.length < 3) continue;
    const cycle = projected as string[],
      wholeFace = cycle.length === target.length && target.every((p) => cycle.includes(p));
    let inclinationIndex = 0;
    {
      const steps7 = inclinationMethods(seed, recipe, plane, cycle)[Symbol.iterator]();
      for (;;) {
        yield AREA_INSPECTION;
        const next7 = yield* nextAreaValue(steps7);
        if (next7.done) break;
        const s = next7.value;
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
          {
            const steps8 = polygonMetrics(s, cycle, geometry)[Symbol.iterator]();
            for (;;) {
              yield AREA_INSPECTION;
              const next8 = yield* nextAreaValue(steps8);
              if (next8.done) break;
              const measured = next8.value;
              measured.add({ kind: 'section.area-projection', cycle: recipe.cycle, projected: cycle, first: alpha, second: plane }, [
                ...correspondences,
                convex(cycle),
                { kind: 'polygon-area-sq', cycle },
              ]);
              yield AREA_INSPECTION;
              const complete = finish(measured, recipe, `projection.${index}.${inclinationId}.${variant++}`, effects);
              if (complete) yield { kind: 'value', value: complete };
            }
          }
          continue;
        }
        const regularTarget = f.kind === 'regular-prism';
        function* targetMetrics(): AreaSequence<MetricSpine> {
          yield AREA_INSPECTION;
          if (regularTarget) {
            const centre = s.centre(target);
            s.radius(target, target[0]);
            s.radius(target, target[1]);
            const t: Triple = [centre, target[0], target[1]];
            {
              const steps9 = triangleMethods(s, t, geometry)[Symbol.iterator]();
              for (;;) {
                yield AREA_INSPECTION;
                const next9 = yield* nextAreaValue(steps9);
                if (next9.done) break;
                const measured = next9.value;
                measured.add({ kind: 'area.regular-fan', cycle: target, centre }, [
                  { kind: 'regular-polygon', cycle: target },
                  { kind: 'polygon-centre', point: centre, cycle: target },
                  { kind: 'triangle-area-sq', triangle: t },
                ]);
                yield { kind: 'value', value: measured };
              }
            }
          } else {
            if (!s.ensureLength(target[0], target[1]) || !s.ensureLength(target[1], target[2])) return;
            s.add({ kind: 'section.area-rectangle', cycle: target as Square }, [
              { kind: 'shape', cycle: target, property: 'rectangle' },
              length(target[0], target[1]),
              length(target[1], target[2]),
            ]);
            yield { kind: 'value', value: s };
          }
        }
        let variant = 0;
        {
          const steps10 = targetMetrics()[Symbol.iterator]();
          for (;;) {
            yield AREA_INSPECTION;
            const next10 = yield* nextAreaValue(steps10);
            if (next10.done) break;
            const measured = next10.value;
            measured.add({ kind: 'section.area-projection', cycle: recipe.cycle, projected: cycle, first: alpha, second: plane }, [
              convex(recipe.cycle),
              convex(target),
              ...recipe.cycle.map((p) => member(p, alpha)),
              ...cycle.map((p) => member(p, plane)),
              ...recipe.cycle.flatMap((p, i) => (p === cycle[i] ? [] : [planeFoot(p, plane, cycle[i])])),
              { kind: 'polygon-area-sq', cycle: target },
              { kind: 'angle', target: { kind: 'planes', first: alpha, second: plane } },
            ]);
            yield AREA_INSPECTION;
            const complete = finish(measured, recipe, `projection.${index}.${inclinationId}.${variant++}`, effects);
            if (complete) yield { kind: 'value', value: complete };
          }
        }
      }
    }
  }
}
/** One shared mathematical generator stream; mutable cooperative seeds belong to this acquisition only. */
export function createSectionAreaStepGroups(
  base: ProofSnapshot,
  recipe: SectionPlanRecipe,
  auxiliaryOmitted: () => void,
  geometryLimit: number,
  legacy = false,
) {
  let localSeed: ConstructionSeed | undefined;
  const effects: AreaGenerationEffects = {
    auxiliaryOmitted,
    spine(source, original) {
      if (legacy) return sectionConstructionSpine(source, original);
      localSeed ??= constructionSeed(source, original, false);
      return localSeed.spine.fork();
    },
  };
  const geometry = new TriangleCandidateGeometryMemo(base, geometryLimit);
  const groups: AreaIterator<SectionPlanRecipe>[] = [
    stripPlans(base, recipe, effects),
    shapePlans(base, recipe, effects),
    partitionPlans(base, recipe, effects, geometry),
    projectionPlans(base, recipe, effects, geometry),
    fanPlans(base, recipe, effects, geometry),
  ].map((sequence) => sequence[Symbol.iterator]());
  return {
    groups,
    release() {
      for (const group of groups) group.return?.();
      groups.length = 0;
      localSeed = undefined;
    },
  };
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
/** Drain the shared stream with the original local terminal-false replies and 96/256 defaults. */
export function generateSectionAreaProposals(
  base: ProofSnapshot,
  recipe: SectionPlanRecipe,
  options: {
    readonly plans?: number;
    readonly constructionsPerFamily?: number;
  } = {},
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
      capped = [false, false, false, false, false];
    const stream = createSectionAreaStepGroups(
      base,
      recipe,
      () => {
        auxiliaryCapHit = true;
      },
      constructionBudgetPerFamily,
      true,
    );
    const done = [false, false, false, false, false],
      plans: SectionPlanRecipe[] = [],
      signatures = new Set<string>();
    const nextLegacy = (family: number): IteratorResult<SectionPlanRecipe, void> => {
      let answer: boolean | undefined;
      while (true) {
        const next = stream.groups[family].next(answer);
        if (next.done) return { done: true, value: undefined };
        if (next.value.kind === 'value') return { done: false, value: next.value.value };
        answer = true;
        if (next.value.construction) {
          if (work[family] >= constructionBudgetPerFamily) {
            capped[family] = true;
            answer = false;
          } else work[family]++;
        }
      }
    };
    while (plans.length < planBudget && done.some((finished) => !finished)) {
      for (let family = 0; family < stream.groups.length && plans.length < planBudget; family++) {
        if (done[family]) continue;
        const next = nextLegacy(family);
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
    stream.release();
    return immutable({
      plans,
      generation: {
        generated: plans.length,
        examined: work.reduce((a, b) => a + b, 0),
        planBudget,
        constructionBudgetPerFamily,
        capHit: auxiliaryCapHit || capped.some(Boolean) || done.some((finished) => !finished),
        auxiliaryBudget: DEFAULT_SECTION_AUXILIARIES,
        auxiliaryCapHit,
      },
    });
  });
}
