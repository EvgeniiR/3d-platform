/** Exact polygon algorithms issue the kind and the area of a held section boundary as checked fragments; replay checks them again. */
import { radEq } from '../../math/rad';
import { classifyPolygon } from '../../geometry/polygonKind';
import { canonicalLine, stableKey } from '../claim/identity';
import type { CheckedFragmentData } from '../claim/checkedFragments';
import { resolvePoint } from '../claim/truth';
import type { Claim, ClaimPattern, Cycle, LineRef, SectionKindValue, SectionShapeProperty } from '../claim/types';
import type { Derivation } from './derivation';
import type { PreparedSectionSource } from './prepare';
import type { SectionPlanRecipe } from './types';

const sideOf = (cycle: Cycle, at: number): LineRef => [cycle[at], cycle[(at + 1) % cycle.length]];
const same = (first: LineRef, second: LineRef) => stableKey(canonicalLine(first)) === stableKey(canonicalLine(second));

/** Two lines joined by a chain of direction relations the derivation already holds (parallel, scaled or equal directed segments). */
function parallelChain(d: Derivation, from: LineRef, to: LineRef): Claim[] | null {
  const edges: { claim: Claim; ends: [LineRef, LineRef] }[] = [];
  for (const { claim } of d.facts.values())
    if (claim.kind === 'parallel-directions' || claim.kind === 'directed-scale' || claim.kind === 'equal-directed-segments')
      if (!same(claim.first, claim.second)) edges.push({ claim, ends: [claim.first, claim.second] });
  const queue: { line: LineRef; path: Claim[] }[] = [{ line: from, path: [] }],
    seen = new Set([stableKey(canonicalLine(from))]);
  for (let at = 0; at < queue.length; at++) {
    if (!d.spend()) return null;
    const { line, path } = queue[at];
    if (same(line, to)) return path;
    for (const { claim, ends } of edges) {
      const other = same(ends[0], line) ? ends[1] : same(ends[1], line) ? ends[0] : null;
      if (!other || seen.has(stableKey(canonicalLine(other)))) continue;
      seen.add(stableKey(canonicalLine(other)));
      queue.push({ line: other, path: [...path, claim] });
    }
  }
  return null;
}
const otherEnd = (claim: Claim & { first: LineRef; second: LineRef }, line: LineRef) =>
  same(claim.first, line) ? claim.second : claim.first;

/** `parallel-directions` of two lines, by transitivity along the shortest chain of held relations. */
function parallel(d: Derivation, first: LineRef, second: LineRef): boolean {
  if (d.fact({ kind: 'parallel-directions', first, second }) || d.fact({ kind: 'parallel-directions', first: second, second: first }))
    return true;
  const chain = parallelChain(d, first, second);
  if (!chain || chain.length < 2) return false;
  const rule = d.registry.find((candidate) => candidate.id === 'parallel.transitive')!;
  let current: LineRef = otherEnd(chain[0] as never, first);
  let evidence = chain[0];
  for (const next of chain.slice(1)) {
    const target: LineRef = otherEnd(next as never, current);
    const binding = { kind: 'parallel.transitive' as const, first, via: current, second: target };
    const fact = (claim: Claim) => ({ claim, ref: d.refOf(claim)! });
    if (!d.apply(rule, binding, [fact(evidence), fact(next)])) return false;
    evidence = d.fact({ kind: 'parallel-directions', first, second: target })!.claim;
    current = target;
  }
  return true;
}

const DIRECTION_RULES = [
  'perpendicular.plane-direction',
  'parallel.midpoint-transfer',
  'parallel.transitive',
  'parallel.perpendicular-transfer',
  'section.noncollinear',
  'section.thales-converse',
];
const LENGTH_RULES = ['section.scale-length', 'metric.equal-segment', 'metric.pythagoras', 'metric.division-length'];

