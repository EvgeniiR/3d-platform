/**
 * Shared school constructions of an orthogonal projection onto a plane. Exact positions only select witnesses;
 * every incidence, perpendicularity and length is a demanded theorem, never a coordinate comparison.
 */
import { radIsZero } from '../../math/rad';
import { vDot, vSub } from '../../math/vec3';
import { holds, resolvePlane, resolvePoint } from '../claim/truth';
import { planeTriple } from '../claim/planes';
import type { Cycle, LineRef, ProofSnapshot, RuleBinding, Triple } from '../claim/types';
import { stableKey } from '../claim/identity';
import { figureCapabilities } from '../rules/figureCapabilities';
import { verticalSides } from './nativeMetric';
import { figureStructure } from './structure/figureStructure';
import { DistanceComposition } from './distanceComposition';
import { MetricSpine, lengthDemand, metricLine, orthogonalDemand } from './metricDemands';
import type { ClaimDemand } from './demandTypes';

const length = lengthDemand,
  line = metricLine,
  orthogonal = orthogonalDemand;
const on = (point: string, carrier: LineRef): ClaimDemand => ({ kind: 'on-line', point, line: carrier });
const member = (point: string, plane: string): ClaimDemand => ({ kind: 'in-plane', point, plane });
const normal = (carrier: LineRef, plane: string): ClaimDemand => ({ kind: 'line-perp-plane', line: carrier, plane });
const contained = (carrier: LineRef, plane: string): ClaimDemand => ({ kind: 'line-in-plane', line: carrier, plane });

/** A theorem-demand-backed planning witness; original replay, not this inventory, establishes its premises. */
export interface PlanarAltitude {
  readonly point: string;
  readonly line: LineRef;
  readonly foot: string;
  /** The original requested producer, retained as a locator until concrete evidence is extracted. */
  readonly producer: RuleBinding;
  readonly projection: Extract<ClaimDemand, { kind: 'foot-line' }>;
  readonly premises: readonly [ClaimDemand, ClaimDemand, ClaimDemand];
}
const sameCarrier = (first: LineRef, second: LineRef) => stableKey(line(...first)) === stableKey(line(...second));
function altitudeWitness(point: string, edge: LineRef, foot: string, producer: RuleBinding): PlanarAltitude {
  edge = line(...edge);
  return {
    point,
    line: edge,
    foot,
    producer,
    projection: { kind: 'foot-line', point, line: edge, foot },
    premises: [on(foot, edge), orthogonal([point, foot], edge), length(point, foot)],
  };
}

/** Reuse only an exact point/carrier request in this spine; coincident definitions never identify a witness. */
export function planarAltitudeRequests(s: MetricSpine, point: string, edge: LineRef): readonly PlanarAltitude[] {
  edge = line(...edge);
  return s.demands.flatMap(({ binding }) => {
    if (
      (binding.kind !== 'construction.foot-line' && binding.kind !== 'projection.foot-line') ||
      binding.point !== point ||
      !sameCarrier(binding.line, edge) ||
      binding.foot === point
    )
      return [];
    return [altitudeWitness(point, edge, binding.foot, binding)];
  });
}
/** Realize a retained request on an isolated attempt; its metric and incidence still need ordinary evidence. */
export function retainedPlanarAltitude(s: MetricSpine, point: string, edge: LineRef): PlanarAltitude | null {
  for (const request of planarAltitudeRequests(s, point, edge)) {
    const binding = request.producer;
    if (binding.kind !== 'construction.foot-line' && binding.kind !== 'projection.foot-line') continue;
    if (s.rules && !s.rules.has(binding.kind)) continue;
    const retained = s.commitValue(
      (t) => {
        const foot = binding.foot;
        if (binding.kind === 'construction.foot-line') {
          const definition = t.snapshot.points[foot]?.definition;
          if (definition?.kind !== 'foot-line' || definition.point !== point || !sameCarrier(definition.line, edge) || !t.construct(foot))
            return null;
          // These are cooutputs of the retained constructor, not fresh incidence deductions.
          t.registerMembership(foot, { kind: 'line', line: line(...edge) });
        } else if (!t.membership(foot, { kind: 'line', line: line(...edge) })) return null;
        if (!t.ensureLength(point, foot)) return null;
        return request;
      },
      { supported: true },
    );
    if (retained) return retained;
  }
  return null;
}

