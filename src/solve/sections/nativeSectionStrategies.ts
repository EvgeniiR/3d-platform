/** Finite native cut inventories request proofs; topology never supplies a section fact. */
import { compare, factKey, immutable, stableKey } from '../claim/identity';
import type { Cycle, LineRef, Placement, Triple } from '../claim/types';
import type { ClaimDemand } from '../planning/demandTypes';
import { metricLine, MetricSpine } from '../planning/metricDemands';
import { sectionNativeFaces } from '../rules/sectionIncidence';
import { SECTION_AUTHORITY, sectionCapability } from '../rules/sectionSources';
import type { SectionPlanner, SectionTraceEvent } from './types';

const member = (point: string, plane: string): Extract<ClaimDemand, { kind: 'in-plane' }> => ({ kind: 'in-plane', point, plane });
const parallel = (first: LineRef, second: LineRef): ClaimDemand => ({ kind: 'parallel-directions', first, second });
const contained = (line: LineRef, plane: string): ClaimDemand => ({ kind: 'line-in-plane', line, plane });
const direction = (line: LineRef, plane: string): ClaimDemand => ({ kind: 'direction-in-plane', line, plane });
const sameCycle = (a: Cycle, b: Cycle) => factKey({ kind: 'convex-polygon', cycle: a }) === factKey({ kind: 'convex-polygon', cycle: b });
const edgeIn = (edge: LineRef, cycle: Cycle) =>
  cycle.some((p, i) => stableKey(metricLine(p, cycle[(i + 1) % cycle.length])) === stableKey(metricLine(...edge)));

/** The first supported native face supplies a separating plane, independent of area. */
function separation(s: MetricSpine, triangle: Triple): boolean {
  if (!s.base.figure) return false;
  for (const face of sectionNativeFaces(s.base.figure)) {
    const support = (p: string) =>
      face.includes(p) || (!!s.division(p) && [s.division(p)!.a, s.division(p)!.b].every((v) => face.includes(v)));
    const inside = triangle.filter(support);
    if (inside.length !== 2) continue;
    const outside = triangle.find((p) => !inside.includes(p))!,
      share = s.division(outside);
    if (share && face.includes(share.a) === face.includes(share.b)) continue;
    const plane = s.carrier([face[0], face[1], face[2]]);
    s.add({ kind: 'section.native-face', cycle: face, plane });
    for (const point of inside) {
      const d = s.division(point);
      if (d) s.add({ kind: 'incidence.affine', point, carrier: { kind: 'plane', plane } }, [d, member(d.a, plane), member(d.b, plane)]);
    }
    if (share) {
      const a = face.includes(share.a) ? share.a : share.b,
        b = a === share.a ? share.b : share.a;
      s.add({ kind: 'position.native-outside', point: b, plane, face });
      s.add({ kind: 'position.division-outside', point: outside, a, b, plane }, [
        share,
        member(a, plane),
        { kind: 'not-in-plane', point: b, plane },
      ]);
    } else s.add({ kind: 'position.native-outside', point: outside, plane, face });
    s.add({ kind: 'incidence.noncollinear-plane', triangle: [inside[0], inside[1], outside], plane }, [
      ...inside.map((p) => member(p, plane)),
      { kind: 'not-in-plane', point: outside, plane },
    ]);
    return true;
  }
  return false;
}

