/** Untrusted inverse discovery for the bounded orthogonal-projection language.
 *
 * The agenda owns suspension, object admission and checked inference records. These
 * generators only propose original rule bindings with their ordered open hypotheses;
 * neither an exact coordinate screen nor an acquisition receipt proves a claim.
 */
import { squareDiagonalTriangle } from '../claim/trihedralCorner';
import { parseExact } from '../../math/parse';
import { RAD_ONE, radDiv, radEq, radFromInt, radIsZero, radMul, radSign, radSub } from '../../math/rad';
import { vCross, vIsZero, vSub } from '../../math/vec3';
import { canonicalLine, stableKey } from '../claim/identity';
import { factShape } from '../claim/factShape';
import { planeAnchors, planeTriple } from '../claim/planes';
import { definitionOutputs } from '../definitions/declarations';
import { holds } from '../claim/truth';
import type {
  BackwardObligation,
  Claim,
  ClaimPattern,
  LineRef,
  PointDefinition,
  ProofContext,
  ProofSnapshot,
  RuleBinding,
  RuleRegistry,
  Square,
} from '../claim/types';
import type { ConstructionRequest } from '../planning/constructionRequests';
import { structuralIndex } from '../planning/structure';
import { isoscelesApex, ratioRelations } from './incrementalMeasures';
import { commonMedianNormalRoles, isoscelesMedianRoles, midpointPerpendicularRoles } from './perpendicularInverse';
import { acquireIndexedDefinition, authoredSegmentCarrier } from './incrementalObjects';
import { positionedDivision } from './positionedDivision';
import { equilateralTriangle } from '../planning/structure/shapes';
import { squareDiagonals } from './pilotSquarePyramid';
import { regularAltitudeFoot } from './regularMetric';
import { direction, sameLine } from './pilotIncidence';
import { deferredPolygonAreaProjection } from './polygonAreaProjectionInverse';

export interface IncrementalGeometryView {
  readonly context?: ProofContext;
  readonly rules?: RuleRegistry;
  readonly goal: ClaimPattern;
  /** Original requested roles guide proposals; they supply no checked premises. */
  readonly requestedGoals?: () => readonly ClaimPattern[];
  /** Schedule routine declarations when a concrete consuming tuple can use them. */
  readonly definitionDemandReady?: () => boolean;
  /** Bind checked-fact subscriptions to the callback that actually inspects them. */
  readonly forInverse?: (inverse: (view: IncrementalGeometryView) => IncrementalGeometryCursor) => IncrementalGeometryView;
  /** An admitted immutable view of the same session, including newly acquired objects. */
  readonly snapshot: () => ProofSnapshot;
  readonly points: () => readonly string[];
  /** Actual checked conclusions in this retained source arena, including late numeric cooutputs. */
  readonly facts?: () => readonly Claim[];
  /** The checked conclusions of the given kinds through the engine's index, subscribing like `facts`. */
  readonly factsOfKinds?: (...kinds: readonly Claim['kind'][]) => readonly Claim[];
  /** Coalesced newly checked conclusions for a package's incremental join, not new source premises. */
  readonly changedFacts?: () => readonly Claim[];
  /** The call is a wake over `changedFacts`: rows resting on earlier facts were proposed by the call that opened the goal. */
  readonly delta?: true;
  spend(): boolean;
}
export type IncrementalGeometryEvent =
  | { readonly kind: 'checkpoint' }
  | {
      readonly kind: 'row';
      readonly obligation: BackwardObligation;
      /** Open a tool row's premises immediately when the producer has found a structural route to them. */
      readonly eager?: true;
    }
  | { readonly kind: 'acquire'; readonly request: ConstructionRequest };
export type IncrementalGeometryCursor = Generator<IncrementalGeometryEvent, void, string | null>;
/** Original selectors choose complete ordered premises; source patterns are demands, never proof ports. */
export type IncrementalSourceEvent =
  IncrementalGeometryEvent | { readonly kind: 'binding'; readonly binding: RuleBinding; readonly prerequisites: readonly ClaimPattern[] };
export type IncrementalSourceCursor = Generator<IncrementalSourceEvent, void, string | null>;

const HALF = parseExact('1/2');
const length = (a: string, b: string): ClaimPattern => ({ kind: 'length-sq', segment: canonicalLine([a, b]) });
const orthogonal = (first: LineRef, second: LineRef): Extract<Claim, { kind: 'orthogonal-directions' }> => ({
  kind: 'orthogonal-directions',
  first: canonicalLine(first),
  second: canonicalLine(second),
});
const on = (point: string, line: LineRef): Extract<Claim, { kind: 'on-line' }> => ({ kind: 'on-line', point, line: canonicalLine(line) });
const inside = (point: string, plane: string): Extract<Claim, { kind: 'in-plane' }> => ({ kind: 'in-plane', point, plane });
const row = (binding: RuleBinding, premises: readonly ClaimPattern[], eager?: true): IncrementalGeometryEvent => ({
  kind: 'row',
  obligation: { binding, premises, conditions: [] },
  eager,
});

/** A virtual definition is a proposal only, and never aliases an admitted point by position. */
function* acquireIndexedPoint(
  view: IncrementalGeometryView,
  point: string,
  preferredName: string,
): Generator<IncrementalGeometryEvent, string | null, string | null> {
  if (view.snapshot().points[point]) return point;
  const definition = structuralIndex(view.snapshot()).virtual.get(point);
  if (!definition || (definition.kind !== 'midpoint' && definition.kind !== 'division')) return null;
  // Virtual midpoint/centre candidates in this profile have admitted parents.
  if (![definition.a, definition.b].every((parent) => view.snapshot().points[parent])) return null;
  return yield { kind: 'acquire', request: { kind: 'definition', definition, preferredName } };
}

