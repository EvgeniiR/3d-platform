import { congruentMetricInverse } from './congruentMetricInverse';
import { footLineMetricPrerequisites } from './footLineMetricPrerequisites';
import { incrementalPerpendicular, isoscelesMedianRoles } from './perpendicularInverse';
import { theoremLength } from './theoremDeclaration';
import { compare, factKey } from '../claim/identity';
import type { BoundRuleView, Claim, LineRef, RuleBinding, RuleView } from '../claim/types';
import { RAD_ONE, radAdd, radDiv, radEq, radFromRat, radMul, radMulRat, radSign, radSquare, radSub, type Rad } from '../../math/rad';
import { rat } from '../../math/rational';
import { findClaim, line, makeRule, orthogonal, result, sameLine } from './pilotIncidence';

type Length = Extract<Claim, { kind: 'length-sq' }>;
const HALF = radFromRat(rat(1n, 2n));
const edgeKey = (a: string, b: string) => JSON.stringify(line(a, b));
const measured = (facts: readonly Claim[], a: string, b: string) =>
  findClaim(facts, 'length-sq', (claim) => sameLine(claim.segment, line(a, b)) && radSign(claim.value) > 0);
function division(facts: readonly Claim[], point: string, a: string, b: string) {
  return findClaim(
    facts,
    'division',
    (claim) => claim.point === point && ((claim.a === a && claim.b === b) || (claim.a === b && claim.b === a)),
  );
}
function share(claim: Extract<Claim, { kind: 'division' }>, a: string): Rad {
  return claim.a === a ? claim.t : radSub(RAD_ONE, claim.t);
}
function sides(facts: readonly Claim[], vertex: string, a: string, b: string): readonly [Length, Length, Length] | null {
  if (new Set([vertex, a, b]).size !== 3) return null;
  const first = measured(facts, vertex, a),
    second = measured(facts, vertex, b),
    base = measured(facts, a, b);
  return first && second && base ? [first, second, base] : null;
}
/** Positive squared altitude discriminant, computed only from the three measured sides. */
function noncollinear([first, second, base]: readonly [Length, Length, Length]): boolean {
  const projection = radSub(radAdd(first.value, base.value), second.value);
  return radSign(radSub(radMulRat(radMul(first.value, base.value), rat(4n)), radSquare(projection))) > 0;
}
function length(segment: LineRef, value: Rad): Claim {
  return { kind: 'length-sq', segment, value };
}

/** Joins visit measured edges only; rejected joins are charged before examining their values. */
function lengthIndex(view: RuleView) {
  const edges = new Map<string, LineRef>(),
    neighbors = new Map<string, Set<string>>();
  for (const { claim } of view.facts) {
    if (!view.spend()) return null;
    if (claim.kind !== 'length-sq' || claim.segment[0] === claim.segment[1] || radSign(claim.value) <= 0) continue;
    const [a, b] = line(...claim.segment);
    edges.set(edgeKey(a, b), [a, b]);
    for (const [at, other] of [
      [a, b],
      [b, a],
    ]) {
      if (!neighbors.has(at)) neighbors.set(at, new Set());
      neighbors.get(at)!.add(other);
    }
  }
  return { edges, neighbors };
}
function commonVertices(view: RuleView, index: NonNullable<ReturnType<typeof lengthIndex>>, a: string, b: string) {
  const vertices: string[] = [];
  for (const vertex of [...(index.neighbors.get(a) ?? [])].sort(compare)) {
    if (!view.spend()) return null;
    if (index.neighbors.get(b)?.has(vertex)) vertices.push(vertex);
  }
  return vertices;
}

