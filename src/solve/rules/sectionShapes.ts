/** Checked polygon theorems, independent of a section goal or coordinate classification. */
import { factKey } from '../claim/identity';
import type { Claim, Cycle, LineRef, RuleRegistry, Square, SectionShapeProperty, SectionKindValue, RuleView } from '../claim/types';
import { RAD_ONE, RAD_ZERO, radAdd, radEq, radFromRat, radSign } from '../../math/rad';
import { rat } from '../../math/rational';
import { vCross, vIsZero } from '../../math/vec3';
import { boundPremises, direction, findClaim, makeRule, sameLine, result } from './pilotIncidence';
import { directedScaleValue } from './sectionRatios';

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
    if (!view.spend()) return;
    if (!('cycle' in claim) || !['convex-polygon', 'shape', 'square', 'regular-polygon', 'section-boundary'].includes(claim.kind)) continue;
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
  conclude(_snapshot, { cycle, point }, premises) {
    const [a, b, c, d] = cycle;
    return newResults(premises, { kind: 'division', point, a, b: c, t: HALF }, { kind: 'division', point, a: b, b: d, t: HALF });
  },
});

/** The segment joining opposite side midpoints passes through the diagonal centre. */
export const sectionParallelogramBimedian = makeRule({
  id: 'section.parallelogram-bimedian',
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
  conclude: (_snapshot, { centre, first, second }) => result({ kind: 'division', point: centre, a: first, b: second, t: HALF }),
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
const KINDS: readonly SectionKindValue[] = [...PROPERTIES, 'square', 'isosceles-right-triangle', 'regular-polygon', 'polygon'];
function classificationEvidence(cycle: Cycle, value: SectionKindValue, facts: readonly Claim[]): Claim[] | null {
  const shape = (property: SectionShapeProperty) => lookup(facts, { kind: 'shape', cycle, property });
  if (value === 'regular-polygon') return regularEvidence(cycle, facts);
  if (value === 'polygon' && cycle.length >= 5) {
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
    if (value === 'isosceles-triangle') {
      const edge = sides(cycle),
        x = measured(facts, edge[0]),
        y = measured(facts, edge[1]),
        z = measured(facts, edge[2]);
      const noRight = cycle.map((_, at) => corner(facts, cycle, at, false));
      if (x && y && z && (!radEq(x.value, y.value) || !radEq(y.value, z.value)) && noRight.every((proof) => proof))
        return unique([iso, x, y, z, ...noRight.flatMap((proof) => proof!)]);
    }
    return null;
  }
  if (cycle.length !== 4) return null;
  const edge = sides(cycle);
  if (value === 'rectangle' || value === 'rhombus' || value === 'parallelogram') {
    const property = shape(value);
    if (!property) return null;
    let unequal: Claim[] | null = null,
      nonright: Claim[] | null = null;
    for (let at = 0; at < 4; at++) {
      unequal ??= unequalSides(facts, edge[at], edge[(at + 1) % 4]);
      nonright ??= corner(facts, cycle, at, false);
    }
    if (value === 'rectangle') return unequal ? unique([property, ...unequal]) : null;
    if (value === 'rhombus') return nonright ? unique([property, ...nonright]) : null;
    return unequal && nonright ? unique([property, ...unequal, ...nonright]) : null;
  }
  if (value === 'right-trapezoid' || value === 'isosceles-trapezoid') {
    const property = shape(value);
    return property ? [property] : null;
  }
  if (value === 'trapezoid') {
    const property = shape(value);
    if (!property) return null;
    for (let base = 0; base < 2; base++) {
      const bases = lookup(facts, parallel(edge[base], edge[base + 2]));
      const unequal = unequalSides(facts, edge[(base + 1) % 4], edge[(base + 3) % 4]);
      const first = corner(facts, cycle, base, false),
        second = corner(facts, cycle, (base + 1) % 4, false);
      if (bases && unequal && first && second) return unique([property, bases, ...unequal, ...first, ...second]);
    }
  }
  return null;
}
/** Final exact label: a matching boundary plus positive properties and explicit exclusions. */
// Fallback: regularity and strict classifications share metric/angle witnesses across roles;
// their first-match exclusions are not certified as restriction-stable.
export const sectionKindGoal = makeRule({
  id: 'section.kind-goal',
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