function* planeAngles(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const goal = view.goal;
  if (goal.kind !== 'angle' || goal.target.kind !== 'planes') return;
  const target = goal.target;
  const initial = view.snapshot(),
    index = structuralIndex(initial);
  const common = index.pointsIn(target.first).filter((point) => initial.points[point] && index.pointsIn(target.second).includes(point));
  if (common.length < 2) return;
  const edge = canonicalLine([common[0], common[1]]),
    onEdge = new Set(index.onLine(edge));
  const emitted = new Set<string>();
  // The theorem chooses a side and its projection onto the other plane. A later
  // dihedral obligation, not this producer, chooses the section's point on the edge.
  for (const [slanted, ground] of [
    [target.first, target.second],
    [target.second, target.first],
  ] as const)
    for (const point of index.pointsIn(slanted)) {
      if (!view.spend()) return;
      if (!initial.points[point] || onEdge.has(point)) continue;
      const proposed = index.foot(point, ground);
      if (!proposed || proposed === point || onEdge.has(proposed)) continue;
      const projection = yield* acquireIndexedPoint(view, proposed, 'O');
      if (!projection) continue;
      const [firstSide, secondSide] = slanted === target.first ? [point, projection] : [projection, point];
      const binding: RuleBinding = { kind: 'angle.planes', first: target.first, second: target.second, edge, firstSide, secondSide };
      const key = stableKey(binding);
      if (emitted.has(key)) continue;
      emitted.add(key);
      yield row(binding, [
        ...edge.map((p) => inside(p, target.first)),
        ...edge.map((p) => inside(p, target.second)),
        inside(firstSide, target.first),
        inside(secondSide, target.second),
        { kind: 'angle', target: { kind: 'dihedral', edge, first: firstSide, second: secondSide } },
      ]);
    }
}

function* linearDihedrals(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const goal = view.goal;
  if (goal.kind !== 'angle' || goal.target.kind !== 'dihedral') return;
  const { edge, first, second } = goal.target;
  const initial = view.snapshot(),
    index = structuralIndex(initial);
  const emitted = new Set<string>();
  for (const [point, projection] of [
    [first, second],
    [second, first],
  ] as const)
    for (const plane of Object.keys(initial.planes)) {
      if (!view.spend()) return;
      if (!edge.every((p) => holds(initial, inside(p, plane))) || index.foot(point, plane) !== projection) continue;
      // Acquiring this foot happens only after the plane-angle consumer has
      // obtained its side/projection objects and opened this mathematical subgoal.
      const proposed = index.footOnLine(projection, edge);
      let at: string | null;
      if (proposed) at = yield* acquireIndexedPoint(view, proposed, 'H');
      else at = yield { kind: 'acquire', request: { kind: 'foot-line', point: projection, line: edge, preferredName: 'H' } };
      if (!at || at === first || at === second || emitted.has(at)) continue;
      emitted.add(at);
      yield row({ kind: 'angle.linear-dihedral', edge, first, second, firstFoot: at, secondFoot: at, translated: second }, [
        on(at, edge),
        orthogonal([at, first], edge),
        on(at, edge),
        orthogonal([at, second], edge),
        { kind: 'angle', target: { kind: 'rays', at, first, second } },
      ]);
    }
}

function* rayAngles(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const goal = view.goal;
  if (goal.kind !== 'angle' || goal.target.kind !== 'rays') return;
  const { at, first: a, second: b } = goal.target;
  if (new Set([at, a, b]).size !== 3) return;
  for (const right of [a, b, at]) {
    if (!view.spend()) return;
    const [u, v] = [at, a, b].filter((point) => point !== right).sort();
    const perpendicular = orthogonal([right, u], [right, v]);
    if (!holds(view.snapshot(), perpendicular)) continue;
    const sides = [length(right, u), length(right, v), length(u, v)];
    for (const kind of ['angle.right-ratio', 'angle.right-tangent'] as const)
      for (const [first, second] of [
        [0, 1],
        [0, 2],
        [1, 2],
      ]) {
        if (!view.spend()) return;
        if (kind === 'angle.right-tangent' && (right === at || first !== 0 || second !== 1)) continue;
        yield row({ kind, at, a, b, right }, [perpendicular, sides[first], sides[second]]);
      }
  }
  // Three sides that the figure shows equal are an equilateral triangle: the angle is sixty degrees, whatever the lengths are.
  if (view.spend() && equilateralTriangle(structuralIndex(view.snapshot()), [at, a, b])) {
    const binding = { kind: 'angle.equilateral' as const, at, a, b };
    const squares = squareDiagonalTriangle([at, a, b], view.factsOfKinds?.('square') ?? []);
    if (squares) yield row(binding, squares);
    yield row(binding, [length(at, a), length(at, b), length(a, b)]);
  }
  // A base angle of an isosceles triangle is the angle of its leg with the half of the base: the median to the base is its altitude.
  for (const [apex, base] of [
    [a, b],
    [b, a],
  ] as const) {
    if (!view.spend()) return;
    if (!isoscelesApex(structuralIndex(view.snapshot()), apex, [at, base])) continue;
    const middle = yield { kind: 'acquire', request: { kind: 'midpoint', a: at, b: base, preferredName: 'M', structural: true } };
    if (!middle || middle === apex) continue;
    const [first, second] = apex === a ? [a, middle] : [middle, b];
    for (const { claim } of ratioRelations(view, [at, base], [at, middle]))
      yield row({ kind: 'angle.scaled-rays', at, a, b, reference: [at, first, second] }, [
        { kind: 'angle', target: { kind: 'rays', at, first, second } },
        claim,
      ]);
  }
  if (view.spend()) yield row({ kind: 'angle.cosine', at, a, b }, [length(at, a), length(at, b), length(a, b)]);
}

/** A stated division already supplies the carrier for its subsegments. An auxiliary midpoint may have
 * been built for another purpose, e.g. as the foot in a normal section, so keep its ordinary discovery order. */