/** Reuse a retained altitude, or request an endpoint altitude or isosceles median on one isolated spine. */
export function planarAltitude(s: MetricSpine, point: string, edge: LineRef): PlanarAltitude | null {
  // A line is unordered; construction, projection and reuse share the original proposer's carrier key.
  edge = line(...edge);
  const retained = retainedPlanarAltitude(s, point, edge);
  if (retained) return retained;
  return s.commitValue(
    (t) => {
      const foot = triangleFootAttempt(t, point, edge);
      if (!foot || !t.ensureLength(point, foot)) return null;
      return retainedPlanarAltitude(t, point, edge);
    },
    { supported: true },
  );
}

/** Compatibility façade for consumers that need only the chosen, theorem-backed point. */
export function triangleFoot(s: MetricSpine, point: string, edge: LineRef): string | null {
  return planarAltitude(s, point, edge)?.foot ?? null;
}

function triangleFootAttempt(s: MetricSpine, point: string, edge: LineRef): string | null {
  if (![edge, [point, edge[0]], [point, edge[1]]].every(([a, b]) => s.ensureLength(a, b))) return null;
  for (const foot of edge)
    if (holds(s.snapshot, { kind: 'foot-line', point, line: edge, foot })) {
      const other = edge.find((p) => p !== foot)!;
      if (!s.orthogonal(line(point, foot), edge))
        s.add({ kind: 'metric.pythagoras-converse', at: foot, a: line(point, other)[0], b: line(point, other)[1] }, [
          length(foot, point),
          length(foot, other),
          length(point, other),
        ]);
      if (!s.membership(foot, { kind: 'line', line: edge })) return null;
      s.add({ kind: 'projection.foot-line', point, line: edge, foot }, [
        { kind: 'on-line', point: foot, line: edge },
        orthogonal([point, foot], edge),
      ]);
      return foot;
    }
  const midpoint = s.addAux({ kind: 'midpoint', a: edge[0], b: edge[1] }, 'M');
  if (!holds(s.snapshot, { kind: 'foot-line', point, line: edge, foot: midpoint })) return null;
  if (!s.construct(midpoint) || !s.membership(midpoint, { kind: 'line', line: edge })) return null;
  s.add({ kind: 'metric.isosceles-altitude', vertex: point, a: edge[0], b: edge[1], midpoint }, [
    s.division(midpoint)!,
    length(point, edge[0]),
    length(point, edge[1]),
    length(...edge),
  ]);
  s.registerLength(point, midpoint);
  s.add({ kind: 'projection.foot-line', point, line: edge, foot: midpoint }, [
    { kind: 'on-line', point: midpoint, line: edge },
    orthogonal([point, midpoint], edge),
  ]);
  return midpoint;
}

/** One proved projection: the plan owns the demands, `foot` is the projection of `point` onto `plane`. */
export interface PlaneProjection {
  readonly plan: DistanceComposition;
  readonly point: string;
  readonly plane: string;
  readonly foot: string;
  /** The ring plane that holds `point`, and the trace of `plane` in it. */
  readonly ring: Cycle;
  readonly trace: LineRef;
  /** How the perpendicular was proved, for recipe naming only. */
  readonly via: 'axial-plane' | 'section-translation';
}

interface Frame {
  readonly ring: Cycle;
  /** Lines perpendicular to the ring's plane, one per ring vertex (or the pyramid axis). */
  readonly axes: readonly { readonly axis: LineRef; readonly anchor: string | 'centre' }[];
}

function frames(base: ProofSnapshot): readonly Frame[] {
  const sides = verticalSides(base);
  if (sides)
    return [
      { ring: sides.bottom, axes: sides.bottom.map((p, i) => ({ axis: line(p, sides.top[i]), anchor: p })) },
      { ring: sides.top, axes: sides.top.map((p, i) => ({ axis: line(p, sides.bottom[i]), anchor: p })) },
    ];
  // The axis of a pyramid is named by its apex and the centre of the base, which the caller constructs.
  return figureStructure(base.figure).normals.flatMap((n) =>
    n.source === 'pyramid-axis' ? [{ ring: n.ring, axes: [{ axis: n.line, anchor: 'centre' as const }] }] : [],
  );
}

/**
 * Planes that contain a perpendicular to the ring plane (vertical sections of prisms, boxes and the pyramid axis plane):
 * the foot of a ring vertex on the trace of the plane in the ring plane is perpendicular both to the trace and to the
 * axis, hence to the plane. Every alternative trace/axis pair is a separate plan.
 */
