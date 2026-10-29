/** Untrusted inverse discovery for the bounded orthogonal-projection language.
 *
 * The agenda owns suspension, object admission and checked inference records. These
 * generators only propose original rule bindings with their ordered open hypotheses;
 * neither an exact coordinate screen nor an acquisition receipt proves a claim.
 */
import { parseExact } from '../../math/parse';
import { vCross, vIsZero } from '../../math/vec3';
import { canonicalLine, stableKey } from '../claim/identity';
import { factShape } from '../claim/factShape';
import { planeAnchors } from '../claim/planes';
import { definitionOutputs } from '../definitions/declarations';
import { holds } from '../claim/truth';
import type { BackwardObligation, Claim, ClaimPattern, LineRef, ProofContext, ProofSnapshot, RuleBinding, RuleRegistry, Square } from '../claim/types';
import type { ConstructionRequest } from '../planning/constructionRequests';
import { structuralIndex } from '../planning/structure';
import { squareDiagonals } from './pilotSquarePyramid';
import { direction } from './pilotIncidence';

export interface IncrementalGeometryView {
  readonly context?: ProofContext;
  readonly rules?: RuleRegistry;
  readonly goal: ClaimPattern;
  /** An admitted immutable view of the same session, including newly acquired objects. */
  readonly snapshot: () => ProofSnapshot;
  readonly points: () => readonly string[];
  /** Actual checked conclusions in this retained source arena, including late numeric cooutputs. */
  readonly facts?: () => readonly Claim[];
  /** Coalesced newly checked conclusions for a package's incremental join, not new source premises. */
  readonly changedFacts?: () => readonly Claim[];
  spend(): boolean;
}
export type IncrementalGeometryEvent =
  { readonly kind: 'row'; readonly obligation: BackwardObligation } | { readonly kind: 'acquire'; readonly request: ConstructionRequest };
export type IncrementalGeometryCursor = Generator<IncrementalGeometryEvent, void, string | null>;

const HALF = parseExact('1/2');
const length = (a: string, b: string): ClaimPattern => ({ kind: 'length-sq', segment: canonicalLine([a, b]) });
const orthogonal = (first: LineRef, second: LineRef): Extract<Claim, { kind: 'orthogonal-directions' }> => ({
  kind: 'orthogonal-directions',
  first: canonicalLine(first),
  second: canonicalLine(second),
});
const on = (point: string, line: LineRef): Extract<Claim, { kind: 'on-line' }> => ({ kind: 'on-line', point, line: canonicalLine(line) });
const inside = (point: string, plane: string): Extract<Claim, { kind: 'in-plane' }> => ({ kind: 'in-plane', point, plane });
const row = (binding: RuleBinding, premises: readonly ClaimPattern[]): IncrementalGeometryEvent => ({
  kind: 'row',
  obligation: { binding, premises, conditions: [] },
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
  if (view.spend()) yield row({ kind: 'angle.cosine', at, a, b }, [length(at, a), length(at, b), length(a, b)]);
}

function* perpendiculars(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const goal = view.goal;
  if (goal.kind !== 'orthogonal-directions' || !holds(view.snapshot(), goal)) return;
  const snapshot = view.snapshot(),
    index = structuralIndex(snapshot);
  for (const [ray, carrier] of [
    [goal.first, goal.second],
    [goal.second, goal.first],
  ] as const) {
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
    const definition = snapshot.points[goal.point]?.definition;
    if (definition?.kind === 'foot-line' && definition.line.every((point) => holds(snapshot, inside(point, goal.plane))))
      yield row({ kind: 'incidence.point-on-contained-line', point: goal.point, line: definition.line, plane: goal.plane }, [
        on(goal.point, definition.line),
        { kind: 'line-in-plane', line: definition.line, plane: goal.plane },
      ]);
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
      else
        yield row({ kind: 'metric.affine-length', point, a, b, vertex: other }, [
          division,
          length(other, a),
          length(other, b),
          length(a, b),
        ]);
    }
    if (definition?.kind === 'foot-line' && [definition.point, ...definition.line].includes(other)) {
      const [a, b] = definition.line;
      const foot: ClaimPattern = { kind: 'foot-line', point: definition.point, line: definition.line, foot: point };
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
    }
  }
}

function* normalDirections(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const goal = view.goal;
  if (goal.kind !== 'line-perp-plane' || !holds(view.snapshot(), goal)) return;
  const snapshot = view.snapshot(),
    points = view.points();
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
  declaredEndpoints.sort((first, second) => Number(snapshot.points[first]?.definition.kind === 'fixed') - Number(snapshot.points[second]?.definition.kind === 'fixed'));
  const intersections = [...new Set([...declaredEndpoints, ...goal.line, ...points])].filter((point) => holds(snapshot, inside(point, goal.plane)));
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
  if (view.goal.kind === 'angle') {
    if (view.goal.target.kind === 'planes') yield* planeAngles(view);
    else if (view.goal.target.kind === 'dihedral') yield* linearDihedrals(view);
    else if (view.goal.target.kind === 'rays') yield* rayAngles(view);
  } else if (view.goal.kind === 'orthogonal-directions') yield* perpendiculars(view);
  else if (view.goal.kind === 'line-perp-plane') yield* normalDirections(view);
  else if (view.goal.kind === 'length-sq') yield* definitionLengths(view);
  else yield* incidence(view);
}