/** Every metric alternative is an actual paid read, including opposite division orientations. */
function boundMeasured(view: BoundRuleView, a: string, b: string) {
  return view.matching('length-sq', (claim) => sameLine(claim.segment, line(a, b)) && radSign(claim.value) > 0);
}
function boundDivision(view: BoundRuleView, point: string, a: string, b: string) {
  return view.matching(
    'division',
    (claim) => claim.point === point && ((claim.a === a && claim.b === b) || (claim.a === b && claim.b === a)),
  );
}
function* boundSides(view: BoundRuleView, vertex: string, a: string, b: string): Iterable<readonly [Length, Length, Length]> {
  for (const first of boundMeasured(view, vertex, a))
    for (const second of boundMeasured(view, vertex, b)) for (const base of boundMeasured(view, a, b)) yield [first, second, base];
}

export const metricDivisionLength = makeRule({
  id: 'metric.division-length',
  backwardKinds: ['length-sq'],
  *backward(view) {
    if (view.goal.kind === 'length-sq')
      for (const claim of view.factsOfKind?.('division') ?? view.facts ?? []) {
        if (
          claim.kind !== 'division' ||
          !view.goal.segment.includes(claim.point) ||
          !view.goal.segment.some((point) => point === claim.a || point === claim.b)
        )
          continue;
        if (!view.spend()) return;
        yield {
          binding: { kind: 'metric.division-length', point: claim.point, a: claim.a, b: claim.b },
          premises: [claim, { kind: 'length-sq', segment: line(claim.a, claim.b) }],
          conditions: [],
        };
      }
    if (view.early) return;
    for (const obligation of footLineMetricPrerequisites(view)) if (obligation.binding.kind === 'metric.division-length') yield obligation;
  },
  theorem: {
    backwardEarly: true,
    backwardFacts: ['division'],
    outputKinds: ['length-sq'],
    reads: ['division', 'length-sq'],
    outputs: (binding) => {
      return [theoremLength(binding.point, binding.a), theoremLength(binding.point, binding.b)];
    },
    dependencies: (binding) => ({ points: [binding.point, binding.a, binding.b], planes: [] }),
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  *bindings(view) {
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind === 'division') yield { kind: 'metric.division-length', point: claim.point, a: claim.a, b: claim.b };
    }
  },
  bound: {
    domain: () => true,
    *select(view, binding) {
      for (const d of boundDivision(view, binding.point, binding.a, binding.b))
        for (const base of boundMeasured(view, binding.a, binding.b)) yield [d, base];
    },
  },
  hypotheses(_snapshot, binding, facts) {
    const d = division(facts, binding.point, binding.a, binding.b),
      base = measured(facts, binding.a, binding.b);
    return d && base ? [d, base] : null;
  },
  conclude(_snapshot, binding, premises) {
    const [d, base] = premises;
    if (d.kind !== 'division' || base.kind !== 'length-sq') return null;
    const t = share(d, binding.a),
      other = radSub(RAD_ONE, t),
      outputs: Claim[] = [];
    if (radSign(t) !== 0) outputs.push(length(line(binding.a, binding.point), radMul(radSquare(t), base.value)));
    if (radSign(other) !== 0) outputs.push(length(line(binding.b, binding.point), radMul(radSquare(other), base.value)));
    if (radSign(t) === 0 || radSign(other) === 0) outputs.push({ kind: 'on-line', point: binding.point, line: line(binding.a, binding.b) });
    return result(...outputs);
  },
});

