/** Untrusted inverse roles for qualitative school theorems; every hypothesis stays open. */
import { parseExact } from '../../math/parse';
import { RAD_ONE, radDiv, radEq, radIsZero, radSub } from '../../math/rad';
import { vDot, vIsZero, vLenSq, vParallel, vSub, type V3 } from '../../math/vec3';
import { auxiliaryId, canonicalLine, compare, factKey, stableKey } from '../claim/identity';
import { planeAnchors, usesDefiningTriangle } from '../claim/planes';
import { holds, resolvePoint } from '../claim/truth';
import type { Claim, ClaimPattern, Cycle, LineRef, ProofSnapshot, RuleBinding, Square, Triple } from '../claim/types';
import { definitionWitnesses } from '../definitions/declarations';
import type { IncrementalGeometryCursor, IncrementalGeometryEvent, IncrementalGeometryView } from './incrementalGeometry';
import { figureFaces } from '../claim/sectionTruth';
import { figureStructure } from '../planning/structure/figureStructure';

const HALF = parseExact('1/2');
const direction = (snapshot: ProofSnapshot, line: LineRef) => {
  const [a, b] = line.map((point) => resolvePoint(snapshot, point));
  if (!a || !b) return null;
  const vector = vSub(b, a);
  return vIsZero(vector) ? null : vector;
};
type Division = Extract<Claim, { kind: 'division' }>;
const key = (line: LineRef) => stableKey(canonicalLine(line));
const sameLine = (first: LineRef, second: LineRef) => key(first) === key(second);
const on = (point: string, line: LineRef): ClaimPattern => ({ kind: 'on-line', point, line });
const member = (point: string, plane: string): ClaimPattern => ({ kind: 'in-plane', point, plane });
const outside = (point: string, plane: string): ClaimPattern => ({ kind: 'not-in-plane', point, plane });
const contained = (line: LineRef, plane: string): ClaimPattern => ({ kind: 'line-in-plane', line, plane });
const parallel = (first: LineRef, second: LineRef): ClaimPattern => ({ kind: 'parallel-directions', first, second });
const nonparallel = (first: LineRef, second: LineRef): ClaimPattern => ({ kind: 'not-parallel-directions', first, second });
const noncollinear = (triangle: Triple): ClaimPattern => ({ kind: 'noncollinear', triangle });
const inDirection = (line: LineRef, plane: string): ClaimPattern => ({ kind: 'direction-in-plane', line, plane });
const row = (binding: RuleBinding, premises: readonly ClaimPattern[], eager?: true): IncrementalGeometryEvent => ({
  kind: 'row',
  obligation: { binding, premises, conditions: [] },
  eager,
});
const trueAt = (snapshot: ProofSnapshot, claim: ClaimPattern) => holds(snapshot, claim as Claim);
const nativeFaces = (snapshot: ProofSnapshot): readonly Cycle[] => (snapshot.figure ? figureFaces(snapshot.figure) : []);
/** Source vertex carriers precede planes requiring authored definition dependencies. */
const planeRoles = (snapshot: ProofSnapshot): string[] => {
  const planes = Object.keys(snapshot.planes);
  const native = (plane: string) => planeAnchors(snapshot, plane).every((point) => snapshot.points[point]?.definition.kind === 'fixed');
  return [...planes.filter(native), ...planes.filter((plane) => !native(plane))];
};
const division = (snapshot: ProofSnapshot, point: string): Division | undefined => {
  const definition = snapshot.points[point]?.definition;
  return definition && definitionWitnesses(point, definition).find((claim): claim is Division => claim.kind === 'division');
};
const statedCentreFace = (snapshot: ProofSnapshot, point: string): Square | undefined => {
  const definition = snapshot.points[point]?.definition;
  return definition?.kind === 'face-center' && definition.definition === 'parallelogram-diagonals' ? definition.refs : undefined;
};
const faceDiagonals = (face: Cycle): readonly LineRef[] =>
  face.length === 4
    ? [
        [face[0], face[2]],
        [face[1], face[3]],
      ]
    : [];
const shareFrom = (claim: Division, apex: string) => (claim.a === apex ? claim.t : claim.b === apex ? radSub(RAD_ONE, claim.t) : undefined);

/** A scalar is only a proposed exact role; its theorem must derive it from concrete division producers. */
function directedScale(snapshot: ProofSnapshot, first: LineRef, second: LineRef) {
  const u = direction(snapshot, first),
    v = direction(snapshot, second);
  return u && v && trueAt(snapshot, parallel(first, second)) ? radDiv(vDot(u, v), vLenSq(v)) : null;
}

function* pairs(view: IncrementalGeometryView, points: readonly string[]): Generator<LineRef> {
  const ids = [...new Set(points)].sort(compare),
    snapshot = view.snapshot();
  for (let first = 0; first < ids.length; first++)
    for (let second = first + 1; second < ids.length; second++) {
      if (!view.spend()) return;
      const line: LineRef = [ids[first], ids[second]];
      if (direction(snapshot, line)) yield line;
    }
}
/** The lines through two snapshot points grouped by direction; built once per snapshot and paid by its first reader. */
const directionClasses = new WeakMap<
  ProofSnapshot,
  { readonly points: string; readonly classes: readonly { d: V3; lines: LineRef[] }[] }
>();
/**
 * The lines through two points of the snapshot that are parallel to `line` (including it), in pair order. A goal asks for the
 * lines of one direction, so it pays for those and not for every pair of points.
 */
