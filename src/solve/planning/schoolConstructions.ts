/** Reusable school constructions selected by exact geometry and proved by typed requests. */
import { RAD_ONE, RAD_ZERO, radEq, radIsZero, radSub } from '../../math/rad';
import { vCross, vDot, vEq, vLenSq, vParallel, vSub } from '../../math/vec3';
import { holds, resolvePoint } from '../claim/truth';
import { planeAnchors, planeDependencies, planeTriple } from '../claim/planes';
import { incidenceReplaceCarrier } from '../rules/parallelProjection';
import { sectionParallelMembership } from '../rules/sectionIncidence';
import { compare, factKey, stableKey } from '../claim/identity';
import type { Claim, Cycle, LineRef, RuleBinding, Square, Triple } from '../claim/types';
import type { ClaimDemand } from './demandTypes';
import { bindSourceDeclarationPlanes, definitionBox, definitionPrism } from '../rules/definitionBoxPrism';
import { definitionGeneralBase, definitionGeneralExtrusion } from '../rules/generalDefinitions';
import { directedScaleValue } from '../rules/sectionRatios';
import { sectionParallelogram } from '../rules/sectionShapes';
import { regularParallelChords } from '../rules/parallelProperties';
import { figureVertices } from '../claim/sectionTruth';
import { MetricSpine, lengthDemand as length, metricLine as line, orthogonalDemand as orthogonal } from './metricDemands';
import { appendIsoscelesAltitude, regularBases, verticalSides } from './nativeMetric';
import { figureStructure } from './structure/figureStructure';

export const parallelDemand = (first: LineRef, second: LineRef): ClaimDemand => ({ kind: 'parallel-directions', first, second });
const onLine = (point: string, line: LineRef): Extract<Claim, { kind: 'on-line' }> => ({ kind: 'on-line', point, line });
const key = (carrier: LineRef) => stableKey(line(...carrier));

/** Equal directed edge divisions transport a chord and its length without another point. */
export function appendPrismDivisionTransfers(s: MetricSpine, points: Cycle): void {
  const { laterals } = figureStructure(s.base.figure);
  if (laterals.length === 0) return;
  const divisions = points.flatMap((point) => {
    const d = s.division(point);
    if (!d) return [];
    const lateral = laterals.find((ends) => ends.every((id) => [d.a, d.b].includes(id)));
    if (!lateral) return [];
    return [{ ...d, a: lateral[0], b: lateral[1], t: d.a === lateral[0] ? d.t : radSub(RAD_ONE, d.t) }];
  });
  for (let i = 0; i < divisions.length; i++)
    for (let j = i + 1; j < divisions.length; j++) {
      const a = divisions[i],
        b = divisions[j];
      if (!radEq(a.t, b.t)) continue;
      s.construct(a.point);
      s.construct(b.point);
      const facts: ClaimDemand[] = [{ kind: 'equal-directed-segments', first: [a.a, a.b], second: [b.a, b.b] }, a, b];
      const fields = { a: a.a, b: a.b, p: b.a, q: b.b, h: a.point, m: b.point };
      s.add({ kind: 'parallel.midpoint-transfer', ...fields }, facts);
      s.add({ kind: 'section.parallel-division-transfer', ...fields }, facts);
      if (s.ensureLength(a.a, b.a)) {
        s.add({ kind: 'metric.equal-segment', first: line(a.a, b.a), second: line(a.point, b.point) }, [
          { kind: 'equal-directed-segments', first: [a.point, b.point], second: [a.a, b.a] },
          length(a.a, b.a),
        ]);
        s.registerLength(a.point, b.point);
      }
    }
}

/** Build a finite graph of theorem-supported native directions and demanded trace relations. */
export function appendParallelDirections(s: MetricSpine, first: LineRef, second: LineRef): boolean {
  if (key(first) === key(second)) return true;
  const relations: (readonly [LineRef, LineRef])[] = [];
  for (const { facts } of s.demands)
    for (const fact of facts)
      if (fact.kind === 'parallel-directions' || fact.kind === 'equal-directed-segments') relations.push([fact.first, fact.second]);
  for (const { binding, facts } of s.demands) {
    if (binding.kind !== 'section.parallelogram') continue;
    const checked = sectionParallelogram.check(s.snapshot, binding, facts as readonly Claim[]);
    if (checked) for (const fact of checked.outputs) if (fact.kind === 'parallel-directions') relations.push([fact.first, fact.second]);
  }
  // Ask native definition rules for their semantic cooutputs instead of
  // duplicating their axis/edge catalogues in the planner.
  for (const rule of [definitionBox, definitionPrism, definitionGeneralBase, definitionGeneralExtrusion]) {
    const binding = bindSourceDeclarationPlanes(s.snapshot, { kind: rule.id, source: 'figure' } as RuleBinding);
    const checked = rule.check(s.snapshot, binding, []);
    if (!checked) continue;
    s.add(binding);
    for (const fact of checked.outputs)
      if (fact.kind === 'parallel-directions' || fact.kind === 'equal-directed-segments') relations.push([fact.first, fact.second]);
  }
  const rings = regularBases(s.base);
  const regularParallel = (a: LineRef, b: LineRef) => {
    for (const cycle of rings) {
      if (![...a, ...b].every((point) => cycle.includes(point))) continue;
      const binding = { kind: 'regular.parallel-chords' as const, cycle, first: a, second: b };
      const premise: Claim = { kind: 'regular-polygon', cycle };
      if (!regularParallelChords.check(s.snapshot, binding, [premise])) continue;
      s.add(binding, [premise]);
      relations.push([a, b]);
      return true;
    }
    return false;
  };
  regularParallel(first, second);
  for (const [a, b] of [...relations]) {
    regularParallel(first, a);
    regularParallel(first, b);
    regularParallel(second, a);
    regularParallel(second, b);
  }
  const paths = new Map<string, readonly LineRef[]>([[key(first), [first]]]),
    queue: LineRef[] = [first];
  for (let at = 0; at < queue.length; at++) {
    const current = queue[at],
      path = paths.get(key(current))!;
    for (const [a, b] of relations) {
      const next = key(current) === key(a) ? b : key(current) === key(b) ? a : null;
      if (!next || paths.has(key(next))) continue;
      const chain = [...path, next];
      paths.set(key(next), chain);
      queue.push(next);
      if (key(next) !== key(second)) continue;
      for (let i = 2; i < chain.length; i++)
        s.add({ kind: 'parallel.transitive', first, via: chain[i - 1], second: chain[i] }, [
          parallelDemand(first, chain[i - 1]),
          parallelDemand(chain[i - 1], chain[i]),
        ]);
      return true;
    }
  }
  return false;
}