export const metricAffineLength = makeRule({
  id: 'metric.affine-length',
  backwardKinds: ['length-sq'],
  *backward(view) {
    if (view.goal.kind !== 'length-sq') return;
    const goal = view.goal;
    const divisions = view.factsOfKind?.('division') ?? view.facts ?? [];
    const candidates: Extract<Claim, { kind: 'division' }>[] = [];
    for (const claim of divisions) {
      if (claim.kind !== 'division' || !goal.segment.includes(claim.point)) continue;
      if (!view.spend()) return;
      candidates.push(claim);
    }
    if (candidates.length) {
      const metrics = view.factsOfKind?.('length-sq') ?? view.facts ?? [];
      for (const d of candidates) {
        if (!view.spend()) return;
        const vertex = goal.segment.find((point) => point !== d.point);
        if (!vertex) continue;
        const triangle = sides(metrics, vertex, d.a, d.b);
        if (!triangle || !noncollinear(triangle)) continue;
        yield {
          binding: { kind: 'metric.affine-length' as const, point: d.point, a: d.a, b: d.b, vertex },
          premises: [d, ...triangle],
          conditions: [],
        };
      }
    }
    if (view.early) return;
    for (const obligation of footLineMetricPrerequisites(view)) if (obligation.binding.kind === 'metric.affine-length') yield obligation;
  },
  theorem: {
    backwardEarly: true,
    backwardFacts: ['division', 'length-sq'],
    outputKinds: ['length-sq'],
    reads: ['division', 'length-sq'],
    outputs: (binding) => {
      return [theoremLength(binding.point, binding.vertex)];
    },
    dependencies: (binding) => ({ points: [binding.point, binding.a, binding.b, binding.vertex], planes: [] }),
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 2,
  print: 'step',
  bound: {
    domain: () => true,
    *select(view, binding) {
      for (const d of boundDivision(view, binding.point, binding.a, binding.b))
        for (const triangle of boundSides(view, binding.vertex, binding.a, binding.b)) if (noncollinear(triangle)) yield [d, ...triangle];
    },
  },
  *bindings(view) {
    const index = lengthIndex(view);
    if (!index) return;
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind !== 'division' || !index.edges.has(edgeKey(claim.a, claim.b))) continue;
      const vertices = commonVertices(view, index, claim.a, claim.b);
      if (!vertices) return;
      for (const vertex of vertices) yield { kind: 'metric.affine-length', point: claim.point, a: claim.a, b: claim.b, vertex };
    }
  },
  hypotheses(_snapshot, binding, facts) {
    const d = division(facts, binding.point, binding.a, binding.b),
      triangle = sides(facts, binding.vertex, binding.a, binding.b);
    return d && triangle && noncollinear(triangle) ? [d, ...triangle] : null;
  },
  conclude(_snapshot, binding, premises) {
    const [d, first, second, base] = premises;
    if (d.kind !== 'division' || first.kind !== 'length-sq' || second.kind !== 'length-sq' || base.kind !== 'length-sq') return null;
    const t = share(d, binding.a),
      other = radSub(RAD_ONE, t);
    // Eliminate the common cosine from the two triangles; t=1/2 is the median identity.
    const value = radSub(radAdd(radMul(other, first.value), radMul(t, second.value)), radMul(radMul(t, other), base.value));
    return radSign(value) > 0 ? result(length(line(binding.vertex, binding.point), value)) : null;
  },
});

