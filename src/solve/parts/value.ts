/** Match exact ordered bodies; the ratio result is unsquared. */
import { RAD_ZERO, radSign } from '../../math/rad';
import { canonicalSurfaceTerms, factKey, stableKey } from '../claim/identity';
import type { Claim } from '../claim/types';
import type { PartQuestion, PartValue } from './types';

export function requestedPartValue(question: PartQuestion, claim: Claim): PartValue | null {
  if (question.kind === 'polyhedron-kind') {
    const wanted = stableKey(question.body.vertices);
    if (claim.kind === 'polyhedron-kind')
      return question.named.family === 'regular-tetrahedron' &&
        claim.value === 'regular-tetrahedron' &&
        stableKey([...claim.vertices].sort()) === wanted
        ? { family: 'regular-tetrahedron', n: 4 }
        : null;
    const family = claim.kind === 'prism-body' ? 'prism' : 'pyramid';
    const corners = claim.kind === 'prism-body' || claim.kind === 'pyramid-body' ? claim.base : null;
    const vertices =
      claim.kind === 'prism-body' ? [...claim.base, ...claim.top] : claim.kind === 'pyramid-body' ? [...claim.base, claim.apex] : [];
    return corners && family === question.named.family && corners.length === question.named.n && stableKey([...vertices].sort()) === wanted
      ? { family, n: corners.length }
      : null;
  }
  if (
    question.kind === 'solid-volume' &&
    claim.kind === 'polyhedron-volume-sq' &&
    radSign(claim.value) > 0 &&
    factKey({ ...claim, value: RAD_ZERO }) === factKey({ kind: 'polyhedron-volume-sq', vertices: question.body.vertices, value: RAD_ZERO })
  )
    return { squared: claim.value };
  if (
    question.kind === 'solid-surface-area' &&
    claim.kind === 'solid-surface-area' &&
    factKey({ ...claim, terms: [] }) === factKey({ kind: 'solid-surface-area', vertices: question.body.vertices, terms: [] })
  ) {
    const terms = canonicalSurfaceTerms(claim.terms);
    return terms?.length ? { terms } : null;
  }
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
