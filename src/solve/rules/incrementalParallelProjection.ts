/** A projection frame proposes one original theorem; it never prepares the scalar argument that will consume it. */
import { canonicalLine, factKey, stableKey } from '../claim/identity';
import { holds } from '../claim/truth';
import { definitionParents } from '../definitions/declarations';
import type { Claim, LineRef, PointDefinition, ProofSnapshot, Triple } from '../claim/types';
import { parallelProjectionHypotheses, type ParallelProjectionBinding } from './parallelProjectionSchemas';
import type { IncrementalGeometryCursor, IncrementalGeometryEvent, IncrementalGeometryView } from './incrementalGeometry';

const member = (point: string, plane: string): Claim => ({ kind: 'in-plane', point, plane });
const on = (point: string, line: LineRef): Claim => ({ kind: 'on-line', point, line });
const parallel = (first: LineRef, second: LineRef): Claim => ({ kind: 'parallel-directions', first, second });
interface Frame {
  readonly plane: string;
  readonly triple: Triple;
  readonly axis: LineRef;
}

function ancestry(snapshot: ProofSnapshot, roots: readonly string[], spend: () => boolean): ReadonlySet<string> {
  const found = new Set<string>(),
    pending = [...roots];
  while (pending.length) {
    if (!spend()) break;
    const point = pending.pop()!;
    if (found.has(point)) continue;
    found.add(point);
    const definition = snapshot.points[point]?.definition;
    if (definition) pending.push(...definitionParents(definition));
  }
  return found;
}

function proposals(view: IncrementalGeometryView): readonly Claim[] {
  const facts = new Map<string, Claim>();
  const kinds = ['division', 'on-line', 'parallel-directions'] as const;
  const checked = view.factsOfKinds ? view.factsOfKinds(...kinds) : (view.facts?.() ?? []);
  for (const fact of [...Object.values(view.snapshot().sources).map((record) => record.claim), ...checked]) {
    if (!view.spend()) break;
    if ((kinds as readonly string[]).includes(fact.kind)) facts.set(factKey(fact), fact);
  }
  return [...facts.values()];
}

function* frames(
  view: IncrementalGeometryView,
  references: readonly LineRef[],
  facts: readonly Claim[],
  scope: ReadonlySet<string>,
): Iterable<Frame> {
  const axes = new Map<string, { line: LineRef; priority: number }>();
  const sources = Object.values(view.snapshot().sources),
    parallelOrigins = new Set<string>();
  const reference = (line: LineRef) =>
    references.some((candidate) => stableKey(canonicalLine(candidate)) === stableKey(canonicalLine(line)));
  for (const source of sources) {
    if (!view.spend()) return;
    const claim = source.claim;
    if (
      source.origin.kind === 'point-definition' &&
      claim.kind === 'parallel-directions' &&
      reference(claim.first) &&
      reference(claim.second)
    )
      parallelOrigins.add(source.origin.point);
  }
  const introducedAxes = new Set(
    sources.flatMap((source) =>
      source.origin.kind === 'point-definition' && parallelOrigins.has(source.origin.point) && source.claim.kind === 'on-line'
        ? [stableKey(canonicalLine(source.claim.line))]
        : [],
    ),
  );
  for (const claim of facts) {
    if (!view.spend()) return;
    const lines: readonly LineRef[] = claim.kind === 'on-line' ? [claim.line] : claim.kind === 'division' ? [[claim.a, claim.b]] : [];
    for (const line of lines) {
      if (!line.every((point) => scope.has(point))) continue;
      const priority = introducedAxes.has(stableKey(canonicalLine(line)))
        ? -1
        : claim.kind === 'on-line' && references.some((ref) => ref.includes(claim.point))
          ? 0
          : 1;
      const key = stableKey(canonicalLine(line)),
        prior = axes.get(key);
      if (!prior || priority < prior.priority) axes.set(key, { line, priority });
    }
  }
  for (const [plane, record] of Object.entries(view.snapshot().planes)) {
    if (!view.spend()) return;
    if (!('triple' in record) || !references.some((line) => line.every((point) => holds(view.snapshot(), member(point, plane))))) continue;
    for (const { line } of [...axes.values()].sort((a, b) => a.priority - b.priority)) {
      if (!view.spend()) return;
      const [first, second] = line;
      for (const axis of [
        [first, second],
        [second, first],
      ] as const) {
        if (!view.spend()) return;
        if (holds(view.snapshot(), member(axis[0], plane)) && holds(view.snapshot(), { kind: 'not-in-plane', point: axis[1], plane }))
          yield { plane, triple: record.triple, axis };
      }
    }
  }
}