export const metricPythagorasConverse = makeRule({
  id: 'metric.pythagoras-converse',
  theorem: {
    outputKinds: ['orthogonal-directions'],
    reads: ['length-sq'],
    outputs: (binding) => {
      return [{ kind: 'orthogonal-directions', first: [binding.at, binding.a], second: [binding.at, binding.b] }];
    },
    dependencies: (binding) => ({ points: [binding.at, binding.a, binding.b], planes: [] }),
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  *bindings(view) {
    const index = lengthIndex(view);
    if (!index) return;
    for (const [a, b] of [...index.edges.values()].sort((a, b) => compare(edgeKey(...a), edgeKey(...b)))) {
      if (!view.spend()) return;
      const vertices = commonVertices(view, index, a, b);
      if (!vertices) return;
      for (const at of vertices) yield { kind: 'metric.pythagoras-converse', at, a, b };
    }
  },
  hypotheses(_snapshot, binding, facts) {
    const triangle = sides(facts, binding.at, binding.a, binding.b);
    return triangle && noncollinear(triangle) && radEq(radAdd(triangle[0].value, triangle[1].value), triangle[2].value) ? triangle : null;
  },
  conclude: (_snapshot, binding) => result(orthogonal(line(binding.at, binding.a), line(binding.at, binding.b))),
});

export const metricIsoscelesAltitude = makeRule({
  id: 'metric.isosceles-altitude',
  theorem: {
    inverse: incrementalPerpendicular,
    repairRoles: isoscelesMedianRoles,
    outputKinds: ['length-sq', 'orthogonal-directions'],
    reads: ['division', 'length-sq'],
    outputs: (binding) => {
      return [
        { kind: 'orthogonal-directions', first: [binding.vertex, binding.midpoint], second: [binding.a, binding.b] },
        theoremLength(binding.vertex, binding.midpoint),
      ];
    },
    dependencies: (binding) => ({ points: [binding.vertex, binding.a, binding.b, binding.midpoint], planes: [] }),
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  *bindings(view) {
    const index = lengthIndex(view);
    if (!index) return;
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind !== 'division' || !radEq(claim.t, HALF) || !index.edges.has(edgeKey(claim.a, claim.b))) continue;
      const vertices = commonVertices(view, index, claim.a, claim.b);
      if (!vertices) return;
      for (const vertex of vertices) yield { kind: 'metric.isosceles-altitude', vertex, a: claim.a, b: claim.b, midpoint: claim.point };
    }
  },
  bound: {
    domain: (_view, binding) => new Set([binding.vertex, binding.a, binding.b]).size === 3,
    *select(view, binding) {
      for (const d of boundDivision(view, binding.midpoint, binding.a, binding.b)) {
        if (!radEq(d.t, HALF)) continue;
        for (const triangle of boundSides(view, binding.vertex, binding.a, binding.b))
          if (radEq(triangle[0].value, triangle[1].value) && noncollinear(triangle)) yield [d, ...triangle];
      }
    },
  },
  hypotheses(_snapshot, binding, facts) {
    const d = division(facts, binding.midpoint, binding.a, binding.b),
      triangle = sides(facts, binding.vertex, binding.a, binding.b);
    return d && radEq(d.t, HALF) && triangle && radEq(triangle[0].value, triangle[1].value) && noncollinear(triangle)
      ? [d, ...triangle]
      : null;
  },
  conclude(_snapshot, binding, premises) {
    const first = premises[1],
      base = premises[3];
    if (first.kind !== 'length-sq' || base.kind !== 'length-sq') return null;
    const value = radSub(first.value, radMulRat(base.value, rat(1n, 4n)));
    return radSign(value) > 0
      ? result(
          orthogonal(line(binding.vertex, binding.midpoint), line(binding.a, binding.b)),
          length(line(binding.vertex, binding.midpoint), value),
        )
      : null;
  },
});

