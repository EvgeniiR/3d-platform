/** Inverse school criteria propose individual open obligations, independently of any proof recipe. */
import { squareDiagonalTriangle } from '../claim/trihedralCorner';
import { structuralIndex } from '../planning/structure';
import { centreId } from '../planning/structure/virtualPoints';
import { isoscelesAreaAltitudes } from './incrementalMeasures';
import { parseExact } from '../../math/parse';
import { radEq, radIsZero } from '../../math/rad';
import { vCross, vDot, vEq, vIsZero, vLenSq, vMid, vSub } from '../../math/vec3';
import { planeFromPoints, type Plane } from '../../geometry/section';
import { canonicalLine, stableKey } from '../claim/identity';
import { planeTriple } from '../claim/planes';
import { definitionParents, definitionWitnesses } from '../definitions/declarations';
import { eligibleDefinition } from './figureDefinitionArena';
import { holds, resolvePoint } from '../claim/truth';
import type { ClaimPattern, LineRef, RuleBinding } from '../claim/types';
import type { IncrementalGeometryCursor, IncrementalGeometryEvent, IncrementalGeometryView } from './incrementalGeometry';

const HALF = parseExact('1/2');
const sameLine = (first: LineRef, second: LineRef) => stableKey(canonicalLine(first)) === stableKey(canonicalLine(second));
const orthogonal = (first: LineRef, second: LineRef) => ({ kind: 'orthogonal-directions' as const, first, second });
const length = (segment: LineRef): ClaimPattern => ({ kind: 'length-sq', segment });
const row = (binding: RuleBinding, premises: readonly ClaimPattern[], eager?: true): IncrementalGeometryEvent => ({
  kind: 'row',
  obligation: { binding, premises, conditions: [] },
  eager,
});

/** The median theorem on the median from `vertex` to the midpoint of the base a-b; it gives the median's direction and length at once. */
function* medianRows(view: IncrementalGeometryView, vertex: string, midpoint: string, a: string, b: string): IncrementalGeometryCursor {
  const cycle = [vertex, a, b] as const;
  const division = { kind: 'division' as const, point: midpoint, a, b, t: HALF };
  const squares = squareDiagonalTriangle(cycle, view.factsOfKinds?.('square') ?? []);
  if (squares)
    yield row({ kind: 'regular.side-altitude', cycle, vertex, side: [a, b], foot: midpoint }, [
      ...squares,
      division,
      { kind: 'on-line', point: midpoint, line: [a, b] },
      length([a, b]),
    ]);
  yield row({ kind: 'metric.isosceles-altitude', vertex, a, b, midpoint }, [
    division,
    length([vertex, a]),
    length([vertex, b]),
    length([a, b]),
  ]);
}
const definedMidpoint = (view: IncrementalGeometryView, point: string) => {
  const definition = view.snapshot().points[point]?.definition;
  return definition?.kind === 'midpoint' || (definition?.kind === 'division' && radEq(definition.t, HALF)) ? definition : undefined;
};

function medianWitness(view: IncrementalGeometryView, vertex: string, midpoint: string, side: LineRef) {
  const snapshot = view.snapshot();
  const p = resolvePoint(snapshot, vertex),
    a = resolvePoint(snapshot, side[0]),
    b = resolvePoint(snapshot, side[1]);
  return (
    !side.includes(vertex) &&
    p &&
    a &&
    b &&
    radEq(vLenSq(vSub(p, a)), vLenSq(vSub(p, b))) &&
    holds(snapshot, orthogonal([vertex, midpoint], side))
  );
}