function* subsegmentDirections(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const goal = view.goal;
  if (goal.kind !== 'orthogonal-directions' && goal.kind !== 'parallel-directions') return;
  // Prioritize the carrier of a named line in the question. For other roots, e.g. an area with an
  // already constructed altitude, the generic inverse remains free to use the original foot.
  const requested = view.requestedGoals?.() ?? [];
  // An authored skew carrier supplies a direct geometric perpendicular. The volume method
  // searches its independent tetrahedron and measures the angle between the given lines.
  const geometricSkew = view.context?.method !== 'volume';
  const namedLines = requested.flatMap((root) => {
    if (root.kind === 'angle' && root.target.kind === 'lines') return [root.target.first, root.target.second];
    if (root.kind === 'angle' && root.target.kind === 'dihedral') return [root.target.edge];
    if (
      root.kind === 'parallel-directions' ||
      root.kind === 'orthogonal-directions' ||
      (geometricSkew && root.kind === 'distance-between-lines-sq')
    )
      return [root.first, root.second];
    return [];
  });
  if (!namedLines.length) return;
  const snapshot = view.snapshot();
  // An authored edge can inherit both perpendiculars from its full carrier.
  // Propose the median theorem at those perpendicular goals as well as at the length goals.
  const transfersNormal =
    goal.kind === 'orthogonal-directions' &&
    requested.some((root) => {
      const named =
        root.kind === 'angle' && root.target.kind === 'dihedral'
          ? [root.target.edge]
          : geometricSkew && root.kind === 'distance-between-lines-sq'
            ? [root.first, root.second]
            : [];
      return named.some((line) => {
        const carrier = authoredSegmentCarrier(snapshot, line);
        return carrier && [goal.first, goal.second].some((direction) => direction.every((point) => carrier.includes(point)));
      });
    });
  if (transfersNormal) yield* isoscelesMedianRoles(view);
  for (const [part, other] of [
    [goal.first, goal.second],
    [goal.second, goal.first],
  ] as const) {
    const proposed = new Set<string>();
    for (const point of part) {
      const record = snapshot.points[point];
      if (record?.origin !== 'given' || !namedLines.some((line) => line.includes(point))) continue;
      const definition = record.definition;
      if (definition.kind !== 'division' && definition.kind !== 'midpoint') continue;
      const carrier = canonicalLine([definition.a, definition.b]);
      const key = stableKey(carrier);
      if (proposed.has(key) || key === stableKey(canonicalLine(part)) || !holds(snapshot, goal)) continue;
      // Two authored division points can name a subsegment without naming either end of the side.
      // The index proposes the carrier. Both memberships still have to be proved by the original rules.
      if (!part.some((end) => carrier.includes(end))) {
        const members = structuralIndex(snapshot).onLine(carrier);
        if (!part.every((end) => members.includes(end))) continue;
      }
      while (!view.spend()) yield { kind: 'checkpoint' };
      proposed.add(key);
      const sameDirection: Claim = { kind: 'parallel-directions', first: part, second: carrier };
      yield row(
        { kind: 'parallel.on-line', first: part, second: carrier },
        part.map((end) => on(end, carrier)),
      );
      if (other.every((end) => carrier.includes(end))) continue;
      if (goal.kind === 'parallel-directions')
        yield row({ kind: 'parallel.transitive', first: part, via: carrier, second: other }, [
          sameDirection,
          { kind: 'parallel-directions', first: carrier, second: other },
        ]);
      else
        yield row({ kind: 'parallel.perpendicular-transfer', first: carrier, second: part, normal: other }, [
          sameDirection,
          orthogonal(carrier, other),
        ]);
    }
  }
}

const syntheticPointPlaneDistance = (view: IncrementalGeometryView) =>
  view.context?.method === 'synthetic' && view.requestedGoals?.().some((root) => root.kind === 'distance-sq');

