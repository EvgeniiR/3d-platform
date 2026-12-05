import { incrementalPositions } from './positionInverse';
/** Strict positions require typed exclusion evidence; exact realizations only reject errors. */
import { RAD_ONE, radIsZero, radSub } from '../../math/rad';
import { compare, factKey, stableKey } from '../claim/identity';
import { planeTriple, usesDefiningTriangle } from '../claim/planes';
import type { Claim, LineRef, ProofSnapshot, RuleView } from '../claim/types';
import { validateFigureSource } from './figureSources';
import { boundPremises, direction, findClaim, line, makeRule, planeNormal, result, sameLine } from './pilotIncidence';
import { figureStructure } from '../planning/structure/figureStructure';
import { sectionNativeFaces } from './sectionIncidence';
import { isParallelEvidence, parallelEvidence } from './parallelProperties';

type Of<K extends Claim['kind']> = Extract<Claim, { kind: K }>;
/** One charged, ordered index per proposer; joins below follow semantic carriers, not point tuples. */
function evidence(view: RuleView) {
  const byKind = new Map<Claim['kind'], Claim[]>();
  for (const { claim } of [...view.facts].sort((a, b) => compare(a.key, b.key))) {
    if (!view.spend()) return null;
    const group = byKind.get(claim.kind) ?? [];
    group.push(claim);
    byKind.set(claim.kind, group);
  }
  return <K extends Claim['kind']>(kind: K) => (byKind.get(kind) ?? []) as Of<K>[];
}
const member = (point: string, plane: string): Claim => ({ kind: 'in-plane', point, plane });
const outside = (point: string, plane: string): Claim => ({ kind: 'not-in-plane', point, plane });
const on = (point: string, line: LineRef): Claim => ({ kind: 'on-line', point, line });
const contained = (line: LineRef, plane: string): Claim => ({ kind: 'line-in-plane', line, plane });
const inDirection = (line: LineRef, plane: string): Claim => ({ kind: 'direction-in-plane', line, plane });
const noncollinear = (point: string, second: LineRef): Claim => ({ kind: 'noncollinear', triangle: [point, ...second] });
const cycleKey = (cycle: readonly string[]) => factKey({ kind: 'convex-polygon', cycle });
const orientations = (first: LineRef, second: LineRef): readonly (readonly [LineRef, LineRef])[] => [
  [line(...first), line(...second)],
  [line(...second), line(...first)],
];

// Fallback: source admission contains variable snapshot scans without a paid shared accessor.
export const positionNativeOutside = makeRule({
  id: 'position.native-outside',
  theorem: { inverse: incrementalPositions },
  family: 'definition',
  chapter: 'polyhedra',
  cost: 0,
  *bindings(view) {
    const figure = view.snapshot.figure;
    if (!figure) return;
    const faces = sectionNativeFaces(figure),
      vertices = [...new Set(faces.flat())].sort(compare);
    for (const plane of Object.keys(view.snapshot.planes).sort(compare)) {
      if (!view.spend()) return;
      const t = planeTriple(view.snapshot, plane);
      for (const face of faces) {
        if (!view.spend()) return;
        if (!t?.every((point) => face.includes(point))) continue;
        for (const point of vertices) {
          if (!view.spend()) return;
          if (!face.includes(point)) yield { kind: 'position.native-outside', point, plane, face };
        }
      }
    }
  },
  hypotheses(snapshot, { point, plane, face }) {
    const figure = validateFigureSource(snapshot),
      t = planeTriple(snapshot, plane);
    if (!figure || !t || !planeNormal(snapshot, plane) || new Set(t).size !== 3 || !t.every((p) => face.includes(p))) return null;
    const faces = sectionNativeFaces(figure);
    return faces.some((f) => cycleKey(f) === cycleKey(face)) && faces.some((f) => f.includes(point)) && !face.includes(point) ? [] : null;
  },
  conclude: (_s, b) => result(outside(b.point, b.plane)),
});