/**
 * Parallelism of `first` to a line named by two points of one native line (an authored point on an edge): the pair is a
 * subcarrier of that line, and parallelism transfers along it.
 */
export function appendParallelToSubcarrier(s: MetricSpine, first: LineRef, second: LineRef): boolean {
  if (appendParallelDirections(s, first, second)) return true;
  const f = s.base.figure,
    vertices = f ? figureVertices(f) : [];
  for (let i = 0; i < vertices.length; i++)
    for (let j = i + 1; j < vertices.length; j++) {
      const support = line(vertices[i], vertices[j]);
      if (key(support) === key(second) || key(support) === key(first)) continue;
      const fork = s.fork();
      if (!fork.parallelOnLine(second, support) || !appendParallelDirections(fork, first, support)) continue;
      // The successful attempt is replayed on the real spine, so failed attempts leave no demands.
      s.parallelOnLine(second, support);
      appendParallelDirections(s, first, support);
      s.add({ kind: 'parallel.transitive', first, via: support, second }, [
        parallelDemand(first, support),
        parallelDemand(support, second),
      ]);
      return true;
    }
  return false;
}

/** Compose native directed equalities, including the opposite sides of a proved native parallelogram. */
export function appendNativeDirectedEquality(s: MetricSpine, first: LineRef, second: LineRef): ClaimDemand | null {
  const equalities: Extract<Claim, { kind: 'equal-directed-segments' }>[] = [];
  for (const rule of [definitionBox, definitionPrism, definitionGeneralBase, definitionGeneralExtrusion]) {
    const binding = bindSourceDeclarationPlanes(s.snapshot, { kind: rule.id, source: 'figure' } as RuleBinding);
    const checked = rule.check(s.snapshot, binding, []);
    if (!checked) continue;
    s.add(binding);
    for (const fact of checked.outputs) if (fact.kind === 'equal-directed-segments') equalities.push(fact);
  }
  // Reuse the existing orientation of a checked parallelogram request: a second
  // application with overlapping cooutputs cannot replace its original ancestry.
  for (const { binding, facts } of s.demands)
    if (binding.kind === 'section.parallelogram') {
      const checked = sectionParallelogram.check(s.snapshot, binding, facts as readonly Claim[]);
      if (checked) for (const fact of checked.outputs) if (fact.kind === 'equal-directed-segments') equalities.push(fact);
    }
  const existing = equalities.find((fact) => radEq(directedScaleValue(fact, first, second) ?? radSub(RAD_ONE, RAD_ONE), RAD_ONE));
  if (existing) return existing;
  // Translating a face diagonal along a native edge closes a diagonal parallelogram.
  if (verticalSides(s.base)) {
    const cycle = [first[0], second[0], second[1], first[1]] as const;
    const premise = equalities.find(
      (fact) =>
        factKey(fact) ===
        factKey({
          kind: 'equal-directed-segments',
          first: [cycle[0], cycle[1]],
          second: [cycle[3], cycle[2]],
        }),
    );
    if (premise) {
      const binding = { kind: 'section.parallelogram' as const, cycle };
      const checked = sectionParallelogram.check(s.snapshot, binding, [premise]);
      if (checked) {
        s.add(binding, [premise]);
        for (const fact of checked.outputs) if (fact.kind === 'equal-directed-segments') equalities.push(fact);
      }
    }
  }
  for (const cycle of regularBases(s.base)) {
    if (cycle.length !== 4) continue;
    const [a, b, c, d] = cycle;
    if (!appendParallelDirections(s, [a, b], [c, d]) || !appendParallelDirections(s, [b, c], [d, a])) continue;
    const square = [a, b, c, d] as const;
    s.add({ kind: 'section.native-face', cycle, plane: s.carrier([a, b, c]) });
    const binding = { kind: 'section.parallelogram' as const, cycle: square };
    const facts: Claim[] = [
      { kind: 'convex-polygon', cycle },
      { kind: 'parallel-directions', first: [a, b], second: [c, d] },
      { kind: 'parallel-directions', first: [b, c], second: [d, a] },
    ];
    const checked = sectionParallelogram.check(s.snapshot, binding, facts);
    if (!checked) continue;
    s.add(binding, facts);
    for (const fact of checked.outputs) if (fact.kind === 'equal-directed-segments') equalities.push(fact);
  }
  const directedKey = (segment: LineRef) => stableKey(segment);
  const graph = equalities.flatMap((fact) => [
    { first: fact.first, second: fact.second, fact },
    { first: [fact.first[1], fact.first[0]] as LineRef, second: [fact.second[1], fact.second[0]] as LineRef, fact },
  ]);
  const paths = new Map<string, readonly { segment: LineRef; fact?: ClaimDemand }[]>([[directedKey(first), [{ segment: first }]]]);
  const queue = [first];
  for (let at = 0; at < queue.length; at++) {
    const current = queue[at],
      path = paths.get(directedKey(current))!;
    for (const edge of graph) {
      const next =
        directedKey(current) === directedKey(edge.first)
          ? edge.second
          : directedKey(current) === directedKey(edge.second)
            ? edge.first
            : null;
      if (!next || paths.has(directedKey(next))) continue;
      const chain = [...path, { segment: next, fact: edge.fact }];
      paths.set(directedKey(next), chain);
      queue.push(next);
      if (directedKey(next) !== directedKey(second)) continue;
      let fact = chain[1].fact!;
      for (let i = 2; i < chain.length; i++) {
        s.add({ kind: 'section.scale-compose', first, via: chain[i - 1].segment, second: chain[i].segment }, [fact, chain[i].fact!]);
        fact = { kind: 'directed-scale', first, second: chain[i].segment, scale: RAD_ONE };
      }
      return fact;
    }
  }
  return null;
}

