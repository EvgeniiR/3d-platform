/** Reusable school constructions selected by exact geometry and proved by typed requests. */
import { RAD_ONE, RAD_ZERO, radEq, radSub } from '../../math/rad';
import { planeAnchors, planeDependencies } from '../claim/planes';
import { incidenceReplaceCarrier } from '../rules/parallelProjection';
import { sectionParallelMembership } from '../rules/sectionIncidence';
import { factKey, stableKey } from '../claim/identity';
import type { Claim, Cycle, LineRef, RuleBinding } from '../claim/types';
import type { ClaimDemand } from './demandTypes';
import { definitionBox, definitionPrism } from '../rules/definitionBoxPrism';
import { definitionGeneralBase, definitionGeneralExtrusion } from '../rules/generalDefinitions';
import { directedScaleValue } from '../rules/sectionRatios';
import { sectionParallelogram } from '../rules/sectionShapes';
import { regularParallelChords } from '../rules/parallelProperties';
import { figureVertices } from '../claim/sectionTruth';
import { MetricSpine, lengthDemand as length, metricLine as line, orthogonalDemand as orthogonal } from './metricDemands';

export const parallelDemand = (first: LineRef, second: LineRef): ClaimDemand => ({ kind: 'parallel-directions', first, second });
const onLine = (point: string, line: LineRef): Extract<Claim, { kind: 'on-line' }> => ({ kind: 'on-line', point, line });
const key = (carrier: LineRef) => stableKey(line(...carrier));

/** Equal directed edge divisions transport a chord and its length without another point. */
export function appendPrismDivisionTransfers(s: MetricSpine, points: Cycle): void {
  const f = s.base.figure;
  if (f?.kind !== 'regular-prism' && f?.kind !== 'box' && f?.kind !== 'general-prism') return;
  const bottom = f.kind === 'general-prism' ? f.base.cycle : f.bottom;
  const divisions = points.flatMap((point) => {
    const d = s.division(point);
    if (!d) return [];
    const at = bottom.findIndex((a, i) => [a, f.top[i]].every((id) => [d.a, d.b].includes(id)));
    if (at < 0) return [];
    return [{ ...d, a: bottom[at], b: f.top[at], t: d.a === bottom[at] ? d.t : radSub(RAD_ONE, d.t) }];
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
    const binding = { kind: rule.id, source: 'figure' } as RuleBinding;
    const checked = rule.check(s.snapshot, binding, []);
    if (!checked) continue;
    s.add(binding);
    for (const fact of checked.outputs)
      if (fact.kind === 'parallel-directions' || fact.kind === 'equal-directed-segments') relations.push([fact.first, fact.second]);
  }
  const f = s.base.figure;
  const rings = f?.kind === 'regular-prism' ? [f.bottom, f.top] : f?.kind === 'regular-pyramid' ? [f.base] : [];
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
    const binding = { kind: rule.id, source: 'figure' } as RuleBinding;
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
  if (s.base.figure?.kind === 'box' || s.base.figure?.kind === 'regular-prism') {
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
  const f = s.base.figure;
  const rings = f?.kind === 'regular-prism' ? [f.bottom, f.top] : f?.kind === 'regular-pyramid' ? [f.base] : [];
  for (const cycle of rings) {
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
  const f = s.base.figure;
  if (f?.kind !== 'regular-prism' && f?.kind !== 'box') return null;
  if (
    cycle.includes(point) ||
    (s.division(point) &&
      s.division(point)!.a !== s.division(point)!.b &&
      [s.division(point)!.a, s.division(point)!.b].every((p) => cycle.includes(p)))
  )
    return s.membership(point, { kind: 'plane', plane }) ? point : null;
  const bottomTarget = cycle.every((p) => f.bottom.includes(p));
  const from = bottomTarget ? f.top : f.bottom,
    target = bottomTarget ? f.bottom : f.top;
  let at = from.indexOf(point);
  const d = s.division(point);
  if (at < 0 && d) at = f.bottom.findIndex((a, i) => [d.a, d.b].every((p) => [a, f.top[i]].includes(p)));
  if (at < 0) return null;
  const foot = target[at],
    normal = line(f.bottom[at], f.top[at]),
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
  const f = s.base.figure;
  if (f?.kind !== 'regular-prism' && f?.kind !== 'box') return false;
  for (const cycle of [f.bottom, f.top]) {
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