export const positionDivisionOutside = makeRule({
  id: 'position.division-outside',
  theorem: { inverse: incrementalPositions },
  family: 'stereometry',
  chapter: 'parallelism',
  cost: 1,
  bound: {
    domain: ({ snapshot }, b) => !!direction(snapshot, [b.a, b.b]) && !!planeNormal(snapshot, b.plane),
    *select(view, b) {
      const premises = boundPremises(view, [member(b.a, b.plane), outside(b.b, b.plane)]);
      if (!premises) return;
      for (const division of view.matching(
        'division',
        (d) =>
          d.point === b.point &&
          ((d.a === b.a && d.b === b.b && !radIsZero(d.t)) || (d.a === b.b && d.b === b.a && !radIsZero(radSub(RAD_ONE, d.t)))),
      )) {
        if (!view.spend()) return;
        yield [division, ...premises];
      }
    },
  },
  *bindings(view) {
    const facts = evidence(view);
    if (!facts) return;
    const byPoint = new Map<string, Of<'not-in-plane'>[]>();
    for (const c of facts('not-in-plane')) byPoint.set(c.point, [...(byPoint.get(c.point) ?? []), c]);
    for (const d of facts('division')) {
      const [first, second] = line(d.a, d.b);
      for (const [a, b] of [
        [first, second],
        [second, first],
      ]) {
        if (!view.spend()) return;
        for (const c of byPoint.get(b) ?? []) {
          if (!view.spend()) return;
          yield { kind: 'position.division-outside', point: d.point, a, b, plane: c.plane };
        }
      }
    }
  },
  hypotheses(s, b, facts) {
    if (!direction(s, [b.a, b.b]) || !planeNormal(s, b.plane)) return null;
    const d = findClaim(
      facts,
      'division',
      (d) =>
        d.point === b.point &&
        ((d.a === b.a && d.b === b.b && !radIsZero(d.t)) || (d.a === b.b && d.b === b.a && !radIsZero(radSub(RAD_ONE, d.t)))),
    );
    // Retain the actual producer's claim; only the nonzero test uses the binding's orientation.
    return d ? [d, member(b.a, b.plane), outside(b.b, b.plane)] : null;
  },
  conclude: (_s, b) => result(outside(b.point, b.plane)),
});

/**
 * A plane through two points of a plane and a point outside it is another plane: it cannot contain a third point of the first
 * that is not collinear with the two. The requested binding names the support plane and the spanning points.
 */
export const positionOutsideSpanned = makeRule({
  id: 'position.outside-spanned',
  theorem: { inverse: incrementalPositions },
  family: 'stereometry',
  chapter: 'parallelism',
  cost: 1,
  *bindings(view) {
    for (const binding of view.requestedBindings ?? []) {
      if (!view.spend()) return;
      if (binding.kind === 'position.outside-spanned') yield binding;
    }
  },
  hypotheses(s, { point, plane, support, through, apart }, facts) {
    if (plane === support || !planeNormal(s, plane) || !planeNormal(s, support)) return null;
    const [p, q] = through;
    if (new Set([point, p, q, apart]).size !== 4) return null;
    const need = [
      member(point, support),
      member(p, support),
      member(q, support),
      { kind: 'noncollinear', triangle: [point, p, q] } as Claim,
      outside(apart, support),
      member(p, plane),
      member(q, plane),
      member(apart, plane),
    ];
    const found = need.map((claim) => facts.find((fact) => factKey(fact) === factKey(claim)));
    return found.every((claim): claim is Claim => !!claim) ? found : null;
  },
  conclude: (_s, { point, plane }) => result(outside(point, plane)),
});