/** Native verticals and their proved subcarriers give feet on a prism base. */
export function appendNativeProjection(s: MetricSpine, point: string, plane: string, cycle: Cycle): string | null {
  const sides = verticalSides(s.base);
  if (!sides) return null;
  if (
    cycle.includes(point) ||
    (s.division(point) &&
      s.division(point)!.a !== s.division(point)!.b &&
      [s.division(point)!.a, s.division(point)!.b].every((p) => cycle.includes(p)))
  )
    return s.membership(point, { kind: 'plane', plane }) ? point : null;
  const { bottom, top } = sides;
  const bottomTarget = cycle.every((p) => bottom.includes(p));
  const from = bottomTarget ? top : bottom,
    target = bottomTarget ? bottom : top;
  let at = from.indexOf(point);
  const d = s.division(point);
  if (at < 0 && d) at = bottom.findIndex((a, i) => [d.a, d.b].every((p) => [a, top[i]].includes(p)));
  if (at < 0) return null;
  const foot = target[at],
    normal = line(bottom[at], top[at]),
    carrier = line(point, foot);
  if (!s.membership(foot, { kind: 'plane', plane }) || !s.construct(point)) return null;
  if (key(normal) !== key(carrier)) {
    if (!s.parallelOnLine(carrier, normal)) return null;
    s.add({ kind: 'perpendicular.parallel-normal', normal, line: carrier, plane }, [
      parallelDemand(normal, carrier),
      { kind: 'line-perp-plane', line: normal, plane },
    ]);
  }
  s.add({ kind: 'projection.foot-plane', point, plane, foot }, [
    { kind: 'in-plane', point: foot, plane },
    { kind: 'line-perp-plane', line: carrier, plane },
  ]);
  return foot;
}

/** The theorem of three perpendiculars transfers a proved projected right angle to the full spatial segment. */
export function appendPerpendicularFromNativeProjection(s: MetricSpine, normal: LineRef, carrier: LineRef): boolean {
  if (s.orthogonal(normal, carrier)) return true;
  const sides = verticalSides(s.base);
  if (!sides) return false;
  for (const cycle of [sides.bottom, sides.top]) {
    const plane = s.carrier([cycle[0], cycle[1], cycle[2]]);
    s.add({ kind: 'section.native-face', cycle, plane });
    for (const [at, far] of [normal, [normal[1], normal[0]]] as const) {
      if (!s.membership(at, { kind: 'plane', plane })) continue;
      const foot = appendNativeProjection(s, far, plane, cycle);
      if (
        !foot ||
        foot === far ||
        foot === at ||
        !s.orthogonal([at, foot], carrier) ||
        !s.membership(at, { kind: 'line', line: carrier }) ||
        !s.contained(carrier, plane)
      )
        continue;
      s.add({ kind: 'projection.foot-line', point: foot, line: carrier, foot: at }, [
        { kind: 'on-line', point: at, line: carrier },
        orthogonal([foot, at], carrier),
      ]);
      s.add({ kind: 'perpendicular.three', point: far, projection: foot, foot: at, plane, line: carrier }, [
        { kind: 'foot-plane', point: far, plane, foot },
        { kind: 'in-plane', point: foot, plane },
        { kind: 'line-in-plane', line: carrier, plane },
        { kind: 'foot-line', point: foot, line: carrier, foot: at },
      ]);
      return true;
    }
  }
  return false;
}

