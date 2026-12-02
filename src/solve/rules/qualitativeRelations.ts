import { directedScaleValue } from './sectionRatios';
/** Qualitative consequences of cosine/Pythagorean identities and the perpendicular-plane criterion. */
import { RAD_ONE, radAbs, radDiv, radIsZero, radAdd, radEq, radSign, radSub, type Rad } from '../../math/rad';
import { vCross, vDot, vIsZero, vLenSq } from '../../math/vec3';
import type { Claim, ClaimPattern, LineRef, ProofSnapshot, RuleBinding, RuleView, RuleId } from '../claim/types';
import { canonicalLine, factKey, stableKey } from '../claim/identity';
import { direction, findClaim, makeRule, result, sameLine } from './pilotIncidence';
const unique = (claims: readonly Claim[]) => [...new Map(claims.map((c) => [factKey(c), c])).values()];
function* requested<K extends RuleBinding['kind']>(v: RuleView, kind: K) {
  for (const b of v.requestedBindings ?? []) {
    if (!v.spend()) return;
    if (b.kind === kind) yield b as Extract<RuleBinding, { kind: K }>;
  }
}
const length = (f: readonly Claim[], segment: LineRef) =>
  findClaim(f, 'length-sq', (c) => sameLine(c.segment, segment) && radSign(c.value) > 0);
const parallel = (first: LineRef, second: LineRef): Claim => ({ kind: 'parallel-directions', first, second });
const nonorthogonal = (first: LineRef, second: LineRef): Claim => ({ kind: 'not-orthogonal-directions', first, second });
const samePair = (c: { first: LineRef; second: LineRef }, a: LineRef, b: LineRef) =>
  (sameLine(c.first, a) && sameLine(c.second, b)) || (sameLine(c.first, b) && sameLine(c.second, a));
