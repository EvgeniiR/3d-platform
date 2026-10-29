/** Finite native headline corner chains. Demands request theorems; they assert no facts. */
import { RAD_ONE, radFromRat, radNeg, radSub, type Rad } from '../../math/rad';
import { rat } from '../../math/rational';
import { compare, factKey, immutable } from '../claim/identity';
import type { Cycle, LineRef, Square, Triple, Placement } from '../claim/types';
import type { ClaimDemand } from '../planning/demandTypes';
import { metricLine, MetricSpine } from '../planning/metricDemands';
import { sectionNativeFaces } from '../rules/sectionIncidence';
import { sectionCapability } from '../rules/sectionSources';
import { cubeCornerInventory, pyramidCornerInventory } from './traceCertificate';
import type { SectionPlanner } from './types';
import { definitionWitnesses } from '../definitions/declarations';

const member = (point: string, plane: string): Extract<ClaimDemand, { kind: 'in-plane' }> => ({ kind: 'in-plane', point, plane });
const online = (point: string, line: LineRef): ClaimDemand => ({ kind: 'on-line', point, line });
const contained = (line: LineRef, plane: string): ClaimDemand => ({ kind: 'line-in-plane', line, plane });
const parallel = (first: LineRef, second: LineRef): ClaimDemand => ({ kind: 'parallel-directions', first, second });
const direction = (line: LineRef, plane: string): ClaimDemand => ({ kind: 'direction-in-plane', line, plane });
const nc = (triangle: Triple): ClaimDemand => ({ kind: 'noncollinear', triangle });
const division = (point: string, a: string, b: string, t: Rad): Extract<ClaimDemand, { kind: 'division' }> => ({
  kind: 'division',
  point,
  a,
  b,
  t,
});
const scale = (first: LineRef, second: LineRef, k: Rad): ClaimDemand => ({ kind: 'directed-scale', first, second, scale: k });
const equal = (first: LineRef, second: LineRef): ClaimDemand => ({ kind: 'equal-directed-segments', first, second });
const sameLine = (a: LineRef, b: LineRef) => a.every((p) => b.includes(p));
const sides = (t: Triple): readonly LineRef[] => [
  [t[0], t[1]],
  [t[0], t[2]],
  [t[1], t[2]],
];

type Division = Extract<ClaimDemand, { kind: 'division' }>;

/** Native topology selects the separation witness; checked exclusions carry its proof. */
function structuralNC(s: MetricSpine, triangle: Triple, placements: readonly Placement[], shares: readonly Division[]): Triple | null {
  if (!s.base.figure) return null;
  const faces = sectionNativeFaces(s.base.figure);
  const support = (point: string, face: Cycle) => {
    const placement = placements.find((p) => p.point === point);
    return face.includes(point) || !!placement?.edge.every((p) => face.includes(p));
  };
  for (const face of faces) {
    const inside = triangle.filter((p) => support(p, face));
    if (inside.length !== 2) continue;
    const outside = triangle.find((p) => !inside.includes(p))!;
    const d = shares.find((d) => d.point === outside);
    if (d ? face.includes(d.a) === face.includes(d.b) : face.includes(outside)) continue;
    const plane =
      Object.entries(s.planes).find(([, r]) => 'triple' in r && r.triple.every((p) => face.includes(p)))?.[0] ??
      s.carrier([face[0], face[1], face[2]]);
    for (const point of face) if (!s.membership(point, { kind: 'plane', plane })) return null;
    for (const point of inside) {
      const share = shares.find((d) => d.point === point);
      if (share)
        s.add({ kind: 'incidence.affine', point, carrier: { kind: 'plane', plane } }, [
          share,
          member(share.a, plane),
          member(share.b, plane),
        ]);
    }
    if (d) {
      const a = face.includes(d.a) ? d.a : d.b,
        b = a === d.a ? d.b : d.a;
      const oriented = division(d.point, a, b, a === d.a ? d.t : radSub(RAD_ONE, d.t));
      s.add({ kind: 'position.native-outside', point: b, plane, face });
      s.add({ kind: 'position.division-outside', point: d.point, a, b, plane }, [
        oriented,
        member(a, plane),
        { kind: 'not-in-plane', point: b, plane },
      ]);
    } else s.add({ kind: 'position.native-outside', point: outside, plane, face });
    s.add({ kind: 'incidence.noncollinear-plane', triangle: [inside[0], inside[1], outside], plane }, [
      ...inside.map((p) => member(p, plane)),
      { kind: 'not-in-plane', point: outside, plane },
    ]);
    return [inside[0], inside[1], outside];
  }
  return null;
}