function* parallelLines(view: IncrementalGeometryView, line: LineRef): Generator<LineRef> {
  const snapshot = view.snapshot(),
    points = [...new Set(view.points())].sort(compare);
  let known = directionClasses.get(snapshot);
  if (known?.points !== points.join(',')) {
    const classes: { d: V3; lines: LineRef[] }[] = [];
    for (let first = 0; first < points.length; first++)
      for (let second = first + 1; second < points.length; second++) {
        if (!view.spend()) return;
        const pair: LineRef = [points[first], points[second]],
          d = direction(snapshot, pair);
        if (!d) continue;
        const group = classes.find((item) => vParallel(item.d, d));
        if (group) group.lines.push(pair);
        else classes.push({ d, lines: [pair] });
      }
    directionClasses.set(snapshot, (known = { points: points.join(','), classes }));
  }
  const d = direction(snapshot, line),
    group = d && known.classes.find((item) => vParallel(item.d, d));
  for (const via of group?.lines ?? []) {
    if (!view.spend()) return;
    yield via;
  }
}
function selectPoints(view: IncrementalGeometryView, predicate: (point: string) => boolean): readonly string[] {
  const selected: string[] = [];
  for (const point of view.points()) {
    if (!view.spend()) break;
    if (predicate(point)) selected.push(point);
  }
  return selected;
}

/** A divided lateral edge meets a native face in its endpoint; prefer that short separation witness. */
function dividedEdgeFace(snapshot: ProofSnapshot, first: LineRef, second: LineRef): string | undefined {
  const left = division(snapshot, first[0]),
    right = division(snapshot, first[1]);
  if (!left || !right) return;
  const apex = [left.a, left.b].find((id) => id === right.a || id === right.b);
  if (!apex) return;
  const base = [left.a === apex ? left.b : left.a, right.a === apex ? right.b : right.a];
  const faces = nativeFaces(snapshot).filter((face) => second.every((id) => face.includes(id)));
  const face = faces.find((cycle) => base.every((id) => cycle.includes(id))) ?? faces.find((cycle) => cycle.includes(apex));
  return face && planeRoles(snapshot).find((plane) => planeAnchors(snapshot, plane).every((id) => face.includes(id)));
}

function* classifyLines(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const goal = view.goal;
  if (goal.kind !== 'line-position') return;
  if (goal.value === 'intersecting') {
    let witness = goal.point;
    if (!view.snapshot().points[witness]) {
      if (!view.spend()) return;
      const midpoint = { kind: 'midpoint' as const, a: goal.first[0], b: goal.first[1] };
      const bisect = witness === auxiliaryId(midpoint);
      if (!bisect && view.rules && !view.rules.some((rule) => rule.id === 'construction.line-intersection')) return;
      const point = yield {
        kind: 'acquire',
        request: {
          kind: 'definition',
          definition: bisect ? midpoint : { kind: 'line-intersection', first: goal.first, second: goal.second },
          preferredName: 'K',
        },
      };
      if (!point) return;
      witness = point;
    }
    if (!trueAt(view.snapshot(), { ...goal, point: witness }) || !view.spend()) return;
    yield row({ kind: 'position.intersection', first: goal.first, second: goal.second, point: witness }, [
      on(witness, goal.first),
      on(witness, goal.second),
      nonparallel(goal.first, goal.second),
    ]);
    return;
  }
  const snapshot = view.snapshot();
  if (!trueAt(snapshot, goal)) return;
  if (goal.value === 'coincident') {
    if (view.spend())
      yield row(
        { kind: 'position.coincident', first: goal.first, second: goal.second },
        goal.first.map((p) => on(p, goal.second)),
      );
    return;
  }
  if (goal.value === 'parallel' && view.requestedGoals?.().some((root) => root.kind === 'line-position' && root.value === 'parallel')) {
    // The midline's native face already excludes a vertex on the other line.
    for (const [first, second] of [
      [goal.first, goal.second],
      [goal.second, goal.first],
    ] as const) {
      const sides = second.map((point) => (snapshot.points[point]?.origin === 'given' ? division(snapshot, point) : undefined));
      const [left, right] = sides;
      if (!left || !right || !radEq(left.t, HALF) || !radEq(right.t, HALF)) continue;
      const operands = new Set([left.a, left.b, right.a, right.b]);
      if (operands.size !== 3) continue;
      const faces = nativeFaces(snapshot);
      const face = faces.find((cycle) => [...operands].every((point) => cycle.includes(point)));
      const point = face && first.find((point) => !face.includes(point) && faces.some((cycle) => cycle.includes(point)));
      const plane = face && planeRoles(snapshot).find((plane) => planeAnchors(snapshot, plane).every((point) => face.includes(point)));
      if (!point || !plane || !view.spend()) continue;
      yield row(
        { kind: 'position.parallel-lines', first, second, witness: { kind: 'outside-plane', point, plane } },
        [parallel(first, second), on(point, first), contained(second, plane), outside(point, plane)],
        true,
      );
    }
  }
  for (const [first, second] of [
    [goal.first, goal.second],
    [goal.second, goal.first],
  ] as const) {
    if (goal.value === 'parallel') {
      const plane = dividedEdgeFace(snapshot, first, second);
      const point = first[0];
      if (plane) {
        if (!view.spend()) return;
        if (trueAt(snapshot, outside(point, plane)))
          yield row({ kind: 'position.parallel-lines', first, second, witness: { kind: 'outside-plane', point, plane } }, [
            parallel(first, second),
            on(point, first),
            contained(second, plane),
            outside(point, plane),
          ]);
      }
      for (const point of first) {
        if (!view.spend()) return;
        yield row({ kind: 'position.parallel-lines', first, second, witness: { kind: 'noncollinear', point } }, [
          parallel(first, second),
          on(point, first),
          noncollinear([point, ...second]),
        ]);
      }
    }
    for (const plane of planeRoles(snapshot)) {
      if (!view.spend()) return;
      if (!trueAt(snapshot, contained(second, plane))) continue;
      if (goal.value === 'parallel') {
        for (const point of first) {
          if (!view.spend()) return;
          if (!trueAt(snapshot, outside(point, plane))) continue;
          yield row({ kind: 'position.parallel-lines', first, second, witness: { kind: 'outside-plane', point, plane } }, [
            parallel(first, second),
            on(point, first),
            contained(second, plane),
            outside(point, plane),
          ]);
        }
      } else {
        for (const intersection of view.points()) {
          if (!view.spend()) return;
          if (
            !trueAt(snapshot, on(intersection, first)) ||
            !trueAt(snapshot, member(intersection, plane)) ||
            !trueAt(snapshot, noncollinear([intersection, ...second]))
          )
            continue;
          for (const apart of first) {
            if (!view.spend()) return;
            if (!trueAt(snapshot, outside(apart, plane))) continue;
            yield row({ kind: 'position.skew', first, second, plane, intersection, outside: apart }, [
              contained(second, plane),
              on(intersection, first),
              member(intersection, plane),
              on(apart, first),
              outside(apart, plane),
              noncollinear([intersection, ...second]),
            ]);
          }
        }
      }
    }
  }
}