function footLineLengthOutputs(binding: Extract<RuleBinding, { kind: 'metric.foot-line-lengths' }>, t: Rad, height: Rad): readonly Claim[] {
  return [
    { kind: 'division', point: binding.foot, a: binding.a, b: binding.b, t },
    radSign(height) > 0
      ? length(line(binding.point, binding.foot), height)
      : { kind: 'on-line', point: binding.point, line: line(binding.a, binding.b) },
  ];
}
export const metricFootLineLengths = makeRule({
  id: 'metric.foot-line-lengths',
  backwardKinds: ['division'],
  *backward(view) {
    for (const obligation of footLineMetricPrerequisites(view))
      if (obligation.binding.kind === 'metric.foot-line-lengths') yield obligation;
  },
  theorem: {
    outputKinds: ['length-sq', 'division', 'on-line'],
    reads: ['foot-line', 'length-sq'],
    // The directed share and zero-height branch depend on original premise values, not this binding alone.
    outputs: () => undefined,
    dependencies: (binding) => ({ points: [binding.point, binding.a, binding.b, binding.foot], planes: [] }),
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  *bindings(view) {
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind === 'foot-line')
        yield { kind: 'metric.foot-line-lengths', point: claim.point, a: claim.line[0], b: claim.line[1], foot: claim.foot };
    }
  },
  bound: {
    domain: (_view, binding) => new Set([binding.point, binding.a, binding.b]).size === 3,
    *select(view, binding) {
      const foot = view.lookup({ kind: 'foot-line', point: binding.point, line: line(binding.a, binding.b), foot: binding.foot });
      if (!foot) return;
      for (const triangle of boundSides(view, binding.point, binding.a, binding.b)) {
        const [first, second, base] = triangle;
        const t = radDiv(radSub(radAdd(first.value, base.value), second.value), radMulRat(base.value, rat(2n)));
        if (t && radSign(radSub(first.value, radMul(radSquare(t), base.value))) >= 0) yield [foot, base, first, second];
      }
    },
  },
  hypotheses(_snapshot, binding, facts) {
    const foot = findClaim(
      facts,
      'foot-line',
      (claim) => claim.point === binding.point && claim.foot === binding.foot && sameLine(claim.line, line(binding.a, binding.b)),
    );
    const triangle = sides(facts, binding.point, binding.a, binding.b);
    return foot && triangle ? [foot, triangle[2], triangle[0], triangle[1]] : null;
  },
  conclude(_snapshot, binding, premises) {
    const base = premises[1],
      first = premises[2],
      second = premises[3];
    if (base.kind !== 'length-sq' || first.kind !== 'length-sq' || second.kind !== 'length-sq') return null;
    const t = radDiv(radSub(radAdd(first.value, base.value), second.value), radMulRat(base.value, rat(2n)));
    if (!t) return null;
    const height = radSub(first.value, radMul(radSquare(t), base.value));
    if (radSign(height) < 0) return null;
    return result(...footLineLengthOutputs(binding, t, height));
  },
});

/** SAS congruence of right triangles proves equal hypotenuses. */
export const metricCongruentRightTriangles = makeRule({
  id: 'metric.congruent-right-triangles',
  theorem: {
    inverse: congruentMetricInverse,
    outputKinds: ['equal-length'],
    reads: ['orthogonal-directions', 'equal-length', 'length-sq'],
    outputs: (binding) => {
      return [{ kind: 'equal-length', first: [binding.first[1], binding.first[2]], second: [binding.second[1], binding.second[2]] }];
    },
    dependencies: (binding) => ({ points: [...binding.first, ...binding.second], planes: [] }),
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  *bindings(view) {
    for (const b of view.requestedBindings ?? []) {
      if (!view.spend()) return;
      if (b.kind === 'metric.congruent-right-triangles') yield b;
    }
  },
  hypotheses(_snapshot, { first: [o, a, b], second: [p, c, d] }, facts) {
    if (new Set([o, a, b]).size !== 3 || new Set([p, c, d]).size !== 3) return null;
    const x = measured(facts, o, a),
      y = measured(facts, o, b),
      u = measured(facts, p, c),
      v = measured(facts, p, d);
    const right = [orthogonal([o, a], [o, b]), orthogonal([p, c], [p, d])];
    if (x && y && u && v && radEq(x.value, u.value) && radEq(y.value, v.value))
      return [...new Map([...right, x, y, u, v].map((claim) => [factKey(claim), claim])).values()];
    // A common leg is already equal to itself. Compare only the two remaining legs.
    if (o !== p || (a === c) === (b === d)) return null;
    const [first, second, firstLength, secondLength] = a === c ? ([b, d, y, v] as const) : ([a, c, x, u] as const);
    const equality: Claim = { kind: 'equal-length', first: line(o, first), second: line(o, second) };
    if (facts.some((claim) => factKey(claim) === factKey(equality))) return [...right, equality];
    return firstLength && secondLength && radEq(firstLength.value, secondLength.value) ? [...right, firstLength, secondLength] : null;
  },
  conclude: (_snapshot, { first: [, a, b], second: [, c, d] }) => result({ kind: 'equal-length', first: line(a, b), second: line(c, d) }),
});

export const ELEMENTARY_METRIC_RULES = [
  metricCongruentRightTriangles,
  metricDivisionLength,
  metricAffineLength,
  metricPythagorasConverse,
  metricIsoscelesAltitude,
  metricFootLineLengths,
] as const;
