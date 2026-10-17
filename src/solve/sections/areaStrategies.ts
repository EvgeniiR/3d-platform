/** Finite section area tails. Every numeric result remains a checked theorem output. */
import { RAD_ONE, radFromRat, radSub } from '../../math/rad';
import { rat } from '../../math/rational';
import { auxiliaryId, factKey, immutable, stableKey } from '../claim/identity';
import { proofContext } from '../claim/policy';
import type { Cycle, LineRef, PointRecord, ProofContext, ProofSnapshot, RuleBinding, Square, Triple } from '../claim/types';
import type { ClaimDemand } from '../planning/demandTypes';
import { lengthDemand, metricLine as line, MetricSpine, orthogonalDemand as orthogonal } from '../planning/metricDemands';
import { sectionNativeFaces } from '../rules/sectionIncidence';
import { SECTION_AUTHORITY, sectionCapability } from '../rules/sectionSources';
import type { SectionPlanRecipe } from './types';
import { pyramidCornerInventory } from './traceCertificate';

const on = (point: string, carrier: LineRef): ClaimDemand => ({ kind: 'on-line', point, line: carrier });
const inside = (point: string, plane: string): ClaimDemand => ({ kind: 'in-plane', point, plane });
const contained = (carrier: LineRef, plane: string): ClaimDemand => ({ kind: 'line-in-plane', line: carrier, plane });
const normal = (carrier: LineRef, plane: string): ClaimDemand => ({ kind: 'line-perp-plane', line: carrier, plane });
const convex = (cycle: Cycle): Extract<ClaimDemand, { kind: 'convex-polygon' }> => ({ kind: 'convex-polygon', cycle });
const parallel = (first: LineRef, second: LineRef): ClaimDemand => ({ kind: 'parallel-directions', first, second });
const sameLine = (a: LineRef, b: LineRef) => stableKey(line(...a)) === stableKey(line(...b));
type Division = Extract<ClaimDemand, { kind: 'division' }>;

/**
 * Consumes the corner lane's five intersection placements, divisions and boundary demands.
 * This is declaration composition, not search or a claim that the input proves its boundary.
 * Triangle requests are bindings; the shared focus adapter supplies proposal-only hints.
 */