function* strictPlaneRelations(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const goal = view.goal,
    snapshot = view.snapshot();
  if (goal.kind === 'line-plane-parallel') {
    if (!trueAt(snapshot, goal)) return;
    for (const carrier of planeRoles(snapshot)) {
      if (!view.spend()) return;
      const parallelPlanes = { kind: 'planes-parallel', first: carrier, second: goal.plane } as const;
      if (!trueAt(snapshot, parallelPlanes) || !trueAt(snapshot, contained(goal.line, carrier))) continue;
      yield row({ kind: 'position.line-in-parallel-plane', line: goal.line, carrier, plane: goal.plane }, [
        contained(goal.line, carrier),
        parallelPlanes,
      ]);
    }
    for (const witness of goal.line) {
      if (!view.spend()) return;
      if (!trueAt(snapshot, outside(witness, goal.plane))) continue;
      yield row({ kind: 'position.parallel-line-plane', line: goal.line, plane: goal.plane, witness }, [
        inDirection(goal.line, goal.plane),
        on(witness, goal.line),
        outside(witness, goal.plane),
      ]);
    }
  }
  if (goal.kind === 'planes-parallel') {
    if (!trueAt(snapshot, goal)) return;
    for (const witness of planeAnchors(snapshot, goal.first)) {
      if (!view.spend()) return;
      if (!trueAt(snapshot, outside(witness, goal.second))) continue;
      yield row({ kind: 'position.parallel-planes', first: goal.first, second: goal.second, witness }, [
        { kind: 'parallel-plane-directions', first: goal.first, second: goal.second },
        member(witness, goal.first),
        outside(witness, goal.second),
      ]);
    }
  }
  if (goal.kind === 'parallel-plane-directions') {
    if (!trueAt(snapshot, goal)) return;
    const lines = [...pairs(view, planeAnchors(snapshot, goal.first))];
    for (let first = 0; first < lines.length; first++)
      for (let second = first + 1; second < lines.length; second++) {
        if (!view.spend()) return;
        const directions = [lines[first], lines[second]] as const;
        const definingTriangle = usesDefiningTriangle(snapshot, goal.first, directions);
        const independent = nonparallel(...directions);
        if (!definingTriangle && !trueAt(snapshot, independent)) continue;
        const premises = directions.flatMap((line) => [inDirection(line, goal.first), inDirection(line, goal.second)]);
        yield row(
          {
            kind: 'position.plane-directions',
            first: goal.first,
            second: goal.second,
            directions,
            ...(definingTriangle ? { definingTriangle } : {}),
          },
          definingTriangle ? premises : [...premises, independent],
        );
      }
  }
  if (goal.kind === 'direction-in-plane') {
    if (!trueAt(snapshot, goal)) return;
    if (view.spend())
      yield row({ kind: 'section.direction-contained', line: goal.line, plane: goal.plane }, [contained(goal.line, goal.plane)]);
    const points = selectPoints(view, (point) => trueAt(snapshot, member(point, goal.plane)));
    for (const reference of pairs(view, points)) {
      if (!view.spend()) return;
      if (sameLine(reference, goal.line) || !trueAt(snapshot, parallel(reference, goal.line))) continue;
      yield row({ kind: 'section.direction-transfer', line: goal.line, reference, plane: goal.plane }, [
        parallel(goal.line, reference),
        inDirection(reference, goal.plane),
      ]);
    }
    for (const first of planeRoles(snapshot)) {
      if (!view.spend()) return;
      if (
        first === goal.plane ||
        !trueAt(snapshot, inDirection(goal.line, first)) ||
        !trueAt(snapshot, { kind: 'parallel-plane-directions', first, second: goal.plane })
      )
        continue;
      yield row({ kind: 'section.plane-direction-transfer', line: goal.line, first, second: goal.plane }, [
        { kind: 'parallel-plane-directions', first, second: goal.plane },
        inDirection(goal.line, first),
      ]);
    }
  }
}

