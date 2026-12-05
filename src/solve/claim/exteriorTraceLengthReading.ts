import { RAD_ONE, radAbs, radEq, radMul, radSign, radSquare, radSub } from '../../math/rad';
import { sameLine } from '../rules/pilotIncidence';
import type { SemanticAssertion, SemanticInference } from './semanticExplanationTypes';
import type { Claim, EvidenceRef } from './types';

type Division = Extract<Claim, { kind: 'division' }>;
type Length = Extract<Claim, { kind: 'length-sq' }>;
const signedShare = ({ a, t }: Division, start: string) => (a === start ? t : radSub(RAD_ONE, t));

/** An exterior trace and an interior point of the same side are separated by two adjacent segments. */
export function exteriorTraceSpan(
  inference: SemanticInference,
  inferences: ReadonlyMap<string, SemanticInference>,
  assertions: readonly SemanticAssertion[],
) {
  const binding = inference.binding;
  if (binding.kind !== 'metric.division-length' && binding.kind !== 'metric.division-pair') return;
  const [first, second, whole] = inference.premises;
  const composition = binding.kind === 'metric.division-length' && inferences.get(first.evidence.app);
  if (
    binding.kind === 'metric.division-length' &&
    (first.claim.kind !== 'division' ||
      second.claim.kind !== 'length-sq' ||
      !composition ||
      composition.binding.kind !== 'section.division-solve' ||
      composition.premises.length !== 2)
  )
    return;
  const placements = composition ? composition.premises : [first, second];
  const outer = placements.find(({ evidence }) => inferences.get(evidence.app)?.binding.kind === 'section.menelaus');
  const inner = placements.find((entry) => entry !== outer);
  if (
    outer?.claim.kind !== 'division' ||
    inner?.claim.kind !== 'division' ||
    !sameLine([outer.claim.a, outer.claim.b], [inner.claim.a, inner.claim.b])
  )
    return;
  const point = inner.claim.point;
  const outside = outer.claim.point;
  const near = radSign(outer.claim.t) < 0 ? outer.claim.a : radSign(radSub(RAD_ONE, outer.claim.t)) < 0 ? outer.claim.b : undefined;
  if (!near) return;
  const far = outer.claim.a === near ? outer.claim.b : outer.claim.a;
  if (
    binding.kind === 'metric.division-length' &&
    (binding.point !== point ||
      !sameLine([outside, near], [binding.a, binding.b]) ||
      second.claim.kind !== 'length-sq' ||
      !sameLine(second.claim.segment, [outside, near]))
  )
    return;
  if (binding.kind === 'metric.division-pair' && !sameLine([binding.first, binding.second], [outside, point])) return;
  const outsideShare = signedShare(outer.claim, near);
  const insideShare = signedShare(inner.claim, near);
  if (radSign(insideShare) <= 0 || radSign(radSub(RAD_ONE, insideShare)) <= 0) return;
  const full =
    binding.kind === 'metric.division-pair'
      ? whole?.claim
      : inferences
          .get(second.evidence.app)
          ?.premises.find(({ claim }) => claim.kind === 'length-sq' && sameLine(claim.segment, [near, far]))?.claim;
  const measured = assertions.find(
    ({ claim, evidence }) => evidence.app === inference.owner && claim.kind === 'length-sq' && sameLine(claim.segment, [point, outside]),
  )?.claim;
  if (
    full?.kind !== 'length-sq' ||
    !sameLine(full.segment, [near, far]) ||
    measured?.kind !== 'length-sq' ||
    !radEq(measured.value, radMul(radSquare(radSub(insideShare, outsideShare)), full.value))
  )
    return;
  const firstSquared = radMul(radSquare(outsideShare), full.value);
  if (binding.kind === 'metric.division-length' && (second.claim.kind !== 'length-sq' || !radEq(second.claim.value, firstSquared))) return;
  const matches = (left: EvidenceRef, right: EvidenceRef) => left.app === right.app && left.output === right.output;
  const localPlacement = [...inferences.values()].find(
    ({ binding: rule, premises }) =>
      rule.kind === 'section.division-solve' &&
      rule.target.point === point &&
      sameLine([rule.target.a, rule.target.b], [outside, near]) &&
      premises.length === 2 &&
      [outer, inner].every(({ evidence }) => premises.some((premise) => matches(evidence, premise.evidence))),
  );
  const oldDivision = composition ? first.evidence : localPlacement?.conclusions[0];
  const incidenceOnly =
    oldDivision &&
    [...inferences.values()].every(
      ({ owner, binding: consumer, premises }) =>
        !premises.some(({ evidence }) => matches(evidence, oldDivision)) ||
        owner === inference.owner ||
        (consumer.kind === 'incidence.affine' &&
          consumer.carrier.kind === 'line' &&
          consumer.point === point &&
          sameLine(consumer.carrier.line, [outside, near])),
    );
  return {
    point,
    outside,
    near,
    measured,
    firstSquared,
    secondSquared: radMul(radSquare(insideShare), full.value),
    ...(incidenceOnly ? { oldDivision } : {}),
  };
}

export function exteriorTraceLeg(inference: SemanticInference, inferences: ReadonlyMap<string, SemanticInference>, target: Length) {
  if (inference.binding.kind !== 'metric.division-length') return;
  const [ratio, length] = inference.premises;
  if (
    ratio?.claim.kind !== 'division' ||
    length?.claim.kind !== 'length-sq' ||
    inferences.get(ratio.evidence.app)?.binding.kind !== 'section.menelaus'
  )
    return;
  const outside = ratio.claim.point;
  const near = target.segment.find((point) => point !== outside);
  if (
    !near ||
    !target.segment.includes(outside) ||
    ![ratio.claim.a, ratio.claim.b].includes(near) ||
    !sameLine(length.claim.segment, [ratio.claim.a, ratio.claim.b])
  )
    return;
  const scale = signedShare(ratio.claim, near);
  if (radSign(scale) >= 0 || !radEq(target.value, radMul(radSquare(scale), length.claim.value))) return;
  return { reference: length.claim, factor: radAbs(scale) };
}
