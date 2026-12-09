import { squareDiagonalTriangle } from '../claim/trihedralCorner';
import { incrementalAngleRoots } from './incrementalAngles';
import { compare, factKey } from '../claim/identity';
import type { AngleValue, BoundRuleView, Claim, LineRef, ProofSnapshot, RuleBinding, RuleSpec, RuleView } from '../claim/types';
import { preferredAngle } from '../../math/format';
import {
  RAD_ONE,
  RAD_ZERO,
  radEq,
  radAdd,
  radDiv,
  radFromInt,
  radMul,
  radSign,
  radSqrt,
  radSquare,
  radSub,
  type Rad,
} from '../../math/rad';
import { boundPremises, direction, findClaim, line, makeRule, orthogonal, result, sameLine } from './pilotIncidence';
import { directedScaleValue } from './sectionRatios';
import { parallelRelation } from './parallelTransport';

type Length = Extract<Claim, { kind: 'length-sq' }>;
type RayAngle = Extract<Claim, { kind: 'angle' }> & {
  readonly target: { readonly kind: 'rays'; readonly at: string; readonly first: string; readonly second: string };
};
const key = (value: LineRef): string => JSON.stringify(line(...value));
const length = (facts: readonly Claim[], a: string, b: string): Length | undefined =>
  findClaim(facts, 'length-sq', (claim) => sameLine(claim.segment, [a, b]) && radSign(claim.value) > 0);
const ray = (at: string, a: string, b: string, value: AngleValue): Claim => ({
  kind: 'angle',
  target: { kind: 'rays', at, first: a, second: b },
  value,
});
const lineAngle = (first: LineRef, second: LineRef, value: AngleValue): Claim => ({
  kind: 'angle',
  target: { kind: 'lines', first, second },
  value,
});
const squareValue = (cosSquared: Rad, cosSign: -1 | 0 | 1): AngleValue => ({ cosSquared, cosSign });

/** Only measured edges form this index; every rejected wedge is charged before lookup. */
function* measuredTriangles(view: RuleView): Iterable<{ at: string; a: string; b: string }> {
  const neighbours = new Map<string, Set<string>>(),
    measured = new Set<string>();
  for (const { claim } of view.facts) {
    if (!view.spend()) return;
    if (claim.kind !== 'length-sq' || radSign(claim.value) <= 0) continue;
    measured.add(key(claim.segment));
    for (const [a, b] of [claim.segment, [claim.segment[1], claim.segment[0]]] as const) {
      const ends = neighbours.get(a) ?? new Set<string>();
      ends.add(b);
      neighbours.set(a, ends);
    }
  }
  for (const [at, ends] of [...neighbours].sort(([a], [b]) => compare(a, b))) {
    const ordered = [...ends].sort(compare);
    for (let i = 0; i < ordered.length; i++)
      for (let j = i + 1; j < ordered.length; j++) {
        if (!view.spend()) return;
        if (measured.has(key([ordered[i], ordered[j]]))) yield { at, a: ordered[i], b: ordered[j] };
      }
  }
}