function* pointOutside(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const goal = view.goal;
  if (goal.kind !== 'not-in-plane') return;
  const snapshot = view.snapshot();
  if (!trueAt(snapshot, goal)) return;
  const anchors = planeAnchors(snapshot, goal.plane);
  for (const face of nativeFaces(snapshot)) {
    if (!view.spend()) return;
    if (anchors.every((p) => face.includes(p)) && !face.includes(goal.point))
      yield row({ kind: 'position.native-outside', point: goal.point, plane: goal.plane, face }, []);
  }
  const d = division(snapshot, goal.point);
  if (d) {
    for (const [a, b] of [
      [d.a, d.b],
      [d.b, d.a],
    ] as const) {
      if (!view.spend()) return;
      if (trueAt(snapshot, member(a, goal.plane)) && trueAt(snapshot, outside(b, goal.plane)))
        yield row({ kind: 'position.division-outside', point: goal.point, a, b, plane: goal.plane }, [
          d,
          member(a, goal.plane),
          outside(b, goal.plane),
        ]);
    }
    const line: LineRef = [d.a, d.b];
    if (view.spend() && trueAt(snapshot, { kind: 'line-plane-parallel', line, plane: goal.plane }))
      yield row({ kind: 'position.parallel-carrier-outside', point: goal.point, line, plane: goal.plane }, [
        on(goal.point, line),
        { kind: 'line-plane-parallel', line, plane: goal.plane },
      ]);
  }
  // For a distinct plane spanned by an oblique triangle, a native face can prove separation by one trace.
  const roles = planeRoles(snapshot);
  const targetPlane = view
    .requestedGoals?.()
    .some((root) => root.kind === 'planes-parallel' && (root.first === goal.plane || root.second === goal.plane));
  if (targetPlane && !nativeFaces(snapshot).some((face) => anchors.every((id) => face.includes(id)))) {
    const faces = nativeFaces(snapshot).filter((face) => face.includes(goal.point));
    const faceRoles = new Set(
      roles.filter((id) => faces.some((face) => planeAnchors(snapshot, id).every((point) => face.includes(point)))),
    );
    roles.sort((a, b) => Number(faceRoles.has(b)) - Number(faceRoles.has(a)));
  }
  for (const support of roles) {
    if (!view.spend()) return;
    if (support === goal.plane || !trueAt(snapshot, member(goal.point, support))) continue;
    const through: string[] = [];
    for (const point of anchors) {
      if (!view.spend()) return;
      if (trueAt(snapshot, member(point, support))) through.push(point);
    }
    for (const pair of pairs(view, through))
      for (const apart of anchors) {
        if (!view.spend()) return;
        if (!trueAt(snapshot, outside(apart, support)) || !trueAt(snapshot, noncollinear([goal.point, ...pair]))) continue;
        yield row({ kind: 'position.outside-spanned', point: goal.point, plane: goal.plane, support, through: pair, apart }, [
          member(goal.point, support),
          ...pair.map((p) => member(p, support)),
          noncollinear([goal.point, ...pair]),
          outside(apart, support),
          ...[...pair, apart].map((p) => member(p, goal.plane)),
        ]);
      }
  }
}

/** Equal-share rays propose one converse-Thales application, not its prerequisite proof. */
function* thales(view: IncrementalGeometryView, first: LineRef, second: LineRef): IncrementalGeometryCursor {
  // A scoped carrier may already request the stronger similarity result for this parallel.
  const converse = view.rules?.find(({ id }) => id === 'section.thales-converse');
  if (converse && !converse.theorem?.forwardFacts) return;
  const snapshot = view.snapshot();
  for (const [authored, reference] of [
    [first, second],
    [second, first],
  ] as const) {
    if (!view.spend()) return;
    const left = division(snapshot, authored[0]),
      right = division(snapshot, authored[1]);
    if (!left || !right) continue;
    const apex = [left.a, left.b].find((p) => p === right.a || p === right.b);
    if (!apex) continue;
    const a = left.a === apex ? left.b : left.a,
      b = right.a === apex ? right.b : right.a;
    const t = shareFrom(left, apex),
      u = shareFrom(right, apex);
    if (a === b || !t || !u || radIsZero(t) || !radEq(t, u) || !sameLine([a, b], reference)) continue;
    yield row({ kind: 'section.thales-converse', apex, first: [a, b], second: authored }, [noncollinear([apex, a, b]), left, right]);
  }
}