/** Prefer the altitude property of an isosceles median over a length calculation and a converse. */
export function* midpointPerpendicularRoles(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const goal = view.goal;
  if (goal.kind !== 'orthogonal-directions') return;
  for (const [median, carrier] of [
    [goal.first, goal.second],
    [goal.second, goal.first],
  ] as const) {
    for (const midpoint of median) {
      while (!view.spend()) yield { kind: 'checkpoint' };
      const definition = definedMidpoint(view, midpoint);
      if (!definition) continue;
      const side = canonicalLine([definition.a, definition.b]);
      const vertex = median.find((point) => point !== midpoint)!;
      if (!carrier.every((point) => point === midpoint || side.includes(point)) || !medianWitness(view, vertex, midpoint, side)) continue;
      const snapshot = view.snapshot();
      // The centre-to-side radius measures the same segment that the normal section needs perpendicular to the side.
      if (view.requestedGoals?.().some((root) => root.kind === 'distance-sq' && root.point === vertex)) {
        const radius = view.rules?.find(({ id }) => id === 'regular.radius');
        for (const obligation of radius?.backward?.({
          goal: length(median),
          snapshot,
          points: view.points(),
          factsOfKind: view.factsOfKinds,
          spend: view.spend,
        }) ?? []) {
          const { binding } = obligation;
          if (binding.kind === 'regular.radius' && binding.centre === vertex && binding.sideMidpoint === midpoint)
            yield { kind: 'row', obligation, eager: true };
        }
      }
      const axialBase = structuralIndex(snapshot).structure.normals.find(
        ({ foot, line, ring }) =>
          foot === 'centre' &&
          line.includes(vertex) &&
          !ring.includes(vertex) &&
          ring.some((point, at) => sameLine([point, ring[(at + 1) % ring.length]], side)),
      )?.ring;
      if (
        axialBase &&
        view.requestedGoals?.().some((root) => root.kind === 'distance-sq' && axialBase.includes(root.point)) &&
        view.rules?.some(({ id }) => id === 'pyramid.face-apothem')
      ) {
        yield row({ kind: 'pyramid.face-apothem', apex: vertex, midpoint, side }, [
          { kind: 'regular-polygon', cycle: axialBase },
          { kind: 'division', a: side[0], b: side[1], point: midpoint, t: HALF },
          length(side),
        ]);
      }
      yield* medianRows(view, vertex, midpoint, side[0], side[1]);
      if (!sameLine(carrier, side)) {
        const direction: ClaimPattern = { kind: 'parallel-directions', first: carrier, second: side };
        yield row(
          { kind: 'parallel.on-line', first: carrier, second: side },
          carrier.map((point) => ({ kind: 'on-line', point, line: side })),
        );
        yield row({ kind: 'parallel.perpendicular-transfer', first: side, second: carrier, normal: median }, [
          direction,
          orthogonal(side, median),
        ]);
      }
    }
  }
}

/** Two isosceles faces on one edge supply the normal to the plane of their medians. */
export function* commonMedianNormalRoles(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const goal = view.goal;
  if (goal.kind !== 'line-perp-plane') return;
  const snapshot = view.snapshot();
  for (const midpoint of view.points()) {
    while (!view.spend()) yield { kind: 'checkpoint' };
    const definition = definedMidpoint(view, midpoint);
    if (
      !definition ||
      !sameLine(goal.line, [definition.a, definition.b]) ||
      !holds(snapshot, { kind: 'in-plane', point: midpoint, plane: goal.plane })
    )
      continue;
    const medians: LineRef[] = [];
    for (const vertex of view.points()) {
      while (!view.spend()) yield { kind: 'checkpoint' };
      if (
        snapshot.points[vertex]?.origin !== 'given' ||
        vertex === midpoint ||
        !holds(snapshot, { kind: 'in-plane', point: vertex, plane: goal.plane }) ||
        !medianWitness(view, vertex, midpoint, goal.line)
      )
        continue;
      for (const first of medians) {
        while (!view.spend()) yield { kind: 'checkpoint' };
        const second = canonicalLine([vertex, midpoint]);
        if (holds(snapshot, { kind: 'parallel-directions', first, second })) continue;
        yield row({ kind: 'perpendicular.two-directions', line: goal.line, first, second, plane: goal.plane, intersection: midpoint }, [
          orthogonal(goal.line, first),
          orthogonal(goal.line, second),
          { kind: 'line-in-plane', line: first, plane: goal.plane },
          { kind: 'line-in-plane', line: second, plane: goal.plane },
          { kind: 'on-line', point: midpoint, line: first },
          { kind: 'on-line', point: midpoint, line: second },
        ]);
      }
      medians.push(canonicalLine([vertex, midpoint]));
    }
  }
}