export const positionParallelLines = makeRule({
  id: 'position.parallel-lines',
  theorem: { inverse: incrementalPositions },
  family: 'stereometry',
  chapter: 'parallelism',
  cost: 1,
  *bindings(view) {
    const facts = evidence(view);
    if (!facts) return;
    const byLine = new Map<string, Of<'on-line'>[]>();
    for (const c of facts('on-line')) {
      const key = stableKey(line(...c.line));
      byLine.set(key, [...(byLine.get(key) ?? []), c]);
    }
    const directions = [...facts('parallel-directions'), ...facts('directed-scale'), ...facts('equal-directed-segments')].filter(
      isParallelEvidence,
    );
    for (const parallel of directions)
      for (const [first, second] of orientations(parallel.first, parallel.second))
        for (const c of byLine.get(stableKey(first)) ?? []) {
          if (!view.spend()) return;
          yield { kind: 'position.parallel-lines', first, second, witness: { kind: 'noncollinear', point: c.point } };
          for (const exclusion of facts('not-in-plane')) {
            if (!view.spend()) return;
            if (exclusion.point === c.point)
              yield {
                kind: 'position.parallel-lines',
                first,
                second,
                witness: { kind: 'outside-plane', point: c.point, plane: exclusion.plane },
              };
          }
        }
  },
  hypotheses(s, b, facts) {
    if (!direction(s, b.first) || !direction(s, b.second)) return null;
    const relation = parallelEvidence(facts, b.first, b.second);
    if (!relation) return null;
    const common: Claim[] = [relation, on(b.witness.point, b.first)];
    return b.witness.kind === 'noncollinear'
      ? [...common, noncollinear(b.witness.point, b.second)]
      : planeNormal(s, b.witness.plane)
        ? [...common, contained(b.second, b.witness.plane), outside(b.witness.point, b.witness.plane)]
        : null;
  },
  conclude: (_s, b) => result({ kind: 'line-position', first: b.first, second: b.second, value: 'parallel' }),
});

const parallelPlanes = (first: string, second: string): Claim => ({ kind: 'planes-parallel', first, second });

/** Opposite native prism bases have distinct parallel planes by the source definition. */
function prismBasePlanePair(snapshot: ProofSnapshot, first: string, second: string) {
  const firstTriple = planeTriple(snapshot, first),
    secondTriple = planeTriple(snapshot, second);
  if (!firstTriple || !secondTriple) return false;
  const { laterals } = figureStructure(snapshot.figure);
  const bottom = new Set(laterals.map(([p]) => p)),
    top = new Set(laterals.map(([, p]) => p));
  return (
    (firstTriple.every((p) => bottom.has(p)) && secondTriple.every((p) => top.has(p))) ||
    (firstTriple.every((p) => top.has(p)) && secondTriple.every((p) => bottom.has(p)))
  );
}

export const positionPrismBasePlanes = makeRule({
  id: 'position.prism-base-planes',
  theorem: {
    backwardEarly: true,
    outputKinds: ['planes-parallel'],
    outputs: (b) => [parallelPlanes(b.first, b.second)],
    dependencies: (b) => ({ points: [], planes: [b.first, b.second] }),
  },
  backwardKinds: ['planes-parallel'],
  *backward(view) {
    const goal = view.goal;
    if (goal.kind === 'planes-parallel' && view.spend() && prismBasePlanePair(view.snapshot, goal.first, goal.second))
      yield { binding: { kind: 'position.prism-base-planes', first: goal.first, second: goal.second }, premises: [], conditions: [] };
  },
  family: 'definition',
  chapter: 'polyhedra',
  cost: 0,
  *bindings(view) {
    const planes = Object.keys(view.snapshot.planes).sort(compare);
    for (let first = 0; first < planes.length; first++)
      for (let second = first + 1; second < planes.length; second++) {
        if (!view.spend()) return;
        if (prismBasePlanePair(view.snapshot, planes[first], planes[second]))
          yield { kind: 'position.prism-base-planes', first: planes[first], second: planes[second] };
      }
  },
  hypotheses: (s, b) =>
    validateFigureSource(s) && prismBasePlanePair(s, b.first, b.second) && planeNormal(s, b.first) && planeNormal(s, b.second) ? [] : null,
  conclude: (_s, b) => result(parallelPlanes(b.first, b.second)),
});

export const positionLineInParallelPlane = makeRule({
  id: 'position.line-in-parallel-plane',
  theorem: { inverse: incrementalPositions },
  family: 'stereometry',
  chapter: 'parallelism',
  cost: 1,
  *bindings(view) {
    const facts = evidence(view);
    if (!facts) return;
    for (const relation of facts('planes-parallel'))
      for (const member of facts('line-in-plane')) {
        if (!view.spend()) return;
        if (member.plane === relation.first)
          yield { kind: 'position.line-in-parallel-plane', line: member.line, carrier: relation.first, plane: relation.second };
        if (member.plane === relation.second)
          yield { kind: 'position.line-in-parallel-plane', line: member.line, carrier: relation.second, plane: relation.first };
      }
  },
  hypotheses: (s, b) =>
    direction(s, b.line) && planeNormal(s, b.carrier) && planeNormal(s, b.plane)
      ? [contained(b.line, b.carrier), parallelPlanes(b.carrier, b.plane)]
      : null,
  conclude: (_s, b) => result({ kind: 'line-plane-parallel', line: b.line, plane: b.plane }),
});