export function extendCubeAreaRecipe(
  base: ProofSnapshot,
  context: ProofContext,
  cornerRecipe: SectionPlanRecipe,
): SectionPlanRecipe | null {
  const policy = proofContext(context);
  if (policy.method === 'volume' || !SECTION_AUTHORITY.validate(base)) return null;
  const cap = sectionCapability(base),
    question = cornerRecipe.question;
  if (
    cap?.family !== 'cube-parallel-triangle' ||
    question.kind !== 'section' ||
    base.section?.kind !== question.kind ||
    question.plane !== base.section.plane ||
    cornerRecipe.goalCorners.length !== 5
  )
    return null;
  const { A, B, C, D, A1, C1, D1, K } = cap.roles;
  const kd = base.points[K]?.definition;
  if (kd?.kind !== 'division') return null;
  const t = kd.a === A ? kd.t : radSub(RAD_ONE, kd.t),
    other = radSub(RAD_ONE, t);
  const edges: readonly LineRef[] = [
    [A, B],
    [B, C],
    [C, C1],
    [C1, D1],
    [D1, A1],
  ];
  const corners = edges.map((edge) => cornerRecipe.goalCorners.filter((p) => sameLine(p.edge, edge)));
  if (corners.some((matches) => matches.length !== 1)) return null;
  const [P, Q, R, U, V] = corners.map(([placement]) => placement.point);
  const expected = [K, P, Q, R, U, V];
  if (new Set(expected).size !== 6 || factKey(convex(expected)) !== factKey(convex(cornerRecipe.cycle))) return null;
  const points: Record<string, PointRecord> = { ...base.points, ...cornerRecipe.auxiliaries };
  for (const [i, point] of [P, Q, R, U, V].entries()) {
    const record = cornerRecipe.auxiliaries[point],
      d = record?.definition;
    if (
      base.points[point] ||
      record?.origin !== 'auxiliary' ||
      d?.kind !== 'parallel-intersection' ||
      auxiliaryId(d) !== point ||
      !sameLine(d.carrier, edges[i])
    )
      return null;
  }
  // Only the five paid corners belong to the upstream inventory. The tail owns three feet.
  if (Object.keys(cornerRecipe.auxiliaries).length !== 5) return null;
  for (const [id, record] of Object.entries(cornerRecipe.planes))
    if (base.planes[id] && stableKey(base.planes[id]) !== stableKey(record)) return null;

  const spine = new MetricSpine(base);
  Object.assign(spine.planes, cornerRecipe.planes);
  const add = (binding: RuleBinding, facts: readonly ClaimDemand[] = []) => spine.add(binding, facts);
  const divisions: Division[] = [
    { kind: 'division', point: K, a: kd.a, b: kd.b, t: kd.t },
    { kind: 'division', point: P, a: A, b: B, t },
    { kind: 'division', point: Q, a: B, b: C, t: other },
    { kind: 'division', point: R, a: C, b: C1, t },
    { kind: 'division', point: U, a: C1, b: D1, t: other },
    { kind: 'division', point: V, a: D1, b: A1, t },
  ];
  const dOf = (point: string) => divisions.find((d) => d.point === point)!;
  const existence = (ids: readonly string[]): ClaimDemand[] =>
    [...new Set(ids)].flatMap((point): ClaimDemand[] => {
      const record = points[point];
      if (!record || record.origin === 'given') return [];
      const d = record.definition;
      if (d.kind === 'parallel-intersection') return [on(point, d.carrier)];
      if (d.kind === 'foot-line') return [{ kind: 'foot-line', point: d.point, line: d.line, foot: point }];
      return [];
    });
  function endpoint(point: string, carrier: LineRef) {
    add({ kind: 'incidence.definition', point, carrier: { kind: 'line', line: carrier } }, existence(carrier));
  }
  function contain(carrier: LineRef, plane: string) {
    add(
      { kind: 'incidence.line-in-plane', line: carrier, plane },
      carrier.map((p) => inside(p, plane)),
    );
  }
  function memberOn(point: string, carrier: LineRef, plane: string) {
    contain(line(...carrier), plane);
    // The proposer retains the established on-line claim's carrier orientation.
    add({ kind: 'incidence.point-on-contained-line', point, line: carrier, plane }, [on(point, carrier), contained(carrier, plane)]);
  }
  function nativeFace(vertices: readonly string[]) {
    const cycle = sectionNativeFaces(base.figure!).find(
      (face) => face.length === vertices.length && vertices.every((v) => face.includes(v)),
    )!;
    const plane = spine.carrier([cycle[0], cycle[1], cycle[2]]);
    add({ kind: 'section.native-face', cycle, plane });
    return { cycle: cycle as Square, plane };
  }
  const { cycle: rectangle, plane: floor } = nativeFace([A, B, C, D]);
  const rear = nativeFace([D, C, C1, D1]),
    left = nativeFace([A, D, D1, A1]);
  for (const point of [P, Q]) {
    const d = points[point].definition;
    if (d.kind !== 'parallel-intersection') return null;
    memberOn(point, d.carrier, floor);
  }
  function foot(point: string, carrier: LineRef, preferredName: string) {
    const definition = { kind: 'foot-line' as const, point, line: carrier },
      id = auxiliaryId(definition);
    if (points[id]) return null;
    const record = { origin: 'auxiliary' as const, definition, preferredName };
    spine.auxiliaries[id] = record;
    points[id] = record;
    add({ kind: 'construction.foot-line', point, line: carrier, foot: id }, existence([point, ...carrier]));
    return id;
  }
  // Keep these as foot-line definitions: S0 groups precisely these two related constructions.
  const U0 = foot(U, line(D, C), 'U0'),
    V0 = foot(V, line(A, D), 'V0'),
    H = foot(A, line(P, Q), 'H');
  if (!U0 || !V0 || !H) return null;
  for (const [point, projected, carrier, side] of [
    [U, U0, line(D, C), rear],
    [V, V0, line(A, D), left],
  ] as const) {
    const definition = points[point].definition;
    if (definition.kind !== 'parallel-intersection') return null;
    memberOn(point, definition.carrier, side.plane);
    memberOn(projected, carrier, side.plane);
    memberOn(projected, carrier, floor);
    const vertical = line(D, D1),
      projectionLine = line(point, projected);
    contain(vertical, side.plane);
    add({ kind: 'perpendicular.planes', first: side.plane, second: floor, line: vertical }, [
      contained(vertical, side.plane),
      normal(vertical, floor),
    ]);
    contain(projectionLine, side.plane);
    endpoint(projected, projectionLine);
    add({ kind: 'perpendicular.plane-section', first: side.plane, second: floor, edge: carrier, line: projectionLine, at: projected }, [
      { kind: 'planes-perpendicular', first: side.plane, second: floor },
      contained(carrier, side.plane),
      contained(carrier, floor),
      contained(projectionLine, side.plane),
      orthogonal(projectionLine, carrier),
      on(projected, carrier),
      on(projected, projectionLine),
      inside(projected, side.plane),
    ]);
  }
  function subcarrier(first: LineRef, support: LineRef) {
    for (const p of first) if (support.includes(p)) endpoint(p, support);
    add(
      { kind: 'parallel.on-line', first, second: support },
      first.map((p) => on(p, support)),
    );
  }
  function transfer(first: LineRef, second: LineRef, perpendicular: LineRef) {
    add({ kind: 'parallel.perpendicular-transfer', first, second, normal: perpendicular }, [
      parallel(first, second),
      orthogonal(first, perpendicular),
    ]);
  }
  // The two native vertical subsegments need typed incidence and two base directions.
  for (const [point, projected, top, neighbours] of [
    [K, A, A1, [B, D]],
    [R, C, C1, [B, D]],
  ] as const) {
    const carrier = line(projected, top),
      segment = line(point, projected),
      d = dOf(point);
    for (const p of carrier) endpoint(p, carrier);
    add({ kind: 'incidence.affine', point, carrier: { kind: 'line', line: carrier } }, [d, ...carrier.map((p) => on(p, carrier))]);
    subcarrier(segment, carrier);
    const directions = neighbours.map((p) => line(projected, p));
    for (const direction of directions) {
      contain(direction, floor);
      endpoint(projected, direction);
      transfer(carrier, segment, direction);
    }
    // Orthogonal fact identity is unordered; either original producer order can reach the proposer.
    for (const [first, second] of [directions, [...directions].reverse()])
      add({ kind: 'perpendicular.two-directions', line: segment, first, second, plane: floor, intersection: projected }, [
        orthogonal(segment, first),
        orthogonal(segment, second),
        contained(first, floor),
        contained(second, floor),
        on(projected, first),
        on(projected, second),
      ]);
  }
  for (const [point, projected] of [
    [K, A],
    [R, C],
    [U, U0],
    [V, V0],
  ])
    add({ kind: 'projection.foot-plane', point, plane: floor, foot: projected }, [
      inside(projected, floor),
      normal(line(point, projected), floor),
    ]);

  // Native metrics use the shared spine. Derived shares are demanded from Nash's Thales chain.
  if (!spine.construct(K)) return null;
  for (const d of divisions) {
    if (!spine.ensureLength(d.a, d.b)) return null;
    add({ kind: 'metric.division-length', point: d.point, a: d.a, b: d.b }, [d, lengthDemand(d.a, d.b)]);
  }
  // Orthogonal projection preserves the already proved directed share. Native vertical
  // endpoint feet and the two constructed plane feet remain actual theorem premises.
  for (const [point, projected] of [
    [C1, C],
    [D1, D],
    [A1, A],
  ])
    add({ kind: 'projection.foot-plane', point, plane: floor, foot: projected }, [
      inside(projected, floor),
      normal(line(point, projected), floor),
    ]);
  for (const [point, projected, a, b, firstFoot, secondFoot] of [
    [U, U0, C1, D1, C, D],
    [V, V0, D1, A1, D, A],
  ] as const) {
    const input = dOf(point),
      carrier = line(firstFoot, secondFoot);
    if (!spine.ensureLength(...carrier)) return null;
    add({ kind: 'projection.division', point, a, b, foot: projected, firstFoot, secondFoot, plane: floor }, [
      input,
      { kind: 'foot-plane', point: a, plane: floor, foot: firstFoot },
      { kind: 'foot-plane', point: b, plane: floor, foot: secondFoot },
      { kind: 'foot-plane', point, plane: floor, foot: projected },
    ]);
    const d: Division = { kind: 'division', point: projected, a: firstFoot, b: secondFoot, t: input.t };
    divisions.push(d);
    add({ kind: 'metric.division-length', point: projected, a: d.a, b: d.b }, [d, lengthDemand(...carrier)]);
  }
  // AQ belongs to the right triangle ABQ; no affine-length or AC metric detour.
  subcarrier(line(B, Q), line(B, C));
  transfer(line(B, C), line(B, Q), line(A, B));
  for (const [a, b] of [
    [A, Q],
    [Q, A],
  ])
    add({ kind: 'metric.pythagoras', at: B, a, b }, [orthogonal(line(A, B), line(B, Q)), lengthDemand(A, B), lengthDemand(B, Q)]);
  function rightSubsegments(at: string, a: string, b: string, first: LineRef, second: LineRef) {
    const x = line(at, a),
      y = line(at, b);
    subcarrier(x, first);
    subcarrier(y, second);
    transfer(first, x, second);
    transfer(second, y, x);
  }
  rightSubsegments(B, P, Q, line(A, B), line(B, C));
  rightSubsegments(D, U0, V0, line(C, D), line(A, D));
  const pbq: Triple = [P, B, Q],
    duv: Triple = [U0, D, V0];
  for (const [triangle, rightVertex] of [
    [pbq, B],
    [duv, D],
  ] as const) {
    const [a, b] = triangle.filter((p) => p !== rightVertex);
    add({ kind: 'area.right-triangle', triangle, rightVertex }, [
      orthogonal(line(rightVertex, a), line(rightVertex, b)),
      lengthDemand(rightVertex, a),
      lengthDemand(rightVertex, b),
    ]);
  }
  for (const [a, b] of [
    [P, Q],
    [Q, P],
  ])
    add({ kind: 'metric.pythagoras', at: B, a, b }, [orthogonal(line(B, P), line(B, Q)), lengthDemand(B, P), lengthDemand(B, Q)]);
  const pq = line(P, Q);
  add({ kind: 'metric.foot-line-lengths', point: A, a: pq[0], b: pq[1], foot: H }, [
    { kind: 'foot-line', point: A, line: pq, foot: H },
    lengthDemand(...pq),
    lengthDemand(A, P),
    lengthDemand(A, Q),
  ]);
  contain(pq, floor);
  memberOn(H, pq, floor);
  contain(line(A, H), floor);
  add({ kind: 'perpendicular.plane-direction', normal: line(A, K), line: line(A, H), plane: floor }, [
    normal(line(A, K), floor),
    contained(line(A, H), floor),
  ]);
  add({ kind: 'perpendicular.three', point: K, projection: A, foot: H, plane: floor, line: pq }, [
    { kind: 'foot-plane', point: K, plane: floor, foot: A },
    inside(A, floor),
    contained(pq, floor),
    { kind: 'foot-line', point: A, line: pq, foot: H },
  ]);
  const [a, b] = line(A, K);
  add({ kind: 'angle.right-ratio', at: H, a, b, right: A }, [orthogonal(line(A, K), line(A, H)), lengthDemand(A, K), lengthDemand(A, H)]);
  add({ kind: 'angle.linear-dihedral', edge: pq, first: K, second: A, firstFoot: H, secondFoot: H, translated: A }, [
    on(H, pq),
    orthogonal(line(H, K), pq),
    orthogonal(line(H, A), pq),
    { kind: 'angle', target: { kind: 'rays', at: H, first: K, second: A } },
  ]);
  const cutting = question.plane;
  add({ kind: 'angle.planes', first: cutting, second: floor, edge: pq, firstSide: K, secondSide: A }, [
    ...pq.flatMap((p) => [inside(p, cutting), inside(p, floor)]),
    inside(K, cutting),
    inside(A, floor),
    { kind: 'angle', target: { kind: 'dihedral', edge: pq, first: K, second: A } },
  ]);

  const [ra, rb, rc, rd] = rectangle;
  add({ kind: 'section.shape', cycle: rectangle, property: 'parallelogram' }, [
    convex(rectangle),
    parallel(line(ra, rb), line(rc, rd)),
    parallel(line(rb, rc), line(rd, ra)),
  ]);
  add({ kind: 'section.shape', cycle: rectangle, property: 'rectangle' }, [
    convex(rectangle),
    { kind: 'shape', cycle: rectangle, property: 'parallelogram' },
    orthogonal(line(ra, rb), line(ra, rd)),
  ]);
  if (!spine.ensureLength(ra, rb) || !spine.ensureLength(rb, rc)) return null;
  add({ kind: 'section.area-rectangle', cycle: rectangle }, [
    { kind: 'shape', cycle: rectangle, property: 'rectangle' },
    lengthDemand(ra, rb),
    lengthDemand(rb, rc),
  ]);
  const cuts: Extract<RuleBinding, { kind: 'section.area-corner-cuts' }>['cuts'] = rectangle.flatMap((vertex, i) => {
    if (vertex !== B && vertex !== D) return [];
    const previous = rectangle[(i + 3) % 4];
    const pair = vertex === B ? (previous === A ? [P, Q] : [Q, P]) : previous === C ? [U0, V0] : [V0, U0];
    return [{ corner: i as 0 | 1 | 2 | 3, incoming: pair[0], outgoing: pair[1] }];
  });
  const outline = rectangle.flatMap((vertex, i) => {
    const cut = cuts.find((c) => c.corner === i);
    return cut ? [cut.incoming, cut.outgoing] : [vertex];
  });
  add({ kind: 'section.area-corner-cuts', rectangle, outline, cuts }, [
    { kind: 'shape', cycle: rectangle, property: 'rectangle' },
    { kind: 'polygon-area-sq', cycle: rectangle },
    ...[P, Q, U0, V0].map(dOf),
    { kind: 'triangle-area-sq', triangle: pbq },
    { kind: 'triangle-area-sq', triangle: duv },
  ]);
  const feet = new Map([
      [K, A],
      [P, P],
      [Q, Q],
      [R, C],
      [U, U0],
      [V, V0],
    ]),
    cycle = cornerRecipe.cycle;
  const projected = cycle.map((p) => feet.get(p)!);
  add({ kind: 'section.area-projection', cycle, projected, first: cutting, second: floor }, [
    convex(cycle),
    convex(projected),
    ...cycle.map((p) => inside(p, cutting)),
    ...projected.map((p) => inside(p, floor)),
    ...cycle.filter((p) => p !== feet.get(p)).map((p): ClaimDemand => ({ kind: 'foot-plane', point: p, plane: floor, foot: feet.get(p)! })),
    { kind: 'polygon-area-sq', cycle: projected },
    { kind: 'angle', target: { kind: 'planes', first: cutting, second: floor } },
  ]);
  add({ kind: 'section.area-goal', plane: cutting, cycle }, [
    { kind: 'section-boundary', plane: cutting, cycle },
    { kind: 'polygon-area-sq', cycle },
  ]);

  const tail = spine.demands.slice();
  spine.demands.length = 0;
  for (const demand of [...cornerRecipe.demands, ...tail]) add(demand.binding, demand.facts);
  return immutable({
    ...cornerRecipe,
    id: `${cornerRecipe.id}.area-projection`,
    auxiliaries: { ...cornerRecipe.auxiliaries, ...spine.auxiliaries },
    planes: spine.planes,
    ruleIds: [...new Set([...cornerRecipe.ruleIds, ...spine.demands.map((d) => d.binding.kind)])].sort(),
    demands: spine.demands,
  });
}