function* perpendiculars(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const goal = view.goal;
  if (goal.kind !== 'orthogonal-directions' || !holds(view.snapshot(), goal)) return;
  if (syntheticPointPlaneDistance(view)) yield* midpointPerpendicularRoles(view);
  const snapshot = view.snapshot(),
    index = structuralIndex(snapshot);
  if (view.requestedGoals?.().some((root) => root.kind === 'section-area-sq' || root.kind === 'section-kind')) {
    // An equal transverse cut preserves the direction of the opposite triangle side.
    // Ask for that original perpendicular before measuring three chords in the section.
    for (const [cut, normal] of [
      [goal.first, goal.second],
      [goal.second, goal.first],
    ] as const) {
      while (!view.spend()) yield { kind: 'checkpoint' };
      const side = equalCutReferenceSide(snapshot, cut);
      if (!side || !holds(snapshot, orthogonal(side, normal))) continue;
      yield row({ kind: 'parallel.perpendicular-transfer', first: side, second: cut, normal }, [
        { kind: 'parallel-directions', first: side, second: cut },
        orthogonal(side, normal),
      ]);
    }
  }
  const angleLines = view
    .requestedGoals?.()
    .flatMap((root) => (root.kind === 'angle' && root.target.kind === 'lines' ? [root.target.first, root.target.second] : []));
  // Only lateral edges of a regular prism can support this projection. Other figure normals
  // must not consume the discovery budget before the ordinary perpendicular checks.
  const prismNormals = angleLines?.length ? index.structure.normals.filter(({ source }) => source === 'prism-lateral') : [];
  if (angleLines?.length && prismNormals.length) {
    for (const [side, altitude] of [
      [goal.first, goal.second],
      [goal.second, goal.first],
    ] as const) {
      if (!angleLines.some((line) => sameLine(line, side))) continue;
      const foot = altitude.find((point) => side.includes(point));
      const vertex = altitude.find((point) => point !== foot);
      if (!foot || !vertex) continue;
      for (const support of prismNormals) {
        if (!view.spend()) return;
        if (support.foot !== vertex) continue;
        const cycle = support.ring;
        if (index.structure.rings.some((ring) => ring.cycle === cycle && ring.square)) continue;
        const lifted = support.line.find((point) => point !== vertex)!;
        if (!angleLines.some((line) => sameLine(line, [foot, lifted]))) continue;
        const spec = regularAltitudeFoot(cycle, vertex, side);
        if (!spec || !((spec.a === foot && radIsZero(spec.t)) || (spec.b === foot && radEq(spec.t, RAD_ONE)))) continue;
        // The projection ends at a known foot on the base side, so the regular altitude proves the right angle directly.
        yield row(
          { kind: 'regular.side-altitude', cycle, vertex, side, foot },
          [{ kind: 'regular-polygon', cycle }, on(foot, side), length(side[0], side[1])],
          true,
        );
      }
    }
  }
  for (const [ray, carrier] of [
    [goal.first, goal.second],
    [goal.second, goal.first],
  ] as const) {
    // A normal edge and its authored subsegments are perpendicular to the face diagonals.
    // A constructed axis first needs its own foot.
    for (const normal of index.structure.normals) {
      if (normal.foot === 'centre') continue;
      if (!ray.every((end) => normal.line.includes(end))) {
        if (!ray.some((end) => normal.line.includes(end) && snapshot.points[end]?.origin === 'given')) continue;
        const placed = ray.find((end) => !normal.line.includes(end));
        const record = placed ? snapshot.points[placed] : undefined;
        const definition = record?.definition;
        if (
          !record ||
          record.origin !== 'given' ||
          (definition?.kind !== 'division' && definition?.kind !== 'midpoint') ||
          ![definition.a, definition.b].every((end) => normal.line.includes(end))
        )
          continue;
        if (
          !view.requestedGoals?.().some((root) => {
            if (root.kind !== 'angle' || root.target.kind !== 'line-plane') return false;
            const { line, plane } = root.target;
            return line.includes(placed!) && line.some((point) => holds(snapshot, inside(point, plane)));
          })
        )
          continue;
      }
      const [a, b] = carrier.map((point) => normal.ring.indexOf(point));
      const gap = Math.abs(a - b);
      if (a < 0 || b < 0 || gap <= 1 || gap === normal.ring.length - 1) continue;
      // For a line angle, prioritize this right triangle only when the normal gives a requested
      // direction. Two oblique lines otherwise open incidental triangles around every face diagonal.
      if (angleLines?.length && !angleLines.some((line) => holds(snapshot, { kind: 'parallel-directions', first: line, second: ray })))
        continue;
      const plane = Object.keys(snapshot.planes).find((id) => planeTriple(snapshot, id)?.every((end) => normal.ring.includes(end)));
      if (!plane) continue;
      while (!view.spend()) yield { kind: 'checkpoint' };
      yield row({ kind: 'perpendicular.plane-direction', normal: ray, line: carrier, plane }, [
        { kind: 'line-perp-plane', line: ray, plane },
        { kind: 'line-in-plane', line: carrier, plane },
      ]);
    }
    for (const foot of ray) {
      if (!view.spend()) return;
      if (!holds(snapshot, on(foot, carrier))) continue;
      const point = ray.find((p) => p !== foot)!;
      for (const plane of Object.keys(snapshot.planes)) {
        if (!view.spend()) return;
        if (!carrier.every((p) => holds(snapshot, inside(p, plane)))) continue;
        const projection = index.foot(point, plane);
        if (!projection || !snapshot.points[projection] || projection === point || projection === foot) continue;
        if (!holds(snapshot, { kind: 'foot-line', point: projection, line: carrier, foot })) continue;
        yield row({ kind: 'perpendicular.three', point, projection, foot, plane, line: carrier }, [
          { kind: 'foot-plane', point, plane, foot: projection },
          inside(projection, plane),
          { kind: 'line-in-plane', line: carrier, plane },
          { kind: 'foot-line', point: projection, line: carrier, foot },
        ]);
      }
    }
  }
  // Full and half diagonals use the same square theorem on any admitted square
  // ring, including native square faces of a box. The centre remains an open goal.
  for (const ring of index.structure.rings) {
    if (!view.spend()) return;
    if (!ring.square || ring.cycle.length !== 4) continue;
    const square = ring.cycle as Square;
    for (const centre of [...new Set([...goal.first, ...goal.second])]) {
      if (!snapshot.points[centre] || !holds(snapshot, { kind: 'centre', point: centre, square })) continue;
      const premises: ClaimPattern[] = [
        { kind: 'square', cycle: square },
        { kind: 'centre', point: centre, square },
      ];
      const checked = squareDiagonals.check(
        snapshot,
        { kind: 'square.diagonals', square, centre },
        premises as import('../claim/types').Claim[],
      );
      if (checked?.outputs.some((claim) => factShape(claim) === factShape(goal)))
        yield row({ kind: 'square.diagonals', square, centre }, premises);
    }
  }
  const common = goal.first.filter((point) => goal.second.includes(point));
  for (const at of common) {
    if (!view.spend()) return;
    const a = goal.first.find((point) => point !== at)!,
      b = goal.second.find((point) => point !== at)!;
    yield row({ kind: 'metric.pythagoras-converse', at, a, b }, [length(at, a), length(at, b), length(a, b)]);
  }
  // Rebase two intersecting carriers at their already admitted intersection.
  // The strict reduction to a shared endpoint prevents a transfer-only loop.
  if (!common.length)
    for (const [normal, second] of [
      [goal.first, goal.second],
      [goal.second, goal.first],
    ] as const)
      for (const intersection of normal) {
        if (!view.spend()) return;
        if (!holds(snapshot, on(intersection, second))) continue;
        for (const end of second) {
          const first = canonicalLine([intersection, end]);
          yield row({ kind: 'parallel.perpendicular-transfer', normal, first, second }, [
            { kind: 'parallel-directions', first, second },
            orthogonal(first, normal),
          ]);
        }
      }
}