export const positionParallelLinePlane = makeRule({
  bound: {
    domain: ({ snapshot }, b) => !!direction(snapshot, b.line) && !!planeNormal(snapshot, b.plane),
    *select(view, b) {
      const premises = boundPremises(view, [inDirection(b.line, b.plane), on(b.witness, b.line), outside(b.witness, b.plane)]);
      if (premises) yield premises;
    },
  },
  id: 'position.parallel-line-plane',
  theorem: { inverse: incrementalPositions },
  family: 'stereometry',
  chapter: 'parallelism',
  cost: 1,
  *bindings(view) {
    const facts = evidence(view);
    if (!facts) return;
    for (const d of facts('direction-in-plane'))
      for (const c of facts('not-in-plane')) {
        if (!view.spend()) return;
        if (d.plane === c.plane) yield { kind: 'position.parallel-line-plane', line: line(...d.line), plane: d.plane, witness: c.point };
      }
  },
  hypotheses: (s, b) =>
    direction(s, b.line) && planeNormal(s, b.plane)
      ? [inDirection(b.line, b.plane), on(b.witness, b.line), outside(b.witness, b.plane)]
      : null,
  conclude: (_s, b) => result({ kind: 'line-plane-parallel', line: b.line, plane: b.plane }),
});

/** A strictly parallel carrier is disjoint from the plane at every point, including exterior shares. */
export const positionParallelCarrierOutside = makeRule({
  id: 'position.parallel-carrier-outside',
  theorem: { inverse: incrementalPositions },
  family: 'stereometry',
  chapter: 'parallelism',
  cost: 1,
  bound: {
    domain: ({ snapshot }, b) => !!direction(snapshot, b.line) && !!planeNormal(snapshot, b.plane),
    *select(view, b) {
      const premises = boundPremises(view, [on(b.point, b.line), { kind: 'line-plane-parallel', line: b.line, plane: b.plane }]);
      if (premises) yield premises;
    },
  },
  *bindings(view) {
    const facts = evidence(view);
    if (!facts) return;
    const byLine = new Map<string, Of<'on-line'>[]>();
    for (const claim of facts('on-line')) {
      if (!view.spend()) return;
      const key = stableKey(line(...claim.line));
      byLine.set(key, [...(byLine.get(key) ?? []), claim]);
    }
    for (const parallel of facts('line-plane-parallel')) {
      if (!view.spend()) return;
      for (const claim of byLine.get(stableKey(line(...parallel.line))) ?? []) {
        if (!view.spend()) return;
        yield { kind: 'position.parallel-carrier-outside', point: claim.point, line: line(...parallel.line), plane: parallel.plane };
      }
    }
  },
  hypotheses: (s, b) =>
    direction(s, b.line) && planeNormal(s, b.plane)
      ? [on(b.point, b.line), { kind: 'line-plane-parallel', line: b.line, plane: b.plane }]
      : null,
  conclude: (_s, b) => result(outside(b.point, b.plane)),
});