/** Chords of a regular polygon whose endpoint indices have equal sums are parallel; offered for the lines the derivation already relates. */
function regularChords(d: Derivation): void {
  const lines = new Map<string, LineRef>();
  for (const { claim } of d.facts.values())
    if (claim.kind === 'parallel-directions' || claim.kind === 'directed-scale' || claim.kind === 'equal-directed-segments')
      for (const line of [claim.first, claim.second]) lines.set(stableKey(canonicalLine(line)), line);
  for (const { claim } of [...d.facts.values()]) {
    if (claim.kind !== 'regular-polygon' && claim.kind !== 'square') continue;
    const cycle = claim.cycle as Cycle,
      n = cycle.length;
    const chords = [...lines.values()].filter((line) => line[0] !== line[1] && cycle.includes(line[0]) && cycle.includes(line[1]));
    for (let at = 0; at < n; at++) chords.push(sideOf(cycle, at));
    const indexSum = (line: LineRef) => (cycle.indexOf(line[0]) + cycle.indexOf(line[1])) % n;
    for (let i = 0; i < chords.length; i++)
      for (let j = i + 1; j < chords.length; j++) {
        if (!d.spend()) return;
        const first = chords[i],
          second = chords[j];
        if (same(first, second) || indexSum(first) !== indexSum(second)) continue;
        if (d.fact({ kind: 'parallel-directions', first, second }) || d.fact({ kind: 'parallel-directions', first: second, second: first }))
          continue;
        d.demand({
          binding: { kind: 'regular.parallel-chords', cycle, first, second },
          facts: [{ kind: 'regular-polygon', cycle }],
        });
      }
  }
}

function admitSources(d: Derivation) {
  for (const [source, record] of Object.entries(d.snapshot.sources))
    if (record.claim.kind === 'length-sq') d.demand({ binding: { kind: 'source.admit', source }, facts: [] });
}
const segment = (line: LineRef): ClaimPattern => ({ kind: 'length-sq', segment: canonicalLine(line) });

/** `orthogonal-directions` of two lines: a held right angle with `normal`, and the other leg parallel to the target. */
function orthogonal(d: Derivation, normal: LineRef, target: LineRef): LineRef | null {
  const pattern = (first: LineRef, second: LineRef): ClaimPattern => ({ kind: 'orthogonal-directions', first, second });
  if (d.fact(pattern(normal, target))) return [...normal];
  if (d.fact(pattern(target, normal))) return [...target];
  for (const { claim } of [...d.facts.values()]) {
    if (claim.kind !== 'orthogonal-directions') continue;
    const first = same(claim.first, normal) ? claim.second : same(claim.second, normal) ? claim.first : null;
    if (!first || same(first, target)) continue;
    if (!parallel(d, first, target)) continue;
    const binding = { kind: 'parallel.perpendicular-transfer' as const, first, second: target, normal };
    if (d.demand({ binding, facts: [{ kind: 'parallel-directions', first, second: target }, claim] })) return [...normal];
  }
  return null;
}

/** The direction classes of the held lines: parallel, scaled or equal directed segments share a class; right angles join classes. */
interface Directions {
  readonly size: number;
  classOf(line: LineRef): string | undefined;
  orthogonal(first: LineRef, second: LineRef): boolean;
}
const indexed = new WeakMap<Derivation, Directions>();
function directions(d: Derivation): Directions {
  const known = indexed.get(d);
  if (known && known.size === d.facts.size) return known;
  const root = new Map<string, string>();
  const find = (key: string): string => {
    let at = root.get(key) ?? key;
    while (root.has(at) && root.get(at) !== at) at = root.get(at)!;
    root.set(key, at);
    return at;
  };
  const keyOf = (line: LineRef) => stableKey(canonicalLine(line));
  const claims = [...d.facts.values()].map((fact) => fact.claim);
  for (const claim of claims)
    if (claim.kind === 'parallel-directions' || claim.kind === 'directed-scale' || claim.kind === 'equal-directed-segments')
      root.set(find(keyOf(claim.first)), find(keyOf(claim.second)));
  const right = new Set<string>();
  const pair = (first: string, second: string) => (first < second ? `${first}|${second}` : `${second}|${first}`);
  for (const claim of claims)
    if (claim.kind === 'orthogonal-directions') right.add(pair(find(keyOf(claim.first)), find(keyOf(claim.second))));
  const index: Directions = {
    size: d.facts.size,
    classOf: (line) => (root.has(keyOf(line)) ? find(keyOf(line)) : undefined),
    orthogonal: (first, second) => {
      const a = root.has(keyOf(first)) ? find(keyOf(first)) : keyOf(first),
        b = root.has(keyOf(second)) ? find(keyOf(second)) : keyOf(second);
      return right.has(pair(a, b));
    },
  };
  indexed.set(d, index);
  return index;
}