function* parallelDirections(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const goal = view.goal;
  if (goal.kind !== 'parallel-directions') return;
  const snapshot = view.snapshot();
  if (!trueAt(snapshot, goal)) return;
  yield* thales(view, goal.first, goal.second);
  yield* equalShareTransfer(view, goal.first, goal.second);
  for (const ring of figureStructure(snapshot.figure).rings) {
    if (!view.spend()) return;
    if (ring.stated && [...goal.first, ...goal.second].every((point) => ring.cycle.includes(point)))
      yield row({ kind: 'regular.parallel-chords', cycle: ring.cycle, first: goal.first, second: goal.second }, [
        { kind: 'regular-polygon', cycle: ring.cycle },
      ]);
  }
  for (const carrier of [goal.first, goal.second]) {
    if (!view.spend()) return;
    const points = [...new Set([...goal.first, ...goal.second])];
    if (points.every((point) => trueAt(snapshot, on(point, carrier))))
      yield row(
        { kind: 'section.collinear-directions', first: goal.first, second: goal.second, carrier },
        points.map((p) => on(p, carrier)),
      );
  }
  for (const second of [goal.second, [goal.second[1], goal.second[0]] as LineRef]) {
    const [a, b] = goal.first,
      [d, c] = second,
      cycle: Square = [a, d, c, b];
    if (!view.spend()) return;
    if (new Set(cycle).size !== 4 || !trueAt(snapshot, { kind: 'shape', cycle, property: 'parallelogram' })) continue;
    const equal: ClaimPattern = { kind: 'equal-directed-segments', first: [a, d], second: [b, c] };
    if (trueAt(snapshot, equal)) yield row({ kind: 'section.parallelogram', cycle }, [equal]);
    // Two edges that the figure declares equal and parallel need no second statement of it as a scale of one.
    if (declaredEqualEdges(snapshot, [a, d], [b, c])) continue;
    const unit: ClaimPattern = { kind: 'directed-scale', first: [a, d], second: [b, c], scale: RAD_ONE };
    if (trueAt(snapshot, unit)) yield row({ kind: 'section.parallelogram', cycle }, [unit]);
  }
  for (const via of parallelLines(view, goal.first)) {
    if (
      sameLine(via, goal.first) ||
      sameLine(via, goal.second) ||
      !trueAt(snapshot, parallel(goal.first, via)) ||
      !trueAt(snapshot, parallel(via, goal.second))
    )
      continue;
    yield row({ kind: 'parallel.transitive', first: goal.first, via, second: goal.second }, [
      parallel(goal.first, via),
      parallel(via, goal.second),
    ]);
  }
}

/** Each possible face diagonal still needs a checked centre or diagonal-bisection theorem. */
function* faceCentreMidpoints(
  view: IncrementalGeometryView,
  point: string,
  retain: (division: Division) => void,
): IncrementalGeometryCursor {
  const snapshot = view.snapshot();
  const birth = division(snapshot, point);
  const stated = statedCentreFace(snapshot, point);
  if (!stated && (!birth || !radEq(birth.t, HALF))) return;
  const figure = figureStructure(snapshot.figure);
  for (const face of stated ? [stated] : figure.faces) {
    while (!view.spend()) yield { kind: 'checkpoint' };
    const diagonals = faceDiagonals(face);
    if (birth && !diagonals.some((line) => sameLine(line, [birth.a, birth.b]))) continue;
    for (const [a, b] of diagonals) {
      const role: Division = { kind: 'division', point, a, b, t: HALF };
      if (!trueAt(snapshot, role)) continue;
      retain(role);
      if (!birth || sameLine([birth.a, birth.b], [a, b])) continue;
      const cycle: Square = [birth.a, a, birth.b, b];
      const binding = { kind: 'section.diagonal-midpoints', cycle, point } as const;
      if (figure.rings.some((ring) => ring.square && ring.cycle.length === 4 && face.every((vertex) => ring.cycle.includes(vertex))))
        yield row(binding, [{ kind: 'square', cycle }, birth]);
      const rectangle = { kind: 'shape', property: 'rectangle', cycle } as const;
      if (trueAt(snapshot, rectangle)) {
        yield row({ kind: 'definition.native-rectangle', cycle }, []);
        yield row(binding, [rectangle, birth]);
      }
    }
  }
}

/** Transport retains every checked division role, including shares proved for constructed intersections. */
function* equalShareTransfer(view: IncrementalGeometryView, first: LineRef, second: LineRef): IncrementalGeometryCursor {
  const snapshot = view.snapshot();
  const divisions = new Map<string, Map<string, Division>>();
  const retain = (claim: Division) => {
    const roles = divisions.get(claim.point) ?? new Map<string, Division>();
    const key = factKey(claim);
    if (!roles.has(key)) roles.set(key, claim);
    divisions.set(claim.point, roles);
  };
  const targets = new Set([...first, ...second]);
  for (const claim of view.factsOfKinds?.('division') ?? view.facts?.() ?? []) {
    while (!view.spend()) yield { kind: 'checkpoint' };
    if (claim.kind === 'division' && targets.has(claim.point)) retain(claim);
  }
  for (const point of targets) {
    while (!view.spend()) yield { kind: 'checkpoint' };
    const proposed = division(snapshot, point);
    if (proposed) retain(proposed);
  }
  const bothGiven = (line: LineRef) => line.every((point) => snapshot.points[point]?.origin === 'given');
  for (const segment of [first, second])
    if (bothGiven(segment) && segment.every((point) => divisions.has(point) || statedCentreFace(snapshot, point)))
      for (const point of segment) yield* faceCentreMidpoints(view, point, retain);
  const seen = new Set<string>();
  for (const [children, reference] of [
    [first, second],
    [second, first],
  ] as const)
    for (const [h, m] of [children, [children[1], children[0]] as LineRef])
      for (const left of divisions.get(h)?.values() ?? [])
        for (const right of divisions.get(m)?.values() ?? [])
          for (const [a, b] of [
            [left.a, left.b],
            [left.b, left.a],
          ] as const)
            for (const [p, q] of [
              [right.a, right.b],
              [right.b, right.a],
            ] as const) {
              while (!view.spend()) yield { kind: 'checkpoint' };
              const t = shareFrom(left, a),
                u = shareFrom(right, p);
              const equality: ClaimPattern = { kind: 'equal-directed-segments', first: [a, b], second: [p, q] };
              if (!sameLine([a, p], reference) || !t || !u || !radEq(t, u) || !trueAt(snapshot, equality)) continue;
              const kind = radEq(t, HALF) ? 'parallel.midpoint-transfer' : 'section.parallel-division-transfer';
              const binding: RuleBinding = { kind, a, b, p, q, h, m };
              const identity = stableKey([binding, factKey(left), factKey(right)]);
              if (seen.has(identity)) continue;
              seen.add(identity);
              if (
                kind === 'parallel.midpoint-transfer' &&
                bothGiven(children) &&
                !declaredEqualEdges(snapshot, [a, b], [p, q]) &&
                declaredEqualEdges(snapshot, [a, p], [b, q])
              )
                yield row(binding, [{ kind: 'equal-directed-segments', first: [a, p], second: [b, q] }, left, right]);
              yield row(binding, [equality, left, right]);
            }
}

