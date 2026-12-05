/** Checked polygon theorems, independent of a section goal or coordinate classification. */
import { canonicalLine, factKey, stableKey } from '../claim/identity';
import { factShape } from '../claim/factShape';
import { holds, resolvePoint } from '../claim/truth';
import type {
  Claim,
  Cycle,
  LineRef,
  RuleBinding,
  RuleRegistry,
  Square,
  SectionShapeProperty,
  SectionKindValue,
  RuleView,
  ProofSnapshot,
  ClaimPattern,
  BackwardObligation,
} from '../claim/types';
import { RAD_ONE, RAD_ZERO, radAbs, radAdd, radEq, radFromRat, radSign } from '../../math/rad';
import { rat } from '../../math/rational';
import { vCross, vIsZero, vLenSq, vSub } from '../../math/vec3';
import { boundPremises, direction, findClaim, makeRule, sameLine, result } from './pilotIncidence';
import { directedScaleValue } from './sectionRatios';
import { equalCutReferenceSide } from './incrementalGeometry';

const convex = (cycle: Cycle): Claim => ({ kind: 'convex-polygon', cycle });
const parallelogram = (cycle: Cycle): Claim => ({ kind: 'shape', cycle, property: 'parallelogram' });
const parallel = (first: LineRef, second: LineRef): Claim => ({ kind: 'parallel-directions', first, second });
const directed = (first: LineRef, second: LineRef): Claim => ({ kind: 'equal-directed-segments', first, second });
const distinctCycle = (cycle: Cycle, count: number) => cycle.length === count && new Set(cycle).size === count;
const lookup = (facts: readonly Claim[], expected: Claim) => facts.find((claim) => factKey(claim) === factKey(expected));
const newResults = (premises: readonly Claim[], ...outputs: Claim[]) => {
  const consumed = new Set(premises.map(factKey));
  return result(...outputs.filter((claim) => !consumed.has(factKey(claim))));
};

/**
 * Ordered ABCD: AB=DC (including a retained unit scale) with noncollinearity guard, or convexity with both parallel pairs.
 * The directed schema itself proves convexity; exact realization only rejects degeneracy.
 * Never co-produce a consumed fact: replay assigns one producer to each fact in the DAG.
 */
export const sectionParallelogram = makeRule({
  id: 'section.parallelogram',
  backwardKinds: ['shape'],
  *backward(view) {
    const goal = view.goal;
    if (goal.kind !== 'shape' || goal.property !== 'parallelogram' || !distinctCycle(goal.cycle, 4) || !view.spend()) return;
    const cycle = goal.cycle as Square;
    const [a, b, c, d] = cycle;
    // A single directed side relation already supplies the whole parallelogram; do not open two direction chains first.
    const equality = directed([a, b], [d, c]);
    if (holds(view.snapshot, equality)) yield { binding: { kind: 'section.parallelogram', cycle }, conditions: [], premises: [equality] };
    if (!view.spend()) return;
    const unit = { kind: 'directed-scale' as const, first: [a, b] as LineRef, second: [d, c] as LineRef, scale: RAD_ONE };
    if (holds(view.snapshot, unit)) yield { binding: { kind: 'section.parallelogram', cycle }, conditions: [], premises: [unit] };
    if (!view.spend()) return;
    yield {
      binding: { kind: 'section.parallelogram', cycle },
      conditions: [],
      premises: [convex(cycle), parallel([a, b], [c, d]), parallel([b, c], [d, a])],
    };
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  *bindings(view) {
    const seen = new Set<string>();
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      const cycles: Square[] = [];
      if (claim.kind === 'equal-directed-segments' || (claim.kind === 'directed-scale' && radEq(claim.scale, RAD_ONE))) {
        const [a, b] = claim.first,
          [d, c] = claim.second;
        cycles.push([a, b, c, d], [d, c, b, a], [b, a, d, c], [c, d, a, b]);
      }
      if (claim.kind === 'convex-polygon' && claim.cycle.length === 4) {
        const [a, b, c, d] = claim.cycle;
        cycles.push([a, b, c, d]);
      }
      for (const cycle of cycles) {
        if (!view.spend()) return;
        const key = JSON.stringify(cycle);
        if (distinctCycle(cycle, 4) && !seen.has(key)) {
          seen.add(key);
          yield { kind: 'section.parallelogram', cycle };
        }
      }
    }
  },
  bound: {
    domain(view, { cycle }) {
      if (!distinctCycle(cycle, 4)) return false;
      const ab = direction(view.snapshot, [cycle[0], cycle[1]]),
        ad = direction(view.snapshot, [cycle[0], cycle[3]]);
      return !!ab && !!ad && !vIsZero(vCross(ab, ad));
    },
    *select(view, { cycle }) {
      const [a, b, c, d] = cycle;
      const equality = view.lookup(directed([a, b], [d, c]));
      if (equality) yield [equality];
      for (const unit of view.matching('directed-scale', (claim) =>
        radEq(directedScaleValue(claim, [a, b], [d, c]) ?? RAD_ZERO, RAD_ONE),
      )) {
        if (!view.spend()) return;
        yield [unit];
      }
      const parallelPairs = boundPremises(view, [convex(cycle), parallel([a, b], [c, d]), parallel([b, c], [d, a])]);
      if (parallelPairs) yield parallelPairs;
    },
  },
  hypotheses(snapshot, { cycle }, facts) {
    if (!distinctCycle(cycle, 4)) return null;
    const [a, b, c, d] = cycle,
      ab = direction(snapshot, [a, b]),
      ad = direction(snapshot, [a, d]);
    if (!ab || !ad || vIsZero(vCross(ab, ad))) return null;
    const equality = lookup(facts, directed([a, b], [d, c]));
    if (equality) return [equality];
    const unitScale = findClaim(facts, 'directed-scale', (claim) => radEq(directedScaleValue(claim, [a, b], [d, c]) ?? RAD_ZERO, RAD_ONE));
    if (unitScale) return [unitScale];
    return [convex(cycle), parallel([a, b], [c, d]), parallel([b, c], [d, a])];
  },
  conclude(_snapshot, { cycle }, premises) {
    const [a, b, c, d] = cycle;
    return premises[0]?.kind === 'equal-directed-segments' || premises[0]?.kind === 'directed-scale'
      ? result(convex(cycle), parallelogram(cycle), directed([a, d], [b, c]), parallel([a, d], [b, c]))
      : newResults(premises, parallelogram(cycle), directed([a, b], [d, c]), directed([a, d], [b, c]));
  },
});