/** A fixed point and a point on the projection axis reuse the same admitted mathematical object. */
function* image(
  view: IncrementalGeometryView,
  point: string,
  frame: Frame,
): Generator<IncrementalGeometryEvent, string | null, string | null> {
  if (!view.spend()) return null;
  if (holds(view.snapshot(), member(point, frame.plane))) return point;
  if (holds(view.snapshot(), on(point, frame.axis))) return frame.axis[0];
  return yield {
    kind: 'acquire',
    request: {
      kind: 'definition',
      definition: { kind: 'parallel-plane-intersection', through: point, direction: frame.axis, plane: frame.triple },
      preferredName: 'E',
      independent: true,
    },
  };
}

function premiseProposals(
  snapshot: ProofSnapshot,
  frame: Frame,
  pairs: readonly (readonly [string, string])[],
  facts: readonly Claim[],
): readonly Claim[] {
  const proposed: Claim[] = [...facts];
  for (const [point, foot] of pairs) {
    proposed.push(member(foot, frame.plane));
    if (point !== foot) {
      if (frame.axis.includes(foot) && holds(snapshot, on(point, frame.axis))) proposed.push(on(point, frame.axis));
      else proposed.push(parallel([point, foot], frame.axis));
    }
  }
  return proposed;
}

function obligation(
  view: IncrementalGeometryView,
  binding: ParallelProjectionBinding,
  frame: Frame,
  pairs: readonly (readonly [string, string])[],
  facts: readonly Claim[],
): IncrementalGeometryEvent | null {
  const premises = parallelProjectionHypotheses(view.snapshot(), binding, premiseProposals(view.snapshot(), frame, pairs, facts));
  return premises ? { kind: 'row', obligation: { binding, premises, conditions: [] } } : null;
}

type ParallelPlaneIntersection = Extract<PointDefinition, { kind: 'parallel-plane-intersection' }>;
const throughIndex = new WeakMap<ProofSnapshot, Map<string, [string, ParallelPlaneIntersection][]>>();
/** The parallel-plane projections of a snapshot by the point they pass through, indexed once per snapshot. */
function projectionsThrough(snapshot: ProofSnapshot) {
  let index = throughIndex.get(snapshot);
  if (!index) {
    index = new Map();
    for (const [point, record] of Object.entries(snapshot.points)) {
      const definition = record.definition;
      if (definition.kind === 'parallel-plane-intersection')
        index.set(definition.through, [...(index.get(definition.through) ?? []), [point, definition]]);
    }
    throughIndex.set(snapshot, index);
  }
  return index;
}
/** Only a checked nonparallel carrier containing a consumed projected endpoint opens this intersection need. */
function* projectionIntersections(view: IncrementalGeometryView, references: readonly LineRef[], frame: Frame): IncrementalGeometryCursor {
  const snapshot = view.snapshot(),
    facts = view.factsOfKinds ? view.factsOfKinds('not-parallel-directions', 'on-line') : (view.facts?.() ?? []),
    images = new Set<string>();
  for (const endpoint of references.flat()) {
    if (!view.spend()) return;
    for (const [point, definition] of projectionsThrough(snapshot).get(endpoint) ?? []) {
      if (!view.spend()) return;
      if (
        stableKey(canonicalLine(definition.direction)) === stableKey(canonicalLine(frame.axis)) &&
        stableKey([...definition.plane].sort()) === stableKey([...frame.triple].sort())
      )
        images.add(point);
    }
  }
  if (!images.size) return;
  const nonparallel = new Set<string>(),
    carriers = new Map<string, LineRef>();
  const pairKey = (first: LineRef, second: LineRef) => factKey({ kind: 'not-parallel-directions', first, second });
  for (const claim of facts) {
    if (!view.spend()) return;
    if (claim.kind === 'not-parallel-directions') nonparallel.add(pairKey(claim.first, claim.second));
    if (claim.kind === 'on-line' && images.has(claim.point)) carriers.set(stableKey(canonicalLine(claim.line)), claim.line);
  }
  for (const reference of references) {
    if (!view.spend()) return;
    if (!reference.every((point) => holds(view.snapshot(), member(point, frame.plane)))) continue;
    for (const carrier of carriers.values()) {
      if (!view.spend()) return;
      if (reference.some((point) => carrier.includes(point)) || !nonparallel.has(pairKey(reference, carrier))) continue;
      if (!carrier.every((point) => holds(view.snapshot(), member(point, frame.plane)))) continue;
      yield {
        kind: 'acquire',
        request: { kind: 'definition', definition: { kind: 'line-intersection', first: carrier, second: reference }, preferredName: 'T' },
      };
    }
  }
}