/** Compatibility entry: the complete two-triangle argument, with no added points. */
export function extendPyramidAreaRecipe(
  base: ProofSnapshot,
  context: ProofContext,
  cornerRecipe: SectionPlanRecipe,
): SectionPlanRecipe | null {
  return pyramidAreaRecipe(base, context, cornerRecipe, 'fan');
}

/** Two complete bounded competitors; declaration order does not select the winning proof. */
export function extendPyramidAreaRecipes(
  base: ProofSnapshot,
  context: ProofContext,
  cornerRecipe: SectionPlanRecipe,
): readonly SectionPlanRecipe[] {
  const fan = pyramidAreaRecipe(base, context, cornerRecipe, 'fan');
  const diagonal = pyramidAreaRecipe(base, context, cornerRecipe, 'perpendicular-diagonals');
  return fan && diagonal ? immutable([fan, diagonal]) : [];
}

function pyramidAreaRecipe(
  base: ProofSnapshot,
  context: ProofContext,
  cornerRecipe: SectionPlanRecipe,
  method: 'fan' | 'perpendicular-diagonals',
): SectionPlanRecipe | null {
  const policy = proofContext(context),
    cap = sectionCapability(base);
  if (
    policy.method === 'volume' ||
    !SECTION_AUTHORITY.validate(base) ||
    cap?.family !== 'pyramid-midpoint-diagonal' ||
    base.figure?.kind !== 'regular-pyramid' ||
    cornerRecipe.question.kind !== 'section' ||
    base.section?.kind !== 'section' ||
    cornerRecipe.question.plane !== base.section.plane
  )
    return null;
  const inventory = pyramidCornerInventory(cap.roles, base.figure),
    cycle = cornerRecipe.cycle;
  if (
    factKey(convex(cycle)) !== factKey(convex(inventory.cycle)) ||
    stableKey(cornerRecipe.goalCorners) !== stableKey(inventory.goalCorners) ||
    stableKey(cornerRecipe.auxiliaries) !== stableKey(inventory.auxiliaries)
  )
    return null;
  if (
    !cornerRecipe.demands.some(
      ({ binding: b }) =>
        b.kind === 'section.boundary' && b.plane === cornerRecipe.question.plane && factKey(convex(b.cycle)) === factKey(convex(cycle)),
    )
  )
    return null;
  for (const [id, record] of Object.entries(cornerRecipe.planes))
    if (base.planes[id] && stableKey(base.planes[id]) !== stableKey(record)) return null;
  const { A, B, C, D, S, M, N, O, T, E, P } = inventory.points;
  const secondPlane = inventory.secondDiagonal,
    s = new MetricSpine(base);
  Object.assign(s.planes, cornerRecipe.planes);
  Object.assign(s.auxiliaries, cornerRecipe.auxiliaries);
  for (const demand of cornerRecipe.demands) s.add(demand.binding, demand.facts);
  const half = radFromRat(rat(1, 2)),
    quarter = radFromRat(rat(1, 4));
  const division = (point: string, a: string, b: string, t = half): Division => ({ kind: 'division', point, a, b, t });
  const scale = (first: LineRef, second: LineRef, value = half): ClaimDemand => ({ kind: 'directed-scale', first, second, scale: value });
  const od = inventory.auxiliaries[O].definition;
  if (od.kind !== 'midpoint') return null;
  const dO = division(O, od.a, od.b),
    dOAC = division(O, A, C),
    dE = division(E, S, A),
    dT = division(T, M, N),
    dTSO = division(T, S, O),
    dTPC = division(T, P, C, quarter);
  const existence = (point: string): ClaimDemand[] =>
    point === O ? [dO] : point === E ? [dE] : point === T ? [dT] : point === N ? [on(N, [S, D])] : point === P ? [on(P, [C, T])] : [];
  const endpoint = (point: string, carrier: LineRef) => {
    const canonical = line(...carrier);
    s.add({ kind: 'incidence.definition', point, carrier: { kind: 'line', line: canonical } }, canonical.flatMap(existence));
  };
  const onDivision = (point: string, a: string, b: string, claim: ClaimDemand) => {
    const carrier = line(a, b);
    endpoint(a, carrier);
    endpoint(b, carrier);
    s.add({ kind: 'incidence.affine', point, carrier: { kind: 'line', line: carrier } }, [claim, on(a, carrier), on(b, carrier)]);
  };
  const lineInPlane = (carrier: LineRef, plane: string) => {
    const canonical = line(...carrier);
    s.add(
      { kind: 'incidence.line-in-plane', line: canonical, plane },
      canonical.map((p) => inside(p, plane)),
    );
    return canonical;
  };
  const subline = (first: LineRef, carrier: LineRef) => {
    s.add(
      { kind: 'parallel.on-line', first: line(...first), second: line(...carrier) },
      first.map((p) => on(p, carrier)),
    );
  };
  const transferPerpendicular = (first: LineRef, second: LineRef, normal: LineRef) =>
    s.add(
      {
        kind: 'parallel.perpendicular-transfer',
        first: line(...first),
        second: line(...second),
        normal: line(...normal),
      },
      [parallel(first, second), orthogonal(first, normal)],
    );
  const pythagoras = (at: string, a: string, b: string) => {
    for (const [left, right] of [
      [a, b],
      [b, a],
    ])
      s.add({ kind: 'metric.pythagoras', at, a: left, b: right }, [orthogonal([at, a], [at, b]), lengthDemand(at, a), lengthDemand(at, b)]);
  };
  s.centre(base.figure.base);
  s.pythagoras(B, A, C);
  s.pythagoras(A, B, D);
  s.orthogonal([S, O], [A, C]);
  s.orthogonal([S, O], [B, D]);
  // Both area candidates prove the same diagonal lengths and orthogonality.
  for (const [a, b] of [
    [A, C],
    [C, A],
  ])
    s.add({ kind: 'metric.isosceles-altitude', vertex: B, a, b, midpoint: O }, [
      dOAC,
      lengthDemand(B, A),
      lengthDemand(B, C),
      lengthDemand(A, C),
    ]);
  s.ensureLength(B, A);
  s.ensureLength(B, C);
  subline([B, O], [B, D]);
  transferPerpendicular([B, O], [B, D], [A, C]);
  lineInPlane([A, C], secondPlane);
  lineInPlane([S, O], secondPlane);
  endpoint(O, [S, O]);
  // Original proposers may list the two independent directions in either order.
  for (const [first, second] of [
    [line(A, C), line(S, O)],
    [line(S, O), line(A, C)],
  ])
    s.add({ kind: 'perpendicular.two-directions', line: line(B, D), first, second, plane: secondPlane, intersection: O }, [
      orthogonal([B, D], first),
      orthogonal([B, D], second),
      contained(first, secondPlane),
      contained(second, secondPlane),
      on(O, first),
      on(O, second),
    ]);
  s.add({ kind: 'metric.division-length', point: T, a: S, b: O }, [dTSO, lengthDemand(S, O)]);
  for (const [a, b] of [
    [A, C],
    [C, A],
  ])
    s.add({ kind: 'metric.division-length', point: O, a, b }, [dOAC, lengthDemand(A, C)]);
  subline([O, C], [A, C]);
  transferPerpendicular([A, C], [O, C], [S, O]);
  subline([O, T], [S, O]);
  transferPerpendicular([S, O], [O, T], [O, C]);
  pythagoras(O, C, T);
  s.add({ kind: 'section.scale-length', first: [M, N], second: [B, D] }, [scale([M, N], [B, D], half), lengthDemand(B, D)]);
  s.add({ kind: 'section.division-scale', division: { point: T, a: P, b: C } }, [dTPC]);
  s.add({ kind: 'section.scale-length', first: [P, C], second: [T, C] }, [
    scale([T, C], [P, C], radSub(RAD_ONE, quarter)),
    lengthDemand(T, C),
  ]);
  onDivision(T, P, C, dTPC);
  lineInPlane([P, C], secondPlane);
  s.add({ kind: 'perpendicular.plane-direction', normal: line(B, D), line: line(P, C), plane: secondPlane }, [
    normal(line(B, D), secondPlane),
    contained([P, C], secondPlane),
  ]);
  transferPerpendicular([B, D], [M, N], [P, C]);
  if (method === 'perpendicular-diagonals') {
    s.add({ kind: 'section.area-perpendicular-diagonals', cycle: cycle as Square }, [
      convex(cycle),
      orthogonal([M, N], [P, C]),
      lengthDemand(M, N),
      lengthDemand(P, C),
    ]);
  } else {
    s.add({ kind: 'metric.division-length', point: T, a: M, b: N }, [dT, lengthDemand(M, N)]);
    for (const vertex of [M, N]) {
      subline([vertex, T], [M, N]);
      transferPerpendicular([M, N], [vertex, T], [P, C]);
      const triangle: Triple = [P, vertex, C];
      s.add({ kind: 'area.base-altitude', triangle, vertex, foot: T }, [
        on(T, [P, C]),
        orthogonal([vertex, T], [P, C]),
        lengthDemand(P, C),
        lengthDemand(vertex, T),
      ]);
    }
    const start = cycle.indexOf(P),
      rotated = [...cycle.slice(start), ...cycle.slice(0, start)];
    const triangles: Triple[] = [
      [rotated[0], rotated[1], rotated[2]],
      [rotated[0], rotated[2], rotated[3]],
    ];
    s.add({ kind: 'section.area-fan', cycle, triangles }, [
      convex(cycle),
      ...triangles.map((triangle): ClaimDemand => ({ kind: 'triangle-area-sq', triangle })),
    ]);
  }
  s.add({ kind: 'section.area-goal', plane: cornerRecipe.question.plane, cycle }, [
    { kind: 'section-boundary', plane: cornerRecipe.question.plane, cycle },
    { kind: 'polygon-area-sq', cycle },
  ]);
  return immutable({
    ...cornerRecipe,
    id: `${cornerRecipe.id}.area-${method}`,
    planes: s.planes,
    demands: s.demands,
    ruleIds: [...new Set(s.demands.map((d) => d.binding.kind))].sort(),
  });
}