const HALF = radFromRat(rat(1, 2));
const unique = (claims: readonly Claim[]) => [...new Map(claims.map((claim) => [factKey(claim), claim])).values()];
const measured = (facts: readonly Claim[], segment: LineRef) =>
  findClaim(facts, 'length-sq', (claim) => sameLine(claim.segment, segment) && radSign(claim.value) > 0);
const undirectedPair = (claim: { first: LineRef; second: LineRef }, first: LineRef, second: LineRef) =>
  (sameLine(claim.first, first) && sameLine(claim.second, second)) || (sameLine(claim.first, second) && sameLine(claim.second, first));

function equalSides(facts: readonly Claim[], first: LineRef, second: LineRef): Claim[] | null {
  const relation = facts.find(
    (claim) => (claim.kind === 'equal-length' || claim.kind === 'equal-directed-segments') && undirectedPair(claim, first, second),
  );
  if (relation) return [relation];
  const a = measured(facts, first),
    b = measured(facts, second);
  return a && b && radEq(a.value, b.value) ? [a, b] : null;
}
function unequalSides(facts: readonly Claim[], first: LineRef, second: LineRef): Claim[] | null {
  const relation = lookup(facts, { kind: 'unequal-length', first, second });
  if (relation) return [relation];
  const a = measured(facts, first),
    b = measured(facts, second);
  return a && b && !radEq(a.value, b.value) ? [a, b] : null;
}
function corner(facts: readonly Claim[], cycle: Cycle, at: number, right: boolean): Claim[] | null {
  const a = cycle[(at + cycle.length - 1) % cycle.length],
    b = cycle[at],
    c = cycle[(at + 1) % cycle.length];
  const first: LineRef = [b, a],
    second: LineRef = [b, c];
  if (!right) {
    const excluded = lookup(facts, { kind: 'not-orthogonal-directions', first, second });
    if (excluded) return [excluded];
  }
  if (right) {
    const orthogonal = lookup(facts, { kind: 'orthogonal-directions', first, second });
    if (orthogonal) return [orthogonal];
  }
  const angle = findClaim(facts, 'angle', (claim) => {
    const target = claim.target;
    const matches =
      target.kind === 'rays'
        ? target.at === b && sameLine([target.first, target.second], [a, c])
        : target.kind === 'lines' && undirectedPair(target, first, second);
    return matches && (right ? radEq(claim.value.cosSquared, RAD_ZERO) : radSign(claim.value.cosSquared) > 0);
  });
  if (angle) return [angle];
  const x = measured(facts, first),
    y = measured(facts, second),
    z = measured(facts, [a, c]);
  return x && y && z && radEq(radAdd(x.value, y.value), z.value) === right ? [x, y, z] : null;
}
function parallelogramEvidence(facts: readonly Claim[], cycle: Cycle): Claim[] | null {
  for (const property of ['parallelogram', 'rectangle', 'rhombus'] as const) {
    const found = lookup(facts, { kind: 'shape', cycle, property });
    if (found) return [found];
  }
  if (cycle.length === 4) {
    const [a, b, c, d] = cycle;
    const square = lookup(facts, { kind: 'square', cycle: [a, b, c, d] });
    if (square) return [square];
  }
  return null;
}
const sides = (cycle: Cycle): LineRef[] => cycle.map((point, i) => [point, cycle[(i + 1) % cycle.length]]);
function* provedCycles(view: RuleView): Iterable<Cycle> {
  const seen = new Set<string>();
  for (const { claim } of view.facts) {
    if (!('cycle' in claim) || !['convex-polygon', 'shape', 'square', 'regular-polygon', 'section-boundary'].includes(claim.kind)) continue;
    if (!view.spend()) return;
    const key = factKey(convex(claim.cycle));
    if (!seen.has(key) && claim.cycle.length >= 3 && claim.cycle.length <= 40 && distinctCycle(claim.cycle, claim.cycle.length)) {
      seen.add(key);
      yield claim.cycle;
    }
  }
}