function* incidence(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const goal = view.goal,
    snapshot = view.snapshot();
  if (goal.kind === 'direction-in-plane' && view.spend())
    yield row({ kind: 'section.direction-contained', line: goal.line, plane: goal.plane }, [
      { kind: 'line-in-plane', line: goal.line, plane: goal.plane },
    ]);
  if (goal.kind === 'parallel-directions') {
    for (const [first, second] of [
      [goal.first, goal.second],
      [goal.second, goal.first],
    ] as const) {
      if (!view.spend()) return;
      if (first.every((point) => holds(snapshot, on(point, second))))
        yield row(
          { kind: 'parallel.on-line', first, second },
          first.map((point) => on(point, second)),
        );
    }
  }
  if (goal.kind === 'in-plane') {
    const definition = snapshot.points[goal.point]?.definition;
    // A declared intersection carrier can use every checked member of the plane, not only its defining triple.
    const carriers = new Set<string>();
    for (const witness of definition ? definitionOutputs(goal.point, definition) : []) {
      while (!view.spend()) yield { kind: 'checkpoint' };
      if (
        witness.kind !== 'on-line' ||
        witness.point !== goal.point ||
        !witness.line.every((point) => holds(snapshot, inside(point, goal.plane)))
      )
        continue;
      const key = stableKey(canonicalLine(witness.line));
      if (carriers.has(key)) continue;
      carriers.add(key);
      yield row({ kind: 'incidence.point-on-contained-line', point: goal.point, line: witness.line, plane: goal.plane }, [
        witness,
        { kind: 'line-in-plane', line: witness.line, plane: goal.plane },
      ]);
    }
    const anchors = planeAnchors(snapshot, goal.plane);
    if (!anchors.includes(goal.point) && holds(snapshot, goal))
      for (let i = 0; i < anchors.length; i++)
        for (let j = i + 1; j < anchors.length; j++) {
          if (!view.spend()) return;
          const direction = canonicalLine([anchors[i], anchors[j]]);
          if (holds(snapshot, on(goal.point, direction)))
            yield row({ kind: 'incidence.point-on-contained-line', point: goal.point, line: direction, plane: goal.plane }, [
              on(goal.point, direction),
              { kind: 'line-in-plane', line: direction, plane: goal.plane },
            ]);
          for (const through of anchors) {
            if (!view.spend()) return;
            if (through === goal.point || direction.includes(through)) continue;
            const connector = canonicalLine([through, goal.point]);
            if (!holds(snapshot, { kind: 'parallel-directions', first: connector, second: direction })) continue;
            yield row({ kind: 'section.parallel-membership', point: goal.point, through, direction, plane: goal.plane }, [
              inside(through, goal.plane),
              { kind: 'parallel-directions', first: connector, second: direction },
              { kind: 'direction-in-plane', line: direction, plane: goal.plane },
            ]);
          }
        }
  }
  if (goal.kind === 'centre') {
    const definition = snapshot.points[goal.point]?.definition;
    if (!definition || (definition.kind !== 'midpoint' && definition.kind !== 'division') || !holds(snapshot, goal)) return;
    const { a, b } = definition;
    if (view.spend())
      yield row({ kind: 'square.centre', square: goal.square, centre: goal.point }, [
        { kind: 'square', cycle: goal.square },
        { kind: 'division', point: goal.point, a, b, t: definition.kind === 'midpoint' ? HALF : definition.t },
      ]);
  }
}

type Cut = Extract<PointDefinition, { kind: 'midpoint' | 'division' }>;
const cutShare = (cut: Cut, vertex: string) => {
  const t = cut.kind === 'midpoint' ? HALF : cut.t;
  return cut.a === vertex ? t : radSub(RAD_ONE, t);
};
/** How a point cuts its segment: by its definition, or for a foot by where it falls on its line. */
function cutOf(snapshot: ProofSnapshot, point: string): Cut | null {
  const definition = snapshot.points[point]?.definition;
  if (definition?.kind === 'midpoint' || definition?.kind === 'division') return definition;
  if (definition?.kind !== 'foot-line') return null;
  const division = positionedDivision(snapshot, point, definition.line[0], definition.line[1]);
  return division && { kind: 'division', a: division.a, b: division.b, t: division.t };
}
/**
 * The row of `similarity.parallel-division` for two points that cut two sides from a vertex in one share: the segment between
 * them is parallel to the third side and that share of it. `third` limits it to a given side.
 */
function midlineRow(snapshot: ProofSnapshot, point: string, other: string, third?: LineRef): IncrementalGeometryEvent | null {
  const definition = cutOf(snapshot, point),
    image = cutOf(snapshot, other);
  if (!definition || !image) return null;
  const vertex = [definition.a, definition.b].find((end) => end === image.a || end === image.b);
  if (!vertex) return null;
  const first = vertex === definition.a ? definition.b : definition.a,
    second = vertex === image.a ? image.b : image.a;
  if (first === second || radIsZero(cutShare(definition, vertex)) || !radEq(cutShare(definition, vertex), cutShare(image, vertex)))
    return null;
  if (third && stableKey(canonicalLine(third)) !== stableKey(canonicalLine([first, second]))) return null;
  return row({ kind: 'similarity.parallel-division', vertex, first, second, point, image: other }, [
    { kind: 'division', point, a: definition.a, b: definition.b, t: definition.kind === 'midpoint' ? HALF : definition.t },
    { kind: 'division', point: other, a: image.a, b: image.b, t: image.kind === 'midpoint' ? HALF : image.t },
    length(first, second),
  ]);
}

/** The native side behind an equal cut is a candidate direction, subject to the original similarity rule. */
export function equalCutReferenceSide(snapshot: ProofSnapshot, cut: LineRef): LineRef | undefined {
  const similarity = midlineRow(snapshot, cut[0], cut[1]);
  const binding = similarity?.kind === 'row' ? similarity.obligation.binding : undefined;
  return binding?.kind === 'similarity.parallel-division' ? canonicalLine([binding.first, binding.second]) : undefined;
}