/** Equal measured sides or the diagonals of three incident squares establish an equilateral triangle. */
export const angleEquilateral = makeRule({
  id: 'angle.equilateral',
  theorem: {
    outputKinds: ['angle'],
    reads: ['length-sq', 'square'],
    outputs: (binding) => {
      return [{ kind: 'angle', target: { kind: 'rays', at: binding.at, first: binding.a, second: binding.b } }];
    },
    dependencies: (binding) => ({ points: [binding.at, binding.a, binding.b], planes: [] }),
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  *bindings(view) {
    if (view.requestedBindings !== undefined) {
      for (const b of view.requestedBindings) {
        if (!view.spend()) return;
        if (b.kind === 'angle.equilateral') yield b;
      }
    } else for (const triangle of measuredTriangles(view)) yield { kind: 'angle.equilateral', ...triangle };
  },
  hypotheses(_snapshot, { at, a, b }, facts) {
    if (new Set([at, a, b]).size !== 3) return null;
    const squares = squareDiagonalTriangle([at, a, b], facts);
    if (squares) return squares;
    const x = length(facts, at, a),
      y = length(facts, at, b),
      z = length(facts, a, b);
    return x && y && z && radEq(x.value, y.value) && radEq(x.value, z.value) ? [x, y, z] : null;
  },
  conclude: (_snapshot, { at, a, b }) => result(ray(at, a, b, squareValue(radDiv(RAD_ONE, radFromInt(4))!, 1))),
});

function scaledRayPremises(
  { at, a, b, reference: [o, u, v] }: Extract<RuleBinding, { kind: 'angle.scaled-rays' }>,
  facts: readonly Claim[],
): readonly Claim[] | null {
  const angle = findClaim(
    facts,
    'angle',
    (c) => c.target.kind === 'rays' && c.target.at === o && sameLine([c.target.first, c.target.second], [u, v]),
  );
  // A ray that is its own reference needs no scale: it is scaled by one.
  const scale = (first: LineRef, second: LineRef) =>
    first[0] === second[0] && first[1] === second[1]
      ? null
      : facts.find(
          (c) => (c.kind === 'directed-scale' || c.kind === 'equal-directed-segments') && directedScaleValue(c, first, second) !== null,
        );
  const x = scale([at, a], [o, u]),
    y = scale([at, b], [o, v]);
  const identical = (first: LineRef, second: LineRef) => first[0] === second[0] && first[1] === second[1];
  if (!angle || (!x && !identical([at, a], [o, u])) || (!y && !identical([at, b], [o, v]))) return null;
  return [...new Map([angle, x, y].filter((c): c is Claim => !!c).map((c) => [factKey(c), c])).values()];
}

/** A negative directed scale reverses one ray and supplements its checked reference angle. */
export const angleScaledRays = makeRule({
  id: 'angle.scaled-rays',
  family: 'planimetry',
  chapter: 'parallelism',
  cost: 1,
  print: 'step',
  *bindings(view) {
    for (const b of view.requestedBindings ?? []) {
      if (!view.spend()) return;
      if (b.kind === 'angle.scaled-rays') yield b;
    }
  },
  bound: {
    domain: () => true,
    *select(view, { at, a, b, reference: [o, u, v] }) {
      const angles: Claim[] = [],
        first: Claim[] = [],
        second: Claim[] = [];
      for (const { claim } of view.facts) {
        if (!view.spend()) return;
        if (
          claim.kind === 'angle' &&
          claim.target.kind === 'rays' &&
          claim.target.at === o &&
          sameLine([claim.target.first, claim.target.second], [u, v])
        )
          angles.push(claim);
        if (claim.kind === 'directed-scale' || claim.kind === 'equal-directed-segments') {
          if (directedScaleValue(claim, [at, a], [o, u]) !== null) first.push(claim);
          if (directedScaleValue(claim, [at, b], [o, v]) !== null) second.push(claim);
        }
      }
      // A ray that is its own reference needs no scale claim.
      const unchanged = (one: string, other: string, ref: string, far: string) => one === ref && other === far;
      const firstScales: (Claim | null)[] = unchanged(at, a, o, u) ? [null] : first;
      const secondScales: (Claim | null)[] = unchanged(at, b, o, v) ? [null] : second;
      for (const angle of angles)
        for (const x of firstScales)
          for (const y of secondScales) {
            if (!view.spend()) return;
            yield [...new Map([angle, x, y].filter((c): c is Claim => !!c).map((c) => [factKey(c), c])).values()];
          }
    },
  },
  hypotheses: (_snapshot, binding, facts) => scaledRayPremises(binding, facts),
  conclude(_snapshot, { at, a, b, reference: [o, u, v] }, premises) {
    const angle = premises.find((c): c is Extract<Claim, { kind: 'angle' }> => c.kind === 'angle');
    if (!angle) return null;
    const scale = (first: LineRef, second: LineRef) => {
      for (const c of premises)
        if (c.kind === 'directed-scale' || c.kind === 'equal-directed-segments') {
          const t = directedScaleValue(c, first, second);
          if (t) return t;
        }
      return null;
    };
    const x = at === o && a === u ? RAD_ONE : scale([at, a], [o, u]),
      y = at === o && b === v ? RAD_ONE : scale([at, b], [o, v]);
    return x && y
      ? result(ray(at, a, b, { cosSquared: angle.value.cosSquared, cosSign: (angle.value.cosSign * radSign(radMul(x, y))) as -1 | 0 | 1 }))
      : null;
  },
});

/** Strict triangle inequality in squared-side form; zero/straight is not a triangle theorem. */
const strictTriangle = (first: Rad, second: Rad, opposite: Rad): boolean =>
  radSign(radSub(radMul(radFromInt(4), radMul(first, second)), radSquare(radSub(radAdd(first, second), opposite)))) > 0;
export const angleCosine = makeRule({
  id: 'angle.cosine',
  theorem: {
    outputKinds: ['angle'],
    reads: ['length-sq'],
    outputs: (binding) => {
      return [{ kind: 'angle', target: { kind: 'rays', at: binding.at, first: binding.a, second: binding.b } }];
    },
    dependencies: (binding) => ({ points: [binding.at, binding.a, binding.b], planes: [] }),
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  *bindings(view) {
    const squares = new Map<string, Rad>();
    for (const { claim } of view.facts)
      if (claim.kind === 'length-sq' && radSign(claim.value) > 0) squares.set(key(claim.segment), claim.value);
    for (const triangle of measuredTriangles(view)) {
      const first = squares.get(key([triangle.at, triangle.a])),
        second = squares.get(key([triangle.at, triangle.b])),
        opposite = squares.get(key([triangle.a, triangle.b]));
      // A degenerate (straight) triple has no angle theorem: propose only what the rule can conclude.
      if (first && second && opposite && strictTriangle(first, second, opposite)) yield { kind: 'angle.cosine', ...triangle };
    }
  },
  hypotheses(_snapshot, { at, a, b }, facts) {
    if (new Set([at, a, b]).size !== 3) return null;
    const first = length(facts, at, a),
      second = length(facts, at, b),
      opposite = length(facts, a, b);
    return first && second && opposite ? [first, second, opposite] : null;
  },
  conclude(_snapshot, { at, a, b }, premises) {
    const [first, second, opposite] = premises;
    if (first.kind !== 'length-sq' || second.kind !== 'length-sq' || opposite.kind !== 'length-sq') return null;
    const numerator = radSub(radAdd(first.value, second.value), opposite.value);
    const denominator = radMul(radFromInt(4), radMul(first.value, second.value));
    if (!strictTriangle(first.value, second.value, opposite.value)) return null;
    const cosSquared = radDiv(radSquare(numerator), denominator);
    return cosSquared ? result(ray(at, a, b, squareValue(cosSquared, radSign(numerator)))) : null;
  },
});

/**
 * Whether an acute angle with this squared cosine is written with `arctg` (`preferredAngle`): decided by the exact value
 * alone, so a proof, an answer and every method agree. Such an angle of a right triangle is read from its legs.
 */
export function tangentAnswer(cosSquared: Rad): boolean {
  if (radSign(cosSquared) <= 0 || radSign(radSub(RAD_ONE, cosSquared)) <= 0) return false;
  const cosine = radSqrt(cosSquared);
  return !!cosine && preferredAngle('arccos', cosine).fn === 'arctg';
}
/** The squared cosine of the acute angle at `at` from the squared legs: adjacent over their sum. */
const legCosSquared = (adjacent: Rad, opposite: Rad): Rad | null => radDiv(adjacent, radAdd(adjacent, opposite));
const legsGiveTangent = (adjacent: Rad, opposite: Rad): boolean => {
  const cosSquared = legCosSquared(adjacent, opposite);
  return !!cosSquared && tangentAnswer(cosSquared);
};

/** The altitude bisects the angle at the apex. Its half-angle sine is half the base over a leg. */
export const requestedIsoscelesApex = makeRule({
  id: 'angle.isosceles-apex',
  theorem: {
    outputKinds: ['angle'],
    reads: ['length-sq'],
    outputs: ({ at, a, b }) => [{ kind: 'angle', target: { kind: 'rays', at, first: a, second: b } }],
    dependencies: ({ at, a, b }) => ({ points: [at, a, b], planes: [] }),
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  *bindings() {},
  hypotheses(snapshot, { at, a, b }, facts) {
    if (new Set([at, a, b]).size !== 3 || !direction(snapshot, [at, a]) || !direction(snapshot, [at, b])) return null;
    const first = length(facts, at, a),
      second = length(facts, at, b),
      base = length(facts, a, b);
    return first && second && base && radEq(first.value, second.value) ? [first, second, base] : null;
  },
  conclude(_snapshot, { at, a, b }, [leg, , base]) {
    if (leg.kind !== 'length-sq' || base.kind !== 'length-sq') return null;
    const twiceSinSquared = radDiv(base.value, radMul(radFromInt(2), leg.value));
    if (!twiceSinSquared) return null;
    const cosine = radSub(RAD_ONE, twiceSinSquared),
      cosSquared = radSquare(cosine);
    return radSign(radSub(RAD_ONE, cosSquared)) > 0 ? result(ray(at, a, b, squareValue(cosSquared, radSign(cosine)))) : null;
  },
});

const rightRatioSchema = makeRule({
  id: 'angle.right-ratio',
  theorem: {
    outputKinds: ['angle'],
    reads: ['length-sq', 'orthogonal-directions'],
    outputs: (binding) => {
      return [{ kind: 'angle', target: { kind: 'rays', at: binding.at, first: binding.a, second: binding.b } }];
    },
    dependencies: (binding) => ({ points: [binding.at, binding.a, binding.b, binding.right], planes: [] }),
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  bound: {
    domain({ snapshot }, { at, a, b, right }) {
      const triangle = [at, a, b];
      if (new Set(triangle).size !== 3 || !triangle.includes(right)) return false;
      const [u, v] = triangle.filter((point) => point !== right).sort(compare);
      return !!direction(snapshot, [right, u]) && !!direction(snapshot, [right, v]);
    },
    *select(view, { at, a, b, right }) {
      const [u, v] = [at, a, b].filter((point) => point !== right).sort(compare);
      const perpendicular = view.lookup(orthogonal([right, u], [right, v]));
      if (!perpendicular) return;
      const segments: readonly LineRef[] = [
        [right, u],
        [right, v],
        [u, v],
      ];
      // Each sufficient pair is checked on its own list, preserving the custom proposer.
      for (const [left, rightSide] of [
        [0, 1],
        [0, 2],
        [1, 2],
      ]) {
        if (!view.spend()) return;
        for (const first of view.matching('length-sq', (c) => sameLine(c.segment, segments[left]) && radSign(c.value) > 0))
          for (const second of view.matching('length-sq', (c) => sameLine(c.segment, segments[rightSide]) && radSign(c.value) > 0)) {
            if (!view.spend()) return;
            // The two legs of an angle written with `arctg` are read by `angle.right-tangent`.
            if (
              left === 0 &&
              rightSide === 1 &&
              at !== right &&
              !view.snapshot.section &&
              legsGiveTangent(at === u ? first.value : second.value, at === u ? second.value : first.value)
            )
              continue;
            yield [perpendicular, first, second];
          }
      }
    },
  },
  *bindings() {
    // The exported rule enumerates alternative hypothesis pairs through its index below.
  },
  hypotheses(snapshot, { at, a, b, right }, facts) {
    const triangle = [at, a, b];
    if (new Set(triangle).size !== 3 || !triangle.includes(right)) return null;
    const [u, v] = triangle.filter((point) => point !== right).sort(compare);
    if (!direction(snapshot, [right, u]) || !direction(snapshot, [right, v])) return null;
    const first = length(facts, right, u),
      second = length(facts, right, v),
      hypotenuse = length(facts, u, v);
    const sides =
      first && second ? [first, second] : first && hypotenuse ? [first, hypotenuse] : second && hypotenuse ? [second, hypotenuse] : null;
    return sides ? [orthogonal([right, u], [right, v]), ...sides] : null;
  },
  conclude(_snapshot, { at, a, b, right }, premises) {
    const sides = premises.slice(1);
    if (sides.some((claim) => claim.kind !== 'length-sq')) return null;
    const metrics = sides as Length[];
    const [u, v] = [at, a, b].filter((point) => point !== right).sort(compare);
    const known = (ends: LineRef) => metrics.find((metric) => sameLine(metric.segment, ends))?.value;
    let first = known([right, u]),
      second = known([right, v]),
      hypotenuse = known([u, v]);
    hypotenuse ??= first && second ? radAdd(first, second) : undefined;
    first ??= hypotenuse && second ? radSub(hypotenuse, second) : undefined;
    second ??= hypotenuse && first ? radSub(hypotenuse, first) : undefined;
    if (!first || !second || !hypotenuse || [first, second, hypotenuse].some((value) => radSign(value) <= 0)) return null;
    const cosSquared = at === right ? RAD_ZERO : radDiv(at === u ? first : second, hypotenuse);
    return cosSquared && (at === right || (radSign(cosSquared) > 0 && radSign(radSub(RAD_ONE, cosSquared)) > 0))
      ? result(ray(at, a, b, squareValue(cosSquared, at === right ? 0 : 1)))
      : null;
  },
});

/** The three sufficient side pairs compete through their own immutable premises. */
export const angleRightRatio: RuleSpec = {
  ...rightRatioSchema,
  *propose(view) {
    const measured = new Map<string, Length>(),
      perpendiculars: Extract<Claim, { kind: 'orthogonal-directions' }>[] = [];
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind === 'length-sq' && radSign(claim.value) > 0) measured.set(key(claim.segment), claim);
      if (claim.kind === 'orthogonal-directions') perpendiculars.push(claim);
    }
    for (const perpendicular of perpendiculars)
      for (const right of perpendicular.first.filter((point) => perpendicular.second.includes(point))) {
        if (!view.spend()) return;
        const u = perpendicular.first.find((point) => point !== right),
          v = perpendicular.second.find((point) => point !== right);
        if (!u || !v || u === v) continue;
        const [first, second] = [u, v].sort(compare);
        const sides = [measured.get(key([right, first])), measured.get(key([right, second])), measured.get(key([first, second]))];
        for (const at of [right, first, second]) {
          const [a, b] = [right, first, second].filter((point) => point !== at).sort(compare);
          for (const [left, rightSide] of [
            [0, 1],
            [0, 2],
            [1, 2],
          ]) {
            if (!view.spend()) return;
            const leftMetric = sides[left],
              rightMetric = sides[rightSide];
            if (
              left === 0 &&
              rightSide === 1 &&
              at !== right &&
              !view.snapshot.section &&
              leftMetric &&
              rightMetric &&
              legsGiveTangent(at === first ? leftMetric.value : rightMetric.value, at === first ? rightMetric.value : leftMetric.value)
            )
              continue;
            if (leftMetric && rightMetric)
              yield {
                binding: { kind: 'angle.right-ratio', at, a, b, right },
                premises: [factKey(perpendicular), factKey(leftMetric), factKey(rightMetric)],
              };
          }
        }
      }
  },
};

/**
 * The tangent of an acute angle of a right triangle is the opposite leg over the adjacent one. It concludes the angle
 * claim of `angle.right-ratio`, but only for an angle the answer writes with `arctg` (`tangentAnswer`), from the two legs
 * alone; `angle.right-ratio` leaves those pairs to it, so one rule reads each such angle.
 */
const rightTangentSchema = makeRule({
  id: 'angle.right-tangent',
  theorem: {
    outputKinds: ['angle'],
    reads: ['length-sq', 'orthogonal-directions'],
    outputs: (binding) => {
      return [{ kind: 'angle', target: { kind: 'rays', at: binding.at, first: binding.a, second: binding.b } }];
    },
    dependencies: (binding) => ({ points: [binding.at, binding.a, binding.b, binding.right], planes: [] }),
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  bound: {
    domain({ snapshot }, { at, a, b, right }) {
      const triangle = [at, a, b];
      // A section problem asks for an area or a kind: its angles are read by cosine, never written as an answer.
      if (snapshot.section || new Set(triangle).size !== 3 || !triangle.includes(right) || at === right) return false;
      const [u, v] = triangle.filter((point) => point !== right).sort(compare);
      return !!direction(snapshot, [right, u]) && !!direction(snapshot, [right, v]);
    },
    *select(view, { at, a, b, right }) {
      const [u, v] = [at, a, b].filter((point) => point !== right).sort(compare);
      const perpendicular = view.lookup(orthogonal([right, u], [right, v]));
      if (!perpendicular) return;
      for (const first of view.matching('length-sq', (c) => sameLine(c.segment, [right, u]) && radSign(c.value) > 0))
        for (const second of view.matching('length-sq', (c) => sameLine(c.segment, [right, v]) && radSign(c.value) > 0)) {
          if (!view.spend()) return;
          yield [perpendicular, first, second];
        }
    },
  },
  *bindings() {
    // Proposed through the legs index below.
  },
  hypotheses(snapshot, { at, a, b, right }, facts) {
    const triangle = [at, a, b];
    if (new Set(triangle).size !== 3 || !triangle.includes(right) || at === right) return null;
    const [u, v] = triangle.filter((point) => point !== right).sort(compare);
    if (!direction(snapshot, [right, u]) || !direction(snapshot, [right, v])) return null;
    const first = length(facts, right, u),
      second = length(facts, right, v);
    return first && second ? [orthogonal([right, u], [right, v]), first, second] : null;
  },
  conclude(_snapshot, { at, a, b, right }, premises) {
    const [, first, second] = premises;
    if (first?.kind !== 'length-sq' || second?.kind !== 'length-sq') return null;
    const [u] = [at, a, b].filter((point) => point !== right).sort(compare);
    const cosSquared = at === u ? legCosSquared(first.value, second.value) : legCosSquared(second.value, first.value);
    return cosSquared && tangentAnswer(cosSquared) ? result(ray(at, a, b, squareValue(cosSquared, 1))) : null;
  },
});

export const angleRightTangent: RuleSpec = {
  ...rightTangentSchema,
  *propose(view) {
    if (view.snapshot.section) return;
    const measured = new Map<string, Length>(),
      perpendiculars: Extract<Claim, { kind: 'orthogonal-directions' }>[] = [];
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind === 'length-sq' && radSign(claim.value) > 0) measured.set(key(claim.segment), claim);
      if (claim.kind === 'orthogonal-directions') perpendiculars.push(claim);
    }
    for (const perpendicular of perpendiculars)
      for (const right of perpendicular.first.filter((point) => perpendicular.second.includes(point))) {
        if (!view.spend()) return;
        const u = perpendicular.first.find((point) => point !== right),
          v = perpendicular.second.find((point) => point !== right);
        if (!u || !v || u === v) continue;
        const [first, second] = [u, v].sort(compare);
        const firstLeg = measured.get(key([right, first])),
          secondLeg = measured.get(key([right, second]));
        if (!firstLeg || !secondLeg) continue;
        for (const at of [first, second]) {
          if (!view.spend()) return;
          if (!legsGiveTangent(at === first ? firstLeg.value : secondLeg.value, at === first ? secondLeg.value : firstLeg.value)) continue;
          const [a, b] = [right, first, second].filter((point) => point !== at).sort(compare);
          yield {
            binding: { kind: 'angle.right-tangent', at, a, b, right },
            premises: [factKey(perpendicular), factKey(firstLeg), factKey(secondLeg)],
          };
        }
      }
  },
};

/** Endpoint identity is definitional; every other realization has explicit school evidence. */
function lineRealization(
  snapshot: ProofSnapshot,
  facts: readonly Claim[],
  carrier: LineRef,
  at: string,
  far: string,
): readonly Claim[] | null {
  const realized: LineRef = [at, far];
  if (!direction(snapshot, carrier) || !direction(snapshot, realized)) return null;
  if (sameLine(carrier, realized)) return [];
  const parallel = parallelRelation(facts, carrier, realized);
  if (parallel) return [parallel];
  const first = findClaim(facts, 'on-line', (claim) => claim.point === at && sameLine(claim.line, carrier));
  const second = findClaim(facts, 'on-line', (claim) => claim.point === far && sameLine(claim.line, carrier));
  if (first && second) return [first, second];
  for (const relation of facts) {
    if (relation.kind !== 'parallel-directions' && relation.kind !== 'equal-directed-segments') continue;
    const support = sameLine(relation.first, carrier) ? relation.second : sameLine(relation.second, carrier) ? relation.first : null;
    if (!support) continue;
    const origin = findClaim(facts, 'on-line', (claim) => claim.point === at && sameLine(claim.line, support));
    const endpoint = findClaim(facts, 'on-line', (claim) => claim.point === far && sameLine(claim.line, support));
    if (origin && endpoint) return [relation, origin, endpoint];
  }
  return null;
}

/** All admitted realizations of one directed ray role, retaining concrete carrier witnesses. */
function* lineRealizations(view: BoundRuleView, carrier: LineRef, at: string, far: string): Iterable<readonly Claim[]> {
  const realized: LineRef = [at, far];
  if (sameLine(carrier, realized)) {
    yield [];
    return;
  }
  for (const kind of ['parallel-directions', 'equal-directed-segments'] as const)
    for (const relation of view.matching(kind)) {
      const support = sameLine(relation.first, carrier) ? relation.second : sameLine(relation.second, carrier) ? relation.first : null;
      if (!support) continue;
      if (sameLine(support, realized)) {
        yield [relation];
        continue;
      }
      const first = view.lookup({ kind: 'on-line', point: at, line: support });
      const second = view.lookup({ kind: 'on-line', point: far, line: support });
      if (first && second) yield [relation, first, second];
    }
  const first = view.lookup({ kind: 'on-line', point: at, line: carrier });
  const second = view.lookup({ kind: 'on-line', point: far, line: carrier });
  if (first && second) yield [first, second];
}

export const angleLines = makeRule({
  id: 'angle.lines',
  theorem: {
    inverse: incrementalAngleRoots,
    outputs: (binding) => {
      return [{ kind: 'angle', target: { kind: 'lines', first: binding.first, second: binding.second } }];
    },
    dependencies: (binding) => ({ points: [...binding.first, ...binding.second, binding.at, binding.a, binding.b], planes: [] }),
  },
  family: 'definition',
  chapter: 'parallelism',
  cost: 0,
  print: 'step',
  bound: {
    domain: ({ snapshot }, { first, second, at, a, b }) =>
      !!direction(snapshot, first) && !!direction(snapshot, second) && !!direction(snapshot, [at, a]) && !!direction(snapshot, [at, b]),
    *select(view, { first, second, at, a, b }) {
      for (const angle of view.matching(
        'angle',
        (claim) =>
          claim.target.kind === 'rays' &&
          claim.target.at === at &&
          ((claim.target.first === a && claim.target.second === b) || (claim.target.first === b && claim.target.second === a)),
      ))
        for (const left of lineRealizations(view, first, at, a))
          for (const right of lineRealizations(view, second, at, b)) {
            if (!view.spend()) return;
            yield [...left, ...right, angle];
          }
    },
  },
  *bindings(view) {
    const angles: RayAngle[] = [],
      members = new Map<string, Map<string, LineRef>>(),
      relations = new Map<string, Map<string, LineRef>>();
    const add = (index: Map<string, Map<string, LineRef>>, id: string, carrier: LineRef) => {
      const entries = index.get(id) ?? new Map<string, LineRef>();
      entries.set(key(carrier), line(...carrier));
      index.set(id, entries);
    };
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind === 'angle' && claim.target.kind === 'rays') angles.push(claim as RayAngle);
      if (claim.kind === 'on-line') add(members, claim.point, claim.line);
      if (claim.kind === 'parallel-directions' || claim.kind === 'equal-directed-segments') {
        add(relations, key(claim.first), claim.second);
        add(relations, key(claim.second), claim.first);
      }
    }
    for (const { target } of angles) {
      const carriers: Map<string, LineRef>[] = [];
      for (const far of [target.first, target.second]) {
        const direct = line(target.at, far),
          found = new Map<string, LineRef>([[key(direct), direct]]);
        for (const [id, carrier] of relations.get(key(direct)) ?? []) {
          if (!view.spend()) return;
          found.set(id, carrier);
        }
        for (const [id, carrier] of members.get(target.at) ?? []) {
          if (!view.spend()) return;
          if (members.get(far)?.has(id)) {
            found.set(id, carrier);
            for (const [parallelId, parallel] of relations.get(id) ?? []) {
              if (!view.spend()) return;
              found.set(parallelId, parallel);
            }
          }
        }
        carriers.push(found);
      }
      for (const first of carriers[0].values())
        for (const second of carriers[1].values()) {
          if (!view.spend()) return;
          yield { kind: 'angle.lines', first, second, at: target.at, a: target.first, b: target.second };
        }
    }
  },
  hypotheses(snapshot, { first, second, at, a, b }, facts) {
    const angle = findClaim(
      facts,
      'angle',
      (claim) =>
        claim.target.kind === 'rays' &&
        claim.target.at === at &&
        ((claim.target.first === a && claim.target.second === b) || (claim.target.first === b && claim.target.second === a)),
    );
    const firstProof = lineRealization(snapshot, facts, first, at, a),
      secondProof = lineRealization(snapshot, facts, second, at, b);
    return angle && firstProof && secondProof ? [...firstProof, ...secondProof, angle] : null;
  },
  conclude(_snapshot, { first, second }, premises) {
    const angle = premises.at(-1);
    return angle?.kind === 'angle'
      ? result(lineAngle(first, second, squareValue(angle.value.cosSquared, angle.value.cosSign === 0 ? 0 : 1)))
      : null;
  },
});

