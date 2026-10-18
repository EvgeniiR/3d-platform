/** Finite face-parallel cuts; every reached corner and share remains a theorem obligation. */
import { RAD_ONE, radSub } from '../../math/rad';
import { auxiliaryId, compare, factKey, immutable, stableKey } from '../claim/identity';
import type { Cycle, LineRef, Placement, Triple } from '../claim/types';
import type { ClaimDemand } from '../planning/demandTypes';
import { MetricSpine, metricLine as line } from '../planning/metricDemands';
import { sectionNativeFaces } from '../rules/sectionIncidence';
import { parallelFaceSectionCycle, SECTION_AUTHORITY, sectionCapability } from '../rules/sectionSources';
import type { SectionPlanner, SectionTraceEvent } from './types';

type Division = Extract<ClaimDemand, { kind: 'division' }>;
const member = (point: string, plane: string): Extract<ClaimDemand, { kind: 'in-plane' }> => ({ kind: 'in-plane', point, plane });
const on = (point: string, carrier: LineRef): ClaimDemand => ({ kind: 'on-line', point, line: carrier });
const contained = (carrier: LineRef, plane: string): ClaimDemand => ({ kind: 'line-in-plane', line: carrier, plane });
const direction = (carrier: LineRef, plane: string): ClaimDemand => ({ kind: 'direction-in-plane', line: carrier, plane });
const parallel = (first: LineRef, second: LineRef): ClaimDemand => ({ kind: 'parallel-directions', first, second });
const nc = (triangle: Triple): ClaimDemand => ({ kind: 'noncollinear', triangle });
const sameLine = (a: LineRef, b: LineRef) => stableKey(line(...a)) === stableKey(line(...b));
const orientations = (a: LineRef): readonly LineRef[] => [a, [a[1], a[0]]];
const sameCycle = (a: Cycle, b: Cycle) => factKey({ kind: 'convex-polygon', cycle: a }) === factKey({ kind: 'convex-polygon', cycle: b });

