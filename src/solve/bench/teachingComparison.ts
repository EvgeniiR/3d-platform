/** Offline same-pool comparison. Production neither captures nor double-formats these candidates. */
import type { CompetitionPool } from '../claim/competition';
import { compare, immutable } from '../claim/identity';
import { scoreTeachingQuality, type TeachingQuality } from '../claim/teachingQuality';
import { type Solution } from '../types';
export interface TeachingPoolRecord {
  readonly plan: string;
  readonly snapshot: string;
  readonly root: CompetitionPool['candidates'][number]['candidate']['root'];
  readonly status: 'publishable' | 'replay-rejected' | 'format-rejected';
  readonly reason?: string;
  readonly control?: number;
  readonly teaching?: TeachingQuality;
  readonly score?: ReturnType<typeof scoreTeachingQuality>;
  readonly solution?: Solution;
  readonly presentationSignature?: string;
}

/** An incomplete model never becomes a zero-cost contender. This only orders the measured subpool. */
export function teachingPoolOrder(records: readonly TeachingPoolRecord[]): readonly TeachingPoolRecord[] {
  return records
    .filter(
      (record) =>
        record.status === 'publishable' &&
        record.score !== null &&
        record.score !== undefined &&
        record.teaching?.status === 'measured' &&
        !record.teaching.unknown.length,
    )
    .sort((a, b) => a.score!.score - b.score!.score || compare(a.teaching!.signature, b.teaching!.signature));
}
export interface TeachingPreference {
  readonly id: string;
  readonly structuralFamily: string;
  readonly membership: 'calibration' | 'held-out';
  /** Exact checked proof signatures; altered proofs invalidate a review. */
  readonly first: string;
  readonly second: string;
  readonly preferred: 'first' | 'second' | 'equal';
  readonly firstPresentation?: string;
  readonly secondPresentation?: string;
  readonly review: {
    readonly status: 'pending' | 'teacher-reviewed' | 'agent-reviewed';
    readonly reviewer?: string;
    readonly reviewedAt?: string;
    readonly evidence?: string;
    readonly rationale?: string;
  };
}
/** Attributable agent assessment is accepted only under an explicitly authorized review policy. */
export function teachingPromotionGate(
  records: readonly TeachingPoolRecord[],
  preferences: readonly TeachingPreference[],
  policy: { readonly authorizedAgentReview?: boolean } = {},
): {
  readonly ready: boolean;
  readonly reasons: readonly string[];
  readonly comparisons: readonly { readonly id: string; readonly agrees: boolean | null }[];
} {
  const reasons = new Set<string>(),
    signatures = new Map(records.filter((r) => r.status === 'publishable' && r.teaching).map((r) => [r.teaching!.signature, r]));
  if (!records.length) reasons.add('empty-candidate-pool');
  if (records.some((r) => r.status === 'replay-rejected')) reasons.add('independent-replay-rejection');
  if (records.some((r) => r.status === 'format-rejected' && !r.reason)) reasons.add('missing-rejection-disposition');
  if (records.some((r) => r.status === 'publishable' && (!r.score || r.teaching?.status !== 'measured' || r.teaching.unknown.length)))
    reasons.add('incomplete-feature-accounting');
  const calibrated = new Set<string>(),
    heldOut = new Set<string>(),
    calibrationProofs = new Set<string>(),
    heldOutProofs = new Set<string>();
  const comparisons = preferences.map((preference) => {
    const a = signatures.get(preference.first),
      b = signatures.get(preference.second);
    if (preference.first === preference.second || !a?.score || !b?.score) {
      reasons.add('stale-or-unmeasured-preference');
      return { id: preference.id, agrees: null };
    }
    if (
      !a.presentationSignature ||
      !b.presentationSignature ||
      preference.firstPresentation !== a.presentationSignature ||
      preference.secondPresentation !== b.presentationSignature
    ) {
      reasons.add('stale-or-missing-presentation-review');
      return { id: preference.id, agrees: null };
    }
    if (
      !(
        preference.review.status === 'teacher-reviewed' ||
        (policy.authorizedAgentReview === true &&
          preference.review.status === 'agent-reviewed' &&
          preference.review.evidence?.trim() &&
          preference.review.rationale?.trim())
      ) ||
      !preference.review.reviewer?.trim() ||
      !preference.review.reviewedAt ||
      !Number.isFinite(Date.parse(preference.review.reviewedAt))
    ) {
      reasons.add('missing-teacher-review');
      return { id: preference.id, agrees: null };
    }
    (preference.membership === 'calibration' ? calibrated : heldOut).add(preference.structuralFamily);
    const reviewedProofs = preference.membership === 'calibration' ? calibrationProofs : heldOutProofs;
    reviewedProofs.add(preference.first);
    reviewedProofs.add(preference.second);
    const predicted = a.score.score === b.score.score ? 'equal' : a.score.score < b.score.score ? 'first' : 'second';
    const agrees = predicted === preference.preferred;
    if (!agrees) reasons.add('teacher-preference-disagreement');
    return { id: preference.id, agrees };
  });
  if (!calibrated.size) reasons.add('no-reviewed-calibration');
  if (!heldOut.size) reasons.add('no-reviewed-structural-holdout');
  if ([...heldOutProofs].some((signature) => calibrationProofs.has(signature))) reasons.add('held-out-proof-leakage');
  if ([...heldOut].some((family) => calibrated.has(family))) reasons.add('structural-holdout-leakage');
  return immutable({ ready: !reasons.size, reasons: [...reasons].sort(), comparisons });
}
