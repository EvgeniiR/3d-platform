/** Offline same-pool comparison. Production neither captures nor double-formats these candidates. */
import type { CompetitionPool } from '../claim/competition';
import { compare, immutable, stableKey } from '../claim/identity';
import { replay } from '../claim/replay';
import { checkedTeachingQuality, scoreTeachingQuality, type TeachingQuality, type TeachingWeights } from '../claim/teachingQuality';
import { NOTE_BUDGET, type Solution } from '../types';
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
export function compareTeachingPool(pool: CompetitionPool, weights: TeachingWeights): readonly TeachingPoolRecord[] {
  return immutable(
    pool.candidates.map((candidate) => {
      const base = { plan: candidate.plan.id, snapshot: candidate.plan.snapshot.id, root: candidate.candidate.root };
      const checked = replay(
        candidate.plan.snapshot,
        candidate.candidate,
        candidate.store,
        pool.registry,
        candidate.limits,
        pool.authority,
        { context: pool.context, goalPolicy: candidate.plan.goalPolicy },
      );
      if (!checked.ok) return { ...base, status: 'replay-rejected' as const, reason: checked.error };
      let solution: Solution;
      try {
        if (!candidate.finalize) throw Error('Missing real final formatter');
        const result = candidate.finalize() as { solution?: Solution; publish?: () => Solution };
        const formatted = result?.publish?.() ?? result?.solution;
        if (!formatted) throw Error('Missing final solution');
        solution = formatted;
        if (!solution?.steps.length || solution.steps.some((step) => !step.note || step.note.length > NOTE_BUDGET || !step.cues.length))
          throw Error('Incomplete or unreadable final solution');
      } catch (error) {
        return { ...base, status: 'format-rejected' as const, reason: String(error) };
      }
      try {
        const teaching = checkedTeachingQuality(candidate.plan.snapshot, checked.proof, pool.registry);
        return {
          ...base,
          status: 'publishable' as const,
          control: checked.proof.quality!.cost,
          teaching,
          score: scoreTeachingQuality(teaching, weights),
          solution,
          presentationSignature: stableKey(solution),
        };
      } catch (error) {
        return {
          ...base,
          status: 'publishable' as const,
          control: checked.proof.quality!.cost,
          solution,
          score: null,
          reason: 'Feature audit failed: ' + String(error),
        };
      }
    }),
  );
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