/** Derive native plane members from the original parallelism definition, without replacing it. */
export function appendNativePlaneMembership(s: MetricSpine, point: string, plane: string): boolean {
  if (s.membership(point, { kind: 'plane', plane })) return true;
  const record = s.planes[plane];
  if (!record) return false;
  if ('triple' in record) {
    for (const anchor of record.triple) {
      const division = s.division(anchor);
      if (!division || ![division.a, division.b].includes(point)) continue;
      if ((point === division.a && radEq(division.t, RAD_ONE)) || (point === division.b && radEq(division.t, RAD_ZERO))) continue;
      const other = point === division.a ? division.b : division.a;
      if (!s.membership(other, { kind: 'plane', plane })) continue;
      const carrier = line(division.a, division.b),
        replacement = line(other, anchor);
      // Two distinct authored points determine the whole line. Endpoint aliases
      // cannot recover its missing endpoint; realization only rejects degeneracy.
      if (!s.membership(anchor, { kind: 'line', line: carrier })) continue;
      if (!s.contained(replacement, plane)) continue;
      s.add({ kind: 'incidence.replace-carrier', point, line: replacement, carrier }, [onLine(anchor, carrier)]);
      s.add({ kind: 'incidence.point-on-contained-line', point, line: replacement, plane }, [
        onLine(point, replacement),
        { kind: 'line-in-plane', line: replacement, plane },
      ]);
      s.registerMembership(point, { kind: 'plane', plane });
      return true;
    }
    // Two distinct authored divisions can determine the whole carrier even
    // when neither native endpoint is one of the plane's defining points.
    for (const anchor of record.triple) {
      const division = s.division(anchor);
      if (!division || ![division.a, division.b].includes(point)) continue;
      const carrier = line(division.a, division.b);
      if (!s.membership(anchor, { kind: 'line', line: carrier })) continue;
      for (const other of record.triple) {
        if (other === anchor || !s.membership(other, { kind: 'line', line: carrier })) continue;
        const replacement = line(anchor, other);
        const binding = { kind: 'incidence.replace-carrier' as const, point, line: replacement, carrier };
        const premises = [onLine(anchor, carrier), onLine(other, carrier)];
        // Realization rejects coincident anchors; the two retained incidences
        // supply the theorem grounds, never a coordinate plane comparison.
        if (!incidenceReplaceCarrier.check(s.snapshot, binding, premises) || !s.contained(replacement, plane)) continue;
        s.add(binding, premises);
        s.add({ kind: 'incidence.point-on-contained-line', point, line: replacement, plane }, [
          onLine(point, replacement),
          { kind: 'line-in-plane', line: replacement, plane },
        ]);
        s.registerMembership(point, { kind: 'plane', plane });
        return true;
      }
    }
    return false;
  }
  const dependencies = planeDependencies(s, plane);
  if (!dependencies.every((id) => s.construct(id))) return false;
  s.add({ kind: 'section.plane-definition', plane }, s.evidence(dependencies));
  const anchors = planeAnchors(s, plane);
  for (const anchor of anchors) s.registerMembership(anchor, { kind: 'plane', plane });
  if (anchors.includes(point)) return true;
  const d = record.definition;
  const directions =
    d.form === 'parallel-line'
      ? [d.line]
      : d.form === 'parallel-lines'
        ? d.lines
        : ([
            [d.reference[0], d.reference[1]],
            [d.reference[0], d.reference[2]],
            [d.reference[1], d.reference[2]],
          ] as readonly LineRef[]);
  for (const through of anchors)
    for (const direction of directions) {
      const carrier: LineRef = [through, point];
      let parallel = appendParallelDirections(s, carrier, direction);
      if (!parallel) {
        const equality =
          appendNativeDirectedEquality(s, carrier, direction) ?? appendNativeDirectedEquality(s, carrier, [direction[1], direction[0]]);
        // Re-read the native/parallelogram direction graph: a directed-scale transfer
        // alone does not promise a separately produced parallel-directions output.
        parallel = !!equality && appendParallelDirections(s, carrier, direction);
      }
      if (!parallel) continue;
      const binding = { kind: 'section.parallel-membership' as const, point, through, direction, plane };
      const premises: Claim[] = [
        { kind: 'in-plane', point: through, plane },
        { kind: 'parallel-directions', first: carrier, second: direction },
        { kind: 'direction-in-plane', line: direction, plane },
      ];
      if (!sectionParallelMembership.check(s.snapshot, binding, premises)) continue;
      s.add(binding, premises);
      s.registerMembership(point, { kind: 'plane', plane });
      return true;
    }
  return false;
}

// ---------------------------------------------------------------------------------------------------------------
// Structural fact techniques. Each is tried only where the figure-specific derivations of `MetricSpine` found nothing;
// exact positions and the structural index propose a role, a forked attempt proves it with typed demands.
// ---------------------------------------------------------------------------------------------------------------

/** Pairs of lines the structural techniques could not prove perpendicular, per figure snapshot. */
const unprovable = new WeakMap<object, Set<string>>();

/** Techniques that search their roles by proving perpendicularity do not nest beyond this depth, so a failed claim costs a bounded search. */
const MAX_TECHNIQUE_DEPTH = 1;
/** Probes (forked attempts) one technique may spend on a perpendicularity claim. */
const PROBES = 16;
/** Roles examined by one technique. */
const ROLES = 6;

function nested(s: MetricSpine, run: () => boolean): boolean {
  if (s.techniqueDepth >= MAX_TECHNIQUE_DEPTH) return false;
  s.techniqueDepth++;
  try {
    return run();
  } finally {
    s.techniqueDepth--;
  }
}

/** One forked attempt is paid from the budget of the claim being decided (no budget: free). */
const spend = (s: MetricSpine) => !s.techniqueBudget || s.techniqueBudget.left-- > 0;

/** Tries up to `ROLES` roles on forks and applies the one that adds the fewest demands (the first of equals) to `s`. */
function cheapest<R>(s: MetricSpine, roles: readonly R[], attempt: (spine: MetricSpine, role: R) => boolean): boolean {
  let best: { readonly role: R; readonly cost: number; readonly before: number } | null = null;
  const budget = s.techniqueBudget;
  for (const role of roles.slice(0, ROLES)) {
    if (!spend(s)) break;
    const before = budget?.left ?? 0;
    const { value, cost } = s.probe((fork) => fork.guarded((t) => attempt(t, role)));
    if (value && (!best || cost < best.cost)) best = { role, cost, before };
  }
  if (!best) return false;
  // Applying the chosen role repeats the work its probe did, paid from the same allowance.
  const after = budget?.left ?? 0;
  if (budget) budget.left = best.before;
  const applied = s.guarded((t) => attempt(t, best.role));
  if (budget) budget.left = Math.min(after, budget.left);
  return applied;
}