export const positionPlaneDirections = makeRule({
  bound: {
    domain: (v, b) =>
      !!planeNormal(v.snapshot, b.first) && !!planeNormal(v.snapshot, b.second) && b.directions.every((d) => !!direction(v.snapshot, d)),
    *select(v, b) {
      const selected = boundPremises(v, [
        ...b.directions.flatMap((d) => [inDirection(d, b.first), inDirection(d, b.second)]),
        { kind: 'not-parallel-directions', first: b.directions[0], second: b.directions[1] },
      ]);
      if (selected) yield selected;
    },
  },
  id: 'position.plane-directions',
  theorem: { inverse: incrementalPositions },
  family: 'stereometry',
  chapter: 'parallelism',
  cost: 1,
  *bindings(view) {
    const facts = evidence(view);
    if (!facts) return;
    const byLine = new Map<string, Set<string>>();
    for (const d of facts('direction-in-plane')) {
      const key = stableKey(line(...d.line)),
        planes = byLine.get(key) ?? new Set<string>();
      planes.add(d.plane);
      byLine.set(key, planes);
    }
    for (const c of facts('not-parallel-directions')) {
      const directions = [line(...c.first), line(...c.second)].sort((a, b) => compare(stableKey(a), stableKey(b))) as [LineRef, LineRef];
      const planes: string[] = [];
      for (const plane of byLine.get(stableKey(directions[0])) ?? []) {
        if (!view.spend()) return;
        if (byLine.get(stableKey(directions[1]))?.has(plane)) planes.push(plane);
      }
      planes.sort(compare);
      for (const first of planes)
        for (const second of planes) {
          if (!view.spend()) return;
          if (first !== second) yield { kind: 'position.plane-directions', first, second, directions };
        }
    }
  },
  hypotheses(s, b) {
    if (!planeNormal(s, b.first) || !planeNormal(s, b.second) || !b.directions.every((d) => direction(s, d))) return null;
    const common = b.directions.flatMap((d) => [inDirection(d, b.first), inDirection(d, b.second)]);
    if (b.definingTriangle) return usesDefiningTriangle(s, b.first, b.directions) ? common : null;
    return [...common, { kind: 'not-parallel-directions', first: b.directions[0], second: b.directions[1] }];
  },
  conclude: (_s, b) => result({ kind: 'parallel-plane-directions', first: b.first, second: b.second }),
});

export const positionParallelPlanes = makeRule({
  id: 'position.parallel-planes',
  theorem: { inverse: incrementalPositions },
  family: 'stereometry',
  chapter: 'parallelism',
  cost: 1,
  *bindings(view) {
    const facts = evidence(view);
    if (!facts) return;
    for (const d of facts('parallel-plane-directions'))
      for (const [first, second] of [
        [d.first, d.second],
        [d.second, d.first],
      ])
        for (const c of facts('not-in-plane')) {
          if (!view.spend()) return;
          if (c.plane === second) yield { kind: 'position.parallel-planes', first, second, witness: c.point };
        }
  },
  hypotheses: (s, b) =>
    planeNormal(s, b.first) && planeNormal(s, b.second)
      ? [{ kind: 'parallel-plane-directions', first: b.first, second: b.second }, member(b.witness, b.first), outside(b.witness, b.second)]
      : null,
  conclude: (_s, b) => result({ kind: 'planes-parallel', first: b.first, second: b.second }),
});

/**
 * Distinct parallel lines have no common point. The witness `outside` point of the first line is off a plane through the second,
 * so the lines differ, and every point of the first line is then off the second.
 */
export const positionParallelApart = makeRule({
  id: 'position.parallel-apart',
  theorem: { inverse: incrementalPositions },
  family: 'stereometry',
  chapter: 'parallelism',
  cost: 1,
  *bindings(view) {
    const facts = evidence(view);
    if (!facts) return;
    const byLine = new Map<string, Of<'on-line'>[]>();
    for (const c of facts('on-line')) {
      const key = stableKey(line(...c.line));
      byLine.set(key, [...(byLine.get(key) ?? []), c]);
    }
    const directions = [...facts('parallel-directions'), ...facts('directed-scale'), ...facts('equal-directed-segments')].filter(
      isParallelEvidence,
    );
    for (const parallel of directions)
      for (const [first, second] of orientations(parallel.first, parallel.second))
        for (const exclusion of facts('not-in-plane'))
          for (const witness of byLine.get(stableKey(first)) ?? []) {
            if (!view.spend()) return;
            if (witness.point !== exclusion.point) continue;
            for (const c of byLine.get(stableKey(first)) ?? [])
              yield { kind: 'position.parallel-apart', first, second, point: c.point, witness: witness.point, plane: exclusion.plane };
          }
  },
  hypotheses(s, b, facts) {
    if (!direction(s, b.first) || !direction(s, b.second) || !planeNormal(s, b.plane)) return null;
    const relation = parallelEvidence(facts, b.first, b.second);
    return relation
      ? [relation, on(b.witness, b.first), on(b.point, b.first), contained(b.second, b.plane), outside(b.witness, b.plane)]
      : null;
  },
  conclude: (_s, b) => result({ kind: 'noncollinear', triangle: [b.point, ...b.second] }),
});