/** Two lines the derivation holds parallel, or as scaled copies of one direction, or the same line. */
function sameDirection(d: Derivation, first: LineRef, second: LineRef): boolean {
  if (same(first, second)) return true;
  const index = directions(d),
    at = index.classOf(first);
  return at !== undefined && at === index.classOf(second);
}

/** A point of a plane: held, or on a line of the plane (`dry` only asks whether such a line is held). */
function inPlane(d: Derivation, point: string, plane: string, dry: boolean): boolean {
  if (d.fact({ kind: 'in-plane', point, plane })) return true;
  for (const { claim } of [...d.facts.values()]) {
    if (claim.kind !== 'on-line' || claim.point !== point || claim.line[0] === claim.line[1]) continue;
    const carrier = claim.line;
    if (!carrier.every((end) => d.fact({ kind: 'in-plane', point: end, plane }))) continue;
    if (dry) return true;
    if (
      !d.fact({ kind: 'line-in-plane', line: carrier, plane }) &&
      !d.demand({ binding: { kind: 'incidence.line-in-plane', line: carrier, plane }, facts: [] })
    )
      continue;
    if (d.demand({ binding: { kind: 'incidence.point-on-contained-line', point, line: carrier, plane }, facts: [] })) return true;
  }
  return false;
}

/** A right angle between the lines `zx` and `zy`: held, moved along parallels, or an edge perpendicular to a face against a line of that face. */
function rightAngle(d: Derivation, z: string, x: string, y: string): boolean {
  const first: LineRef = [z, x],
    second: LineRef = [z, y];
  if (d.fact({ kind: 'orthogonal-directions', first, second }) || d.fact({ kind: 'orthogonal-directions', first: second, second: first }))
    return true;
  for (const [edge, other] of [
    [first, second],
    [second, first],
  ] as const) {
    for (const { claim } of [...d.facts.values()]) {
      if (claim.kind !== 'line-perp-plane' || !sameDirection(d, claim.line, edge)) continue;
      if (!inPlane(d, other[0], claim.plane, false) || !inPlane(d, other[1], claim.plane, false)) continue;
      const contained: ClaimPattern = { kind: 'line-in-plane', line: other, plane: claim.plane };
      if (!d.fact(contained) && !d.demand({ binding: { kind: 'incidence.line-in-plane', line: other, plane: claim.plane }, facts: [] }))
        continue;
      if (!d.demand({ binding: { kind: 'perpendicular.plane-direction', normal: claim.line, line: other, plane: claim.plane }, facts: [] }))
        continue;
      if (same(claim.line, edge) || orthogonal(d, other, edge)) return true;
    }
  }
  // Two parallels carry a held right angle over, one leg after the other.
  if (!directions(d).orthogonal(first, second)) return false;
  const alongside = (a: LineRef, b: LineRef) => same(a, b) || parallel(d, a, b);
  for (const { claim } of [...d.facts.values()]) {
    if (claim.kind !== 'orthogonal-directions') continue;
    for (const [p, q] of [
      [claim.first, claim.second],
      [claim.second, claim.first],
    ] as const) {
      if (!d.spend()) return false;
      if (!alongside(q, second) || !alongside(p, first)) continue;
      if (!same(q, second) && !orthogonal(d, p, second)) continue;
      if (same(p, first) || orthogonal(d, second, first)) return true;
    }
  }
  return false;
}

/** Whether some route to the right angle exists, judged on the held facts alone and without applying anything. */
function plausibleRightAngle(d: Derivation, z: string, x: string, y: string): boolean {
  const first: LineRef = [z, x],
    second: LineRef = [z, y];
  if (directions(d).orthogonal(first, second)) return true;
  for (const [edge, other] of [
    [first, second],
    [second, first],
  ] as const)
    for (const { claim } of d.facts.values())
      if (
        claim.kind === 'line-perp-plane' &&
        sameDirection(d, claim.line, edge) &&
        inPlane(d, other[0], claim.plane, true) &&
        inPlane(d, other[1], claim.plane, true)
      )
        return true;
  return false;
}

