/** Match exact ordered bodies; the ratio result is unsquared. */
import { RAD_ZERO, radSign } from '../../math/rad';
import { factKey } from '../claim/identity';
import type { Claim } from '../claim/types';
import type { PartQuestion, PartValue } from './types';

export function requestedPartValue(question: PartQuestion, claim: Claim): PartValue | null {
  if (
    question.kind === 'solid-volume' &&
    claim.kind === 'polyhedron-volume-sq' &&
    radSign(claim.value) > 0 &&
    factKey({ ...claim, value: RAD_ZERO }) === factKey({ kind: 'polyhedron-volume-sq', vertices: question.body.vertices, value: RAD_ZERO })
  )
    return { squared: claim.value };
  if (
    question.kind === 'solid-volume-ratio' &&
    claim.kind === 'volume-ratio' &&
    radSign(claim.value) > 0 &&
    factKey({ ...claim, value: RAD_ZERO }) ===
      factKey({ kind: 'volume-ratio', numerator: question.numerator.vertices, denominator: question.denominator.vertices, value: RAD_ZERO })
  )
    return { ratio: claim.value };
  return null;
}