/** A line through two points that cut two sides of a triangle from a vertex in one share is parallel to the third side. */
function* midlineParallels(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const goal = view.goal;
  if (goal.kind !== 'parallel-directions') return;
  const snapshot = view.snapshot();
  for (const [cut, third] of [
    [goal.first, goal.second],
    [goal.second, goal.first],
  ] as const) {
    if (!view.spend()) return;
    const found = midlineRow(snapshot, cut[0], cut[1], third) ?? midlineRow(snapshot, cut[1], cut[0], third);
    if (found) yield found;
  }
}

/** The axial triangle has two altitudes: measure the unknown one with the stated central axis. */
function* axialAltitudeArea(view: IncrementalGeometryView, vertex: string, foot: string, slant: LineRef): IncrementalGeometryCursor {
  if (!view.requestedGoals?.().some((root) => root.kind === 'distance-sq' && root.point === vertex)) return;
  const snapshot = view.snapshot(),
    index = structuralIndex(snapshot);
  for (const { line, ring, foot: role } of index.structure.normals) {
    if (role !== 'centre' || ring.length !== 3 || !ring.includes(vertex) || !view.spend()) continue;
    const apex = slant.find((point) => !ring.includes(point) && line.includes(point));
    const baseEnd = slant.find((point) => point !== apex);
    const centre = index.centre(ring);
    const ground = Object.keys(snapshot.planes).find((plane) => planeTriple(snapshot, plane)?.every((point) => ring.includes(point)));
    if (!apex || !baseEnd || !centre || !ground) continue;
    const start = index.position(vertex),
      end = index.position(baseEnd),
      middle = index.position(centre);
    if (!start || !end || !middle || !vIsZero(vCross(vSub(end, start), vSub(middle, start)))) continue;
    if (!holds(snapshot, inside(baseEnd, ground))) continue;
    const axisFoot = yield* acquireIndexedDefinition(view, centre, 'O', undefined, true, true);
    if (!axisFoot) continue;
    const base = canonicalLine([vertex, baseEnd]),
      height = canonicalLine([apex, axisFoot]);
    const triangle = [vertex, ...slant] as const;
    yield row(
      { kind: 'metric.altitude-area', at: vertex, a: slant[0], b: slant[1], foot },
      [{ kind: 'foot-line', point: vertex, line: slant, foot }, length(...slant), { kind: 'triangle-area-sq', triangle }],
      true,
    );
    yield row(
      { kind: 'area.base-altitude', triangle, vertex: apex, foot: axisFoot },
      [on(axisFoot, base), orthogonal(height, base), length(...base), length(...height)],
      true,
    );
    yield row(
      { kind: 'perpendicular.plane-direction', normal: height, line: base, plane: ground },
      [
        { kind: 'line-perp-plane', line: height, plane: ground },
        { kind: 'line-in-plane', line: base, plane: ground },
      ],
      true,
    );
  }
}

/** The divided lateral edge and the base median lie in the axial triangle. Its parallel
 * cross section gives both legs of a right triangle measuring the asked segment. */
function* axialDivisionLength(view: IncrementalGeometryView, point: string, medianEnd: string, cut: Cut): IncrementalGeometryCursor {
  if (!view.requestedGoals?.().some((root) => root.kind === 'length-sq' && factShape(root) === factShape(view.goal))) return;
  const snapshot = view.snapshot();
  const median = cutOf(snapshot, medianEnd);
  if (!median || !radEq(cutShare(median, median.a), HALF)) return;
  for (const { line, ring, foot: role } of structuralIndex(snapshot).structure.normals) {
    if (role !== 'centre' || ring.length !== 3 || ![median.a, median.b].every((end) => ring.includes(end)) || !view.spend()) continue;
    const vertex = ring.find((end) => end !== median.a && end !== median.b)!;
    if (![cut.a, cut.b].includes(vertex)) continue;
    const apex = cut.a === vertex ? cut.b : cut.a;
    const share = cutShare(cut, vertex);
    const ground = Object.keys(snapshot.planes).find((plane) => planeTriple(snapshot, plane)?.every((end) => ring.includes(end)));
    if (!ground || !line.includes(apex) || radSign(share) <= 0 || radSign(radSub(RAD_ONE, share)) <= 0) continue;
    const twoThirds = parseExact('2/3');
    const centre = yield {
      kind: 'acquire',
      request: {
        kind: 'definition',
        definition: { kind: 'division', a: vertex, b: medianEnd, t: twoThirds },
        preferredName: 'O',
        structural: true,
      },
    };
    if (!centre) continue;
    const projection = yield {
      kind: 'acquire',
      request: {
        kind: 'definition',
        definition: radEq(share, HALF) ? { kind: 'midpoint', a: vertex, b: centre } : { kind: 'division', a: vertex, b: centre, t: share },
        preferredName: 'H',
        structural: true,
      },
    };
    if (!projection) continue;
    const vertical = canonicalLine([point, projection]);
    const horizontal = canonicalLine([projection, medianEnd]);
    const fullAxis = canonicalLine([apex, centre]);
    const centreAt = { point: centre, a: vertex, b: medianEnd },
      alongAxis = { point: projection, a: vertex, b: centre },
      projected = { point: projection, a: vertex, b: medianEnd };
    if (!view.rules || view.rules.some(({ id }) => id === 'pyramid.projected-median-length'))
      yield row(
        {
          kind: 'pyramid.projected-median-length',
          apex,
          vertex,
          side: canonicalLine([median.a, median.b]),
          midpoint: medianEnd,
          centre,
          point,
          projection,
        },
        [
          { kind: 'regular-polygon', cycle: ring },
          { kind: 'division', point: medianEnd, a: median.a, b: median.b, t: HALF },
          { kind: 'division', ...centreAt, t: twoThirds },
          { kind: 'division', point, a: vertex, b: apex, t: share },
          { kind: 'division', ...alongAxis, t: share },
          length(median.a, median.b),
        ],
        true,
      );
    yield row(
      { kind: 'metric.pythagoras', at: projection, a: point, b: medianEnd },
      [orthogonal(vertical, horizontal), length(...vertical), length(...horizontal)],
      true,
    );
    yield row({ kind: 'similarity.parallel-division', vertex, first: apex, second: centre, point, image: projection }, [
      { kind: 'division', point, a: vertex, b: apex, t: share },
      { kind: 'division', ...alongAxis, t: share },
      length(...fullAxis),
    ]);
    yield row({ kind: 'perpendicular.plane-direction', normal: fullAxis, line: horizontal, plane: ground }, [
      { kind: 'line-perp-plane', line: fullAxis, plane: ground },
      { kind: 'line-in-plane', line: horizontal, plane: ground },
    ]);
    yield row({ kind: 'parallel.perpendicular-transfer', first: fullAxis, second: vertical, normal: horizontal }, [
      { kind: 'parallel-directions', first: fullAxis, second: vertical },
      orthogonal(fullAxis, horizontal),
    ]);
    yield row({ kind: 'section.division-solve', equations: [centreAt, alongAxis], target: projected }, [
      { kind: 'division', ...centreAt, t: twoThirds },
      { kind: 'division', ...alongAxis, t: share },
    ]);
    yield row({ kind: 'metric.division-length', ...projected }, [
      { kind: 'division', ...projected, t: radMul(share, twoThirds) },
      length(vertex, medianEnd),
    ]);
    return;
  }
}