export function axialProjections(base: ProofSnapshot, point: string, plane: string): readonly PlaneProjection[] {
  const target = resolvePlane(base, plane),
    triple = planeTriple(base, plane),
    f = figureCapabilities(base.figure);
  if (!target || !triple || !f) return [];
  const on = (snapshot: ProofSnapshot, id: string) => {
    const position = resolvePoint(snapshot, id);
    return !!position && radIsZero(vDot(vSub(position, target.point), target.normal));
  };
  if (on(base, point)) return [];
  const found: PlaneProjection[] = [];
  for (const frame of frames(base)) {
    // A vertex of the ring, or a point of a ring side given by its division.
    const division = base.points[point]?.definition;
    const inRing =
      frame.ring.includes(point) ||
      ((division?.kind === 'midpoint' || division?.kind === 'division') && [division.a, division.b].every((id) => frame.ring.includes(id)));
    if (!inRing) continue;
    const inside = frame.ring.filter((id) => on(base, id));
    if (inside.length < 2) continue;
    const trace = line(inside[0], inside[1]);
    for (const { axis: template, anchor } of frame.axes) {
      const plan = new DistanceComposition(base),
        m = plan.metric;
      let axis = template,
        crossing: string;
      if (f.kind === 'regular-pyramid') {
        // The centre is the midpoint of the trace when the trace is a diagonal of the base.
        const [t0, t1] = trace;
        if (frame.ring.indexOf(t0) >= 0 && Math.abs(frame.ring.indexOf(t0) - frame.ring.indexOf(t1)) === frame.ring.length / 2)
          m.construct(m.addAux({ kind: 'midpoint', a: t0, b: t1 }, 'O'));
        crossing = m.centre(frame.ring);
        axis = line(f.apex, crossing);
      } else if (typeof anchor === 'string' && trace.includes(anchor)) crossing = anchor;
      else continue;
      if (!axis.every((id) => on(plan.snapshot, id)) || !on(plan.snapshot, crossing) || trace.includes(point)) continue;
      const beta = m.carrier([frame.ring[0], frame.ring[1], frame.ring[2]]);
      if (
        ![...trace, ...axis, crossing].every((id) => plan.membership(id, plane)) ||
        !m.ensureLength(...trace) ||
        !(f.kind === 'regular-pyramid' ? m.pyramidHeight(crossing) : m.ensureLength(...axis))
      )
        continue;
      const foot = triangleFoot(m, point, trace) ?? plan.measuredFoot(point, trace);
      if (!foot || foot === point) continue;
      const perpendicular = line(point, foot);
      // The axis is perpendicular to every line of the ring plane, in particular to the dropped perpendicular.
      if (!m.orthogonal(axis, perpendicular)) {
        if (!plan.membership(foot, beta) || !plan.lineIn(perpendicular, beta) || !m.ensureLength(...perpendicular)) continue;
        m.add({ kind: 'perpendicular.plane-direction', normal: axis, line: perpendicular, plane: beta }, [
          normal(axis, beta),
          contained(perpendicular, beta),
        ]);
      }
      if (!plan.twoDirections(perpendicular, trace, axis, plane, crossing) || !plan.membership(foot, plane)) continue;
      m.add({ kind: 'projection.foot-plane', point, plane, foot }, [member(foot, plane), normal(perpendicular, plane)]);
      found.push({ plan, point, plane, foot, ring: frame.ring, trace, via: 'axial-plane' });
    }
  }
  return found;
}

/**
 * The point and the third plane point drop perpendiculars to the side `ab` of the triple, a translation brings the second one
 * into the plane of the first, and the foot on the common trace of that section is perpendicular to the plane.
 */
export function sectionProjection(
  base: ProofSnapshot,
  point: string,
  plane: string,
  triple: Triple,
  /** The lengths the translation step determines are registered for the caller's later measurements. */
  registerLengths = false,
): (PlaneProjection & { readonly generic: boolean }) | null {
  const plan = new DistanceComposition(base),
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
    // The three theorems above determine these lengths: |FK| = |EC|, |CK| = |EF| and the leg |KP|.
    if (registerLengths) {
      m.registerLength(f, k);
      m.registerLength(c, k);
      m.registerLength(point, k);
    }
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
  if (!plan.membership(h, plane)) return null;
  m.add({ kind: 'projection.foot-plane', point, plane, foot: h }, [member(h, plane), normal(metricLine(point, h), plane)]);
  return { plan, point, plane, foot: h, ring: [], trace: edge, via: 'section-translation', generic };
}