export const positionIntersection = makeRule({
  id: 'position.intersection',
  theorem: { inverse: incrementalPositions },
  family: 'definition',
  chapter: 'foundations',
  cost: 0,
  *bindings(view) {
    const facts = evidence(view);
    if (!facts) return;
    for (const c of facts('not-parallel-directions'))
      for (const [first, second] of orientations(c.first, c.second))
        for (const p of facts('on-line')) {
          if (!view.spend()) return;
          if (sameLine(p.line, first)) yield { kind: 'position.intersection', first, second, point: p.point };
        }
  },
  hypotheses: (s, b) =>
    direction(s, b.first) && direction(s, b.second)
      ? [on(b.point, b.first), on(b.point, b.second), { kind: 'not-parallel-directions', first: b.first, second: b.second }]
      : null,
  conclude: (_s, b) => result({ kind: 'line-position', first: b.first, second: b.second, value: 'intersecting', point: b.point }),
});

export const positionCoincident = makeRule({
  id: 'position.coincident',
  theorem: { inverse: incrementalPositions },
  family: 'definition',
  chapter: 'foundations',
  cost: 0,
  *bindings(view) {
    const facts = evidence(view);
    if (!facts) return;
    const byLine = new Map<string, { line: LineRef; points: string[] }>();
    for (const c of facts('on-line')) {
      const carrier = line(...c.line),
        key = stableKey(carrier),
        group = byLine.get(key) ?? { line: carrier, points: [] };
      if (!group.points.includes(c.point)) group.points.push(c.point);
      byLine.set(key, group);
    }
    // Only pairs explicitly placed on the same carrier; no unrelated scene points.
    for (const { line: second, points } of byLine.values()) {
      points.sort(compare);
      for (let i = 0; i < points.length; i++)
        for (let j = i + 1; j < points.length; j++) {
          if (!view.spend()) return;
          yield { kind: 'position.coincident', first: [points[i], points[j]], second };
        }
    }
  },
  hypotheses: (s, b) => (direction(s, b.first) && direction(s, b.second) ? b.first.map((point) => on(point, b.second)) : null),
  conclude: (_s, b) => result({ kind: 'line-position', first: b.first, second: b.second, value: 'coincident' }),
});

export const positionSkew = makeRule({
  id: 'position.skew',
  theorem: { inverse: incrementalPositions },
  family: 'stereometry',
  chapter: 'parallelism',
  cost: 1,
  *bindings(view) {
    const facts = evidence(view);
    if (!facts) return;
    const byPoint = new Map<string, Of<'on-line'>[]>();
    for (const c of facts('on-line')) byPoint.set(c.point, [...(byPoint.get(c.point) ?? []), c]);
    for (const exclusion of facts('not-in-plane'))
      for (const outsideLine of byPoint.get(exclusion.point) ?? [])
        for (const member of facts('in-plane')) {
          if (!view.spend()) return;
          if (member.plane !== exclusion.plane) continue;
          for (const crossing of byPoint.get(member.point) ?? []) {
            if (!view.spend()) return;
            if (!sameLine(crossing.line, outsideLine.line)) continue;
            for (const contained of facts('line-in-plane')) {
              if (!view.spend()) return;
              if (contained.plane === exclusion.plane)
                yield {
                  kind: 'position.skew',
                  first: line(...crossing.line),
                  second: line(...contained.line),
                  plane: exclusion.plane,
                  intersection: member.point,
                  outside: exclusion.point,
                };
            }
          }
        }
  },
  hypotheses: (s, b) =>
    direction(s, b.first) && direction(s, b.second) && planeNormal(s, b.plane)
      ? [
          contained(b.second, b.plane),
          on(b.intersection, b.first),
          member(b.intersection, b.plane),
          on(b.outside, b.first),
          outside(b.outside, b.plane),
          noncollinear(b.intersection, b.second),
        ]
      : null,
  conclude: (_s, b) => result({ kind: 'line-position', first: b.first, second: b.second, value: 'skew' }),
});

export const POSITION_RULES = [
  positionNativeOutside,
  positionPrismBasePlanes,
  positionLineInParallelPlane,
  positionDivisionOutside,
  positionParallelLines,
  positionParallelLinePlane,
  positionParallelCarrierOutside,
  positionPlaneDirections,
  positionParallelPlanes,
  positionParallelApart,
  positionIntersection,
  positionCoincident,
  positionSkew,
] as const;