function declaredEqualEdges(snapshot: ProofSnapshot, first: LineRef, second: LineRef): boolean {
  if (!snapshot.figure) return false;
  return figureStructure(snapshot.figure).parallelClasses.some(
    (edges) => edges.some((edge) => sameLine(edge, first)) && edges.some((edge) => sameLine(edge, second)),
  );
}

function* directedEquality(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const goal = view.goal;
  if (goal.kind !== 'equal-directed-segments') return;
  const snapshot = view.snapshot();
  if (!trueAt(snapshot, goal)) return;
  yield* equalShareTransfer(view, goal.first, goal.second);
  const [a, d] = goal.first,
    [b, c] = goal.second,
    cycle: Square = [a, b, c, d];
  if (new Set(cycle).size !== 4 || !view.spend() || !trueAt(snapshot, { kind: 'shape', cycle, property: 'parallelogram' })) return;
  const relation: ClaimPattern = { kind: 'equal-directed-segments', first: [a, b], second: [d, c] };
  if (trueAt(snapshot, relation)) yield row({ kind: 'section.parallelogram', cycle }, [relation]);
  yield row({ kind: 'section.parallelogram', cycle }, [{ kind: 'directed-scale', first: [a, b], second: [d, c], scale: RAD_ONE }]);
}

function* scalarDirections(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const goal = view.goal;
  if (goal.kind !== 'directed-scale') return;
  const snapshot = view.snapshot();
  if (!trueAt(snapshot, goal)) return;
  yield* thales(view, goal.first, goal.second);
  for (const point of new Set([...goal.first, ...goal.second])) {
    if (!view.spend()) return;
    const endpoints = [...new Set([...goal.first, ...goal.second])].filter((p) => p !== point);
    if (endpoints.length !== 2) continue;
    const a = resolvePoint(snapshot, endpoints[0]),
      p = resolvePoint(snapshot, point),
      vector = direction(snapshot, endpoints as unknown as LineRef);
    if (!a || !p || !vector || !trueAt(snapshot, on(point, endpoints as unknown as LineRef))) continue;
    const t = radDiv(vDot(vSub(p, a), vector), vLenSq(vector));
    if (t)
      yield row({ kind: 'section.division-scale', division: { point, a: endpoints[0], b: endpoints[1] } }, [
        { kind: 'division', point, a: endpoints[0], b: endpoints[1], t },
      ]);
  }
  for (const via of parallelLines(view, goal.first)) {
    if (sameLine(via, goal.first) || sameLine(via, goal.second)) continue;
    const left = directedScale(snapshot, goal.first, via),
      right = directedScale(snapshot, via, goal.second);
    if (!left || !right || radIsZero(left) || radIsZero(right)) continue;
    yield row({ kind: 'section.scale-compose', first: goal.first, via, second: goal.second }, [
      { kind: 'directed-scale', first: goal.first, second: via, scale: left },
      { kind: 'directed-scale', first: via, second: goal.second, scale: right },
    ]);
  }
}

function* polygonRoles(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const goal = view.goal;
  if (goal.kind !== 'convex-polygon' && (goal.kind !== 'shape' || goal.property !== 'parallelogram')) return;
  const snapshot = view.snapshot();
  if (!trueAt(snapshot, goal)) return;
  const cycle = goal.cycle;
  if (goal.kind === 'convex-polygon')
    for (const native of nativeFaces(snapshot)) {
      if (!view.spend()) return;
      if (new Set([...native, ...cycle]).size !== cycle.length || native.length !== cycle.length) continue;
      for (const plane of planeRoles(snapshot)) {
        if (!view.spend()) return;
        if (planeAnchors(snapshot, plane).every((point) => native.includes(point)))
          yield row({ kind: 'section.native-face', cycle: native, plane }, []);
      }
    }
  if (cycle.length !== 4) return;
  const square = cycle as Square,
    [a, b, c, d] = square;
  const relation: ClaimPattern = { kind: 'equal-directed-segments', first: [a, b], second: [d, c] };
  if (view.spend() && trueAt(snapshot, relation)) yield row({ kind: 'section.parallelogram', cycle: square }, [relation]);
  if (view.spend())
    yield row({ kind: 'section.parallelogram', cycle: square }, [
      { kind: 'directed-scale', first: [a, b], second: [d, c], scale: RAD_ONE },
    ]);
}