function* definitionLengths(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const goal = view.goal;
  if (goal.kind !== 'length-sq') return;
  const snapshot = view.snapshot();
  for (const point of goal.segment) {
    if (!view.spend()) return;
    const definition = snapshot.points[point]?.definition;
    const other = goal.segment.find((p) => p !== point)!;
    if (definition?.kind === 'midpoint' || definition?.kind === 'division') {
      const { a, b } = definition;
      const division: ClaimPattern = { kind: 'division', point, a, b, t: definition.kind === 'midpoint' ? HALF : definition.t };
      if (other === a || other === b) yield row({ kind: 'metric.division-length', point, a, b }, [division, length(a, b)]);
      else {
        if (snapshot.points[point]?.origin === 'given') yield* axialDivisionLength(view, point, other, definition);
        // Two points that cut two sides from one vertex in the same share bound a segment parallel to the third side, and it is that
        // share of it: the midline of a triangle when the share is a half.
        const midline = midlineRow(snapshot, point, other);
        if (midline) yield midline;
        yield row({ kind: 'metric.affine-length', point, a, b, vertex: other }, [
          division,
          length(other, a),
          length(other, b),
          length(a, b),
        ]);
      }
    }
    // The centres of two triangles with a common side lie on the medians to its midpoint, a third of the way from it: the segment
    // between them is parallel to the segment of the two opposite vertices and a third of it.
    const centres = snapshot.points[other]?.definition;
    if (
      definition?.kind === 'face-center' &&
      definition.definition === 'triangle-medians' &&
      centres?.kind === 'face-center' &&
      centres.definition === 'triangle-medians'
    ) {
      const shared = definition.refs.filter((vertex) => centres.refs.includes(vertex)),
        first = definition.refs.find((vertex) => !shared.includes(vertex)),
        second = centres.refs.find((vertex) => !shared.includes(vertex));
      const vertex =
        shared.length === 2 && first && second && view.spend()
          ? yield { kind: 'acquire', request: { kind: 'midpoint', a: shared[0], b: shared[1], preferredName: 'N', structural: true } }
          : null;
      if (vertex && first && second) {
        const third = radDiv(RAD_ONE, radFromInt(3))!;
        yield row({ kind: 'similarity.parallel-division', vertex, first, second, point, image: other }, [
          { kind: 'division', point, a: vertex, b: first, t: third },
          { kind: 'division', point: other, a: vertex, b: second, t: third },
          length(first, second),
        ]);
      }
    }
    if (definition?.kind === 'foot-line' && [definition.point, ...definition.line].includes(other)) {
      const [a, b] = definition.line;
      const foot: ClaimPattern = { kind: 'foot-line', point: definition.point, line: definition.line, foot: point };
      if (other === definition.point) yield* axialAltitudeArea(view, other, point, definition.line);
      yield row({ kind: 'metric.foot-line-lengths', point: definition.point, a, b, foot: point }, [
        foot,
        length(a, b),
        length(definition.point, a),
        length(definition.point, b),
      ]);
      if (other === definition.point && holds(snapshot, orthogonal([other, a], [other, b])))
        yield row({ kind: 'metric.right-triangle-altitude', at: other, a, b, foot: point }, [
          orthogonal([other, a], [other, b]),
          length(other, a),
          length(other, b),
          length(a, b),
          foot,
        ]);
      // The altitude of any triangle of known area: twice the area over the side it falls on.
      if (other === definition.point)
        yield row({ kind: 'metric.altitude-area', at: other, a, b, foot: point }, [
          foot,
          length(a, b),
          { kind: 'triangle-area-sq', triangle: [other, a, b] },
        ]);
    }
  }
}