/** The squared length of a segment by Pythagoras on demand: a point Z that sees it as the hypotenuse of a right angle, recursing on the legs. */
function lengthOf(d: Derivation, target: LineRef, depth: number): boolean {
  if (d.fact(segment(target))) return true;
  if (depth <= 0 || target[0] === target[1]) return false;
  let best: Derivation | null = null;
  for (const z of Object.keys(d.snapshot.points).sort()) {
    if (z === target[0] || z === target[1]) continue;
    if (!d.spend()) break;
    if (!plausibleRightAngle(d, z, target[0], target[1])) continue;
    const attempt = d.fork();
    if (!rightAngle(attempt, z, target[0], target[1])) continue;
    if (!lengthOf(attempt, [z, target[0]], depth - 1) || !lengthOf(attempt, [z, target[1]], depth - 1)) continue;
    if (!attempt.demand({ binding: { kind: 'metric.pythagoras', at: z, a: target[0], b: target[1] }, facts: [] })) continue;
    if (!best || attempt.applications.length < best.applications.length) best = attempt;
  }
  if (!best) return false;
  d.adopt(best);
  return !!d.fact(segment(target));
}

/** A parallelogram on the held boundary: both opposite pairs parallel, then `section.parallelogram`. */
function parallelogram(d: Derivation, cycle: Cycle, sides: readonly LineRef[]): boolean {
  const convex: ClaimPattern = { kind: 'convex-polygon', cycle };
  if (!d.fact(convex) || !parallel(d, sides[0], sides[2]) || !parallel(d, sides[1], sides[3])) return false;
  return (
    !!d.fact({ kind: 'shape', cycle, property: 'parallelogram' }) ||
    d.demand({
      binding: { kind: 'section.parallelogram', cycle: cycle as never },
      facts: [
        convex,
        { kind: 'parallel-directions', first: sides[0], second: sides[2] },
        { kind: 'parallel-directions', first: sides[1], second: sides[3] },
      ],
    })
  );
}

const convexOf = (cycle: Cycle): ClaimPattern => ({ kind: 'convex-polygon', cycle });
const shapeOf = (cycle: Cycle, property: SectionShapeProperty): ClaimPattern => ({ kind: 'shape', cycle, property });

/** A rectangle: a right corner on a parallelogram. */
function rectangle(d: Derivation, cycle: Cycle, sides: readonly LineRef[]): boolean {
  if (d.fact(shapeOf(cycle, 'rectangle'))) return true;
  if (!parallelogram(d, cycle, sides)) return false;
  const normal = orthogonal(d, sides[0], sides[1]) ?? orthogonal(d, sides[1], sides[0]);
  if (!normal) return false;
  const right: ClaimPattern = { kind: 'orthogonal-directions', first: normal, second: same(normal, sides[0]) ? sides[1] : sides[0] };
  return d.demand({
    binding: { kind: 'section.shape', cycle, property: 'rectangle' },
    facts: [convexOf(cycle), shapeOf(cycle, 'parallelogram'), right],
  });
}

/** A trapezoid has one pair of parallel sides, proved parallel, and bases of different measured lengths. */
function trapezoid(d: Derivation, cycle: Cycle, sides: readonly LineRef[]): number | null {
  if (cycle.length !== 4) return null;
  for (const base of [0, 1]) {
    const bases: [LineRef, LineRef] = [sides[base], sides[base + 2]];
    if (!d.fact(shapeOf(cycle, 'trapezoid'))) {
      if (!parallel(d, bases[0], bases[1]) || !d.fact(segment(bases[0])) || !d.fact(segment(bases[1]))) continue;
      const found = d.demand({
        binding: { kind: 'section.shape', cycle, property: 'trapezoid' },
        facts: [convexOf(cycle), { kind: 'parallel-directions', first: bases[0], second: bases[1] }, segment(bases[0]), segment(bases[1])],
      });
      if (!found) continue;
    }
    return base;
  }
  return null;
}