/**
 * The median theorem as a repair asks it first (`repairRoles`). A first proof reaches the altitude and the length of a median by
 * separate routes, and the rows of the ordinary scan come after theirs, so a search that stops at its first support never meets the
 * theorem. A foot is taken at its position: the centre of a square is the midpoint of either diagonal, whichever one defines it.
 */
export function* isoscelesMedianRoles(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const goal = view.goal;
  yield* isoscelesAreaAltitudes(view);
  if (goal.kind === 'length-sq') {
    for (const midpoint of goal.segment) {
      while (!view.spend()) yield { kind: 'checkpoint' };
      const definition = definedMidpoint(view, midpoint),
        vertex = goal.segment.find((point) => point !== midpoint)!;
      if (definition && vertex !== definition.a && vertex !== definition.b)
        yield* medianRows(view, vertex, midpoint, definition.a, definition.b);
    }
  } else if (goal.kind === 'orthogonal-directions')
    for (const [median, base] of [
      [goal.first, goal.second],
      [goal.second, goal.first],
    ] as const)
      for (const midpoint of median) {
        while (!view.spend()) yield { kind: 'checkpoint' };
        if (holds(view.snapshot(), { kind: 'division', point: midpoint, a: base[0], b: base[1], t: HALF }))
          yield* medianRows(
            view,
            median.find((point) => point !== midpoint)!,
            midpoint,
            base[0],
            base[1],
          );
      }
}

function* namedPerpendicularPyramidAxis(view: IncrementalGeometryView, first: string, second: string): IncrementalGeometryCursor {
  const snapshot = view.snapshot();
  const index = structuralIndex(snapshot);
  const axis = index.structure.normals.find(
    ({ source, ring }) =>
      source === 'pyramid-axis' && index.structure.rings.some((candidate) => candidate.square && candidate.cycle === ring),
  );
  if (!axis) return;
  const originalCentre = centreId(axis.ring);
  const apex = axis.line.find((point) => point !== originalCentre);
  const centrePosition = originalCentre && index.position(originalCentre);
  if (!apex || !centrePosition) return;
  for (const [axial, base] of [
    [first, second],
    [second, first],
  ] as const) {
    while (!view.spend()) yield { kind: 'checkpoint' };
    if (!planeTriple(snapshot, base)?.every((point) => axis.ring.includes(point))) continue;
    const triple = planeTriple(snapshot, axial);
    if (!triple?.includes(apex)) continue;
    const [a, b] = triple.filter((point) => axis.ring.includes(point));
    const start = a && index.position(a),
      end = b && index.position(b);
    if (!start || !end || !vEq(vMid(start, end), centrePosition)) continue;
    // Use the diagonal named by the axial plane so its construction establishes the centre's membership.
    const centre = yield { kind: 'acquire', request: { kind: 'midpoint', a, b, preferredName: 'O', structural: true } };
    if (!centre) continue;
    const line = canonicalLine([apex, centre]);
    yield row(
      { kind: 'perpendicular.planes', first: axial, second: base, line },
      [
        { kind: 'line-in-plane', line, plane: axial },
        { kind: 'line-perp-plane', line, plane: base },
      ],
      true,
    );
  }
}