export const cubeParallelReferenceCorners: SectionPlanner = ({ base, context, question, route }) => {
  const cap = sectionCapability(base);
  if (
    cap?.family !== 'cube-parallel-triangle' ||
    base.figure?.kind !== 'box' ||
    context.method === 'volume' ||
    route ||
    base.section?.plane !== question.plane ||
    base.section.kind !== question.kind
  )
    return [];
  const inventory = cubeCornerInventory(cap.roles, base.figure);
  const { A, B, C, A1, C1, D1, K, P, Q, R, U, V } = inventory.points;
  const kd = definitionWitnesses(K, base.points[K].definition).find((claim) => claim.kind === 'division');
  if (!kd || kd.kind !== 'division') return [];
  const t = kd.a === A ? kd.t : radSub(RAD_ONE, kd.t),
    rest = radSub(RAD_ONE, t);
  const s = new MetricSpine(base),
    alpha = question.plane;
  Object.assign(s.planes, inventory.planes);
  Object.assign(s.auxiliaries, inventory.auxiliaries);
  const reference: Triple = [A1, B, C1];
  s.carrier(reference);
  s.construct(K);
  s.add({ kind: 'section.plane-definition', plane: alpha });
  const native = sectionNativeFaces(base.figure);
  const faceAt = (plane: string) => {
    const r = s.planes[plane];
    if (!('triple' in r)) throw new Error('Expected native carrier');
    return native.find((f) => r.triple.every((p) => f.includes(p)))!;
  };
  for (const plane of inventory.facePlanes) s.add({ kind: 'section.native-face', cycle: faceAt(plane), plane });
  const nativeNC = (points: Triple, plane: string): Triple => {
    const cycle = faceAt(plane),
      triangle = cycle.filter((p) => points.includes(p)) as unknown as Triple;
    s.add({ kind: 'section.noncollinear', cycle, triangle }, [{ kind: 'convex-polygon', cycle }]);
    return triangle;
  };
  const nativeLine = (line: LineRef, plane: string) => {
    const canonical = metricLine(...line);
    s.add(
      { kind: 'incidence.line-in-plane', line: canonical, plane },
      canonical.map((p) => member(p, plane)),
    );
    return canonical;
  };
  // Native directed side equalities prove three diagonal parallelograms. The original
  // proposer normalizes all four equivalent directed-equality spellings.
  const parallelograms: readonly Square[] = [
    [A, A1, C1, C],
    [A1, D1, C, B],
    [A, B, C1, D1],
  ];
  for (const cycle of parallelograms) {
    const [w, x, y, z] = cycle;
    s.add({ kind: 'section.parallelogram', cycle }, [equal([w, x], [z, y])]);
    const pair = { first: [w, z] as LineRef, second: [x, y] as LineRef };
    for (const [line, ref] of [
      [pair.first, pair.second],
      [pair.second, pair.first],
    ])
      if (sides(reference).some((side) => sameLine(side, ref)))
        s.add({ kind: 'section.direction-transfer', line, reference: ref, plane: alpha }, [parallel(line, ref), direction(ref, alpha)]);
  }
  const walk = [K, P, Q, R, U, V];
  const outer: readonly Triple[] = [
    [A, A1, B],
    [B, A, C],
    [C, B, C1],
    [C1, C, D1],
    [D1, C1, A1],
  ];
  const shares = [division(K, kd.a, kd.b, kd.t)];
  // K's authored division is the only numerical seed. All later shares are theorem requests.
  s.membership(K, { kind: 'line', line: metricLine(A, A1) });
  for (let i = 0; i < 5; i++) {
    const through = walk[i],
      point = walk[i + 1],
      plane = inventory.facePlanes[i];
    const def = inventory.auxiliaries[point].definition;
    if (def.kind !== 'parallel-intersection') throw new Error('Expected relative corner');
    const triangle = nativeNC(outer[i], plane);
    const carrier = nativeLine(def.carrier, plane),
      along = nativeLine(def.direction, plane);
    s.add({ kind: 'section.direction-contained', line: along, plane }, [contained(along, plane)]);
    const edges = sides(triangle),
      pair = edges.filter((l) => sameLine(l, carrier) || sameLine(l, along));
    s.add({ kind: 'section.nonparallel', triangle, first: pair[0], second: pair[1] }, [nc(triangle)]);
    if (i === 0)
      s.add({ kind: 'incidence.affine', point: K, carrier: { kind: 'plane', plane } }, [
        shares[0],
        member(kd.a, plane),
        member(kd.b, plane),
      ]);
    else {
      const previousEdge = inventory.placements[i].edge;
      nativeLine(previousEdge, plane);
      s.add({ kind: 'incidence.point-on-contained-line', point: through, line: previousEdge, plane }, [
        online(through, previousEdge),
        contained(previousEdge, plane),
      ]);
    }
    s.add({ kind: 'construction.parallel-intersection', point, through, direction: def.direction, carrier: def.carrier, plane }, [
      member(through, plane),
      direction(def.direction, plane),
      contained(def.carrier, plane),
      { kind: 'not-parallel-directions', first: def.carrier, second: def.direction },
    ]);
    const [apex, first, second] = outer[i],
      share = i % 2 === 0 ? t : rest;
    s.add({ kind: 'section.thales', apex, first: [first, second], second: [through, point] }, [
      nc(triangle),
      online(through, [apex, first]),
      online(point, [apex, second]),
      parallel([through, point], [first, second]),
      shares[i],
    ]);
    shares.push(division(point, apex, second, share));
    if (i < 4)
      s.add({ kind: 'section.parallel-membership', point, through, direction: def.direction, plane: alpha }, [
        member(through, alpha),
        parallel([through, point], def.direction),
        direction(def.direction, alpha),
      ]);
  }
  // Close via the equal intercepts at A1. V's membership consumes this proof, so the
  // closing chord and the third parallelogram survive the final used-root pruning.
  const closingTriangle = nativeNC([A1, A, D1], inventory.facePlanes[5]);
  s.add({ kind: 'section.thales-converse', apex: A1, first: [A, D1], second: [K, V] }, [nc(closingTriangle), shares[0], shares[5]]);
  s.add({ kind: 'section.parallel-membership', point: V, through: K, direction: [A, D1], plane: alpha }, [
    member(K, alpha),
    parallel([K, V], [A, D1]),
    direction([A, D1], alpha),
  ]);
  const [left, centre, right] = inventory.cycle;
  if (!structuralNC(s, [left, centre, right], inventory.placements, shares)) return [];
  // The focused original proposer orders declared placements by its retained membership facts,
  // then appends the authored division, whose original endpoint spelling must be preserved.
  const placements = [...inventory.goalCorners].sort((a, b) => compare(factKey(member(a.point, alpha)), factKey(member(b.point, alpha))));
  placements.push({ point: K, edge: [kd.a, kd.b] });
  s.add({ kind: 'section.boundary', plane: alpha, cycle: inventory.cycle, placements, faces: inventory.faces }, [
    ...inventory.cycle.map((p) => member(p, alpha)),
    ...shares,
    nc([left, centre, right]),
  ]);
  return [
    immutable({
      id: 'section.cube-parallel-reference.corners',
      question,
      cycle: inventory.cycle,
      auxiliaries: s.auxiliaries,
      goalCorners: inventory.goalCorners,
      planes: s.planes,
      ruleIds: [...new Set(s.demands.map((d) => d.binding.kind))],
      demands: s.demands,
      traceEvents: inventory.traceEvents,
    }),
  ];
};