/** Equal positive measured squares or an established directed equality; unsigned carriers only. */
export const sectionEqualLength = makeRule({
  id: 'section.equal-length',
  backwardKinds: ['equal-length'],
  *backward(view) {
    const goal = view.goal;
    if (goal.kind !== 'equal-length' || sameLine(goal.first, goal.second)) return;
    const binding = { kind: 'section.equal-length' as const, first: goal.first, second: goal.second };
    if (!view.spend()) return;
    yield {
      binding,
      conditions: [],
      premises: [
        { kind: 'length-sq', segment: canonicalLine(goal.first) },
        { kind: 'length-sq', segment: canonicalLine(goal.second) },
      ],
    };
    for (const second of [goal.second, [goal.second[1], goal.second[0]] as LineRef]) {
      if (!view.spend()) return;
      const equality: Claim = { kind: 'equal-directed-segments', first: goal.first, second };
      if (holds(view.snapshot, equality)) yield { binding, conditions: [], premises: [equality] };
    }
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'inline',
  *bindings(view) {
    const groups = new Map<string, LineRef[]>();
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind === 'equal-directed-segments') yield { kind: 'section.equal-length', first: claim.first, second: claim.second };
      if (claim.kind === 'length-sq' && radSign(claim.value) > 0) {
        const key = factKey({ ...claim, segment: ['value', 'value'] });
        groups.set(key, [...(groups.get(key) ?? []), claim.segment]);
      }
    }
    for (const group of groups.values())
      for (let i = 0; i < group.length; i++)
        for (let j = i + 1; j < group.length; j++) {
          if (!view.spend()) return;
          if (!sameLine(group[i], group[j])) yield { kind: 'section.equal-length', first: group[i], second: group[j] };
        }
  },
  bound: {
    domain: (view, { first, second }) =>
      !sameLine(first, second) && !!direction(view.snapshot, first) && !!direction(view.snapshot, second),
    *select(view, { first, second }) {
      for (const equality of view.matching('equal-directed-segments', (claim) => undirectedPair(claim, first, second))) {
        if (!view.spend()) return;
        yield [equality];
      }
      for (const a of view.matching('length-sq', (claim) => sameLine(claim.segment, first) && radSign(claim.value) > 0))
        for (const b of view.matching('length-sq', (claim) => sameLine(claim.segment, second) && radSign(claim.value) > 0)) {
          if (!view.spend()) return;
          if (radEq(a.value, b.value)) yield [a, b];
        }
    },
  },
  hypotheses(snapshot, { first, second }, facts) {
    if (sameLine(first, second) || !direction(snapshot, first) || !direction(snapshot, second)) return null;
    const directedEquality = findClaim(facts, 'equal-directed-segments', (claim) => undirectedPair(claim, first, second));
    if (directedEquality) return [directedEquality];
    const a = measured(facts, first),
      b = measured(facts, second);
    return a && b && radEq(a.value, b.value) ? [a, b] : null;
  },
  conclude: (_snapshot, { first, second }) => result({ kind: 'equal-length', first, second }),
});

