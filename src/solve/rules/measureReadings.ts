import { incrementalMeasures } from './incrementalMeasures';
/** Zero-cost readings retain their actual metric or directed-relation premises. */
import { RAD_ONE, radDiv, radEq, radIsZero, radSign, radSquare, radSub } from '../../math/rad';
import { stableKey } from '../claim/identity';
import type { Claim, ClaimPattern, LineRef, ProofSnapshot, RuleRegistry, RuleView } from '../claim/types';
import { definitionWitnesses } from '../definitions/declarations';
import { direction, findClaim, makeRule, result, sameLine } from './pilotIncidence';
import { directedScaleValue } from './sectionRatios';

const validLine = (line: LineRef) =>
  Array.isArray(line) && line.length === 2 && line.every((point) => typeof point === 'string' && point.length > 0) && line[0] !== line[1];

/** Hints select attempts only; no binding or value is inferred from unrelated lengths. */
function* requestedPairs(view: RuleView) {
  const seen = new Set<string>();
  for (const pair of view.requestedLengthRatios ?? []) {
    if (!view.spend()) return;
    if (!validLine(pair.numerator) || !validLine(pair.denominator)) continue;
    const key = stableKey(pair);
    if (seen.has(key)) continue;
    seen.add(key);
    yield pair;
  }
}

export const measureRatioLengths = makeRule({
  id: 'measure.ratio-lengths',
  theorem: {
    inverse: incrementalMeasures,
    outputKinds: ['length-ratio-sq'],
    reads: ['length-sq'],
    outputs: (binding) => [{ kind: 'length-ratio-sq', numerator: binding.numerator, denominator: binding.denominator }],
    dependencies: (binding) => ({ points: [...binding.numerator, ...binding.denominator], planes: [] }),
  },
  family: 'formula',
  chapter: 'foundations',
  cost: 0,
  print: 'step',
  *bindings(view) {
    for (const pair of requestedPairs(view)) yield { kind: 'measure.ratio-lengths', ...pair };
  },
  hypotheses(snapshot, { numerator, denominator }, facts) {
    if (!validLine(numerator) || !validLine(denominator) || !direction(snapshot, numerator) || !direction(snapshot, denominator))
      return null;
    const first = findClaim(facts, 'length-sq', (claim) => sameLine(claim.segment, numerator) && radSign(claim.value) > 0);
    const second = findClaim(facts, 'length-sq', (claim) => sameLine(claim.segment, denominator) && radSign(claim.value) > 0);
    return first && second ? [first, second] : null;
  },
  conclude(_snapshot, { numerator, denominator }, premises) {
    const [first, second] = premises;
    if (first.kind !== 'length-sq' || second.kind !== 'length-sq') return null;
    const value = radDiv(first.value, second.value);
    return value && radSign(value) > 0 ? result({ kind: 'length-ratio-sq', numerator, denominator, value }) : null;
  },
});

/** The scale of the segment between two authored shares of one apex and the chord of their ends: the converse of Thales reads it. */
function equalSharesScale(
  snapshot: ProofSnapshot,
  inner: LineRef,
  outer: LineRef,
): Extract<ClaimPattern, { kind: 'directed-scale' }> | null {
  const shares = (point: string) => {
    const record = snapshot.points[point];
    return record
      ? definitionWitnesses(point, record.definition).filter((claim) => claim.kind === 'division' && claim.point === point)
      : [];
  };
  for (const left of shares(inner[0]) as Extract<Claim, { kind: 'division' }>[])
    for (const right of shares(inner[1]) as Extract<Claim, { kind: 'division' }>[]) {
      const apex = [left.a, left.b].find((point) => [right.a, right.b].includes(point));
      if (!apex) continue;
      const [a, t] = left.a === apex ? [left.b, left.t] : [left.a, radSub(RAD_ONE, left.t)],
        [b, u] = right.a === apex ? [right.b, right.t] : [right.a, radSub(RAD_ONE, right.t)];
      if (a !== b && sameLine([a, b], outer) && radEq(t, u) && !radIsZero(t))
        return { kind: 'directed-scale', first: inner, second: [a, b], scale: t };
    }
  return null;
}

export const measureRatioScale = makeRule({
  id: 'measure.ratio-scale',
  backwardKinds: ['length-ratio-sq'],
  // Two shares of one apex close a ratio at once; in the first scan this precedes the admissions that wake the forward rules.
  *backward(view) {
    if (!view.early || view.goal.kind !== 'length-ratio-sq') return;
    const { numerator, denominator } = view.goal;
    const scale = equalSharesScale(view.snapshot, numerator, denominator) ?? equalSharesScale(view.snapshot, denominator, numerator);
    if (scale && view.spend())
      yield { binding: { kind: 'measure.ratio-scale', numerator, denominator }, premises: [scale], conditions: [] };
  },
  theorem: {
    backwardEarly: true,
    outputKinds: ['length-ratio-sq'],
    reads: ['directed-scale', 'equal-directed-segments', 'division'],
    outputs: (binding) => [{ kind: 'length-ratio-sq', numerator: binding.numerator, denominator: binding.denominator }],
    dependencies: (binding) => ({ points: [...binding.numerator, ...binding.denominator], planes: [] }),
  },
  family: 'formula',
  chapter: 'foundations',
  cost: 0,
  print: 'step',
  *bindings(view) {
    for (const pair of requestedPairs(view)) yield { kind: 'measure.ratio-scale', ...pair };
  },
  hypotheses(snapshot, { numerator, denominator }, facts) {
    if (!validLine(numerator) || !validLine(denominator) || !direction(snapshot, numerator) || !direction(snapshot, denominator))
      return null;
    const relation = facts.find(
      (claim) =>
        (claim.kind === 'directed-scale' || claim.kind === 'equal-directed-segments') &&
        validLine(claim.first) &&
        validLine(claim.second) &&
        directedScaleValue(claim, numerator, denominator) !== null,
    );
    // Keep the supplied relation itself, including its orientation and ordered carriers.
    return relation ? [relation] : null;
  },
  conclude(_snapshot, { numerator, denominator }, [relation]) {
    if (relation.kind !== 'directed-scale' && relation.kind !== 'equal-directed-segments') return null;
    const scale = directedScaleValue(relation, numerator, denominator);
    return scale ? result({ kind: 'length-ratio-sq', numerator, denominator, value: radSquare(scale) }) : null;
  },
});

export const MEASURE_READING_RULES: RuleRegistry = [measureRatioLengths, measureRatioScale];