function* normalDirections(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const goal = view.goal;
  if (goal.kind !== 'line-perp-plane' || !holds(view.snapshot(), goal)) return;
  if (syntheticPointPlaneDistance(view)) yield* commonMedianNormalRoles(view);
  const snapshot = view.snapshot(),
    points = view.points();
  // Prefer an existing plane carrier normal to a plane containing the requested line. The model only
  // proposes this structural role; the original criterion and plane-direction rule prove its hypotheses.
  const normalRoles = new Set<string>();
  for (const carrierPlane of Object.keys(snapshot.planes)) {
    const anchors = planeAnchors(snapshot, carrierPlane);
    if (!anchors) continue;
    for (let a = 0; a < anchors.length; a++)
      for (let b = a + 1; b < anchors.length; b++) {
        if (!view.spend()) return;
        const second = canonicalLine([anchors[a], anchors[b]]),
          key = stableKey(second);
        if (normalRoles.has(key) || !holds(snapshot, { kind: 'line-in-plane', line: second, plane: goal.plane })) continue;
        normalRoles.add(key);
        let normalRole = false;
        for (const ground of Object.keys(snapshot.planes)) {
          if (!view.spend()) return;
          if (
            ground !== goal.plane &&
            holds(snapshot, { kind: 'line-perp-plane', line: second, plane: ground }) &&
            holds(snapshot, { kind: 'line-in-plane', line: goal.line, plane: ground })
          ) {
            normalRole = true;
            break;
          }
        }
        if (!normalRole) continue;
        for (const intersection of second)
          for (const end of points) {
            if (!view.spend()) return;
            const first = canonicalLine([intersection, end]);
            if (
              end === intersection ||
              !holds(snapshot, inside(end, goal.plane)) ||
              !holds(snapshot, orthogonal(goal.line, first)) ||
              !direction(snapshot, first) ||
              vIsZero(vCross(direction(snapshot, first)!, direction(snapshot, second)!))
            )
              continue;
            yield row({ kind: 'perpendicular.two-directions', line: goal.line, first, second, plane: goal.plane, intersection }, [
              orthogonal(goal.line, first),
              orthogonal(goal.line, second),
              { kind: 'line-in-plane', line: first, plane: goal.plane },
              { kind: 'line-in-plane', line: second, plane: goal.plane },
              on(intersection, first),
              on(intersection, second),
            ]);
          }
      }
  }
  // The midline of a triangle is parallel to its third side, so it is perpendicular to the plane that side is perpendicular to.
  const midline = midlineRow(snapshot, goal.line[0], goal.line[1]) ?? midlineRow(snapshot, goal.line[1], goal.line[0]);
  if (midline?.kind === 'row' && midline.obligation.binding.kind === 'similarity.parallel-division') {
    const { first, second } = midline.obligation.binding,
      normal = canonicalLine([first, second]);
    if (view.spend() && holds(snapshot, { kind: 'line-perp-plane', line: normal, plane: goal.plane }))
      yield row({ kind: 'perpendicular.parallel-normal', line: goal.line, normal, plane: goal.plane }, [
        { kind: 'parallel-directions', first: goal.line, second: normal },
        { kind: 'line-perp-plane', line: normal, plane: goal.plane },
      ]);
  }
  // Definition operands propose a direct carrier of the criterion; its original checker still supplies the evidence.
  const declaredEndpoints: string[] = [];
  const sameLine = (first: LineRef, second: LineRef) => stableKey(canonicalLine(first)) === stableKey(canonicalLine(second));
  for (const point of goal.line) {
    if (!view.spend()) return;
    const definition = snapshot.points[point]?.definition;
    for (const claim of definition ? definitionOutputs(point, definition) : []) {
      if (claim.kind !== 'orthogonal-directions') continue;
      const witness = sameLine(claim.first, goal.line) ? claim.second : sameLine(claim.second, goal.line) ? claim.first : undefined;
      if (witness && witness.every((endpoint) => holds(snapshot, inside(endpoint, goal.plane)))) declaredEndpoints.push(...witness);
    }
  }
  declaredEndpoints.sort(
    (first, second) =>
      Number(snapshot.points[first]?.definition.kind === 'fixed') - Number(snapshot.points[second]?.definition.kind === 'fixed'),
  );
  const intersections = [...new Set([...declaredEndpoints, ...goal.line, ...points])].filter((point) =>
    holds(snapshot, inside(point, goal.plane)),
  );
  for (const intersection of intersections) {
    const lines: LineRef[] = [];
    for (const end of points) {
      if (!view.spend()) return;
      const line = canonicalLine([intersection, end]);
      if (
        end === intersection ||
        !direction(snapshot, line) ||
        !holds(snapshot, inside(end, goal.plane)) ||
        !holds(snapshot, orthogonal(goal.line, line))
      )
        continue;
      if (lines.some((known) => holds(snapshot, { kind: 'parallel-directions', first: known, second: line }))) continue;
      lines.push(line);
    }
    for (let i = 0; i < lines.length; i++)
      for (let j = i + 1; j < lines.length; j++) {
        if (!view.spend()) return;
        const first = lines[i],
          second = lines[j];
        if (vIsZero(vCross(direction(snapshot, first)!, direction(snapshot, second)!))) continue;
        yield row({ kind: 'perpendicular.two-directions', line: goal.line, first, second, plane: goal.plane, intersection }, [
          orthogonal(goal.line, first),
          orthogonal(goal.line, second),
          { kind: 'line-in-plane', line: first, plane: goal.plane },
          { kind: 'line-in-plane', line: second, plane: goal.plane },
          on(intersection, first),
          on(intersection, second),
        ]);
      }
  }
}

/** Original checkers admit every proposed row after its ordered premises become available. */
export function* incrementalGeometry(view: IncrementalGeometryView): IncrementalGeometryCursor {
  yield* subsegmentDirections(view);
  if (view.goal.kind === 'angle') {
    if (view.goal.target.kind === 'planes') yield* planeAngles(view);
    else if (view.goal.target.kind === 'dihedral') yield* linearDihedrals(view);
    else if (view.goal.target.kind === 'rays') yield* rayAngles(view);
  } else if (view.goal.kind === 'orthogonal-directions') yield* perpendiculars(view);
  else if (view.goal.kind === 'line-perp-plane') yield* normalDirections(view);
  else if (view.goal.kind === 'length-sq') yield* definitionLengths(view);
  else {
    if (view.goal.kind === 'polygon-area-sq') yield* deferredPolygonAreaProjection(view);
    if (view.goal.kind === 'parallel-directions') yield* midlineParallels(view);
    yield* incidence(view);
  }
}