/** Whether a checked fact can feed a row or an intersection need of these references. */
function projectionReads(snapshot: ProofSnapshot, references: readonly LineRef[], scope: ReadonlySet<string>, claim: Claim): boolean {
  const within = (points: readonly string[]) => points.every((point) => scope.has(point));
  if (claim.kind === 'not-parallel-directions') return true;
  if (claim.kind === 'division') return within([claim.point, claim.a, claim.b]);
  if (claim.kind === 'parallel-directions') return within([...claim.first, ...claim.second]);
  if (claim.kind !== 'on-line') return false;
  return (
    within([claim.point, ...claim.line]) ||
    references.flat().some((end) =>
      projectionsThrough(snapshot)
        .get(end)
        ?.some(([point]) => point === claim.point),
    )
  );
}

export function* incrementalParallelProjection(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const goal = view.goal;
  const references: readonly LineRef[] =
    goal.kind === 'length-ratio-sq'
      ? [goal.numerator, goal.denominator]
      : goal.kind === 'equal-directed-segments' || goal.kind === 'directed-scale'
        ? [goal.first, goal.second]
        : [];
  if (!references.length) return;
  const scope = ancestry(view.snapshot(), references.flat(), view.spend);
  // Each row rests on one fact, a frame and the scope, so a wake over changed facts proposes rows of those facts only, and a wake
  // whose facts lie outside the scope and meet no projected endpoint has nothing to scan the frames for.
  if (view.delta && !view.changedFacts!().some((claim) => view.spend() && projectionReads(view.snapshot(), references, scope, claim)))
    return;
  const facts = proposals(view);
  const fresh = view.delta && new Set(view.changedFacts!().map(factKey));
  const claims = fresh ? facts.filter((claim) => fresh.has(factKey(claim))) : facts;
  for (const frame of frames(view, references, facts, scope)) {
    yield* projectionIntersections(view, references, frame);
    // An original division is transported as one local statement, with every image and connector left as checked ports.
    for (const claim of claims) {
      if (claim.kind !== 'division') continue;
      if (!view.spend()) return;
      if (![claim.point, claim.a, claim.b].every((point) => scope.has(point))) continue;
      const firstFoot = yield* image(view, claim.a, frame),
        secondFoot = yield* image(view, claim.b, frame),
        foot = yield* image(view, claim.point, frame);
      if (!firstFoot || !secondFoot || !foot || firstFoot === secondFoot) continue;
      const binding = {
        kind: 'projection.parallel-division',
        point: claim.point,
        a: claim.a,
        b: claim.b,
        foot,
        firstFoot,
        secondFoot,
        plane: frame.plane,
        direction: frame.axis,
      } as const;
      const row = obligation(
        view,
        binding,
        frame,
        [
          [claim.a, firstFoot],
          [claim.b, secondFoot],
          [claim.point, foot],
        ],
        [claim],
      );
      if (row) yield row;
    }
    for (const claim of claims) {
      if (claim.kind !== 'on-line') continue;
      if (!view.spend()) return;
      if (![claim.point, ...claim.line].every((point) => scope.has(point))) continue;
      const firstFoot = yield* image(view, claim.line[0], frame),
        secondFoot = yield* image(view, claim.line[1], frame),
        foot = yield* image(view, claim.point, frame);
      if (!firstFoot || !secondFoot || !foot || firstFoot === secondFoot) continue;
      const binding = {
        kind: 'projection.parallel-line',
        point: claim.point,
        a: claim.line[0],
        b: claim.line[1],
        foot,
        firstFoot,
        secondFoot,
        plane: frame.plane,
        direction: frame.axis,
      } as const;
      const row = obligation(
        view,
        binding,
        frame,
        [
          [claim.line[0], firstFoot],
          [claim.line[1], secondFoot],
          [claim.point, foot],
        ],
        [claim],
      );
      if (row) yield row;
    }
    for (const claim of claims) {
      if (claim.kind !== 'parallel-directions') continue;
      if (!view.spend()) return;
      for (const [first, reference] of [
        [claim.first, claim.second],
        [claim.second, claim.first],
      ] as const) {
        if (
          !first.every((point) => scope.has(point)) ||
          !reference.every((point) => scope.has(point) && holds(view.snapshot(), member(point, frame.plane)))
        )
          continue;
        const a = yield* image(view, first[0], frame),
          b = yield* image(view, first[1], frame);
        if (!a || !b || a === b) continue;
        const second: LineRef = [a, b],
          binding = { kind: 'projection.parallel-segment', first, second, reference, plane: frame.plane, direction: frame.axis } as const;
        const row = obligation(
          view,
          binding,
          frame,
          [
            [first[0], a],
            [first[1], b],
          ],
          [claim],
        );
        if (row) yield row;
      }
    }
    yield* projectionIntersections(view, references, frame);
  }
}