/** An isosceles trapezoid: a trapezoid whose legs have equal measured lengths. */
function isoscelesTrapezoid(d: Derivation, cycle: Cycle, sides: readonly LineRef[]): boolean {
  const base = trapezoid(d, cycle, sides);
  if (base === null) return false;
  const legs = [sides[(base + 1) % 4], sides[(base + 3) % 4]];
  if (!d.fact(segment(legs[0])) || !d.fact(segment(legs[1]))) return false;
  return d.demand({
    binding: { kind: 'section.shape', cycle, property: 'isosceles-trapezoid' },
    facts: [
      convexOf(cycle),
      shapeOf(cycle, 'trapezoid'),
      { kind: 'parallel-directions', first: sides[base], second: sides[base + 2] },
      segment(legs[0]),
      segment(legs[1]),
    ],
  });
}

const measuredOf = (d: Derivation, line: LineRef) => {
  const claim = d.fact(segment(line))?.claim;
  return claim?.kind === 'length-sq' ? claim.value : null;
};

/** Two sides of the polygon whose measured lengths are equal, adjacent ones first. */
function equalSides(d: Derivation, sides: readonly LineRef[]): [LineRef, LineRef] | null {
  for (let gap = 1; gap <= sides.length / 2; gap++)
    for (let at = 0; at < sides.length; at++) {
      const [first, second] = [sides[at], sides[(at + gap) % sides.length]];
      const [a, b] = [measuredOf(d, first), measuredOf(d, second)];
      if (a && b && radEq(a, b)) return [first, second];
    }
  return null;
}

/** A property of the polygon decided by the measured lengths of two of its sides. */
function bySides(d: Derivation, cycle: Cycle, sides: readonly LineRef[], property: SectionShapeProperty): boolean {
  if (d.fact(shapeOf(cycle, property))) return true;
  const pair = equalSides(d, sides);
  if (!pair) return false;
  return d.demand({
    binding: { kind: 'section.shape', cycle, property },
    facts: [convexOf(cycle), segment(pair[0]), segment(pair[1])],
  });
}

/** A rhombus: a parallelogram with two adjacent sides of equal measured lengths. */
function rhombus(d: Derivation, cycle: Cycle, sides: readonly LineRef[]): boolean {
  if (d.fact(shapeOf(cycle, 'rhombus'))) return true;
  if (!parallelogram(d, cycle, sides)) return false;
  const pair = equalSides(d, sides);
  if (!pair) return false;
  return d.demand({
    binding: { kind: 'section.shape', cycle, property: 'rhombus' },
    facts: [convexOf(cycle), shapeOf(cycle, 'parallelogram'), segment(pair[0]), segment(pair[1])],
  });
}

/** The kind the polygon is classified as, with its definition proved. */
function kindShape(d: Derivation, cycle: Cycle, sides: readonly LineRef[], code: string): boolean {
  switch (code) {
    case 'parallelogram':
      return parallelogram(d, cycle, sides);
    case 'rectangle':
      return rectangle(d, cycle, sides);
    case 'rhombus':
      return rhombus(d, cycle, sides);
    case 'trapezoid':
      return trapezoid(d, cycle, sides) !== null;
    case 'isosceles-trapezoid':
      return isoscelesTrapezoid(d, cycle, sides);
    case 'isosceles-triangle':
      return bySides(d, cycle, sides, 'isosceles-triangle');
    default:
      return false;
  }
}

/** a times b for a rectangle: the two adjacent sides measured. */
function rectangleArea(d: Derivation, cycle: Cycle, sides: readonly LineRef[]): boolean {
  if (!rectangle(d, cycle, sides) || !lengthOf(d, sides[0], 3) || !lengthOf(d, sides[1], 3)) return false;
  return d.demand({
    binding: { kind: 'section.area-rectangle', cycle: cycle as never },
    facts: [shapeOf(cycle, 'rectangle'), segment(sides[0]), segment(sides[1])],
  });
}

/** Two adjacent sides and the diagonal between their free ends give the area of a parallelogram. */
function parallelogramArea(d: Derivation, cycle: Cycle, sides: readonly LineRef[]): boolean {
  if (!parallelogram(d, cycle, sides)) return false;
  const diagonal: LineRef = [cycle[0], cycle[2]];
  if (![sides[0], sides[1], diagonal].every((line) => lengthOf(d, line, 3))) return false;
  return d.demand({
    binding: { kind: 'section.area-parallelogram', cycle: cycle as never },
    facts: [convexOf(cycle), shapeOf(cycle, 'parallelogram'), segment(sides[0]), segment(sides[1]), segment(diagonal)],
  });
}