/** A plane through three index points, as a record of the spine; `null` when one of them cannot be built. */
function carrierOf(s: MetricSpine, triple: Triple): string | null {
  const points = triple.map((id) => s.indexPoint(id));
  return points.every((point) => point !== null) ? s.carrier(points as unknown as Triple) : null;
}
/** Index points ranked by how natural they are on a board: given points, edge midpoints, then centres. */
function naturalOrder(s: MetricSpine, points: readonly string[]): string[] {
  const { virtual, canonical } = s.index,
    rank = (id: string) => (virtual.has(canonical(id)) ? (virtual.get(canonical(id))!.kind === 'midpoint' ? 1 : 2) : 0);
  return points
    .map((id, at) => ({ id, at }))
    .sort((x, y) => rank(x.id) - rank(y.id) || x.at - y.at)
    .map(({ id }) => id);
}

/** The planes through `carrier` and one more index point that satisfy `accept`: one triple per plane, in index order. */
function planesThrough(s: MetricSpine, carrier: LineRef, accept: (triple: Triple) => boolean): Triple[] {
  const index = s.index,
    own = index.onLine(carrier),
    found: Triple[] = [];
  for (const point of naturalOrder(s, index.all)) {
    if (own.includes(point) || found.some((known) => index.pointsIn(known).includes(point))) continue;
    const triple: Triple = [carrier[0], carrier[1], point];
    if (accept(triple)) found.push(triple);
  }
  return found;
}

/** Exactly: the direction of `carrier` is perpendicular to the plane through the triple of index points. */
function normalToPlane(s: MetricSpine, carrier: LineRef, triple: Triple): boolean {
  const [d0, d1, a, b, c] = [...carrier, ...triple].map((point) => s.index.position(point));
  if (!d0 || !d1 || !a || !b || !c) return false;
  const direction = vSub(d1, d0);
  return radIsZero(vDot(direction, vSub(b, a))) && radIsZero(vDot(direction, vSub(c, a)));
}

/** Lines through two given points parallel to `carrier` (and different from it), in point order. */
function parallelLines(s: MetricSpine, carrier: LineRef): LineRef[] {
  const index = s.index,
    [p, q] = carrier.map((point) => index.position(point));
  if (!p || !q) return [];
  const direction = vSub(q, p),
    own = index.onLine(carrier),
    points = index.domain.filter((id) => index.position(id)),
    found: LineRef[] = [];
  for (let i = 0; i < points.length; i++)
    for (let j = i + 1; j < points.length; j++) {
      if (own.includes(points[i]) || !vParallel(direction, vSub(index.position(points[j])!, index.position(points[i])!))) continue;
      const along = index.onLine(line(points[i], points[j]));
      if (!found.some((known) => along.includes(known[0]) && along.includes(known[1]))) found.push(line(points[i], points[j]));
    }
  return found;
}

/** The candidates in the plane of `reference` come first (a planar transfer is the short argument), the others after. */
function coplanarFirst(s: MetricSpine, reference: LineRef, candidates: readonly LineRef[]): LineRef[] {
  const [a, b] = reference.map((point) => s.index.position(point));
  const flat = (candidate: LineRef) => {
    const [c, d] = candidate.map((point) => s.index.position(point));
    return !!(a && b && c && d) && radIsZero(vDot(vCross(vSub(b, a), vSub(d, c)), vSub(c, a)));
  };
  return [...candidates.filter(flat), ...candidates.filter((candidate) => !flat(candidate))];
}

const given = (s: MetricSpine, carrier: LineRef) => carrier.every((point) => !!s.snapshot.points[point] && !!s.index.position(point));
const sameCarrier = (a: LineRef, b: LineRef) => key(a) === key(b);

/** The lines are parallel: by the native direction graph, or by a native translation that closes a parallelogram. */
function provedParallel(s: MetricSpine, first: LineRef, second: LineRef): boolean {
  if (appendParallelDirections(s, first, second)) return true;
  const equality = appendNativeDirectedEquality(s, first, second) ?? appendNativeDirectedEquality(s, first, [second[1], second[0]]);
  return !!equality && appendParallelDirections(s, first, second);
}

/**
 * A point of the plane outside its defining triple: a line through it and a point of the triple parallel to a side of
 * the triple lies in the plane (the same parallel-membership theorem the section planners use).
 */
function appendCoplanarMembership(s: MetricSpine, point: string, plane: string): boolean {
  const triple = planeTriple(s, plane);
  if (!triple || triple.includes(point) || !holds(s.snapshot, { kind: 'in-plane', point, plane })) return false;
  const sides: LineRef[] = [line(triple[0], triple[1]), line(triple[0], triple[2]), line(triple[1], triple[2])];
  for (const through of triple)
    for (const direction of sides) {
      const carrier = line(through, point);
      if (sameCarrier(carrier, direction) || direction.includes(point)) continue;
      const [a, b, c, d] = [...carrier, ...direction].map((id) => resolvePoint(s.snapshot, id));
      if (!a || !b || !c || !d || !vParallel(vSub(b, a), vSub(d, c))) continue;
      const attempt = (t: MetricSpine) => {
        if (!provedParallel(t, carrier, direction) || !t.contained(direction, plane)) return false;
        t.add({ kind: 'section.direction-contained', line: direction, plane }, [{ kind: 'line-in-plane', line: direction, plane }]);
        const binding = { kind: 'section.parallel-membership' as const, point, through, direction, plane };
        const premises: Claim[] = [
          { kind: 'in-plane', point: through, plane },
          { kind: 'parallel-directions', first: carrier, second: direction },
          { kind: 'direction-in-plane', line: direction, plane },
        ];
        if (!sectionParallelMembership.check(t.snapshot, binding, premises)) return false;
        t.add(binding, premises);
        t.registerMembership(point, { kind: 'plane', plane });
        return true;
      };
      if (s.commit(attempt)) return true;
    }
  return false;
}