/** No all-point triples: at most four corners and their native incident faces. */
export const nativeSectionCorners: SectionPlanner = ({ base, context, question, route }) => {
  const cap = sectionCapability(base);
  if (
    cap?.family !== 'native-section' ||
    !base.figure ||
    !SECTION_AUTHORITY.validate(base) ||
    !['synthetic', 'traces'].includes(context.method) ||
    route ||
    base.section?.plane !== question.plane ||
    base.section.kind !== question.kind
  )
    return [];
  const s = new MetricSpine(base),
    native = sectionNativeFaces(base.figure),
    vertices = new Set(native.flat()),
    alpha = question.plane;
  const proposed = cap.cycle;
  if (proposed.length < 3 || proposed.length > 4 || new Set(proposed).size !== proposed.length) return [];
  for (const p of cap.anchors) if (!s.construct(p)) return [];
  s.add({ kind: 'section.plane-definition', plane: alpha }, s.evidence(cap.anchors));
  const missing = proposed.filter((p) => !cap.anchors.includes(p));
  if (missing.length > 1) return [];
  if (missing.length && cap.orbit !== 'octahedron-central-square') {
    const point = missing[0],
      i = proposed.indexOf(point);
    // Each admitted rectangle has a pair of opposite native edges. Their original
    // definition proves parallelism; the opposite edge's endpoints are original anchors.
    const choices = [1, -1]
      .map((step) => {
        const through = proposed[(i + step + 4) % 4];
        const others = proposed.filter((p) => p !== point && p !== through);
        return { through, edge: [point, through] as LineRef, opposite: [others[0], others[1]] as LineRef };
      })
      .filter((c) => native.some((f) => edgeIn(c.edge, f)) && native.some((f) => edgeIn(c.opposite, f)));
    const choice = choices[0];
    if (!choice) return [];
    const carrier = metricLine(...choice.opposite);
    s.add(
      { kind: 'incidence.line-in-plane', line: carrier, plane: alpha },
      carrier.map((p) => member(p, alpha)),
    );
    s.add({ kind: 'section.direction-contained', line: carrier, plane: alpha }, [contained(carrier, alpha)]);
    // Parallel facts preserve the definition's directed spelling; both finite spellings
    // request the same direction, and the original proposer chooses its actual one.
    for (const d of [choice.opposite, [choice.opposite[1], choice.opposite[0]] as LineRef])
      s.add({ kind: 'section.parallel-membership', point, through: choice.through, direction: d, plane: alpha }, [
        member(choice.through, alpha),
        parallel([choice.through, point], d),
        direction(carrier, alpha),
      ]);
  }
  // The octahedron definition already proves the fourth central-square membership
  // for a declared three-vertex plane; it does not assert the section boundary.
  const placements: Placement[] = proposed
    .filter((p) => vertices.has(p))
    .sort((a, b) => compare(factKey(member(a, alpha)), factKey(member(b, alpha))))
    .map((point) => {
      const face = native.find((f) => f.includes(point))!,
        i = face.indexOf(point);
      return { point, edge: [point, face[(i + 1) % face.length]] };
    });
  for (const point of proposed.filter((p) => !vertices.has(p))) {
    const d = s.division(point);
    if (!d || !native.some((f) => edgeIn([d.a, d.b], f)) || !s.construct(point)) return [];
    placements.push({ point, edge: [d.a, d.b] });
  }
  const support = (point: string, face: Cycle) =>
    vertices.has(point) ? face.includes(point) : placements.find((p) => p.point === point)!.edge.every((p) => face.includes(p));
  const chords = native
    .flatMap((face) => {
      const touched = proposed.filter((p) => support(p, face));
      return touched.length === 2 ? [{ edge: [touched[0], touched[1]] as LineRef, face }] : [];
    })
    .filter((chord, i, all) => all.findIndex((c) => stableKey(metricLine(...c.edge)) === stableKey(metricLine(...chord.edge))) === i);
  const cycle: string[] = [],
    faces: Cycle[] = [];
  let point = [...proposed].sort(compare)[0],
    previous: string | undefined;
  while (cycle.length < proposed.length) {
    if (cycle.includes(point)) return [];
    cycle.push(point);
    const incident = chords.filter((c) => c.edge.includes(point));
    if (incident.length !== 2) return [];
    const next = incident.find((c) => !c.edge.includes(previous ?? ''));
    if (!next) return [];
    faces.push(next.face);
    previous = point;
    point = next.edge.find((p) => p !== point)!;
  }
  if (point !== cycle[0] || !sameCycle(cycle, proposed)) return [];
  const triangle: Triple = [cycle[0], cycle[1], cycle[2]];
  if (!separation(s, triangle)) return [];
  s.add({ kind: 'section.boundary', plane: alpha, cycle, placements, faces }, [
    ...cycle.map((p) => member(p, alpha)),
    ...cycle.flatMap((p) => (s.division(p) ? [s.division(p)!] : [])),
    { kind: 'noncollinear', triangle },
  ]);
  const traceEvents: SectionTraceEvent[] = cycle.map((p, i) => {
    const target = cycle[(i + 1) % cycle.length],
      face = faces[i];
    return {
      kind: 'join',
      carrier: s.carrier([face[0], face[1], face[2]]),
      through: [p, target],
      target,
      edge: placements.find((placement) => placement.point === target)!.edge,
    };
  });
  return [
    immutable({
      id: `section.native.${cap.orbit}.corners`,
      question,
      cycle,
      auxiliaries: s.auxiliaries,
      goalCorners: [],
      planes: s.planes,
      ruleIds: [...new Set(s.demands.map((d) => d.binding.kind))],
      demands: s.demands,
      traceEvents,
    }),
  ];
};