export const angleLinesDirections = makeRule({
  id: 'angle.lines-directions',
  theorem: {
    inverse: incrementalAngleRoots,
    outputKinds: ['angle'],
    reads: ['parallel-directions', 'equal-directed-segments', 'orthogonal-directions'],
    outputs: (binding) => {
      return [{ kind: 'angle', target: { kind: 'lines', first: binding.first, second: binding.second } }];
    },
    dependencies: (binding) => ({ points: [...binding.first, ...binding.second], planes: [] }),
  },
  family: 'definition',
  chapter: 'parallelism',
  cost: 0,
  *bindings(view) {
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind === 'parallel-directions' || claim.kind === 'orthogonal-directions' || claim.kind === 'equal-directed-segments') {
        // A relation is symmetric; finite planner demands may name its two carriers in either order.
        for (const [first, second] of [
          [claim.first, claim.second],
          [claim.second, claim.first],
        ] as const) {
          if (!view.spend()) return;
          yield { kind: 'angle.lines-directions', first: line(...first), second: line(...second) };
        }
      }
    }
  },
  hypotheses(snapshot, { first, second }, facts) {
    if (!direction(snapshot, first) || !direction(snapshot, second)) return null;
    const perpendicular = findClaim(facts, 'orthogonal-directions', (claim) => factKey(claim) === factKey(orthogonal(first, second)));
    const relation = perpendicular ?? parallelRelation(facts, first, second);
    return relation ? [relation] : null;
  },
  conclude: (_snapshot, { first, second }, [relation]) =>
    result(lineAngle(first, second, relation.kind === 'orthogonal-directions' ? squareValue(RAD_ZERO, 0) : squareValue(RAD_ONE, 1))),
});