/** A parallelogram's diagonals bisect each other; an existing midpoint is never re-emitted. */
export function diagonalMidpointTheoremConclusions({
  cycle,
  point,
}: {
  readonly cycle: Square;
  readonly point: string;
}): readonly Extract<Claim, { kind: 'division' }>[] {
  const [a, b, c, d] = cycle;
  return [
    { kind: 'division', point, a, b: c, t: HALF },
    { kind: 'division', point, a: b, b: d, t: HALF },
  ];
}
export const sectionDiagonalMidpoints = makeRule({
  id: 'section.diagonal-midpoints',
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  *bindings(view) {
    const points = new Set<string>();
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if ((claim.kind === 'division' && radEq(claim.t, HALF)) || claim.kind === 'on-line') points.add(claim.point);
    }
    for (const cycle of provedCycles(view)) {
      if (cycle.length !== 4) continue;
      const [a, b, c, d] = cycle;
      for (const point of points) {
        if (!view.spend()) return;
        yield { kind: 'section.diagonal-midpoints', cycle: [a, b, c, d], point };
      }
    }
  },
  bound: {
    domain: (_view, { cycle, point }) => distinctCycle(cycle, 4) && !cycle.includes(point),
    *select(view, { cycle, point }) {
      const [a, b, c, d] = cycle;
      // A single retained property selects itself; no precedence depends on foreign facts.
      for (const property of ['parallelogram', 'rectangle', 'rhombus', 'square'] as const) {
        if (!view.spend()) return;
        const shape = view.lookup(property === 'square' ? { kind: 'square', cycle } : { kind: 'shape', cycle, property });
        if (!shape) continue;
        for (const midpoint of view.matching(
          'division',
          (claim) =>
            claim.point === point && radEq(claim.t, HALF) && (sameLine([claim.a, claim.b], [a, c]) || sameLine([claim.a, claim.b], [b, d])),
        )) {
          if (!view.spend()) return;
          yield [shape, midpoint];
        }
        const memberships = boundPremises(view, [
          { kind: 'on-line', point, line: [a, c] },
          { kind: 'on-line', point, line: [b, d] },
        ]);
        if (memberships) yield [shape, ...memberships];
      }
    },
  },
  hypotheses(_snapshot, { cycle, point }, facts) {
    if (!distinctCycle(cycle, 4) || cycle.includes(point)) return null;
    const shape = parallelogramEvidence(facts, cycle);
    if (!shape) return null;
    const [a, b, c, d] = cycle;
    const midpoint = findClaim(
      facts,
      'division',
      (claim) =>
        claim.point === point && radEq(claim.t, HALF) && (sameLine([claim.a, claim.b], [a, c]) || sameLine([claim.a, claim.b], [b, d])),
    );
    return midpoint ? [...shape, midpoint] : [...shape, { kind: 'on-line', point, line: [a, c] }, { kind: 'on-line', point, line: [b, d] }];
  },
  conclude(_snapshot, binding, premises) {
    return newResults(premises, ...diagonalMidpointTheoremConclusions(binding));
  },
});

