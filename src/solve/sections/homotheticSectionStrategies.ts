/** Finite common-apex section construction. Every share is a checked theorem demand. */
import { RAD_ONE, radEq, radMul, radSub, type Rad } from '../../math/rad';
import { auxiliaryId, compare, factKey, immutable, stableKey } from '../claim/identity';
import { planeDependencies } from '../claim/planes';
import type { Cycle, LineRef, Placement, Triple } from '../claim/types';
import type { ClaimDemand } from '../planning/demandTypes';
import { MetricSpine, metricLine as line } from '../planning/metricDemands';
import { sectionNativeFaces } from '../rules/sectionIncidence';
import { SECTION_AUTHORITY, sectionCapability } from '../rules/sectionSources';
import type { SectionPlanner, SectionTraceEvent } from './types';

type Division = Extract<ClaimDemand, { kind: 'division' }>;
const member = (point: string, plane: string): Extract<ClaimDemand, { kind: 'in-plane' }> => ({ kind: 'in-plane', point, plane });
const on = (point: string, carrier: LineRef): ClaimDemand => ({ kind: 'on-line', point, line: carrier });
const contained = (carrier: LineRef, plane: string): ClaimDemand => ({ kind: 'line-in-plane', line: carrier, plane });
const direction = (carrier: LineRef, plane: string): ClaimDemand => ({ kind: 'direction-in-plane', line: carrier, plane });
const parallel = (first: LineRef, second: LineRef): ClaimDemand => ({ kind: 'parallel-directions', first, second });
const nc = (triangle: Triple): ClaimDemand => ({ kind: 'noncollinear', triangle });
const division = (point: string, a: string, b: string, t: Rad): Division => ({ kind: 'division', point, a, b, t });
const sameLine = (a: LineRef, b: LineRef) => stableKey(line(...a)) === stableKey(line(...b));
const sides = (t: Triple): readonly LineRef[] => [
  [t[0], t[1]],
  [t[0], t[2]],
  [t[1], t[2]],
];