/** The diameters (pairs of opposite vertices) of an even regular ring whose centre is the point. */
function centreDiameters(s: MetricSpine, point: string): { readonly cycle: Cycle; readonly diameters: LineRef[] } | null {
  const centre = s.index.canonical(point);
  for (const { cycle, stated } of s.structure.rings) {
    const n = cycle.length;
    if (!stated || ![4, 6, 8, 12].includes(n) || s.index.centre(cycle) !== centre) continue;
    return { cycle, diameters: cycle.slice(0, n / 2).map((vertex, at) => line(vertex, cycle[at + n / 2])) };
  }
  return null;
}

/** The centre of an even regular ring lies on each of its diameters (`regular.diameter-incidence`). */
function appendCentreOnDiameter(s: MetricSpine, point: string, diameter: LineRef): boolean {
  const ring = centreDiameters(s, point);
  if (!ring || !ring.diameters.some((known) => sameCarrier(known, diameter)) || s.centre(ring.cycle) !== point) return false;
  s.add({ kind: 'regular.diameter-incidence', cycle: ring.cycle, centre: point, diameter }, [
    { kind: 'regular-polygon', cycle: ring.cycle },
    { kind: 'polygon-centre', point, cycle: ring.cycle },
  ]);
  s.registerMembership(point, { kind: 'line', line: diameter });
  return true;
}

/** The centre of an even regular ring lies in a plane that contains one of its diameters. */
function appendCentreInPlane(s: MetricSpine, point: string, plane: string): boolean {
  const ring = centreDiameters(s, point);
  if (!ring) return false;
  for (const diameter of ring.diameters) {
    const attempt = (t: MetricSpine) => {
      if (
        !appendCentreOnDiameter(t, point, diameter) ||
        !diameter.every((end) => ensureMember(t, end, plane)) ||
        !t.contained(diameter, plane)
      )
        return false;
      t.add({ kind: 'incidence.point-on-contained-line', point, line: diameter, plane }, [
        onLine(point, diameter),
        { kind: 'line-in-plane', line: diameter, plane },
      ]);
      t.registerMembership(point, { kind: 'plane', plane });
      return true;
    };
    if (s.commit(attempt)) return true;
  }
  return false;
}

/** The point is on the line: proved directly, or as the centre of a regular ring on one of its diameters. */
export function ensureOnLine(s: MetricSpine, point: string, carrier: LineRef): boolean {
  return s.membership(point, { kind: 'line', line: carrier }) || appendCentreOnDiameter(s, point, carrier);
}

/** The point is in the plane: proved directly, through the points it divides, or as a coplanar point of the triple's plane. */
export function ensureMember(s: MetricSpine, point: string, plane: string): boolean {
  if (s.membership(point, { kind: 'plane', plane })) return true;
  if (appendCentreInPlane(s, point, plane)) return true;
  const division = s.division(point);
  if (division && division.a !== division.b)
    return [division.a, division.b].every((parent) => ensureMember(s, parent, plane)) && s.membership(point, { kind: 'plane', plane });
  return appendCoplanarMembership(s, point, plane);
}

/** The line lies in the plane, using coplanar points of the plane beyond its triple. */
export function containedIn(s: MetricSpine, carrier: LineRef, plane: string): boolean {
  return carrier.every((point) => ensureMember(s, point, plane)) && s.contained(carrier, plane);
}

/** A line perpendicular to a plane, parallel to one the figure's definition makes perpendicular to it. */
export function appendParallelNormal(s: MetricSpine, target: LineRef, plane: string): boolean {
  if (!given(s, target)) return false;
  return cheapest(s, parallelLines(s, target), (t, known) => {
    if (!t.definedNormal(known, plane) || !provedParallel(t, known, target)) return false;
    t.add({ kind: 'perpendicular.parallel-normal', line: line(...target), normal: line(...known), plane }, [
      parallelDemand(known, target),
      { kind: 'line-perp-plane', line: known, plane },
    ]);
    return true;
  });
}

/** A line perpendicular to two intersecting lines of the plane. */
export function appendTwoDirectionsNormal(s: MetricSpine, target: LineRef, plane: string): boolean {
  const triple = planeTriple(s, plane);
  if (!triple || !given(s, target)) return false;
  const index = s.index;
  if (!normalToPlane(s, target, triple)) return false;
  // One line of the plane per direction through its index points, named by its two most natural points: given points,
  // then edge midpoints, then centres.
  const members = index.pointsIn(triple),
    roles: (readonly [string, string])[] = [],
    covered: LineRef[] = [];
  for (let i = 0; i < members.length; i++)
    for (let j = i + 1; j < members.length; j++) {
      if (covered.some((known) => index.onLine(known).includes(members[i]) && index.onLine(known).includes(members[j]))) continue;
      const along = index.onLine(line(members[i], members[j])),
        [first, second] = naturalOrder(s, along);
      covered.push(line(first, second));
      roles.push([first, second]);
    }
  const lineOf = (t: MetricSpine, [from, to]: readonly [string, string]): LineRef | null => {
    const a = t.indexPoint(from),
      b = t.indexPoint(to);
    return a && b ? line(a, b) : null;
  };
  return nested(s, () => {
    // The first two lines, in index order, that are perpendicular to the target and cross at an index point.
    const proved: (readonly [string, string])[] = [];
    for (const role of roles.slice(0, 2 * ROLES)) {
      if (!spend(s)) break;
      const { value } = s.probe((fork) => {
        const carrier = lineOf(fork, role);
        return !!carrier && fork.orthogonal(target, carrier) && containedIn(fork, carrier, plane);
      });
      if (!value) continue;
      for (const known of proved) {
        const onKnown = index.onLine(line(...known)),
          crossing = index.onLine(line(...role)).find((point) => onKnown.includes(point));
        if (crossing === undefined) continue;
        const point = s.indexPoint(crossing),
          one = lineOf(s, known),
          two = lineOf(s, role);
        if (!point || !one || !two || !s.orthogonal(target, one) || !s.orthogonal(target, two)) return false;
        if (![one, two].every((carrier) => containedIn(s, carrier, plane) && ensureOnLine(s, point, carrier))) return false;
        for (const [a, b] of [
          [one, two],
          [two, one],
        ] as const)
          s.add({ kind: 'perpendicular.two-directions', line: line(...target), first: a, second: b, plane, intersection: point }, [
            orthogonal(target, one),
            orthogonal(target, two),
            { kind: 'line-in-plane', line: one, plane },
            { kind: 'line-in-plane', line: two, plane },
            onLine(point, one),
            onLine(point, two),
          ]);
        return true;
      }
      proved.push(role);
    }
    return false;
  });
}