/** The area of a trapezoid from its four sides: the pair of parallel sides is proved, the legs are measured on demand. */
function trapezoidArea(d: Derivation, cycle: Cycle, sides: readonly LineRef[]): boolean {
  if (cycle.length !== 4) return false;
  for (const base of [0, 1]) {
    const bases: [LineRef, LineRef] = [sides[base], sides[base + 2]],
      legs = [sides[(base + 1) % 4], sides[(base + 3) % 4]];
    if (!parallel(d, bases[0], bases[1]) || ![...bases, ...legs].every((line) => lengthOf(d, line, 3))) continue;
    const found = d.demand({
      binding: { kind: 'section.area-trapezoid', cycle: cycle as never, bases },
      facts: [convexOf(cycle), { kind: 'parallel-directions', first: bases[0], second: bases[1] }, ...[...bases, ...legs].map(segment)],
    });
    if (found) return true;
  }
  return false;
}

const KIND_CODES: ReadonlySet<string> = new Set([
  'parallelogram',
  'rectangle',
  'rhombus',
  'trapezoid',
  'isosceles-trapezoid',
  'isosceles-triangle',
]);
const AREA_CODES: ReadonlySet<string> = new Set([
  'rectangle',
  'square',
  'parallelogram',
  'rhombus',
  'trapezoid',
  'isosceles-trapezoid',
  'right-trapezoid',
]);

export function* sectionMeasureFragments(
  source: PreparedSectionSource,
  proposed: SectionPlanRecipe,
  derived: Derivation,
): Generator<CheckedFragmentData | undefined, void> {
  if (proposed.cycle.length < 3) return;
  const points = proposed.cycle.map((point) => resolvePoint(derived.snapshot, point));
  if (points.some((point) => !point)) return;
  const code = classifyPolygon(points as NonNullable<(typeof points)[number]>[]).code;
  const cycle = proposed.cycle,
    plane = source.question.plane,
    sides = cycle.map((_, at) => sideOf(cycle, at));
  // Only the polygon kinds that have an algorithm cost anything.
  const area = source.question.kind === 'section';
  if (!(area ? AREA_CODES : KIND_CODES).has(code)) return;
  const d = derived.fork();
  // Each stage relates a little more of the figure; the proof is the one the first stage that reaches the goal yields.
  const stages: readonly (() => void)[] = [
    () => {
      admitSources(d);
      d.saturate(LENGTH_RULES, 3);
    },
    () => {
      d.saturate(DIRECTION_RULES, 1);
      d.saturate(LENGTH_RULES, 3);
    },
    () => {
      d.saturate(DIRECTION_RULES, 2);
      regularChords(d);
      d.saturate(LENGTH_RULES, 3);
    },
    () => {
      d.saturate(DIRECTION_RULES, 2);
      d.saturate(LENGTH_RULES, 3);
    },
  ];
  const reach = (): boolean => {
    if (area) {
      if (code === 'rectangle' || code === 'square') rectangleArea(d, cycle, sides);
      else if (code.endsWith('trapezoid')) trapezoidArea(d, cycle, sides);
      else parallelogramArea(d, cycle, sides);
      if (!d.fact({ kind: 'polygon-area-sq', cycle })) return false;
      return d.demand({
        binding: { kind: 'section.area-goal', plane, cycle },
        facts: [
          { kind: 'section-boundary', plane, cycle },
          { kind: 'polygon-area-sq', cycle },
        ],
      });
    }
    return (
      kindShape(d, cycle, sides, code) &&
      d.demand({
        binding: { kind: 'section.kind-goal', plane, cycle, value: code as SectionKindValue },
        facts: [{ kind: 'section-boundary', plane, cycle }, convexOf(cycle), shapeOf(cycle, code as SectionShapeProperty)],
      })
    );
  };
  for (const stage of stages) {
    stage();
    if (reach()) break;
  }
  const root = d.fact(
    area ? { kind: 'section-area-sq', plane, cycle } : { kind: 'section-kind', plane, cycle, value: code as SectionKindValue },
  );
  if (root) yield d.fragment(source.context, root.ref);
  else yield undefined;
}