/** Midpoint/diagonal square-pyramid chain, including its independently proved boundary NC. */
export const pyramidMidpointDiagonalCorners: SectionPlanner = ({ base, context, question, route }) => {
  const cap = sectionCapability(base);
  if (
    cap?.family !== 'pyramid-midpoint-diagonal' ||
    base.figure?.kind !== 'regular-pyramid' ||
    context.method === 'volume' ||
    route ||
    base.section?.plane !== question.plane ||
    base.section.kind !== question.kind
  )
    return [];
  const inv = pyramidCornerInventory(cap.roles, base.figure),
    s = new MetricSpine(base);
  const { A, B, C, D, S, M, N, O, T, E, P } = inv.points;
  const alpha = question.plane,
    firstPlane = inv.firstDiagonal,
    secondPlane = inv.secondDiagonal;
  const half = radFromRat(rat(1, 2)),
    quarter = radFromRat(rat(1, 4)),
    third = radFromRat(rat(1, 3));
  const md = definitionWitnesses(M, base.points[M].definition).find((claim) => claim.kind === 'division'),
    od = inv.auxiliaries[O].definition;
  if (!md || md.kind !== 'division' || od.kind !== 'midpoint') return [];
  Object.assign(s.planes, inv.planes);
  Object.assign(s.auxiliaries, inv.auxiliaries);
  s.construct(M);
  s.construct(O);
  s.construct(E);
  s.add({ kind: 'source.admit', source: 'template.square' });
  const dM = division(M, md.a, md.b, md.t),
    dO = division(O, od.a, od.b, half);
  const dOAC = division(O, A, C, half),
    dOBD = division(O, B, D, half),
    dN = division(N, S, D, half);
  const dT = division(T, M, N, half),
    dTSO = division(T, S, O, half),
    dE = division(E, S, A, half);
  const dEPA = division(E, P, A, quarter),
    dP = division(P, S, A, third);
  s.add({ kind: 'section.diagonal-midpoints', cycle: base.figure.base as Square, point: O }, [
    { kind: 'square', cycle: base.figure.base as Square },
    dO,
  ]);
  s.add({ kind: 'section.plane-definition', plane: alpha });
  for (const plane of [firstPlane, secondPlane]) {
    const record = s.planes[plane];
    if (!('triple' in record)) throw new Error('Expected native diagonal carrier');
    for (const point of record.triple) s.add({ kind: 'incidence.definition', point, carrier: { kind: 'plane', plane } });
  }
  const existence = (point: string): ClaimDemand[] =>
    point === O
      ? [dO]
      : point === E
        ? [dE]
        : point === T
          ? [dT]
          : point === N
            ? [online(N, [S, D])]
            : point === P
              ? [online(P, [C, T])]
              : [];
  const endpoint = (point: string, line: LineRef) => {
    const canonical = metricLine(...line);
    s.add({ kind: 'incidence.definition', point, carrier: { kind: 'line', line: canonical } }, canonical.flatMap(existence));
  };
  const onDivision = (point: string, a: string, b: string, claim: ClaimDemand) => {
    const line = metricLine(a, b);
    endpoint(a, line);
    endpoint(b, line);
    s.add({ kind: 'incidence.affine', point, carrier: { kind: 'line', line } }, [claim, online(a, line), online(b, line)]);
  };
  const affinePlane = (point: string, a: string, b: string, claim: ClaimDemand, plane: string) =>
    s.add({ kind: 'incidence.affine', point, carrier: { kind: 'plane', plane } }, [claim, member(a, plane), member(b, plane)]);
  const lineInPlane = (line: LineRef, plane: string) => {
    const canonical = metricLine(...line);
    s.add(
      { kind: 'incidence.line-in-plane', line: canonical, plane },
      canonical.map((p) => member(p, plane)),
    );
    return canonical;
  };
  const subline = (first: LineRef, carrier: LineRef) => {
    s.add(
      { kind: 'parallel.on-line', first: metricLine(...first), second: metricLine(...carrier) },
      first.map((p) => online(p, carrier)),
    );
  };
  let firstTriangle: Triple = [S, B, D];
  for (const [a, b, claim, plane] of [
    [A, C, dOAC, secondPlane],
    [B, D, dOBD, firstPlane],
  ] as const) {
    onDivision(O, a, b, claim);
    affinePlane(O, a, b, claim, plane);
    const triangle = structuralNC(s, [S, a, b], [], []);
    if (!triangle) return [];
    if (plane === firstPlane) firstTriangle = triangle;
  }
  onDivision(M, S, B, dM);
  affinePlane(M, S, B, dM, firstPlane);
  const bd = lineInPlane([B, D], firstPlane),
    sd = lineInPlane([S, D], firstPlane);
  s.add({ kind: 'section.direction-contained', line: bd, plane: firstPlane }, [contained(bd, firstPlane)]);
  const firstEdges = sides(firstTriangle).filter((edge) => sameLine(edge, [S, D]) || sameLine(edge, [B, D]));
  s.add({ kind: 'section.nonparallel', triangle: firstTriangle, first: firstEdges[0], second: firstEdges[1] }, [nc(firstTriangle)]);
  s.add({ kind: 'construction.parallel-intersection', point: N, through: M, direction: [B, D], carrier: [S, D], plane: firstPlane }, [
    member(M, firstPlane),
    direction(bd, firstPlane),
    contained(sd, firstPlane),
    { kind: 'not-parallel-directions', first: [S, D], second: [B, D] },
  ]);
  s.add({ kind: 'section.parallel-membership', point: N, through: M, direction: [B, D], plane: alpha }, [
    member(M, alpha),
    parallel([M, N], [B, D]),
    direction([B, D], alpha),
  ]);
  s.add({ kind: 'section.thales', apex: S, first: [B, D], second: [M, N] }, [
    nc([S, B, D]),
    online(M, [S, B]),
    online(N, [S, D]),
    parallel([M, N], [B, D]),
    dM,
  ]);
  s.add({ kind: 'construction.midpoint', point: T, a: M, b: N }, [online(N, [S, D])]);
  s.add({ kind: 'section.midline-median', apex: S, outer: [B, D], inner: [M, N], outerPoint: O, innerPoint: T }, [
    { kind: 'parallel-triangles', first: [S, M, N], second: [S, B, D], scale: half },
    dOBD,
    dT,
  ]);
  onDivision(T, M, N, dT);
  onDivision(T, S, O, dTSO);
  onDivision(E, S, A, dE);
  affinePlane(T, M, N, dT, alpha);
  affinePlane(T, S, O, dTSO, secondPlane);
  affinePlane(E, S, A, dE, secondPlane);
  // NC(S,A,O) and NC(P,A,C) follow actual collinear subcarrier evidence, not coordinate crosses.
  for (const line of [
    [S, A],
    [A, C],
  ] as const) {
    endpoint(line[0], line);
    endpoint(line[1], line);
    subline(line, line);
  }
  s.add({ kind: 'section.division-scale', division: { point: O, a: A, b: C } }, [dOAC]);
  s.add({ kind: 'section.noncollinear-transfer', triangle: [A, O, S], reference: [A, C, S] }, [
    nc([S, A, C]),
    scale([A, O], [A, C], half),
    parallel([A, S], [A, S]),
  ]);
  for (const [a, b] of [
    [A, C],
    [C, A],
  ])
    s.add({ kind: 'section.division-solve', equations: [{ point: O, a, b }], target: { point: C, a: O, b: A } }, [dOAC]);
  s.add({ kind: 'section.thales-nonparallel', apex: O, first: [A, S], second: [C, T] }, [
    nc([A, O, S]),
    division(C, O, A, radNeg(RAD_ONE)),
    dTSO,
  ]);
  lineInPlane([C, T], secondPlane);
  lineInPlane([S, A], secondPlane);
  s.add({ kind: 'construction.line-intersection', point: P, first: [C, T], second: [S, A], plane: secondPlane }, [
    contained([C, T], secondPlane),
    contained([S, A], secondPlane),
    { kind: 'not-parallel-directions', first: [C, T], second: [A, S] },
  ]);
  lineInPlane([C, T], alpha);
  s.add({ kind: 'incidence.point-on-contained-line', point: P, line: [C, T], plane: alpha }, [online(P, [C, T]), contained([C, T], alpha)]);
  subline([A, P], [S, A]);
  s.add({ kind: 'section.noncollinear-transfer', triangle: [A, C, P], reference: [A, C, S] }, [
    nc([S, A, C]),
    parallel([A, C], [A, C]),
    parallel([A, P], [S, A]),
  ]);
  s.add({ kind: 'section.thales-converse', apex: S, first: [A, O], second: [E, T] }, [nc([A, O, S]), dE, dTSO]);
  s.add({ kind: 'section.scale-compose', first: [E, T], via: [A, O], second: [A, C] }, [
    scale([E, T], [A, O], half),
    scale([A, O], [A, C], half),
  ]);
  endpoint(C, [C, T]);
  endpoint(T, [C, T]);
  const collinear = (first: LineRef, second: LineRef, carrier: LineRef) => {
    // These two explicitly requested subsegments share a proved carrier. Endpoint
    // orientation is an original-proposer spelling choice; all sixteen are finite.
    lineInPlane(first, secondPlane);
    lineInPlane(second, secondPlane);
    const facts = [...new Set([...first, ...second])].map((p) => online(p, carrier));
    for (const a of [first, [first[1], first[0]] as LineRef])
      for (const b of [second, [second[1], second[0]] as LineRef])
        for (const [left, right] of [
          [a, b],
          [b, a],
        ])
          for (const support of [carrier, [carrier[1], carrier[0]] as LineRef])
            s.add({ kind: 'section.collinear-directions', first: left, second: right, carrier: support }, facts);
  };
  collinear([P, E], [P, A], [S, A]);
  collinear([P, T], [P, C], [C, T]);
  s.add({ kind: 'section.triangle-scale', first: [E, T, P], second: [A, C, P], knownFirst: [E, T], knownSecond: [A, C] }, [
    nc([A, C, P]),
    scale([E, T], [A, C], quarter),
    parallel([E, P], [A, P]),
    parallel([T, P], [C, P]),
  ]);
  s.add({ kind: 'section.scale-as-division', point: E, a: P, b: A }, [scale([E, P], [A, P], quarter)]);
  s.add({ kind: 'section.scale-as-division', point: T, a: P, b: C }, [scale([T, P], [C, P], quarter)]);
  for (const equations of [
    [
      { point: E, a: P, b: A },
      { point: E, a: S, b: A },
    ],
    [
      { point: E, a: S, b: A },
      { point: E, a: P, b: A },
    ],
  ] as const)
    s.add({ kind: 'section.division-solve', equations, target: { point: P, a: S, b: A } }, [dEPA, dE]);

  const boundaryTriangle = inv.cycle.slice(0, 3) as unknown as Triple;
  const boundaryPlacements = [...inv.goalCorners, inv.nativePlacement, { point: M, edge: [md.a, md.b] as LineRef }];
  if (!structuralNC(s, boundaryTriangle, boundaryPlacements, [dM, dN, dP])) return [];
  const placements: Placement[] = [...inv.goalCorners, inv.nativePlacement].sort((a, b) =>
    compare(factKey(member(a.point, alpha)), factKey(member(b.point, alpha))),
  );
  placements.push({ point: M, edge: [md.a, md.b] });
  s.add({ kind: 'section.boundary', plane: alpha, cycle: inv.cycle, placements, faces: inv.faces }, [
    ...inv.cycle.map((p) => member(p, alpha)),
    dM,
    dN,
    dP,
    nc(boundaryTriangle),
  ]);
  return [
    immutable({
      id: 'section.pyramid-midpoint-diagonal.corners',
      question,
      cycle: inv.cycle,
      auxiliaries: s.auxiliaries,
      goalCorners: inv.goalCorners,
      planes: s.planes,
      ruleIds: [...new Set(s.demands.map((d) => d.binding.kind))],
      demands: s.demands,
      traceEvents: inv.traceEvents,
    }),
  ];
};