function divisionSign(division: Extract<Claim, { kind: 'division' }>, at: string, a: string, b: string): -1 | 0 | 1 {
  if (new Set([division.point, division.a, division.b]).size !== 3) return 0;
  const shares = new Map([
    [division.a, RAD_ZERO],
    [division.b, RAD_ONE],
    [division.point, division.t],
  ]);
  const origin = shares.get(at),
    first = shares.get(a),
    second = shares.get(b);
  return origin && first && second ? radSign(radMul(radSub(first, origin), radSub(second, origin))) : 0;
}
function directedEquality(at: string, a: string, b: string, opposite: boolean): Claim {
  return { kind: 'equal-directed-segments', first: [at, a], second: opposite ? [b, at] : [at, b] };
}

export const angleRaysDirections = makeRule({
  id: 'angle.rays-directions',
  theorem: {
    outputKinds: ['angle'],
    reads: ['division', 'parallel-directions', 'equal-directed-segments', 'orthogonal-directions'],
    outputs: (binding) => {
      return [{ kind: 'angle', target: { kind: 'rays', at: binding.at, first: binding.a, second: binding.b } }];
    },
    dependencies: (binding) => ({ points: [binding.at, binding.a, binding.b], planes: [] }),
  },
  family: 'definition',
  chapter: 'foundations',
  cost: 0,
  *bindings(view) {
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind === 'division') {
        const triangle = [claim.a, claim.b, claim.point];
        for (const at of triangle) {
          if (!view.spend()) return;
          const [a, b] = triangle.filter((point) => point !== at).sort(compare);
          if (a && b && divisionSign(claim, at, a, b)) yield { kind: 'angle.rays-directions', at, a, b };
        }
      }
      if (claim.kind === 'orthogonal-directions')
        for (const at of claim.first.filter((point) => claim.second.includes(point))) {
          if (!view.spend()) return;
          const a = claim.first.find((point) => point !== at),
            b = claim.second.find((point) => point !== at);
          if (a && b) yield { kind: 'angle.rays-directions', at, a, b };
        }
      if (claim.kind === 'equal-directed-segments')
        for (const [first, second] of [
          [claim.first, claim.second],
          [claim.second, claim.first],
          [
            [claim.first[1], claim.first[0]],
            [claim.second[1], claim.second[0]],
          ],
          [
            [claim.second[1], claim.second[0]],
            [claim.first[1], claim.first[0]],
          ],
        ] as const) {
          if (!view.spend()) return;
          if (first[0] === second[0]) yield { kind: 'angle.rays-directions', at: first[0], a: first[1], b: second[1] };
          if (first[0] === second[1]) yield { kind: 'angle.rays-directions', at: first[0], a: first[1], b: second[0] };
        }
    }
  },
  hypotheses(snapshot, { at, a, b }, facts) {
    if (!direction(snapshot, [at, a]) || !direction(snapshot, [at, b])) return null;
    const perpendicular = findClaim(facts, 'orthogonal-directions', (claim) => factKey(claim) === factKey(orthogonal([at, a], [at, b])));
    const division = findClaim(facts, 'division', (claim) => divisionSign(claim, at, a, b) !== 0);
    const equality = findClaim(facts, 'equal-directed-segments', (claim) =>
      [false, true].some((opposite) => factKey(claim) === factKey(directedEquality(at, a, b, opposite))),
    );
    const relation = perpendicular ?? division ?? equality;
    return relation ? [relation] : null;
  },
  conclude(_snapshot, { at, a, b }, [relation]) {
    if (relation.kind === 'orthogonal-directions') return result(ray(at, a, b, squareValue(RAD_ZERO, 0)));
    const sign =
      relation.kind === 'division'
        ? divisionSign(relation, at, a, b)
        : factKey(relation) === factKey(directedEquality(at, a, b, false))
          ? 1
          : -1;
    return sign ? result(ray(at, a, b, squareValue(RAD_ONE, sign))) : null;
  },
});