function* affineIncidence(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const goal = view.goal;
  if (goal.kind !== 'on-line') return;
  const snapshot = view.snapshot();
  if (goal.line.includes(goal.point) || !trueAt(snapshot, goal) || !view.spend()) return;
  // Rebase a checked affine equation before reading its endpoint on the requested carrier.
  // The original division solver derives the directed share; the model supplies no premise or value.
  for (const claim of view.factsOfKinds?.('division') ?? view.facts?.() ?? []) {
    while (!view.spend()) yield { kind: 'checkpoint' };
    if (claim.kind !== 'division' || claim.point === goal.point) continue;
    const points = [claim.point, claim.a, claim.b];
    if (new Set(points).size !== 3 || ![goal.point, ...goal.line].every((point) => points.includes(point))) continue;
    yield row(
      {
        kind: 'section.division-solve',
        equations: [{ point: claim.point, a: claim.a, b: claim.b }],
        target: { point: goal.point, a: goal.line[0], b: goal.line[1] },
      },
      [claim],
    );
  }
  const point = resolvePoint(snapshot, goal.point),
    a = resolvePoint(snapshot, goal.line[0]),
    vector = direction(snapshot, goal.line);
  if (!point || !a || !vector) return;
  const t = radDiv(vDot(vSub(point, a), vector), vLenSq(vector));
  if (t)
    yield row({ kind: 'incidence.affine', point: goal.point, carrier: { kind: 'line', line: goal.line } }, [
      { kind: 'division', point: goal.point, a: goal.line[0], b: goal.line[1], t },
      ...goal.line.map((p) => on(p, goal.line)),
    ]);
}

function* diagonalDivision(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const goal = view.goal;
  if (goal.kind !== 'division' || !radEq(goal.t, HALF)) return;
  const snapshot = view.snapshot(),
    birth = division(snapshot, goal.point);
  const cycle = statedCentreFace(snapshot, goal.point);
  if (cycle) {
    if (faceDiagonals(cycle).some((line) => sameLine(line, [goal.a, goal.b])))
      yield row({ kind: 'centre.parallelogram-diagonals', centre: goal.point, cycle }, [
        { kind: 'parallelogram-centre', point: goal.point, cycle },
      ]);
    return;
  }
  if (!birth || !radEq(birth.t, HALF) || sameLine([goal.a, goal.b], [birth.a, birth.b]) || !trueAt(snapshot, goal)) return;
  const planeAngle = view.requestedGoals?.().some((root) => root.kind === 'angle' && root.target.kind === 'planes');
  for (const [b, d] of [
    [goal.a, goal.b],
    [goal.b, goal.a],
  ] as const) {
    if (!view.spend()) return;
    const cycle: Square = [birth.a, b, birth.b, d];
    const parallelogram = { kind: 'shape', cycle, property: 'parallelogram' } as const;
    if (new Set(cycle).size !== 4 || !trueAt(snapshot, parallelogram)) continue;
    const binding = { kind: 'section.diagonal-midpoints', cycle, point: goal.point } as const;
    if (
      planeAngle &&
      figureStructure(snapshot.figure).rings.some(
        (ring) => ring.square && factKey({ kind: 'square', cycle: ring.cycle as Square }) === factKey({ kind: 'square', cycle }),
      )
    ) {
      // The original square already supplies the parallelogram property needed to bisect the second diagonal.
      yield row(binding, [{ kind: 'square', cycle }, birth], true);
    }
    yield row(binding, [parallelogram, birth]);
  }
}

function* triangleRoles(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const goal = view.goal;
  if (goal.kind !== 'noncollinear') return;
  const snapshot = view.snapshot();
  if (!trueAt(snapshot, goal)) return;
  for (const cycle of nativeFaces(snapshot)) {
    if (!view.spend()) return;
    if (goal.triangle.every((point) => cycle.includes(point)))
      yield row({ kind: 'section.noncollinear', cycle, triangle: goal.triangle }, [{ kind: 'convex-polygon', cycle }]);
  }
  const [a, b, c] = goal.triangle;
  // A replacement is useful here when the stated points come from one identifiable face triangle.
  // Arbitrarily replacing midpoints in a spatial configuration can instead open unrelated triangles.
  const divisions = goal.triangle.map((id) => division(snapshot, id));
  const vertices = new Set(
    goal.triangle.flatMap((id, at) => {
      const d = divisions[at];
      return d ? [d.a, d.b] : [id];
    }),
  );
  if (vertices.size === 3 && nativeFaces(snapshot).some((face) => [...vertices].every((id) => face.includes(id)))) {
    for (let at = 0; at < goal.triangle.length; at++) {
      const point = goal.triangle[at],
        d = divisions[at];
      if (!d) continue;
      for (const [vertex, endpoint] of [
        [d.a, d.b],
        [d.b, d.a],
      ] as const) {
        if (!view.spend()) return;
        if (!goal.triangle.includes(vertex)) continue;
        const third = goal.triangle.find((other) => other !== point && other !== vertex);
        if (!third || third === endpoint) continue;
        const triangle: Triple = [vertex, endpoint, third];
        yield row({ kind: 'incidence.replace-collinear', triangle, point }, [noncollinear(triangle), on(point, [vertex, endpoint])]);
      }
    }
  }
  for (const fourth of view.points()) {
    if (goal.triangle.includes(fourth)) continue;
    for (const order of [
      [a, b, c],
      [a, c, b],
      [b, a, c],
      [b, c, a],
      [c, a, b],
      [c, b, a],
    ] as const) {
      if (!view.spend()) return;
      const cycle: Square = [...order, fourth];
      if (trueAt(snapshot, { kind: 'shape', cycle, property: 'parallelogram' }) && trueAt(snapshot, { kind: 'convex-polygon', cycle }))
        yield row({ kind: 'section.noncollinear', cycle, triangle: goal.triangle }, [{ kind: 'convex-polygon', cycle }]);
    }
  }
  // A descendant on a carrier may replace a triangle vertex while the other two rays retain their checked directions.
  for (let origin = 0; origin < 3; origin++) {
    const triangle: Triple = [goal.triangle[origin], goal.triangle[(origin + 1) % 3], goal.triangle[(origin + 2) % 3]];
    const first = selectPoints(
      view,
      (point) => point !== triangle[0] && trueAt(snapshot, parallel([triangle[0], point], [triangle[0], triangle[1]])),
    );
    const second = selectPoints(
      view,
      (point) => point !== triangle[0] && trueAt(snapshot, parallel([triangle[0], point], [triangle[0], triangle[2]])),
    );
    for (const b of first)
      for (const c of second) {
        if (!view.spend()) return;
        const reference: Triple = [triangle[0], b, c];
        if (stableKey(reference) === stableKey(triangle) || !trueAt(snapshot, noncollinear(reference))) continue;
        yield row({ kind: 'section.noncollinear-transfer', triangle, reference }, [
          noncollinear(reference),
          parallel([triangle[0], triangle[1]], [triangle[0], b]),
          parallel([triangle[0], triangle[2]], [triangle[0], c]),
        ]);
      }
  }
  for (let at = 0; at < 3; at++) {
    const r = goal.triangle[at],
      p = goal.triangle[(at + 1) % 3],
      q = goal.triangle[(at + 2) % 3];
    for (const plane of planeRoles(snapshot)) {
      if (!view.spend()) return;
      if (trueAt(snapshot, member(p, plane)) && trueAt(snapshot, member(q, plane)) && trueAt(snapshot, outside(r, plane)))
        yield row({ kind: 'incidence.noncollinear-plane', triangle: [p, q, r], plane }, [
          member(p, plane),
          member(q, plane),
          outside(r, plane),
        ]);
    }
  }
}