export const parallelFaceSectionCorners: SectionPlanner = ({ base, context, question, route }) => {
  const cap = sectionCapability(base),
    figure = base.figure;
  if (
    cap?.family !== 'parallel-face-section' ||
    !figure ||
    !SECTION_AUTHORITY.validate(base) ||
    route ||
    !['synthetic', 'traces'].includes(context.method) ||
    (question.kind !== 'section' && question.kind !== 'section-kind') ||
    base.section?.kind !== question.kind ||
    base.section.plane !== question.plane
  )
    return [];
  const s = new MetricSpine(base),
    alpha = question.plane,
    native = sectionNativeFaces(figure),
    vertices = new Set(native.flat());
  const shares = new Map<string, Division>(),
    goals: Placement[] = [],
    constructionEvents: Extract<SectionTraceEvent, { kind: 'parallel' }>[] = [];
  if (figure.kind === 'general-prism') {
    s.add({ kind: 'definition.general-base', source: 'figure' });
    s.add({ kind: 'definition.general-extrusion', source: 'figure' });
    if (figure.base.kind === 'parallelogram') {
      const b = figure.base.cycle,
        t = figure.top;
      for (const [i, j, k, l] of [
        [0, 1, 3, 2],
        [0, 3, 1, 2],
        [3, 2, 0, 1],
        [1, 2, 0, 3],
      ]) {
        const first = line(t[i], t[j]),
          via = line(b[i], b[j]),
          second = line(b[k], b[l]),
          target = line(t[k], t[l]);
        s.add({ kind: 'parallel.transitive', first, via, second }, [parallel(first, via), parallel(via, second)]);
        s.add({ kind: 'parallel.transitive', first, via: second, second: target }, [parallel(first, second), parallel(second, target)]);
        s.add({ kind: 'parallel.transitive', first: via, via: second, second: target }, [parallel(via, second), parallel(second, target)]);
      }
    }
  }
  for (const p of cap.anchors) if (!s.construct(p)) return [];
  for (const p of Object.keys(base.points)) {
    const d = s.division(p);
    if (d) shares.set(p, d);
  }
  s.add({ kind: 'section.plane-definition', plane: alpha }, s.evidence(cap.anchors));
  function facePlane(face: Cycle) {
    const plane = s.carrier([face[0], face[1], face[2]]);
    s.add({ kind: 'section.native-face', cycle: face, plane });
    return plane;
  }
  function existence(points: readonly string[]): ClaimDemand[] {
    return points.flatMap((p) => {
      const d = s.snapshot.points[p]?.definition;
      return d?.kind === 'parallel-intersection' ? [on(p, d.carrier)] : [];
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
  function contain(carrier: LineRef, plane: string) {
    const l = line(...carrier);
    s.add({ kind: 'incidence.line-in-plane', line: l, plane }, [...l.map((p) => member(p, plane)), ...existence(l)]);
    return l;
  }
  function inDirection(carrier: LineRef, plane: string) {
    const l = contain(carrier, plane);
    s.add({ kind: 'section.direction-contained', line: l, plane }, [contained(l, plane)]);
    return l;
  }
  function transfer(first: LineRef, reference: LineRef, plane: string) {
    for (const a of orientations(first))
      for (const b of orientations(reference))
        s.add({ kind: 'section.direction-transfer', line: a, reference: b, plane }, [
          parallel(first, reference),
          direction(reference, plane),
        ]);
  }
  function inFace(point: string, face: Cycle, plane: string) {
    if (face.includes(point)) return true;
    const d = shares.get(point);
    if (!d || ![d.a, d.b].every((p) => face.includes(p))) return false;
    s.add({ kind: 'incidence.affine', point, carrier: { kind: 'plane', plane } }, [d, member(d.a, plane), member(d.b, plane)]);
    return true;
  }
  function separation(triangle: Triple): Triple | null {
    for (const face of native) {
      const support = (p: string) =>
        face.includes(p) || (!!shares.get(p) && [shares.get(p)!.a, shares.get(p)!.b].every((v) => face.includes(v)));
      const inside = triangle.filter(support);
      if (inside.length !== 2) continue;
      const outside = triangle.find((p) => !inside.includes(p))!,
        d = shares.get(outside);
      if (d ? face.includes(d.a) === face.includes(d.b) : !vertices.has(outside)) continue;
      const plane = facePlane(face);
      if (!inside.every((p) => inFace(p, face, plane))) return null;
      if (d) {
        const a = face.includes(d.a) ? d.a : d.b,
          b = a === d.a ? d.b : d.a;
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
    if (cap?.family === 'parallel-face-section' && cap.orbit === 'prism-base-level' && figure?.kind === 'general-prism') {
      const { A, B, C, D, A1, B1, C1, D1, K, L, M } = cap.roles;
      const mapping = new Map([[K, [A, A1]], [L, [B, B1]], [M, [C, C1]], ...goals.map((g) => [g.point, [D, D1]] as [string, string[]])]);
      const refs = triangle.map((p) => mapping.get(p));
      if (refs.some((r) => !r)) return null;
      const reference = refs.map((r) => r![0]) as unknown as Triple;
      facePlane(figure.base.cycle);
      s.add({ kind: 'section.noncollinear', cycle: figure.base.cycle, triangle: reference }, [
        { kind: 'convex-polygon', cycle: figure.base.cycle },
      ]);
      const facts: ClaimDemand[] = [nc(reference)];
      for (const at of [1, 2]) {
        const first = refs[0]!,
          second = refs[at]!,
          h = triangle[0],
          m = triangle[at];
        for (const kind of ['parallel.midpoint-transfer', 'section.parallel-division-transfer'] as const)
          s.add({ kind, a: first[0], b: first[1], p: second[0], q: second[1], h, m }, [
            { kind: 'equal-directed-segments', first: first as unknown as LineRef, second: second as unknown as LineRef },
            shares.get(h)!,
            shares.get(m)!,
          ]);
        facts.push({ kind: 'equal-directed-segments', first: [h, m], second: [reference[0], reference[at]] });
      }
      s.add({ kind: 'section.noncollinear-transfer', triangle, reference }, facts);
      return triangle;
    }
    return null;
  }
  function nonparallel(triangle: Triple, a: LineRef, b: LineRef) {
    const proved = separation(triangle);
    if (!proved) return false;
    const sides: LineRef[] = [
      [proved[0], proved[1]],
      [proved[0], proved[2]],
      [proved[1], proved[2]],
    ];
    const pair = sides.filter((l) => sameLine(l, a) || sameLine(l, b));
    if (pair.length !== 2) return false;
    s.add({ kind: 'section.nonparallel', triangle: proved, first: pair[0], second: pair[1] }, [nc(proved)]);
    return true;
  }
  function meet(through: string, along: LineRef, carrier: LineRef, triangle: Triple): string | null {
    along = line(...along);
    carrier = line(...carrier);
    const face = native.find((f) => [...along, ...carrier].every((p) => f.includes(p)));
    if (!face) return null;
    const plane = facePlane(face);
    if (!inFace(through, face, plane) || !nonparallel(triangle, carrier, along)) return null;
    contain(carrier, plane);
    inDirection(along, plane);
    const definition = { kind: 'parallel-intersection' as const, through, direction: along, carrier },
      point = auxiliaryId(definition);
    if (base.points[point]) return null;
    s.auxiliaries[point] = { origin: 'auxiliary', definition };
    goals.push({ point, edge: carrier });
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
    constructionEvents.push({ kind: 'parallel', carrier: plane, through, along, target: point, edge: carrier });
    return point;
  }
  function thales(apex: string, first: LineRef, second: LineRef) {
    const known = shares.get(second[0]);
    if (!known || !online(second[0], [apex, first[0]]) || !online(second[1], [apex, first[1]])) return false;
    if (!separation([apex, ...first])) return false;
    s.add({ kind: 'section.thales', apex, first, second }, [
      nc([apex, ...first]),
      known,
      on(second[0], [apex, first[0]]),
      on(second[1], [apex, first[1]]),
      parallel(second, first),
    ]);
    const t = known.a === apex ? known.t : radSub(RAD_ONE, known.t),
      d: Division = { kind: 'division', point: second[1], a: apex, b: first[1], t };
    shares.set(d.point, d);
    return true;
  }
  if (cap.orbit === 'pyramid-edge-level') {
    const { A, B, C, D, S, K } = cap.roles;
    inDirection([A, B], alpha);
    if (figure.kind === 'general-pyramid') s.add({ kind: 'definition.general-base', source: 'figure' });
    else
      s.add({ kind: 'regular.parallel-chords', cycle: [A, B, C, D], first: line(C, D), second: line(A, B) }, [
        { kind: 'regular-polygon', cycle: [A, B, C, D] },
      ]);
    transfer(line(C, D), line(A, B), alpha);
    const p = meet(K, [C, D], [S, D], [S, C, D]);
    if (!p || !thales(S, [C, D], [K, p])) return [];
  } else if (cap.orbit === 'prism-edge-level') {
    const { A, B, C, B1, C1, K } = cap.roles;
    inDirection([B1, C1], alpha);
    transfer(line(B, C), line(B1, C1), alpha);
    const p = meet(K, [B, C], [A, C], [A, B, C]);
    if (!p || !thales(A, [B, C], [K, p])) return [];
  } else if (cap.orbit === 'prism-interior-anchor') {
    const { A, B, C, A1, C1, K, L, M } = cap.roles;
    if (!separation([B, A, C])) return [];
    s.add({ kind: 'section.thales-converse', apex: B, first: [A, C], second: [K, L] }, [nc([B, A, C]), shares.get(K)!, shares.get(L)!]);
    inDirection([K, L], alpha);
    transfer(line(A, C), [K, L], alpha);
    transfer(line(A1, C1), line(A, C), alpha);
    for (const point of [A1, C1]) {
      const carrier = line(A1, C1),
        sub = line(M, point);
      if (!online(M, carrier) || !online(point, carrier)) return [];
      s.add({ kind: 'parallel.on-line', first: sub, second: carrier }, [on(M, carrier), on(point, carrier)]);
      s.add({ kind: 'section.parallel-membership', point, through: M, direction: carrier, plane: alpha }, [
        member(M, alpha),
        parallel(sub, carrier),
        direction(carrier, alpha),
      ]);
    }
  } else if (cap.orbit === 'prism-base-level') {
    const { A, B, C, D, A1, B1, C1, D1, K, L, M } = cap.roles;
    const dK = shares.get(K)!,
      dL = shares.get(L)!;
    for (const kind of ['parallel.midpoint-transfer', 'section.parallel-division-transfer'] as const)
      s.add({ kind, a: A, b: A1, p: B, q: B1, h: K, m: L }, [{ kind: 'equal-directed-segments', first: [A, A1], second: [B, B1] }, dK, dL]);
    inDirection([K, L], alpha);
    transfer([A, B], [K, L], alpha);
    transfer([C, D], [A, B], alpha);
    const p = meet(M, [C, D], [D, D1], [D, C, D1]);
    if (!p || !nonparallel([C, D, C1], [C, D], [C, C1])) return [];
    const d = shares.get(M)!;
    s.add({ kind: 'section.parallel-intercept', a: C, b: D, p: C1, q: D1, h: M, m: p }, [
      { kind: 'equal-directed-segments', first: [C, D], second: [C1, D1] },
      { kind: 'not-parallel-directions', first: [C, D], second: [C, C1] },
      d,
      on(p, [D, D1]),
      parallel([M, p], [C, D]),
    ]);
    shares.set(p, { kind: 'division', point: p, a: D, b: D1, t: d.a === C ? d.t : radSub(RAD_ONE, d.t) });
  } else {
    const { B, C, A1, B1, C1, D1, K } = cap.roles;
    inDirection([A1, D1], alpha);
    transfer(line(B1, C1), line(A1, D1), alpha);
    const p = meet(K, [B1, C1], [B, B1], [B, B1, C1]);
    if (!p) return [];
    {
      const original = shares.get(K)!;
      s.add({ kind: 'parallel.transitive', first: line(K, p), via: line(B1, C1), second: line(C, B) }, [
        parallel([K, p], [B1, C1]),
        parallel([B1, C1], [C, B]),
      ]);
      if (!nonparallel([C, B, C1], [C, B], [C, C1])) return [];
      s.add({ kind: 'section.parallel-intercept', a: C, b: B, p: C1, q: B1, h: K, m: p }, [
        { kind: 'equal-directed-segments', first: [C, B], second: [C1, B1] },
        { kind: 'not-parallel-directions', first: [C, B], second: [C, C1] },
        original,
        on(p, [B, B1]),
        parallel([K, p], [C, B]),
      ]);
      shares.set(p, { kind: 'division', point: p, a: B, b: B1, t: original.a === C ? original.t : radSub(RAD_ONE, original.t) });
    }
  }
  const proposed = parallelFaceSectionCycle(cap, goals);
  if (!proposed) return [];
  const placements: Placement[] = proposed
    .filter((p) => vertices.has(p) || goals.some((g) => g.point === p))
    .sort((a, b) => compare(factKey(member(a, alpha)), factKey(member(b, alpha))))
    .map((point) => {
      const goal = goals.find((g) => g.point === point);
      if (goal) return goal;
      const face = native.find((f) => f.includes(point))!,
        at = face.indexOf(point);
      return { point, edge: [point, face[(at + 1) % face.length]] };
    });
  const authored = proposed
    .flatMap((p) => (!vertices.has(p) && !goals.some((g) => g.point === p) && shares.has(p) ? [shares.get(p)!] : []))
    .sort((a, b) => compare(factKey(a), factKey(b)));
  placements.push(...authored.map((d) => ({ point: d.point, edge: [d.a, d.b] as LineRef })));
  const chords = native
    .flatMap((face) => {
      const touched = proposed.filter((p) =>
        vertices.has(p) ? face.includes(p) : placements.find((g) => g.point === p)!.edge.every((v) => face.includes(v)),
      );
      return touched.length === 2 ? [{ first: touched[0], second: touched[1], face }] : [];
    })
    .filter((chord, i, all) => all.findIndex((c) => sameLine([c.first, c.second], [chord.first, chord.second])) === i);
  const cycle: string[] = [],
    faces: Cycle[] = [];
  let current = [...proposed].sort(compare)[0],
    previous: string | undefined;
  while (cycle.length < 4) {
    if (cycle.includes(current)) return [];
    const incident = chords.filter((c) => c.first === current || c.second === current);
    if (incident.length !== 2) return [];
    const next = incident.find((c) => (c.first === current ? c.second : c.first) !== previous)!;
    cycle.push(current);
    faces.push(next.face);
    previous = current;
    current = next.first === current ? next.second : next.first;
  }
  if (current !== cycle[0] || !sameCycle(cycle, proposed) || !separation([cycle[0], cycle[1], cycle[2]])) return [];
  s.add({ kind: 'section.boundary', plane: alpha, cycle, placements, faces }, [
    ...cycle.map((p) => member(p, alpha)),
    ...cycle.flatMap((p) => (shares.has(p) ? [shares.get(p)!] : [])),
    nc([cycle[0], cycle[1], cycle[2]]),
  ]);
  const traced = new Set(constructionEvents.map((e) => stableKey(line(e.through, e.target))));
  const traceEvents: SectionTraceEvent[] = [
    ...constructionEvents,
    ...cycle.flatMap((p, i): SectionTraceEvent[] => {
      const target = cycle[(i + 1) % 4];
      if (traced.has(stableKey(line(p, target)))) return [];
      return [
        {
          kind: 'join',
          carrier: facePlane(faces[i]),
          through: [p, target],
          target,
          edge: placements.find((g) => g.point === target)!.edge,
        },
      ];
    }),
  ];
  if (goals.length !== cap.goalCorners || Object.keys(s.auxiliaries).length !== goals.length || s.demands.length > 240) return [];
  return [
    immutable({
      id: `section.parallel-face.${cap.orbit}.corners`,
      question,
      cycle,
      goalCorners: goals,
      planes: s.planes,
      auxiliaries: s.auxiliaries,
      demands: s.demands,
      ruleIds: [...new Set(s.demands.map((d) => d.binding.kind))],
      traceEvents,
    }),
  ];
};