export const homotheticSectionCorners: SectionPlanner = ({ base, context, question, route }) => {
  const cap = sectionCapability(base),
    figure = base.figure;
  if (
    cap?.family !== 'homothetic-section' ||
    figure?.kind !== 'regular-pyramid' ||
    !SECTION_AUTHORITY.validate(base) ||
    !['synthetic', 'traces'].includes(context.method) ||
    route ||
    question.kind !== 'section' ||
    base.section?.plane !== question.plane ||
    base.section.kind !== question.kind
  )
    return [];
  const s = new MetricSpine(base),
    alpha = question.plane,
    apex = cap.apex,
    reference = cap.reference;
  const faces = sectionNativeFaces(figure),
    shares = new Map<string, Division>(),
    referenceShares = new Map<string, Division>();
  const native = new Set(faces.flat()),
    points = cap.rays.map((r) => r.given),
    events: SectionTraceEvent[] = [];
  for (const point of planeDependencies(base, alpha)) if (!s.construct(point)) return [];
  for (const point of Object.keys(base.points)) {
    const d = s.division(point);
    if (d) shares.set(point, d);
  }
  const givenAt = cap.rays.findIndex((r) => r.given !== null),
    given = points[givenAt]!;
  const seed = shares.get(given);
  if (!seed || !sameLine([seed.a, seed.b], [apex, reference[givenAt]])) return [];
  const t = seed.a === apex ? seed.t : radSub(RAD_ONE, seed.t);
  for (const [i, point] of points.entries())
    if (point) {
      const d = shares.get(point);
      if (!d || !sameLine([d.a, d.b], [apex, reference[i]]) || !radEq(d.a === apex ? d.t : radSub(RAD_ONE, d.t), t)) return [];
      referenceShares.set(point, d);
    }
  s.add({ kind: 'section.plane-definition', plane: alpha });
  function nativePlane(face: Cycle): string {
    const plane = s.carrier([face[0], face[1], face[2]]);
    s.add({ kind: 'section.native-face', cycle: face, plane });
    return plane;
  }
  function inFace(point: string, face: Cycle, plane: string): boolean {
    if (face.includes(point)) return true;
    const d = shares.get(point);
    if (!d || !face.includes(d.a) || !face.includes(d.b)) return false;
    s.add({ kind: 'incidence.affine', point, carrier: { kind: 'plane', plane } }, [d, member(d.a, plane), member(d.b, plane)]);
    return true;
  }
  function separation(triangle: Triple): Triple | null {
    for (const face of faces) {
      const supported = (p: string) =>
        face.includes(p) || (!!shares.get(p) && [shares.get(p)!.a, shares.get(p)!.b].every((q) => face.includes(q)));
      const inside = triangle.filter(supported);
      if (inside.length !== 2) continue;
      const outside = triangle.find((p) => !inside.includes(p))!,
        d = shares.get(outside);
      if (d ? face.includes(d.a) === face.includes(d.b) : !native.has(outside)) continue;
      const plane = nativePlane(face);
      if (!inside.every((p) => inFace(p, face, plane))) return null;
      if (d) {
        const a = face.includes(d.a) ? d.a : d.b,
          b = a === d.a ? d.b : d.a;
        if (!native.has(b)) continue;
        s.add({ kind: 'position.native-outside', point: b, plane, face });
        s.add({ kind: 'position.division-outside', point: outside, a, b, plane }, [
          d,
          member(a, plane),
          { kind: 'not-in-plane', point: b, plane },
        ]);
      } else s.add({ kind: 'position.native-outside', point: outside, plane, face });
      const ordered: Triple = [inside[0], inside[1], outside];
      s.add({ kind: 'incidence.noncollinear-plane', triangle: ordered, plane }, [
        ...inside.map((p) => member(p, plane)),
        { kind: 'not-in-plane', point: outside, plane },
      ]);
      return ordered;
    }
    return null;
  }
  function existence(ids: readonly string[]): ClaimDemand[] {
    return [...new Set(ids)].flatMap((point): ClaimDemand[] => {
      const record = s.snapshot.points[point];
      return record?.origin === 'auxiliary' && record.definition.kind === 'parallel-intersection'
        ? [on(point, record.definition.carrier)]
        : [];
    });
  }
  function online(point: string, carrier: LineRef): boolean {
    carrier = line(...carrier);
    if (carrier.includes(point)) {
      s.add({ kind: 'incidence.definition', point, carrier: { kind: 'line', line: carrier } }, existence(carrier));
      return true;
    }
    const definition = s.snapshot.points[point]?.definition;
    if (definition?.kind === 'parallel-intersection' && sameLine(definition.carrier, carrier)) return true;
    const d = shares.get(point);
    if (!d || !sameLine([d.a, d.b], carrier)) return false;
    online(d.a, carrier);
    online(d.b, carrier);
    s.add({ kind: 'incidence.affine', point, carrier: { kind: 'line', line: carrier } }, [d, on(d.a, carrier), on(d.b, carrier)]);
    return true;
  }
  function contain(carrier: LineRef, plane: string): LineRef {
    const l = line(...carrier);
    s.add({ kind: 'incidence.line-in-plane', line: l, plane }, [...l.map((p) => member(p, plane)), ...existence(l)]);
    return l;
  }
  function inDirection(carrier: LineRef, plane: string): LineRef {
    const l = contain(carrier, plane);
    s.add({ kind: 'section.direction-contained', line: l, plane }, [contained(l, plane)]);
    return l;
  }
  function nonparallel(triangle: Triple, a: LineRef, b: LineRef) {
    const pair = sides(triangle).filter((l) => sameLine(l, a) || sameLine(l, b));
    if (pair.length !== 2) return false;
    s.add({ kind: 'section.nonparallel', triangle, first: pair[0], second: pair[1] }, [nc(triangle)]);
    return true;
  }
  function collinear(first: LineRef, second: LineRef, carrier: LineRef): boolean {
    carrier = line(...carrier);
    if (![...new Set([...first, ...second])].every((p) => online(p, carrier))) return false;
    if (sameLine(first, carrier) || sameLine(second, carrier)) {
      const subsegment = line(...(sameLine(first, carrier) ? second : first));
      s.add(
        { kind: 'parallel.on-line', first: subsegment, second: carrier },
        subsegment.map((p) => on(p, carrier)),
      );
    } else {
      const pair = [line(...first), line(...second)].sort((a, b) => compare(stableKey(a), stableKey(b)));
      // The original subcarrier proposer retains endpoint order from its incidence
      // records. These four finite spellings retain that contract without changing it.
      for (const a of [pair[0], [pair[0][1], pair[0][0]] as LineRef])
        for (const b of [pair[1], [pair[1][1], pair[1][0]] as LineRef])
          s.add(
            { kind: 'section.collinear-directions', first: a, second: b, carrier },
            [...new Set([...first, ...second])].map((p) => on(p, carrier)),
          );
    }
    return true;
  }
  const referencePlane = s.carrier([reference[0], reference[1], reference[2]]);
  const referenceFace = faces.find((f) => reference.length === f.length && reference.every((p) => f.includes(p)));
  if (referenceFace) s.add({ kind: 'section.native-face', cycle: referenceFace, plane: referencePlane });
  else {
    for (const point of reference) s.add({ kind: 'incidence.definition', point, carrier: { kind: 'plane', plane: referencePlane } });
    const triangle: Triple = [reference[0], reference[1], reference[2]],
      proof = separation(triangle);
    if (!proof) return [];
    s.add({ kind: 'incidence.convex-triangle', triangle }, [nc(triangle)]);
  }
  // The authored equal-level pairs supply the two independent directions needed
  // to identify the parallel plane. The reference-only K is never a boundary anchor.
  const directionWitnesses: LineRef[] = [];
  if (cap.orbit === 'pyramid-base-level' || cap.orbit === 'pyramid-face-parallel-line') {
    for (let i = 0; i < reference.length; i++) {
      const j = (i + 1) % reference.length,
        a = points[i],
        b = points[j];
      if (!a || !b) continue;
      const first: LineRef = [reference[i], reference[j]],
        second: LineRef = [a, b];
      const triangle = separation([apex, ...first]);
      if (!triangle) return [];
      s.add({ kind: 'section.thales-converse', apex, first, second }, [nc(triangle), referenceShares.get(a)!, referenceShares.get(b)!]);
      const carrier = inDirection(second, alpha);
      s.add({ kind: 'section.direction-transfer', line: first, reference: second, plane: alpha }, [
        parallel(first, second),
        direction(carrier, alpha),
      ]);
      directionWitnesses.push(line(...first));
    }
  }
  const record = base.planes[alpha];
  if ('definition' in record) {
    const d = record.definition;
    if (d.form === 'parallel-line') directionWitnesses.push(line(...d.line));
    if (d.form === 'parallel-lines') directionWitnesses.push(...d.lines.map((l) => line(...l)));
    if (d.form === 'parallel-plane') directionWitnesses.push(line(d.reference[0], d.reference[1]), line(d.reference[0], d.reference[2]));
  }
  if (directionWitnesses.length < 2) return [];
  const directions = directionWitnesses.slice(0, 2).sort((a, b) => compare(stableKey(a), stableKey(b))) as [LineRef, LineRef];
  const witnessPoints = [...new Set(directions.flat())];
  if (witnessPoints.length !== 3) return [];
  const referenceTriangle = separation([witnessPoints[0], witnessPoints[1], witnessPoints[2]]);
  if (!referenceTriangle || !nonparallel(referenceTriangle, directions[0], directions[1])) return [];
  for (const d of directions) inDirection(d, referencePlane);
  s.add({ kind: 'position.plane-directions', first: referencePlane, second: alpha, directions }, [
    ...directions.flatMap((d) => [direction(d, referencePlane), direction(d, alpha)]),
    { kind: 'not-parallel-directions', first: directions[0], second: directions[1] },
  ]);
  for (let i = 0; i < reference.length; i++) {
    const l = inDirection([reference[i], reference[(i + 1) % reference.length]], referencePlane);
    s.add({ kind: 'section.plane-direction-transfer', line: l, first: referencePlane, second: alpha }, [
      direction(l, referencePlane),
      { kind: 'parallel-plane-directions', first: referencePlane, second: alpha },
    ]);
  }
  const start = points.findIndex((p, i) => p && !points[(i + points.length - 1) % points.length]);
  if (start < 0) return [];
  const walk = Array.from({ length: reference.length }, (_, offset) => (start + offset) % reference.length);
  const goals: Placement[] = [];
  for (let at = 0; at < walk.length; at++) {
    const i = walk[at],
      j = walk[(at + 1) % walk.length],
      through = points[i]!;
    const face = faces.find((f) => [...cap.rays[i].edge, ...cap.rays[j].edge].every((p) => f.includes(p)));
    if (!face) return [];
    const plane = nativePlane(face),
      along = line(reference[i], reference[j]),
      carrier = line(...cap.rays[j].edge);
    if (!points[j]) {
      if (!inFace(through, face, plane) || !along.every((p) => inFace(p, face, plane))) return [];
      contain(carrier, plane);
      inDirection(along, plane);
      const triangle = separation([apex, reference[i], reference[j]]);
      if (!triangle) return [];
      const referenceRay = line(apex, reference[j]);
      if (!nonparallel(triangle, referenceRay, along)) return [];
      if (!sameLine(carrier, referenceRay)) {
        if (!collinear(carrier, referenceRay, carrier) || !collinear(along, along, along)) return [];
        for (const [first, second, referenceFirst, referenceSecond] of [
          [carrier, along, referenceRay, along],
          [along, carrier, along, referenceRay],
        ] as const)
          s.add({ kind: 'section.nonparallel-transfer', first, second, referenceFirst, referenceSecond }, [
            { kind: 'not-parallel-directions', first: referenceFirst, second: referenceSecond },
            parallel(first, referenceFirst),
            parallel(second, referenceSecond),
          ]);
      }
      const definition = { kind: 'parallel-intersection' as const, through, direction: along, carrier },
        point = auxiliaryId(definition);
      if (base.points[point]) return [];
      s.auxiliaries[point] = { origin: 'auxiliary', definition };
      points[j] = point;
      goals.push({ point, edge: cap.rays[j].edge });
      s.add({ kind: 'construction.parallel-intersection', point, through, direction: along, carrier, plane }, [
        member(through, plane),
        direction(along, plane),
        contained(carrier, plane),
        { kind: 'not-parallel-directions', first: carrier, second: along },
      ]);
      s.add({ kind: 'section.parallel-membership', point, through, direction: along, plane: alpha }, [
        member(through, alpha),
        parallel([through, point], along),
        direction(along, alpha),
      ]);
      const known = referenceShares.get(through)!;
      if (sameLine(carrier, referenceRay)) {
        if (!online(through, line(apex, reference[i]))) return [];
        s.add({ kind: 'section.thales', apex, first: [reference[i], reference[j]], second: [through, point] }, [
          nc(triangle),
          on(through, [apex, reference[i]]),
          on(point, referenceRay),
          parallel([through, point], along),
          known,
        ]);
      } else {
        // A39: meet the native SC edge, prove similarity with SK as a subcarrier,
        // then eliminate the authored midpoint equation. No carrier alias is assumed.
        if (!collinear([apex, point], referenceRay, carrier)) return [];
        s.add({ kind: 'section.division-scale', division: { point: through, a: apex, b: reference[i] } }, [known]);
        const scale: ClaimDemand = { kind: 'directed-scale', first: [apex, through], second: [apex, reference[i]], scale: t };
        s.add(
          {
            kind: 'section.triangle-scale',
            first: [apex, through, point],
            second: [apex, reference[i], reference[j]],
            knownFirst: [apex, through],
            knownSecond: [apex, reference[i]],
          },
          [nc(triangle), scale, parallel([apex, point], referenceRay), parallel([through, point], along)],
        );
        s.add({ kind: 'section.scale-as-division', point, a: apex, b: reference[j] }, [
          { kind: 'directed-scale', first: [apex, point], second: [apex, reference[j]], scale: t },
        ]);
      }
      const derived = division(point, apex, reference[j], t);
      referenceShares.set(point, derived);
      if (sameLine(carrier, referenceRay)) shares.set(point, derived);
      else {
        const original = shares.get(reference[j])!;
        const endpoint = cap.rays[j].edge.find((p) => p !== apex)!;
        const target = { point, a: apex, b: endpoint },
          equations = [derived, original].sort((a, b) => compare(factKey(a), factKey(b)));
        s.add(
          {
            kind: 'section.division-solve',
            equations: [
              { point: equations[0].point, a: equations[0].a, b: equations[0].b },
              { point: equations[1].point, a: equations[1].a, b: equations[1].b },
            ],
            target,
          },
          [derived, original],
        );
        shares.set(point, division(point, apex, endpoint, radMul(t, original.a === apex ? original.t : radSub(RAD_ONE, original.t))));
        online(point, carrier);
      }
      events.push({ kind: 'parallel', carrier: plane, through, along, target: point, edge: cap.rays[j].edge });
    } else events.push({ kind: 'join', carrier: plane, through: [through, points[j]!], target: points[j]!, edge: cap.rays[j].edge });
  }
  const cycle = walk.map((i) => points[i]!);
  // Match the original boundary proposer's canonical traversal, independently of
  // the chronological trace walk; rotations/reversals preserve adjacency only.
  const chords = faces.flatMap((face) => {
    const touched = points.filter((p, i) => p && cap.rays[i].edge.every((v) => face.includes(v))) as string[];
    return touched.length === 2 ? [{ first: touched[0], second: touched[1], face }] : [];
  });
  const boundary: string[] = [],
    boundaryFaces: Cycle[] = [];
  let current = [...cycle].sort(compare)[0],
    previous: string | undefined;
  while (boundary.length < cycle.length) {
    if (boundary.includes(current)) return [];
    const incident = chords.filter((c) => c.first === current || c.second === current);
    if (incident.length !== 2) return [];
    const next = incident.find((c) => (c.first === current ? c.second : c.first) !== previous)!;
    boundary.push(current);
    boundaryFaces.push(next.face);
    previous = current;
    current = next.first === current ? next.second : next.first;
  }
  if (current !== boundary[0] || !separation([boundary[0], boundary[1], boundary[2]])) return [];
  const placements = [...goals].sort((a, b) => compare(factKey(member(a.point, alpha)), factKey(member(b.point, alpha))));
  const givenShares = [...referenceShares.values()].filter((d) => base.points[d.point]).sort((a, b) => compare(factKey(a), factKey(b)));
  placements.push(...givenShares.map((d) => ({ point: d.point, edge: [d.a, d.b] as LineRef })));
  s.add({ kind: 'section.boundary', plane: alpha, cycle: boundary, placements, faces: boundaryFaces }, [
    ...boundary.map((p) => member(p, alpha)),
    ...boundary.map((p) => shares.get(p)!),
    nc([boundary[0], boundary[1], boundary[2]]),
  ]);
  if (goals.length !== cap.goalCorners || Object.keys(s.auxiliaries).length !== goals.length || s.demands.length > 240) return [];
  return [
    immutable({
      id: `section.homothetic.${cap.orbit}.corners`,
      question,
      cycle: boundary,
      goalCorners: goals,
      auxiliaries: s.auxiliaries,
      planes: s.planes,
      ruleIds: [...new Set(s.demands.map((d) => d.binding.kind))],
      demands: s.demands,
      traceEvents: events,
    }),
  ];
};