function* nonparallelDirections(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const goal = view.goal;
  if (goal.kind !== 'not-parallel-directions') return;
  const snapshot = view.snapshot();
  if (!trueAt(snapshot, goal)) return;
  const joined = [...new Set([...goal.first, ...goal.second])];
  if (joined.length === 3 && view.spend())
    yield row({ kind: 'section.nonparallel', triangle: joined as unknown as Triple, first: goal.first, second: goal.second }, [
      noncollinear(joined as unknown as Triple),
    ]);
  for (const common of view.points()) {
    if (!view.spend()) return;
    if (!trueAt(snapshot, on(common, goal.first)) || !trueAt(snapshot, on(common, goal.second))) continue;
    for (const a of goal.first)
      for (const b of goal.second) {
        if (!view.spend()) return;
        if (a === common || b === common || a === b) continue;
        const referenceFirst: LineRef = [common, a],
          referenceSecond: LineRef = [common, b];
        if (sameLine(referenceFirst, goal.first) && sameLine(referenceSecond, goal.second)) continue;
        yield row({ kind: 'section.nonparallel-transfer', first: goal.first, second: goal.second, referenceFirst, referenceSecond }, [
          nonparallel(referenceFirst, referenceSecond),
          parallel(goal.first, referenceFirst),
          parallel(goal.second, referenceSecond),
        ]);
      }
  }
}

function* concurrentSegments(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const goal = view.goal;
  if (goal.kind !== 'segments-concurrent') return;
  let witness = goal.point;
  if (!view.snapshot().points[witness]) {
    if (!view.spend()) return;
    const point = yield {
      kind: 'acquire',
      request: { kind: 'midpoint', a: goal.segments[0][0], b: goal.segments[0][1], preferredName: 'T' },
    };
    if (!point) return;
    witness = point;
  }
  const snapshot = view.snapshot();
  if (!trueAt(snapshot, { ...goal, point: witness }) || !view.spend()) return;
  const point = resolvePoint(snapshot, witness);
  if (!point) return;
  const divisions: ClaimPattern[] = [];
  for (const segment of goal.segments) {
    if (!view.spend()) return;
    const a = resolvePoint(snapshot, segment[0]),
      vector = direction(snapshot, segment);
    if (!a || !vector) return;
    const t = radDiv(vDot(vSub(point, a), vector), vLenSq(vector));
    if (!t) return;
    divisions.push({ kind: 'division', point: witness, a: segment[0], b: segment[1], t });
  }
  yield row({ kind: 'position.concurrent', segments: goal.segments, point: witness }, [
    ...divisions,
    nonparallel(goal.segments[0], goal.segments[1]),
  ]);
}

/** Each demand selects finite roles; original rule checkers retain all mathematical and source authority. */
export function* incrementalPositions(view: IncrementalGeometryView): IncrementalGeometryCursor {
  if (view.goal.kind === 'line-position') yield* classifyLines(view);
  else if (
    view.goal.kind === 'line-plane-parallel' ||
    view.goal.kind === 'planes-parallel' ||
    view.goal.kind === 'parallel-plane-directions' ||
    view.goal.kind === 'direction-in-plane'
  )
    yield* strictPlaneRelations(view);
  else if (view.goal.kind === 'not-in-plane') yield* pointOutside(view);
  else if (view.goal.kind === 'parallel-directions') yield* parallelDirections(view);
  else if (view.goal.kind === 'directed-scale') yield* scalarDirections(view);
  else if (view.goal.kind === 'equal-directed-segments') yield* directedEquality(view);
  else if (view.goal.kind === 'shape' || view.goal.kind === 'convex-polygon') yield* polygonRoles(view);
  else if (view.goal.kind === 'division') yield* diagonalDivision(view);
  else if (view.goal.kind === 'noncollinear') yield* triangleRoles(view);
  else if (view.goal.kind === 'not-parallel-directions') yield* nonparallelDirections(view);
  else if (view.goal.kind === 'on-line') yield* affineIncidence(view);
  else if (view.goal.kind === 'segments-concurrent') yield* concurrentSegments(view);
}