export function* incrementalPerpendicular(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const goal = view.goal;
  if (goal.kind === 'length-sq') {
    // The same median theorem supplies the altitude's length and perpendicularity; keep both outputs available to consumers.
    for (const midpoint of goal.segment) {
      while (!view.spend()) yield { kind: 'checkpoint' };
      const definition = definedMidpoint(view, midpoint);
      if (!definition) continue;
      const vertex = goal.segment.find((point) => point !== midpoint)!;
      // The theorem needs a triangle: a vertex at an end of the base would put the degenerate segment (a, a) among the premises.
      if (vertex === definition.a || vertex === definition.b) continue;
      yield* medianRows(view, vertex, midpoint, definition.a, definition.b);
    }
  } else if (goal.kind === 'planes-perpendicular') {
    if (view.requestedGoals?.().some((root) => root.kind === 'planes-perpendicular'))
      yield* namedPerpendicularPyramidAxis(view, goal.first, goal.second);
    const normals = view.factsOfKinds?.('line-perp-plane') ?? view.facts?.() ?? [];
    const contained = view.factsOfKinds?.('line-in-plane') ?? view.facts?.() ?? [];
    for (const normal of normals) {
      while (!view.spend()) yield { kind: 'checkpoint' };
      if (normal.kind !== 'line-perp-plane') continue;
      const first = normal.plane === goal.second ? goal.first : normal.plane === goal.first ? goal.second : null;
      if (
        !first ||
        !contained.some((claim) => claim.kind === 'line-in-plane' && claim.plane === first && sameLine(claim.line, normal.line))
      )
        continue;
      yield row({ kind: 'perpendicular.planes', first, second: normal.plane, line: normal.line }, [
        { kind: 'line-in-plane', line: normal.line, plane: first },
        normal,
      ]);
    }
    for (const [first, second] of [
      [goal.first, goal.second],
      [goal.second, goal.first],
    ] as const) {
      const points = view.points();
      for (let a = 0; a < points.length; a++)
        for (let b = a + 1; b < points.length; b++) {
          while (!view.spend()) yield { kind: 'checkpoint' };
          const line: LineRef = [points[a], points[b]];
          if (
            !holds(view.snapshot(), { kind: 'line-in-plane', line, plane: first }) ||
            !holds(view.snapshot(), { kind: 'line-perp-plane', line, plane: second })
          )
            continue;
          yield row({ kind: 'perpendicular.planes', first, second, line }, [
            { kind: 'line-in-plane', line, plane: first },
            { kind: 'line-perp-plane', line, plane: second },
          ]);
        }
    }
  } else if (goal.kind === 'line-perp-plane' && holds(view.snapshot(), goal)) {
    for (const at of goal.line) {
      while (!view.spend()) yield { kind: 'checkpoint' };
      const record = view.snapshot().points[at];
      const definition = record?.definition;
      for (const witness of definition ? definitionWitnesses(at, definition) : []) {
        if (
          witness.kind === 'division' &&
          record?.origin === 'given' &&
          view
            .requestedGoals?.()
            .some(
              (root) =>
                root.kind === 'angle' &&
                root.target.kind === 'line-plane' &&
                root.target.plane === goal.plane &&
                root.target.line.includes(at) &&
                root.target.line.some((point) => holds(view.snapshot(), { kind: 'in-plane', point, plane: goal.plane })),
            )
        ) {
          const normal: LineRef = [witness.a, witness.b];
          if (
            goal.line.some((point) => normal.includes(point)) &&
            holds(view.snapshot(), { kind: 'line-perp-plane', line: normal, plane: goal.plane })
          )
            yield row({ kind: 'perpendicular.parallel-normal', line: goal.line, normal, plane: goal.plane }, [
              { kind: 'parallel-directions', first: goal.line, second: normal },
              { kind: 'line-perp-plane', line: normal, plane: goal.plane },
            ]);
        }
        if (
          witness.kind !== 'foot-line' ||
          !goal.line.includes(witness.point) ||
          witness.point === at ||
          !witness.line.every((point) => holds(view.snapshot(), { kind: 'in-plane', point, plane: goal.plane }))
        )
          continue;
        const triple = [witness.point, ...witness.line] as const;
        if (new Set(triple).size !== 3) continue;
        const memberships = view.factsOfKinds?.('in-plane') ?? view.facts?.() ?? [];
        let section: string | null = null;
        for (const plane of Object.keys(view.snapshot().planes)) {
          while (!view.spend()) yield { kind: 'checkpoint' };
          if (
            plane === goal.plane ||
            !triple.every((point) =>
              memberships.some((claim) => claim.kind === 'in-plane' && claim.point === point && claim.plane === plane),
            )
          )
            continue;
          section = plane;
          break;
        }
        if (!section) section = yield { kind: 'acquire', request: { kind: 'plane', triple } };
        if (!section || section === goal.plane) continue;
        yield row({ kind: 'perpendicular.plane-section', first: section, second: goal.plane, edge: witness.line, line: goal.line, at }, [
          { kind: 'planes-perpendicular', first: section, second: goal.plane },
          { kind: 'line-in-plane', line: witness.line, plane: section },
          { kind: 'line-in-plane', line: witness.line, plane: goal.plane },
          { kind: 'line-in-plane', line: goal.line, plane: section },
          orthogonal(goal.line, witness.line),
          { kind: 'on-line', point: at, line: witness.line },
          { kind: 'on-line', point: at, line: goal.line },
        ]);
      }
    }
    const points = view.points();
    for (let a = 0; a < points.length; a++)
      for (let b = a + 1; b < points.length; b++) {
        while (!view.spend()) yield { kind: 'checkpoint' };
        const normal: LineRef = [points[a], points[b]];
        if (
          sameLine(goal.line, normal) ||
          !holds(view.snapshot(), { kind: 'parallel-directions', first: goal.line, second: normal }) ||
          !holds(view.snapshot(), { kind: 'line-perp-plane', line: normal, plane: goal.plane })
        )
          continue;
        yield row({ kind: 'perpendicular.parallel-normal', line: goal.line, normal, plane: goal.plane }, [
          { kind: 'parallel-directions', first: goal.line, second: normal },
          { kind: 'line-perp-plane', line: normal, plane: goal.plane },
        ]);
      }
  } else if (goal.kind === 'orthogonal-directions' && holds(view.snapshot(), goal)) {
    const snapshot = view.snapshot();
    // A native box edge normal to a face already gives a perpendicular to the face diagonal.
    if (snapshot.figure?.kind === 'box') {
      const { normals, rings } = structuralIndex(snapshot).structure;
      for (const [edge, diagonal] of [
        [goal.first, goal.second],
        [goal.second, goal.first],
      ] as const) {
        const native = normals.find(({ line, ring, source }) => {
          if (source !== 'box-edge' || !sameLine(line, edge) || ring.length !== 4) return false;
          const at = ring.indexOf(diagonal[0]);
          return at >= 0 && ring[(at + 2) % 4] === diagonal[1];
        });
        if (!native) continue;
        while (!view.spend()) yield { kind: 'checkpoint' };
        const stored = Object.entries(snapshot.planes).find(
          ([, plane]) => 'triple' in plane && plane.triple.every((point) => native.ring.includes(point)),
        );
        const third = native.ring.find((point) => !diagonal.includes(point))!;
        const plane = stored?.[0] ?? (yield { kind: 'acquire', request: { kind: 'plane', triple: [diagonal[0], diagonal[1], third] } });
        if (!plane) continue;
        yield {
          kind: 'row',
          eager: true,
          obligation: {
            binding: { kind: 'perpendicular.plane-direction', normal: edge, line: diagonal, plane },
            premises: [
              { kind: 'line-perp-plane', line: edge, plane },
              { kind: 'line-in-plane', line: diagonal, plane },
            ],
            conditions: [],
          },
        };
        return;
      }
      const requestedLineAngle = view
        .requestedGoals?.()
        .some(
          (root) =>
            root.kind === 'angle' &&
            root.target.kind === 'lines' &&
            ((sameLine(root.target.first, goal.first) && sameLine(root.target.second, goal.second)) ||
              (sameLine(root.target.second, goal.first) && sameLine(root.target.first, goal.second))),
        );
      if (requestedLineAngle) {
        for (const [normal, diagonal] of [
          [goal.first, goal.second],
          [goal.second, goal.first],
        ] as const)
          for (const { line: upright, foot, ring } of normals) {
            while (!view.spend()) yield { kind: 'checkpoint' };
            if (foot === 'centre' || !normal.every((point) => ring.includes(point))) continue;
            const inside = diagonal.find((point) => ring.includes(point));
            const outside = diagonal.find((point) => !ring.includes(point));
            if (!inside || !outside || !upright.includes(outside) || new Set([...normal, inside, foot]).size !== 4) continue;
            if (!rings.some((candidate) => candidate.square && candidate.cycle === ring)) continue;
            const projected: LineRef = [inside, foot];
            if (!holds(snapshot, orthogonal(normal, projected))) continue;
            // The projection and the native normal define their section at the common foot.
            const plane = yield { kind: 'acquire', request: { kind: 'plane', triple: [inside, foot, outside] } };
            if (!plane) continue;
            yield row(
              { kind: 'perpendicular.two-directions', line: normal, first: projected, second: upright, plane, intersection: foot },
              [
                orthogonal(normal, projected),
                orthogonal(normal, upright),
                { kind: 'line-in-plane', line: projected, plane },
                { kind: 'line-in-plane', line: upright, plane },
                { kind: 'on-line', point: foot, line: projected },
                { kind: 'on-line', point: foot, line: upright },
              ],
              true,
            );
            yield row(
              { kind: 'perpendicular.plane-direction', normal, line: diagonal, plane },
              [
                { kind: 'line-perp-plane', line: normal, plane },
                { kind: 'line-in-plane', line: diagonal, plane },
              ],
              true,
            );
          }
      }
    }
    // An authored midpoint cut has its original segment's direction. Ask for the right angle on the full segment first.
    for (const [normal, second] of [
      [goal.first, goal.second],
      [goal.second, goal.first],
    ] as const)
      for (const point of second) {
        while (!view.spend()) yield { kind: 'checkpoint' };
        const definition = definedMidpoint(view, point);
        if (!definition) continue;
        const other = second.find((end) => end !== point)!;
        if (other !== definition.a && other !== definition.b) continue;
        const first = canonicalLine([definition.a, definition.b]);
        if (sameLine(first, second) || !holds(snapshot, orthogonal(normal, first) as import('../claim/types').Claim)) continue;
        yield row({ kind: 'parallel.perpendicular-transfer', first, second, normal }, [
          { kind: 'parallel-directions', first, second },
          orthogonal(normal, first),
        ]);
      }
    const proposedPlanes: { normal: LineRef; line: LineRef; plane: Plane }[] = [];
    // This untrusted existential-role screen avoids equivalent carrier proposals; it never aliases admitted object identities.
    const newCarrier = (normal: LineRef, line: LineRef, plane: Plane) => {
      if (
        proposedPlanes.some(
          (known) =>
            sameLine(normal, known.normal) &&
            sameLine(line, known.line) &&
            vIsZero(vCross(known.plane.normal, plane.normal)) &&
            radIsZero(vDot(known.plane.normal, vSub(plane.point, known.plane.point))),
        )
      )
        return false;
      proposedPlanes.push({ normal, line, plane });
      return true;
    };
    // An already admitted carrier needs no constructor request and keeps the original source normal available.
    for (const [normal, line] of [
      [goal.first, goal.second],
      [goal.second, goal.first],
    ] as const)
      for (const plane of Object.keys(view.snapshot().planes)) {
        while (!view.spend()) yield { kind: 'checkpoint' };
        if (
          !holds(view.snapshot(), { kind: 'line-perp-plane', line: normal, plane }) ||
          !holds(view.snapshot(), { kind: 'line-in-plane', line, plane })
        )
          continue;
        yield row({ kind: 'perpendicular.plane-direction', normal, line, plane }, [
          { kind: 'line-perp-plane', line: normal, plane },
          { kind: 'line-in-plane', line, plane },
        ]);
      }
    // A median becomes an altitude only after the two equal side lengths and its defining half-share are proved.
    for (const [median, base] of [
      [goal.first, goal.second],
      [goal.second, goal.first],
    ] as const)
      for (const midpoint of median) {
        while (!view.spend()) yield { kind: 'checkpoint' };
        const definition = definedMidpoint(view, midpoint);
        if (!definition || !sameLine([definition.a, definition.b], base)) continue;
        yield* medianRows(
          view,
          median.find((point) => point !== midpoint)!,
          midpoint,
          definition.a,
          definition.b,
        );
      }
    // Direction transfer works for disjoint carriers as well as carriers sharing a named intersection.
    for (const [normal, second] of [
      [goal.first, goal.second],
      [goal.second, goal.first],
    ] as const) {
      const snapshot = view.snapshot();
      // Only a line joining two constructed points can be transferred in this midline reading.
      if (second.some((point) => snapshot.points[point]?.definition.kind === 'fixed')) continue;
      const midpoints = new Map(second.map((point) => [point, new Set<string>()]));
      for (const claim of view.factsOfKinds?.('division') ?? []) {
        while (!view.spend()) yield { kind: 'checkpoint' };
        if (claim.kind !== 'division' || !radEq(claim.t, HALF)) continue;
        const sides = midpoints.get(claim.point);
        sides?.add(claim.a);
        sides?.add(claim.b);
      }
      const [left, right] = second.map((point) => midpoints.get(point)!);
      if (!left.size || !right.size || ![...left].some((point) => right.has(point))) continue;
      for (const relation of view.factsOfKinds?.('parallel-directions') ?? []) {
        while (!view.spend()) yield { kind: 'checkpoint' };
        if (relation.kind !== 'parallel-directions') continue;
        const first = sameLine(relation.first, second) ? relation.second : sameLine(relation.second, second) ? relation.first : null;
        if (!first || first.some((point) => normal.includes(point)) || sameLine(first, second)) continue;
        // A proved triangle midline has the direction of an original side with no shared endpoint.
        // Leave arbitrary parallel carriers to the existing demand-scoped forward joins.
        if (!(left.has(first[0]) && right.has(first[1])) && !(left.has(first[1]) && right.has(first[0]))) continue;
        yield row({ kind: 'parallel.perpendicular-transfer', first, second, normal }, [relation, orthogonal(normal, first)]);
      }
    }
    for (const [normal, second] of [
      [goal.first, goal.second],
      [goal.second, goal.first],
    ] as const)
      for (const at of normal)
        for (const end of view.points()) {
          while (!view.spend()) yield { kind: 'checkpoint' };
          const first: LineRef = [at, end];
          if (
            at === end ||
            sameLine(first, second) ||
            !holds(view.snapshot(), { kind: 'parallel-directions', first, second }) ||
            !holds(view.snapshot(), orthogonal(normal, first) as import('../claim/types').Claim)
          )
            continue;
          yield row({ kind: 'parallel.perpendicular-transfer', first, second, normal }, [
            { kind: 'parallel-directions', first, second },
            orthogonal(normal, first),
          ]);
        }
    let operandCarrier = false;
    // Definition operands expose a normal section without assigning the constructed endpoint a new identity.
    for (const [normal, line] of [
      [goal.first, goal.second],
      [goal.second, goal.first],
    ] as const) {
      const snapshot = view.snapshot(),
        a = resolvePoint(snapshot, normal[0]),
        b = resolvePoint(snapshot, normal[1]),
        c = resolvePoint(snapshot, line[0]),
        d = resolvePoint(snapshot, line[1]);
      if (!a || !b || !c || !d) continue;
      const ancestry = new Set<string>();
      const pending = [...line];
      while (pending.length) {
        while (!view.spend()) yield { kind: 'checkpoint' };
        const point = pending.shift()!;
        const definition = snapshot.points[point]?.definition;
        if (!definition) continue;
        for (const parent of definitionParents(definition))
          if (!ancestry.has(parent)) {
            ancestry.add(parent);
            pending.push(parent);
          }
      }
      const operands = [...ancestry].sort(
        (first, second) =>
          Number(snapshot.points[first]?.definition.kind !== 'fixed') - Number(snapshot.points[second]?.definition.kind !== 'fixed') ||
          first.localeCompare(second),
      );
      for (const at of line)
        for (let first = 0; first < operands.length; first++)
          for (let second = first + 1; second < operands.length; second++) {
            while (!view.spend()) yield { kind: 'checkpoint' };
            const triple = [at, operands[first], operands[second]] as const;
            if (new Set(triple).size !== 3) continue;
            const positions = triple.map((point) => resolvePoint(view.snapshot(), point));
            if (positions.some((point) => !point)) continue;
            const proposed = planeFromPoints(positions[0]!, positions[1]!, positions[2]!);
            if (!proposed || !vIsZero(vCross(vSub(b, a), proposed.normal))) continue;
            // The original plane admission verifies all operands; exact geometry only prioritizes this role.
            const probe = { ...view.snapshot(), planes: { ...view.snapshot().planes, probe: { triple } } };
            if (!holds(probe, { kind: 'line-in-plane', line, plane: 'probe' }) || !newCarrier(normal, line, proposed)) continue;
            const plane = yield { kind: 'acquire', request: { kind: 'plane', triple } };
            if (!plane) continue;
            operandCarrier = true;
            yield row({ kind: 'perpendicular.plane-direction', normal, line, plane }, [
              { kind: 'line-perp-plane', line: normal, plane },
              { kind: 'line-in-plane', line, plane },
            ]);
          }
    }
    if (operandCarrier) return;
    // An existing third point can expose a carrier plane; its normal remains a separate checked obligation.
    // Two lines through one point (an edge and a diagonal of the face it leaves) take only a native face as their carrier plane.
    {
      const shared = goal.first.some((point) => goal.second.includes(point)),
        faces = shared ? structuralIndex(view.snapshot()).structure.faces : [];
      for (const [normal, line] of [
        [goal.first, goal.second],
        [goal.second, goal.first],
      ] as const) {
        const a = resolvePoint(view.snapshot(), normal[0]),
          b = resolvePoint(view.snapshot(), normal[1]),
          c = resolvePoint(view.snapshot(), line[0]),
          d = resolvePoint(view.snapshot(), line[1]);
        if (!a || !b || !c || !d) continue;
        for (const third of view.points()) {
          while (!view.spend()) yield { kind: 'checkpoint' };
          if (line.includes(third)) continue;
          if (shared && !faces.some((face) => [line[0], line[1], third].every((point) => face.includes(point)))) continue;
          const position = resolvePoint(view.snapshot(), third);
          const proposed = position && planeFromPoints(c, d, position);
          if (!proposed || !vIsZero(vCross(vSub(b, a), proposed.normal)) || !newCarrier(normal, line, proposed)) continue;
          const plane = yield { kind: 'acquire', request: { kind: 'plane', triple: [line[0], line[1], third] } };
          if (!plane) continue;
          yield row({ kind: 'perpendicular.plane-direction', normal, line, plane }, [
            { kind: 'line-perp-plane', line: normal, plane },
            { kind: 'line-in-plane', line, plane },
          ]);
        }
      }
    }
    // A perpendicular to a plane is perpendicular to every contained direction. The midpoint and carrier plane remain requests.
    // A line whose midpoint the figure already carries is the one to bisect: the authored point is reused instead of a copy.
    if (!goal.first.some((point) => goal.second.includes(point))) {
      const bisected = (segment: LineRef) =>
        eligibleDefinition(view.snapshot(), { kind: 'midpoint', a: segment[0], b: segment[1] }, view.spend) !== undefined;
      const pairs: (readonly [LineRef, LineRef])[] = [
        [goal.first, goal.second],
        [goal.second, goal.first],
      ];
      if (!bisected(goal.first) && bisected(goal.second)) pairs.reverse();
      for (const [normal, line] of pairs) {
        while (!view.spend()) yield { kind: 'checkpoint' };
        const a = resolvePoint(view.snapshot(), normal[0]),
          b = resolvePoint(view.snapshot(), normal[1]),
          c = resolvePoint(view.snapshot(), line[0]),
          d = resolvePoint(view.snapshot(), line[1]);
        if (!a || !b || !c || !d) continue;
        const proposed = planeFromPoints(c, d, vMid(a, b));
        if (!proposed || !vIsZero(vCross(vSub(b, a), proposed.normal))) continue;
        const midpoint = yield { kind: 'acquire', request: { kind: 'midpoint', a: normal[0], b: normal[1], preferredName: 'M' } };
        if (!midpoint || !resolvePoint(view.snapshot(), midpoint)) continue;
        const plane = yield { kind: 'acquire', request: { kind: 'plane', triple: [line[0], line[1], midpoint] } };
        if (!plane || !holds(view.snapshot(), { kind: 'line-perp-plane', line: normal, plane })) continue;
        yield row({ kind: 'perpendicular.plane-direction', normal, line, plane }, [
          { kind: 'line-perp-plane', line: normal, plane },
          { kind: 'line-in-plane', line, plane },
        ]);
      }
    }
  }
}