/** Both diagonals of a square ring (a stated square, a square box face, a section square of the octahedron). */
function squareDiagonals(s: MetricSpine, first: LineRef, second: LineRef): boolean {
  for (const { cycle, square } of s.structure.rings) {
    if (!square || cycle.length !== 4) continue;
    const [a, b, c, d] = cycle;
    if (!((sameCarrier(first, [a, c]) && sameCarrier(second, [b, d])) || (sameCarrier(first, [b, d]) && sameCarrier(second, [a, c]))))
      continue;
    s.add({ kind: 'square.diagonal-directions', square: cycle as unknown as Square }, [
      { kind: 'square', cycle: cycle as unknown as Square },
    ]);
    return true;
  }
  return false;
}

/** The median of an isosceles triangle onto the midpoint of the base is perpendicular to it. */
function isoscelesMedian(s: MetricSpine, first: LineRef, second: LineRef): boolean {
  const index = s.index;
  for (const [base, median] of [
    [first, second],
    [second, first],
  ] as const) {
    if (!base.every((point) => index.position(point)) || !median.every((point) => index.position(point))) continue;
    const midpoint = index.midpoint(...base);
    // The midpoint may be named by another pair of points (the centre of a square is the midpoint of either diagonal): the
    // median ends in the point that is the midpoint of this base.
    const centre = midpoint ? index.position(midpoint) : null;
    const foot = centre ? median.find((point) => vEq(index.position(point)!, centre)) : undefined;
    if (!foot) continue;
    const vertex = median.find((point) => point !== foot)!,
      [apex, a, b] = [vertex, ...base].map((point) => index.position(point));
    if (!apex || !a || !b || !radEq(vLenSq(vSub(apex, a)), vLenSq(vSub(apex, b)))) continue;
    const proved = (t: MetricSpine) => {
      const point = t.snapshot.points[foot] ? foot : t.indexPoint(foot);
      const ends = point ? t.division(point) : null;
      return !!point && !!ends && sameCarrier(line(ends.a, ends.b), base) && appendIsoscelesAltitude(t, vertex, point, base[0], base[1]);
    };
    if (s.commit(proved)) return true;
  }
  return false;
}

/**
 * Two chords of a regular ring that are perpendicular: a chord parallel to the second one (`regular.parallel-chords`)
 * leaves a vertex of the first at a right angle on a diameter (`regular.inscribed-right-angle`).
 */
function ringChords(s: MetricSpine, first: LineRef, second: LineRef): boolean {
  for (const { cycle, stated } of s.structure.rings) {
    const n = cycle.length;
    if (!stated || ![6, 8, 12].includes(n) || ![...first, ...second].every((point) => cycle.includes(point))) continue;
    for (const [chord, other] of [
      [first, second],
      [second, first],
    ] as const)
      for (const vertex of chord) {
        const along = chord.find((end) => end !== vertex)!,
          antipode = cycle[(cycle.indexOf(along) + n / 2) % n];
        if (antipode === vertex) continue;
        const support = line(vertex, antipode),
          [a, b, c, d] = [...support, ...other].map((id) => s.index.position(id));
        if (sameCarrier(support, other) || !a || !b || !c || !d || !vParallel(vSub(b, a), vSub(d, c))) continue;
        const attempt = (t: MetricSpine) => {
          if (!provedParallel(t, support, other) || !inscribedRightAngle(t, chord, support)) return false;
          t.add({ kind: 'parallel.perpendicular-transfer', first: support, second: other, normal: line(...chord) }, [
            parallelDemand(support, other),
            orthogonal(support, chord),
          ]);
          return true;
        };
        if (s.commit(attempt)) return true;
      }
  }
  return false;
}

/** The angle at a vertex of a regular ring subtending a diameter is right. */
function inscribedRightAngle(s: MetricSpine, first: LineRef, second: LineRef): boolean {
  const vertex = first.find((point) => second.includes(point));
  if (!vertex || sameCarrier(first, second)) return false;
  const ends = [first, second].map((carrier) => carrier.find((point) => point !== vertex)!) as [string, string];
  for (const { cycle, stated } of s.structure.rings) {
    const n = cycle.length,
      [i, j] = ends.map((end) => cycle.indexOf(end));
    if (!stated || ![4, 6, 8, 12].includes(n) || !cycle.includes(vertex) || i < 0 || j < 0 || Math.abs(i - j) !== n / 2) continue;
    s.add({ kind: 'regular.inscribed-right-angle', cycle, diameter: line(...ends), vertex }, [{ kind: 'regular-polygon', cycle }]);
    return true;
  }
  return false;
}