/** Two established points on a carrier determine its direction, including affine subsegments. */
export const parallelOnLine = makeRule({
  id: 'parallel.on-line',
  theorem: {
    outputKinds: ['parallel-directions'],
    reads: ['on-line'],
    outputs: (binding) => {
      return [{ kind: 'parallel-directions', first: binding.first, second: binding.second }];
    },
    dependencies: (binding) => ({ points: [...binding.first, ...binding.second], planes: [] }),
  },
  family: 'definition',
  chapter: 'foundations',
  cost: 0,
  bound: {
    domain: ({ snapshot }, { first, second }) => !!direction(snapshot, first) && !!direction(snapshot, second),
    *select(view, { first, second }) {
      const premises = boundPremises(
        view,
        first.map((point): Claim => ({ kind: 'on-line', point, line: second })),
      );
      if (premises) yield premises;
    },
  },
  *bindings(view) {
    const members = new Map<string, { carrier: LineRef; points: Set<string> }>();
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind !== 'on-line') continue;
      const id = key(claim.line),
        entry = members.get(id) ?? { carrier: line(...claim.line), points: new Set<string>() };
      entry.points.add(claim.point);
      members.set(id, entry);
    }
    for (const { carrier: second, points } of members.values()) {
      const ordered = [...points].sort(compare);
      for (let i = 0; i < ordered.length; i++)
        for (let j = i + 1; j < ordered.length; j++) {
          if (!view.spend()) return;
          const first = line(ordered[i], ordered[j]);
          yield { kind: 'parallel.on-line', first, second };
        }
    }
  },
  hypotheses(snapshot, { first, second }) {
    return direction(snapshot, first) && direction(snapshot, second)
      ? first.map((point): Claim => ({ kind: 'on-line', point, line: second }))
      : null;
  },
  conclude: (_snapshot, { first, second }) => result({ kind: 'parallel-directions', first, second }),
});

export const ANGLE_METRIC_RULES = [
  angleCosine,
  angleEquilateral,
  angleScaledRays,
  angleRightRatio,
  angleRightTangent,
  angleLines,
  angleLinesDirections,
  angleRaysDirections,
  parallelOnLine,
] as const;