/** The segment joining opposite side midpoints passes through the diagonal centre. */
export const sectionParallelogramBimedian = makeRule({
  revision: 2,
  id: 'section.parallelogram-bimedian',
  bound: {
    domain: (_view, { cycle, centre, first, second }) => distinctCycle(cycle, 4) && new Set([...cycle, centre, first, second]).size === 7,
    *select(view, { cycle, centre, first, second }) {
      const [a, b, c, d] = cycle;
      for (const property of ['parallelogram', 'rectangle', 'rhombus', 'square'] as const) {
        if (!view.spend()) return;
        const shape = view.lookup(property === 'square' ? { kind: 'square', cycle } : { kind: 'shape', cycle, property });
        if (!shape) continue;
        for (const o of view.matching(
          'division',
          (h) => h.point === centre && radEq(h.t, HALF) && (sameLine([h.a, h.b], [a, c]) || sameLine([h.a, h.b], [b, d])),
        ))
          for (const p of view.matching('division', (h) => h.point === first && radEq(h.t, HALF) && sameLine([h.a, h.b], [a, b])))
            for (const q of view.matching('division', (h) => h.point === second && radEq(h.t, HALF) && sameLine([h.a, h.b], [c, d]))) {
              if (!view.spend()) return;
              yield [shape, o, p, q];
            }
      }
    },
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  *bindings(view) {
    const halves = view.facts.flatMap(({ claim }) => (claim.kind === 'division' && radEq(claim.t, HALF) ? [claim] : []));
    for (const original of provedCycles(view)) {
      if (original.length !== 4) continue;
      for (let shift = 0; shift < 2; shift++) {
        const cycle = [...original.slice(shift), ...original.slice(0, shift)] as unknown as Square;
        const [a, b, c, d] = cycle;
        for (const centre of halves.filter((h) => sameLine([h.a, h.b], [a, c]) || sameLine([h.a, h.b], [b, d])))
          for (const first of halves.filter((h) => sameLine([h.a, h.b], [a, b])))
            for (const second of halves.filter((h) => sameLine([h.a, h.b], [c, d]))) {
              if (!view.spend()) return;
              yield { kind: 'section.parallelogram-bimedian', cycle, centre: centre.point, first: first.point, second: second.point };
            }
      }
    }
  },
  hypotheses(_snapshot, { cycle, centre, first, second }, facts) {
    if (!distinctCycle(cycle, 4) || new Set([...cycle, centre, first, second]).size !== 7) return null;
    const shape = parallelogramEvidence(facts, cycle);
    if (!shape) return null;
    const [a, b, c, d] = cycle;
    const half = (point: string, line: LineRef) =>
      findClaim(facts, 'division', (h) => h.point === point && radEq(h.t, HALF) && sameLine([h.a, h.b], line));
    const o = half(centre, [a, c]) ?? half(centre, [b, d]),
      p = half(first, [a, b]),
      q = half(second, [c, d]);
    return o && p && q ? [...shape, o, p, q] : null;
  },
  conclude: (_snapshot, { centre, first, second }) =>
    result(
      { kind: 'division', point: centre, a: first, b: second, t: HALF },
      { kind: 'on-line', point: second, line: canonicalLine([first, centre]) },
    ),
});

const PROPERTIES: readonly SectionShapeProperty[] = [
  'parallelogram',
  'rectangle',
  'rhombus',
  'equilateral-triangle',
  'isosceles-triangle',
  'trapezoid',
  'right-trapezoid',
  'isosceles-trapezoid',
];

/** Coordinates only screen candidate premises; every returned obligation still needs an original checked producer. */
function proposedShapeFacts(snapshot: ProofSnapshot, cycle: Cycle, spend: () => boolean): readonly Claim[] {
  const facts: Claim[] = [convex(cycle)],
    lines: LineRef[] = [];
  const propose = (claim: Claim) => {
    if (holds(snapshot, claim)) facts.push(claim);
  };
  for (const property of PROPERTIES) {
    if (!spend()) return facts;
    propose({ kind: 'shape', cycle, property });
  }
  if (cycle.length === 4) propose({ kind: 'square', cycle: cycle as Square });
  propose({ kind: 'regular-polygon', cycle });
  for (let first = 0; first < cycle.length; first++)
    for (let second = first + 1; second < cycle.length; second++) {
      if (!spend()) return facts;
      const line = canonicalLine([cycle[first], cycle[second]]),
        a = resolvePoint(snapshot, line[0]),
        b = resolvePoint(snapshot, line[1]);
      if (!a || !b) continue;
      lines.push(line);
      facts.push({ kind: 'length-sq', segment: line, value: vLenSq(vSub(b, a)) });
    }
  for (let first = 0; first < lines.length; first++)
    for (let second = first + 1; second < lines.length; second++)
      for (const kind of [
        'parallel-directions',
        'orthogonal-directions',
        'not-parallel-directions',
        'not-orthogonal-directions',
        'equal-length',
        'unequal-length',
      ] as const) {
        if (!spend()) return facts;
        propose({ kind, first: lines[first], second: lines[second] });
      }
  return facts;
}
function pattern(claim: Claim): ClaimPattern {
  if (claim.kind !== 'length-sq') return claim as ClaimPattern;
  return { kind: 'length-sq', segment: claim.segment };
}
function* shapeObligations(
  snapshot: ProofSnapshot,
  cycle: Cycle,
  binding: RuleBinding,
  spend: () => boolean,
  select: (facts: readonly Claim[]) => readonly Claim[] | null,
): Iterable<BackwardObligation> {
  const proposed = proposedShapeFacts(snapshot, cycle, spend),
    seen = new Set<string>();
  const rightCorner =
    binding.kind === 'section.shape' && binding.property === 'rectangle' && cycle.length === 4
      ? proposed.find(
          (claim) =>
            claim.kind === 'orthogonal-directions' &&
            claim.first.some((point) => claim.second.includes(point)) &&
            [claim.first, claim.second].every(
              (line) => sides(cycle).some((edge) => sameLine(line, edge)) && equalCutReferenceSide(snapshot, line),
            ),
        )
      : undefined;
  const byLengths = proposed.filter((claim) => !['square', 'regular-polygon', 'equal-length', 'orthogonal-directions'].includes(claim.kind));
  const variants = [
    // The alternate corner lets two equal cuts use the original directions of their triangles.
    // The ordinary corner and length proofs remain available independently.
    ...(rightCorner ? [proposed.filter((claim) => claim === rightCorner || claim.kind !== 'orthogonal-directions')] : []),
    proposed,
    proposed.filter((claim) => claim.kind !== 'square' && claim.kind !== 'regular-polygon'),
    byLengths,
    // A trapezoid is also shown by unequal bases, compared or measured, when the non-parallel legs have no proof of their own.
    proposed.filter((claim) => claim.kind !== 'not-parallel-directions'),
    proposed.filter((claim) => claim.kind !== 'not-parallel-directions' && claim.kind !== 'unequal-length'),
  ];
  for (const facts of variants) {
    if (!spend()) return;
    const premises = select(facts)?.map(pattern);
    if (!premises) continue;
    // The proof without perpendicularity and equal lengths only serves a shape whose other proofs are out of reach.
    if (seen.size && facts === byLengths) continue;
    const key = stableKey(premises.map(factShape));
    if (seen.has(key)) continue;
    seen.add(key);
    yield { binding, premises, conditions: [] };
  }
}
/** Finite alternatives: triangle side equality; parallelogram + angle/side; strict trapezoid. */
function propertyEvidence(cycle: Cycle, property: SectionShapeProperty, facts: readonly Claim[]): Claim[] | null {
  if (!distinctCycle(cycle, cycle.length) || cycle.length < 3 || cycle.length > 40) return null;
  const cv = convex(cycle),
    edge = sides(cycle);
  const pack = (claims: readonly Claim[]) => unique([cv, ...claims]);
  if (cycle.length === 3) {
    if (property === 'equilateral-triangle') {
      const first = equalSides(facts, edge[0], edge[1]),
        second = equalSides(facts, edge[1], edge[2]);
      return first && second ? pack([...first, ...second]) : null;
    }
    if (property === 'isosceles-triangle')
      for (let i = 0; i < 3; i++) {
        const equal = equalSides(facts, edge[i], edge[(i + 1) % 3]);
        if (equal) return pack(equal);
      }
    return null;
  }
  if (cycle.length !== 4) return null;
  const para = parallelogramEvidence(facts, cycle);
  // This property-only schema avoids re-emitting native directed side facts.
  if (property === 'parallelogram') return pack([parallel(edge[0], edge[2]), parallel(edge[1], edge[3])]);
  if (property === 'rectangle' && para)
    for (let at = 0; at < 4; at++) {
      const right = corner(facts, cycle, at, true);
      if (right) return pack([...para, ...right]);
    }
  if (property === 'rhombus') {
    if (para)
      for (let at = 0; at < 4; at++) {
        const equal = equalSides(facts, edge[at], edge[(at + 1) % 4]);
        if (equal) return pack([...para, ...equal]);
      }
    const equalities = [1, 2, 3].map((at) => equalSides(facts, edge[0], edge[at]));
    if (equalities.every((equal) => equal !== null)) return pack(equalities.flatMap((equal) => equal!));
  }
  for (let base = 0; base < 2; base++) {
    const bases = lookup(facts, parallel(edge[base], edge[base + 2]));
    if (!bases) continue;
    const firstLeg = edge[(base + 1) % 4],
      secondLeg = edge[(base + 3) % 4];
    if (property === 'trapezoid') {
      const nonparallel = lookup(facts, { kind: 'not-parallel-directions', first: firstLeg, second: secondLeg });
      const unequal = unequalSides(facts, edge[base], edge[base + 2]);
      if (nonparallel || unequal) return pack([bases, ...(nonparallel ? [nonparallel] : unequal!)]);
    }
    const trapezoid = lookup(facts, { kind: 'shape', cycle, property: 'trapezoid' });
    if (!trapezoid) continue;
    if (property === 'isosceles-trapezoid') {
      const equal = equalSides(facts, firstLeg, secondLeg);
      if (equal) return pack([trapezoid, bases, ...equal]);
    }
    if (property === 'right-trapezoid')
      for (const at of [base, (base + 1) % 4]) {
        const right = corner(facts, cycle, at, true);
        if (right) return pack([trapezoid, bases, ...right]);
      }
  }
  return null;
}
// Fallback: nested corner/side alternatives can mask one another after ordered deduplication;
// certifying their full Cartesian selector requires a separate literal-list completeness audit.
export const sectionShape = makeRule({
  id: 'section.shape',
  backwardKinds: ['shape'],
  *backward(view) {
    const goal = view.goal;
    if (goal.kind !== 'shape') return;
    yield* shapeObligations(
      view.snapshot,
      goal.cycle,
      { kind: 'section.shape', cycle: goal.cycle, property: goal.property },
      view.spend,
      (facts) =>
        propertyEvidence(
          goal.cycle,
          goal.property,
          facts.filter((claim) => factKey(claim) !== factKey(goal)),
        ),
    );
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  *bindings(view) {
    for (const cycle of provedCycles(view))
      for (const property of PROPERTIES) {
        if (!view.spend()) return;
        yield { kind: 'section.shape', cycle, property };
      }
  },
  hypotheses: (_snapshot, { cycle, property }, facts) =>
    propertyEvidence(
      cycle,
      property,
      facts.filter((claim) => factKey(claim) !== factKey({ kind: 'shape', cycle, property })),
    ),
  conclude: (_snapshot, { cycle, property }) => result({ kind: 'shape', cycle, property }),
});

/** Equal sides and equal short diagonals determine all interior angles by the cosine rule. */
function regularEvidence(cycle: Cycle, facts: readonly Claim[]): Claim[] | null {
  if (cycle.length < 5) return null;
  const regular = lookup(facts, { kind: 'regular-polygon', cycle });
  if (regular) return [regular];
  const edge = sides(cycle),
    equalities = edge.slice(1).map((side) => equalSides(facts, edge[0], side));
  if (equalities.some((equal) => !equal)) return null;
  const diagonal: LineRef = [cycle[0], cycle[2]];
  const diagonals = cycle.slice(1).map((point, at) => equalSides(facts, diagonal, [point, cycle[(at + 3) % cycle.length]]));
  if (diagonals.every((equal) => equal !== null))
    return unique(equalities.flatMap((equal) => equal!).concat(diagonals.flatMap((equal) => equal!)));
  const angles = cycle.map((at, i) =>
    findClaim(
      facts,
      'angle',
      (claim) =>
        claim.target.kind === 'rays' &&
        claim.target.at === at &&
        sameLine([claim.target.first, claim.target.second], [cycle[(i + cycle.length - 1) % cycle.length], cycle[(i + 1) % cycle.length]]),
    ),
  );
  if (angles.some((angle) => !angle)) return null;
  const first = angles[0]!;
  return angles.every((angle) => angle!.value.cosSign === first.value.cosSign && radEq(angle!.value.cosSquared, first.value.cosSquared))
    ? unique([...equalities.flatMap((equal) => equal!), ...angles.map((angle) => angle!)])
    : null;
}
function nonUnitSideScale(cycle: Cycle, facts: readonly Claim[], spend: () => boolean = () => true): Claim | undefined {
  const edges = new Set(sides(cycle).map((line) => stableKey(canonicalLine(line))));
  for (const claim of facts) {
    if (!spend()) return;
    if (claim.kind !== 'directed-scale' || radEq(radAbs(claim.scale), RAD_ONE) || radSign(claim.scale) === 0) continue;
    const first = stableKey(canonicalLine(claim.first));
    const second = stableKey(canonicalLine(claim.second));
    if (first !== second && edges.has(first) && edges.has(second)) return claim;
  }
}

/** A regular polygon with an odd number of sides has no parallel sides. */
function* oddPolygonParallelPairs(cycle: Cycle): Iterable<Extract<Claim, { kind: 'parallel-directions' }>> {
  if (cycle.length < 5 || cycle.length % 2 === 0) return;
  const edges = sides(cycle);
  for (let first = 0; first < edges.length; first++)
    for (const second of edges.slice(first + 2)) {
      if (!edges[first].some((point) => second.includes(point)))
        yield { kind: 'parallel-directions', first: edges[first], second };
    }
}

const KINDS: readonly SectionKindValue[] = [...PROPERTIES, 'square', 'isosceles-right-triangle', 'regular-polygon', 'polygon'];
export const supportedSectionKind = (value: string): value is SectionKindValue => KINDS.some((kind) => kind === value);
function classificationEvidence(cycle: Cycle, value: SectionKindValue, facts: readonly Claim[]): Claim[] | null {
  const shape = (property: SectionShapeProperty) => lookup(facts, { kind: 'shape', cycle, property });
  if (value === 'regular-polygon') return regularEvidence(cycle, facts);
  if (value === 'polygon' && cycle.length >= 5) {
    for (const pair of oddPolygonParallelPairs(cycle)) {
      const known = lookup(facts, pair);
      if (known) return [known];
    }
    const scale = nonUnitSideScale(cycle, facts);
    if (scale) return [scale];
    const edge = sides(cycle);
    for (let first = 0; first < edge.length; first++)
      for (let second = first + 1; second < edge.length; second++) {
        const unequal = unequalSides(facts, edge[first], edge[second]);
        if (unequal) return unequal;
      }
    return null;
  }
  if (value === 'square' && cycle.length === 4) {
    const [a, b, c, d] = cycle,
      square = lookup(facts, { kind: 'square', cycle: [a, b, c, d] });
    if (square) return [square];
    const rectangle = shape('rectangle'),
      rhombus = shape('rhombus');
    return rectangle && rhombus ? [rectangle, rhombus] : null;
  }
  if (value === 'equilateral-triangle' && cycle.length === 3) {
    const equilateral = shape(value);
    return equilateral ? [equilateral] : null;
  }
  if ((value === 'isosceles-triangle' || value === 'isosceles-right-triangle') && cycle.length === 3) {
    const iso = shape('isosceles-triangle');
    if (!iso) return null;
    if (value === 'isosceles-right-triangle')
      for (let at = 0; at < 3; at++) {
        const right = corner(facts, cycle, at, true);
        if (right) return unique([iso, ...right]);
      }
    return value === 'isosceles-triangle' ? [iso] : null;
  }
  if (cycle.length !== 4) return null;
  // A kind is proved by its definition. Exclusions are part of it only where the definition says so (a trapezoid has
  // exactly one pair of parallel sides, and that is already in its shape evidence); the more specific kinds
  // (a square, a rhombus, an isosceles or right trapezoid) are not ruled out one by one.
  if (['rectangle', 'rhombus', 'parallelogram', 'right-trapezoid', 'isosceles-trapezoid', 'trapezoid'].includes(value)) {
    const property = shape(value as SectionShapeProperty);
    return property ? [property] : null;
  }
  return null;
}
/** Final exact label: a matching boundary plus positive properties and explicit exclusions. */
// Fallback: regularity and strict classifications share metric/angle witnesses across roles;
// their first-match exclusions are not certified as restriction-stable.
export const sectionKindGoal = makeRule({
  id: 'section.kind-goal',
  theorem: {
    backwardEarly: true,
    outputKinds: ['section-kind', 'regular-polygon'],
    reads: ['section-boundary', 'convex-polygon', 'equal-length', 'length-sq', 'angle', 'directed-scale', 'parallel-directions'],
    forwardFacts: ['equal-length'],
    *inverse(view) {
      const goal = view.goal;
      if (goal.kind !== 'regular-polygon' || goal.cycle.length < 5) return;
      const facts = view.factsOfKinds?.('section-boundary') ?? view.facts?.() ?? [];
      for (const boundary of facts) {
        if (!view.spend()) return;
        if (boundary.kind !== 'section-boundary' || factKey(convex(boundary.cycle)) !== factKey(convex(goal.cycle))) continue;
        const cycle = boundary.cycle;
        const equalities: Claim[] = cycle.slice(1).map((point, index) => ({
          kind: 'equal-length',
          first: [cycle[0], cycle[1]],
          second: [point, cycle[(index + 2) % cycle.length]],
        }));
        const diagonals: Claim[] = cycle.slice(1).map((point, index) => ({
          kind: 'equal-length',
          first: [cycle[0], cycle[2]],
          second: [point, cycle[(index + 3) % cycle.length]],
        }));
        yield {
          kind: 'row' as const,
          obligation: {
            binding: { kind: 'section.kind-goal' as const, plane: boundary.plane, cycle, value: 'regular-polygon' as const },
            premises: [boundary, convex(cycle), ...equalities, ...diagonals],
            conditions: [],
          },
        };
      }
    },
    outputs: (binding) =>
      binding.value === 'regular-polygon'
        ? undefined
        : [{ kind: 'section-kind', plane: binding.plane, cycle: binding.cycle, value: binding.value }],
    dependencies: (binding) => ({ points: binding.cycle, planes: [binding.plane] }),
  },
  backwardKinds: ['section-kind'],
  *backward(view) {
    const goal = view.goal;
    if (goal.kind !== 'section-kind') return;
    if (goal.value === 'polygon' && goal.cycle.length >= 5) {
      const boundary: Claim = { kind: 'section-boundary', plane: goal.plane, cycle: goal.cycle };
      const binding = { kind: 'section.kind-goal' as const, plane: goal.plane, cycle: goal.cycle, value: goal.value };
      for (const pair of oddPolygonParallelPairs(goal.cycle)) {
        if (!view.spend()) return;
        if (holds(view.snapshot, pair))
          yield { binding, premises: [boundary, convex(goal.cycle), pair], conditions: [] };
      }
      const scale = nonUnitSideScale(goal.cycle, view.factsOfKind?.('directed-scale') ?? view.facts ?? [], view.spend);
      if (scale) {
        yield {
          binding,
          premises: [boundary, convex(goal.cycle), scale],
          conditions: [],
        };
      }
    }
    yield* shapeObligations(
      view.snapshot,
      goal.cycle,
      { kind: 'section.kind-goal', plane: goal.plane, cycle: goal.cycle, value: goal.value },
      view.spend,
      (facts) => {
        const selected = classificationEvidence(goal.cycle, goal.value, facts);
        return selected && unique([{ kind: 'section-boundary', plane: goal.plane, cycle: goal.cycle }, convex(goal.cycle), ...selected]);
      },
    );
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  *bindings(view) {
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind !== 'section-boundary') continue;
      for (const value of KINDS) {
        if (!view.spend()) return;
        yield { kind: 'section.kind-goal', plane: claim.plane, cycle: claim.cycle, value };
      }
    }
  },
  hypotheses(_snapshot, { plane, cycle, value }, facts) {
    if (!distinctCycle(cycle, cycle.length) || cycle.length < 3 || cycle.length > 40) return null;
    const proof = classificationEvidence(cycle, value, facts);
    return proof ? unique([{ kind: 'section-boundary', plane, cycle }, convex(cycle), ...proof]) : null;
  },
  conclude: (_snapshot, { plane, cycle, value }, premises) =>
    result(
      { kind: 'section-kind', plane, cycle, value },
      ...(value === 'regular-polygon' && !lookup(premises, { kind: 'regular-polygon', cycle })
        ? [{ kind: 'regular-polygon' as const, cycle }]
        : []),
    ),
});

export const SECTION_SHAPE_RULES: RuleRegistry = [
  sectionEqualLength,
  sectionParallelogram,
  sectionDiagonalMidpoints,
  sectionParallelogramBimedian,
  sectionShape,
  sectionKindGoal,
];