/** The line is perpendicular to a plane through the other: a justified normal and a line contained in the plane. */
function orthogonalViaPlane(s: MetricSpine, first: LineRef, second: LineRef): boolean {
  for (const [normal, inPlane] of [
    [first, second],
    [second, first],
  ] as const) {
    if (!given(s, normal) || !given(s, inPlane)) continue;
    const planes = planesThrough(s, inPlane, (triple) => normalToPlane(s, normal, triple));
    const done = cheapest(s, planes, (t, triple) => {
      const plane = carrierOf(t, triple);
      if (!plane || !t.normal(normal, plane) || !containedIn(t, inPlane, plane)) return false;
      t.add({ kind: 'perpendicular.plane-direction', normal, line: inPlane, plane }, [
        { kind: 'line-perp-plane', line: normal, plane },
        { kind: 'line-in-plane', line: inPlane, plane },
      ]);
      return true;
    });
    if (done) return true;
  }
  return false;
}

/** The theorem of three perpendiculars: an inclined line through a point of a line of the plane, with a perpendicular projection. */
export function threePerpendiculars(s: MetricSpine, first: LineRef, second: LineRef): boolean {
  const meeting = first.find((point) => second.includes(point));
  if (!meeting || sameCarrier(first, second)) return false;
  const index = s.index;
  for (const [inclined, carrier] of [
    [first, second],
    [second, first],
  ] as const) {
    const point: string = inclined.find((end) => end !== meeting)!;
    if (!s.base.points[point] || !given(s, carrier)) continue;
    const planes = planesThrough(s, carrier, (triple) => {
      const foot = index.foot(point, triple);
      return !!foot && foot !== point && foot !== meeting;
    });
    const done = nested(s, () =>
      cheapest(s, planes, (t, triple) => {
        const plane = carrierOf(t, triple),
          projection = plane ? t.foot(point, plane) : null;
        if (!plane || !projection || projection === meeting || !containedIn(t, carrier, plane)) return false;
        if (!t.orthogonal([projection, meeting], carrier) || !ensureOnLine(t, meeting, carrier)) return false;
        t.add({ kind: 'projection.foot-line', point: projection, line: carrier, foot: meeting }, [
          onLine(meeting, carrier),
          orthogonal([projection, meeting], carrier),
        ]);
        t.add({ kind: 'perpendicular.three', point, projection, foot: meeting, plane, line: carrier }, [
          { kind: 'foot-plane', point, plane, foot: projection },
          { kind: 'in-plane', point: projection, plane },
          { kind: 'line-in-plane', line: carrier, plane },
          { kind: 'foot-line', point: projection, line: carrier, foot: meeting },
        ]);
        return true;
      }),
    );
    if (done) return true;
  }
  return false;
}

/** A line parallel to the first one and perpendicular to the second transfers the right angle. */
function parallelTransfer(s: MetricSpine, first: LineRef, second: LineRef): boolean {
  for (const [carrier, other] of [
    [first, second],
    [second, first],
  ] as const) {
    if (!given(s, carrier)) continue;
    const done = nested(s, () =>
      cheapest(
        s,
        coplanarFirst(
          s,
          other,
          parallelLines(s, carrier).filter((support) => !sameCarrier(support, other)),
        ),
        (t, support) => {
          if (!t.orthogonal(support, other) || !provedParallel(t, support, carrier)) return false;
          t.add({ kind: 'parallel.perpendicular-transfer', first: line(...support), second: line(...carrier), normal: line(...other) }, [
            parallelDemand(support, carrier),
            orthogonal(support, other),
          ]);
          return true;
        },
      ),
    );
    if (done) return true;
  }
  return false;
}

/**
 * Two lines that exact positions show perpendicular, proved in the teacher's order: a planar right angle (square
 * diagonals, an inscribed angle on a diameter), a justified normal of a plane through the other line, three
 * perpendiculars, a parallel transfer. The converse of Pythagoras stays with the callers that want it.
 */
export function appendStructuralOrthogonal(s: MetricSpine, first: LineRef, second: LineRef): boolean {
  const ends = [...first, ...second].map((point) => resolvePoint(s.snapshot, point));
  if (ends.some((end) => !end)) return false;
  const [a, b, c, d] = ends as NonNullable<(typeof ends)[number]>[];
  if (!radIsZero(vDot(vSub(b, a), vSub(d, c)))) return false;
  first = line(...first);
  second = line(...second);
  const owner = !s.techniqueBudget;
  if (owner) s.techniqueBudget = { left: PROBES };
  try {
    return structuralOrthogonal(s, first, second);
  } finally {
    if (owner) s.techniqueBudget = null;
  }
}

function structuralOrthogonal(s: MetricSpine, first: LineRef, second: LineRef): boolean {
  const known = unprovable.get(s.base) ?? new Set<string>(),
    pair = stableKey([first, second].sort((x, y) => compare(key(x), key(y))));
  unprovable.set(s.base, known);
  if (known.has(pair)) return false;
  // The techniques that search roles by proving perpendicularity run only at the top of a claim.
  const techniques = [
    squareDiagonals,
    inscribedRightAngle,
    ringChords,
    isoscelesMedian,
    ...(s.techniqueDepth === 0 ? [orthogonalViaPlane, threePerpendiculars, parallelTransfer] : []),
  ];
  const proved = techniques.some((technique) => {
    // Each technique has its own allowance of probes.
    if (s.techniqueBudget) s.techniqueBudget.left = PROBES;
    return s.guarded((t) => technique(t, first, second));
  });
  // A failure with the full nesting available and no other claim open stays a failure for this figure.
  if (!proved && !s.rules && s.techniqueDepth === 0 && s.openOrthogonals === 1) known.add(pair);
  return proved;
}