const contained = (line: LineRef, plane: string): Claim => ({ kind: 'line-in-plane', line, plane });
/** The exact scale of a parallel segment against a reference line in the figure; a screen for an open premise, not a proof of it. */
function modelScale(snapshot: ProofSnapshot, line: LineRef, reference: LineRef): Rad | null {
  const u = direction(snapshot, line),
    v = direction(snapshot, reference);
  if (!u || !v || !vIsZero(vCross(u, v))) return null;
  return radDiv(vDot(u, v), vLenSq(v));
}
type Definition<K extends RuleId> = Parameters<typeof makeRule<K>>[0];
/** Each bound selector pays for a semantic slice, then retains every actual producer of each selected fact. */
function qualitativeRule<K extends RuleId>(definition: Definition<K>) {
  return makeRule({
    ...definition,
    bound: {
      domain: () => true,
      *select(view, binding) {
        const b = binding as RuleBinding;
        const pairs: LineRef[] = [];
        if (b.kind === 'relation.hypotenuse-comparison') pairs.push([b.at, b.first], b.reference);
        if (b.kind === 'relation.pythagoras-exclusion') pairs.push([b.at, b.a], [b.at, b.b], [b.a, b.b]);
        if (b.kind === 'relation.equidistant-axis') for (const p of b.axis) for (const q of b.ends) pairs.push([p, q]);
        if (b.kind === 'relation.divided-chords-unequal') for (const [o, a, c] of [b.first, b.second]) pairs.push([o, a], [o, c], [a, c]);
        const facts: Claim[] = [];
        for (const entry of view.facts) {
          if (!view.spend()) return;
          const c = entry.claim;
          if (
            (b.kind === 'relation.divided-chords-unequal' || b.kind === 'relation.equidistant-axis') &&
            (c.kind === 'equal-length' || c.kind === 'unequal-length')
          )
            facts.push(c);
          if (b.kind === 'relation.isosceles-nonorthogonal' && (c.kind === 'equal-length' || c.kind === 'length-less')) facts.push(c);
          if (c.kind === 'length-sq' && pairs.some((l) => sameLine(c.segment, l))) facts.push(c);
          if (
            b.kind === 'relation.divided-chords-unequal' &&
            c.kind === 'division' &&
            [...b.firstChord, ...b.secondChord].includes(c.point)
          )
            facts.push(c);
          if (
            b.kind === 'relation.scaled-lengths-unequal' &&
            (c.kind === 'directed-scale' || c.kind === 'equal-directed-segments') &&
            (directedScaleValue(c, b.first, b.reference) !== null || directedScaleValue(c, b.second, b.reference) !== null)
          )
            facts.push(c);
        }
        if (b.kind === 'relation.divided-chords-unequal')
          for (const triangle of [b.first, b.second]) {
            const c = view.lookup({ kind: 'noncollinear', triangle });
            if (!c) return;
            facts.push(c);
          }
        if (b.kind === 'relation.hypotenuse-comparison')
          for (const c of [
            { kind: 'noncollinear', triangle: [b.at, b.first, b.second] },
            { kind: 'orthogonal-directions', first: [b.at, b.first], second: [b.at, b.second] },
          ] as Claim[]) {
            const actual = view.lookup(c);
            if (!actual) return;
            facts.push(actual);
          }
        if (b.kind === 'relation.isosceles-nonorthogonal') {
          const actual = view.lookup({ kind: 'noncollinear', triangle: b.triangle });
          if (!actual) return;
          facts.push(actual);
        }
        if (b.kind === 'relation.plane-nonorthogonal')
          for (const c of unique([
            { kind: 'orthogonal-directions', first: b.normal, second: b.reference },
            nonorthogonal(b.normal, b.witness),
            { kind: 'not-parallel-directions', first: b.reference, second: b.target },
            contained(b.reference, b.plane),
            contained(b.target, b.plane),
            contained(b.witness, b.plane),
          ])) {
            const actual = view.lookup(c);
            if (!actual) return;
            facts.push(actual);
          }
        if (b.kind === 'relation.nonorthogonal-transfer')
          for (const c of [nonorthogonal(b.reference, b.second), parallel(b.first, b.reference)]) {
            const actual = view.lookup(c);
            if (!actual) return;
            facts.push(actual);
          }
        const alternatives: Claim[][] = [facts];
        if (b.kind === 'relation.divided-chords-unequal' || b.kind === 'relation.equidistant-axis') {
          alternatives.push(facts.filter((c) => c.kind !== 'equal-length' && c.kind !== 'unequal-length'));
          alternatives.push(facts.filter((c) => c.kind !== 'length-sq'));
        }
        if (b.kind === 'relation.scaled-lengths-unequal') {
          const scales = facts.filter(
            (c): c is Extract<Claim, { kind: 'directed-scale' | 'equal-directed-segments' }> =>
              c.kind === 'directed-scale' || c.kind === 'equal-directed-segments',
          );
          for (const x of scales.filter((c) => directedScaleValue(c, b.first, b.reference) !== null))
            for (const y of scales.filter((c) => directedScaleValue(c, b.second, b.reference) !== null)) {
              if (!view.spend()) return;
              alternatives.push(unique([x, y]));
            }
        }
        const emitted = new Set<string>();
        for (const available of alternatives) {
          const selected = definition.hypotheses(view.snapshot, binding, available);
          if (!selected) continue;
          const key = selected.map(factKey).join('\0');
          if (emitted.has(key)) continue;
          emitted.add(key);
          yield selected;
        }
      },
    },
  });
}
export const pythagorasExclusion = qualitativeRule({
  id: 'relation.pythagoras-exclusion',
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  *bindings(v) {
    yield* requested(v, 'relation.pythagoras-exclusion');
  },
  hypotheses(_s, b, f) {
    const x = length(f, [b.at, b.a]),
      y = length(f, [b.at, b.b]),
      z = length(f, [b.a, b.b]);
    return x && y && z && !radEq(radAdd(x.value, y.value), z.value) ? unique([x, y, z]) : null;
  },
  conclude: (_s, b) => result(nonorthogonal([b.at, b.a], [b.at, b.b])),
});
export const equidistantAxis = qualitativeRule({
  id: 'relation.equidistant-axis',
  backwardKinds: ['orthogonal-directions'],
  *backward(view) {
    if (view.goal.kind !== 'orthogonal-directions') return;
    const { first, second } = view.goal;
    if (new Set([...first, ...second]).size !== 4 || !view.spend()) return;
    for (const [axis, ends] of [
      [first, second],
      [second, first],
    ] as const) {
      if (
        !axis.every((point) => {
          const a = direction(view.snapshot, [point, ends[0]]);
          const b = direction(view.snapshot, [point, ends[1]]);
          return a && b && radEq(vLenSq(a), vLenSq(b));
        })
      )
        continue;
      yield {
        binding: { kind: 'relation.equidistant-axis', axis, ends },
        premises: axis.flatMap((point) => ends.map((end): ClaimPattern => ({ kind: 'length-sq', segment: [point, end] }))),
        conditions: [],
      };
      // Both orientations ask for the same four lengths when both pairs are equidistant.
      return;
    }
  },
  family: 'stereometry',
  chapter: 'perpendicularity',
  cost: 1,
  print: 'step',
  *bindings(v) {
    yield* requested(v, 'relation.equidistant-axis');
  },
  hypotheses(s, b, f) {
    if (!direction(s, b.axis) || !direction(s, b.ends)) return null;
    const relations = b.axis.map((p) => findClaim(f, 'equal-length', (c) => samePair(c, [p, b.ends[0]], [p, b.ends[1]])));
    if (relations.every(Boolean)) return unique(relations.map((c) => c!));
    const pairs = b.axis.map((p) => [length(f, [p, b.ends[0]]), length(f, [p, b.ends[1]])]);
    return pairs.every(([x, y]) => x && y && radEq(x.value, y.value)) ? unique(pairs.flat().map((c) => c!)) : null;
  },
  conclude: (_s, b) => result({ kind: 'orthogonal-directions', first: b.axis, second: b.ends }),
});
export const planeNonorthogonal = qualitativeRule({
  id: 'relation.plane-nonorthogonal',
  family: 'stereometry',
  chapter: 'perpendicularity',
  cost: 1,
  print: 'step',
  *bindings(v) {
    yield* requested(v, 'relation.plane-nonorthogonal');
  },
  hypotheses(_s, b) {
    return unique([
      { kind: 'orthogonal-directions', first: b.normal, second: b.reference },
      nonorthogonal(b.normal, b.witness),
      { kind: 'not-parallel-directions', first: b.reference, second: b.target },
      contained(b.reference, b.plane),
      contained(b.target, b.plane),
      contained(b.witness, b.plane),
    ]);
  },
  conclude: (_s, b) => result(nonorthogonal(b.normal, b.target)),
});
const nonorthogonalTransfer = qualitativeRule({
  id: 'relation.nonorthogonal-transfer',
  family: 'stereometry',
  chapter: 'parallelism',
  cost: 1,
  print: 'step',
  *bindings(v) {
    yield* requested(v, 'relation.nonorthogonal-transfer');
  },
  hypotheses: (_s, b) => [nonorthogonal(b.reference, b.second), parallel(b.first, b.reference)],
  conclude: (_s, b) => result(nonorthogonal(b.first, b.second)),
});
/** Cosine-law elimination compares corresponding divided chords without measuring either chord. */
export const dividedChordsUnequal = qualitativeRule({
  id: 'relation.divided-chords-unequal',
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 3,
  print: 'step',
  *bindings(v) {
    yield* requested(v, 'relation.divided-chords-unequal');
  },
  hypotheses(_s, b, f) {
    const equal = (a: LineRef, c: LineRef): Claim[] | null =>
      sameLine(a, c)
        ? []
        : (() => {
            const e = findClaim(f, 'equal-length', (q) => samePair(q, a, c));
            return e ? [e] : null;
          })();
    const comparison = findClaim(f, 'unequal-length', (q) => samePair(q, [b.first[0], b.first[1]], [b.second[0], b.second[1]]));
    const identities = [
      equal([b.first[0], b.first[1]], [b.first[0], b.first[2]]),
      equal([b.second[0], b.second[1]], [b.second[0], b.second[2]]),
      equal([b.first[1], b.first[2]], [b.second[1], b.second[2]]),
    ];
    if (comparison && identities.every(Boolean)) {
      const divisions = [b.first, b.second].flatMap(([o, a, c], i) =>
        (i === 0 ? b.firstChord : b.secondChord).map((p, j) =>
          findClaim(f, 'division', (q) => q.point === p && sameLine([q.a, q.b], [o, j === 0 ? a : c])),
        ),
      );
      if (divisions.some((d) => !d)) return null;
      const shares = divisions.map((d, i) => (d!.a === (i < 2 ? b.first[0] : b.second[0]) ? d!.t : radSub(RAD_ONE, d!.t)));
      if (
        !shares.every((t) => radSign(t) > 0 && radSign(radSub(RAD_ONE, t)) > 0) ||
        !radEq(shares[0], shares[2]) ||
        !radEq(shares[1], shares[3]) ||
        radEq(shares[0], shares[1])
      )
        return null;
      return unique([
        ...divisions.map((d) => d!),
        ...identities.flatMap((x) => x!),
        comparison,
        { kind: 'noncollinear', triangle: b.first },
        { kind: 'noncollinear', triangle: b.second },
      ]);
    }
    const rows = [b.first, b.second].map(([o, a, c], i) => {
      const chord = i === 0 ? b.firstChord : b.secondChord;
      const d = chord.map((p, j) => findClaim(f, 'division', (q) => q.point === p && sameLine([q.a, q.b], [o, j === 0 ? a : c])));
      const t = d.map((q) => q && (q.a === o ? q.t : radSub(RAD_ONE, q.t)));
      return { d, t, x: length(f, [o, a]), y: length(f, [o, c]), z: length(f, [a, c]) };
    });
    const [a, c] = rows;
    if (
      rows.some(
        (r) =>
          !r.x ||
          !r.y ||
          !r.z ||
          !r.d.every(Boolean) ||
          !r.t.every((t) => t && radSign(t) > 0 && radSign(radSub(RAD_ONE, t)) > 0) ||
          !radEq(r.x!.value, r.y!.value),
      )
    )
      return null;
    if (
      !radEq(a.t[0]!, c.t[0]!) ||
      !radEq(a.t[1]!, c.t[1]!) ||
      radEq(a.t[0]!, a.t[1]!) ||
      !radEq(a.z!.value, c.z!.value) ||
      radEq(a.x!.value, c.x!.value)
    )
      return null;
    return unique([
      ...rows.flatMap((r) => [...r.d.map((q) => q!), r.x!, r.y!, r.z!]),
      { kind: 'noncollinear', triangle: b.first },
      { kind: 'noncollinear', triangle: b.second },
    ]);
  },
  conclude: (_s, b) => result({ kind: 'unequal-length', first: b.firstChord, second: b.secondChord }),
});
export const hypotenuseComparison = qualitativeRule({
  id: 'relation.hypotenuse-comparison',
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 2,
  print: 'step',
  *bindings(v) {
    yield* requested(v, 'relation.hypotenuse-comparison');
  },
  hypotheses(_s, b, f) {
    const leg = length(f, [b.at, b.first]),
      reference = length(f, b.reference);
    return leg && reference && radSign(radSub(leg.value, reference.value)) >= 0
      ? unique([
          { kind: 'noncollinear', triangle: [b.at, b.first, b.second] },
          { kind: 'orthogonal-directions', first: [b.at, b.first], second: [b.at, b.second] },
          leg,
          reference,
        ])
      : null;
  },
  conclude: (_s, b) =>
    result(
      { kind: 'length-less', first: b.reference, second: [b.first, b.second] },
      { kind: 'unequal-length', first: b.reference, second: [b.first, b.second] },
    ),
});
export const isoscelesNonorthogonal = qualitativeRule({
  id: 'relation.isosceles-nonorthogonal',
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  *bindings(v) {
    yield* requested(v, 'relation.isosceles-nonorthogonal');
  },
  hypotheses(_s, b) {
    const [o, a, c] = b.triangle;
    if (!b.triangle.includes(b.vertex)) return null;
    return [
      { kind: 'noncollinear', triangle: b.triangle },
      { kind: 'equal-length', first: [o, a], second: [o, c] },
      ...(b.vertex === o ? [{ kind: 'length-less' as const, first: [a, c] as LineRef, second: [o, a] as LineRef }] : []),
    ];
  },
  conclude: (_s, b) => {
    const [a, c] = b.triangle.filter((p) => p !== b.vertex);
    return result(nonorthogonal([b.vertex, a], [b.vertex, c]));
  },
});
export const scaledLengthsUnequal = qualitativeRule({
  id: 'relation.scaled-lengths-unequal',
  family: 'planimetry',
  chapter: 'parallelism',
  cost: 1,
  print: 'step',
  theorem: { backwardFacts: ['directed-scale', 'equal-directed-segments'] },
  backwardKinds: ['unequal-length'],
  *backward(view) {
    const goal = view.goal;
    if (goal.kind !== 'unequal-length') return;
    const seen = new Set<string>();
    // A checked scale of one segment names the line both are measured against: the Thales scale of a side of a section.
    for (const claim of [...(view.factsOfKind?.('directed-scale') ?? []), ...(view.factsOfKind?.('equal-directed-segments') ?? [])]) {
      if (claim.kind !== 'directed-scale' && claim.kind !== 'equal-directed-segments') continue;
      for (const [read, other] of [
        [goal.first, goal.second],
        [goal.second, goal.first],
      ] as const)
        for (const reference of [claim.first, claim.second]) {
          if (!view.spend()) return;
          if (sameLine(reference, goal.first) || sameLine(reference, goal.second)) continue;
          const known = directedScaleValue(claim, read, reference),
            scale = known && modelScale(view.snapshot, other, reference);
          if (!known || !scale || radEq(radAbs(known), radAbs(scale))) continue;
          const key = stableKey(canonicalLine(reference));
          if (seen.has(key)) continue;
          seen.add(key);
          const open: ClaimPattern = { kind: 'directed-scale', first: other, second: reference, scale };
          yield {
            binding: { kind: 'relation.scaled-lengths-unequal', first: goal.first, second: goal.second, reference },
            premises: read === goal.first ? [claim, open] : [open, claim],
            conditions: [],
          };
        }
    }
  },
  *bindings(v) {
    yield* requested(v, 'relation.scaled-lengths-unequal');
  },
  hypotheses(s, b, f) {
    if (!direction(s, b.reference)) return null;
    const read = (line: LineRef) =>
      f.find(
        (c) => (c.kind === 'directed-scale' || c.kind === 'equal-directed-segments') && directedScaleValue(c, line, b.reference) !== null,
      );
    const first = read(b.first),
      second = read(b.second);
    if (!first || !second) return null;
    const x = directedScaleValue(first as Extract<Claim, { kind: 'directed-scale' | 'equal-directed-segments' }>, b.first, b.reference)!,
      y = directedScaleValue(second as Extract<Claim, { kind: 'directed-scale' | 'equal-directed-segments' }>, b.second, b.reference)!;
    return !radIsZero(x) && !radIsZero(y) && !radEq(radAbs(x), radAbs(y)) ? unique([first, second]) : null;
  },
  conclude: (_s, b) => result({ kind: 'unequal-length', first: b.first, second: b.second }),
});
export const QUALITATIVE_RELATION_RULES = [
  hypotenuseComparison,
  isoscelesNonorthogonal,
  scaledLengthsUnequal,
  pythagorasExclusion,
  equidistantAxis,
  planeNonorthogonal,
  nonorthogonalTransfer,
  dividedChordsUnequal,
] as const;
