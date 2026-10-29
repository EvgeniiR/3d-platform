/**
 * The shared complete-proof teaching objective (D-100): one factory and one plan-aware rating cache for every family
 * adapter. Rating reads only checked mathematics (plan, goal obligations, snapshot, replayed proof, registry, context)
 * and never a rendering; presentability is decided afterwards, in rank order, by the adapter's one finalization.
 */
import { factKey, stableKey } from './identity';
import { proofContext } from './policy';
import {
  checkedTeachingQuality,
  scoreTeachingQuality,
  TEACHING_WEIGHTS,
  TeachingEligibilityError,
  type TeachingQuality,
  type TeachingWeights,
} from './teachingQuality';
import type {
  CompleteProofObjective,
  GoalProofPolicy,
  IncompleteMeasurementPolicy,
  ObjectiveMeasurement,
  ObjectivePlan,
  ObjectiveRating,
  ObjectiveRejection,
  ProofContext,
  ProofSnapshot,
  ReplayedProof,
  RuleRegistry,
} from './types';

export const TEACHING_OBJECTIVE_VERSION = 'teaching-work-v5';

/** The part of a competing plan that owns a candidate's goal and presentation obligations. */
export interface TeachingObjectivePlan {
  readonly id: string;
  readonly snapshot: ProofSnapshot;
  readonly goalPolicy?: GoalProofPolicy;
  readonly requiredChapters?: readonly string[];
}
export interface TeachingObjectiveSetup {
  /** Defaults to the shared production weights; a family profile is introduced only by controlled evidence. */
  readonly weights?: TeachingWeights;
  readonly context: ProofContext;
  /** The full registry of the competition: ratings never depend on which engine, or which focused subset, asked. */
  readonly registry: RuleRegistry;
  readonly plans: readonly TeachingObjectivePlan[];
  /** What a pool does when some eligible candidate has work the ledger cannot price. Defaults to the whole pool on control. */
  readonly incomplete?: IncompleteMeasurementPolicy;
  /** A candidate the caller cannot publish (for example one without a trace certificate) is ineligible, never the winner. */
  readonly admits?: (plan: TeachingObjectivePlan, proof: ReplayedProof) => boolean;
}

/**
 * A fact derived a second time by another application (the same diagonal from either end) prints a repeated card but adds
 * no idea or arithmetic to the ledger; it only breaks ties against the proof that derives it once.
 */
export function repeatedFactApplications(proof: ReplayedProof): number {
  const seen = new Set<string>();
  let repeated = 0;
  for (const app of proof.applications) {
    const keys = app.outputs.map(factKey);
    if (keys.length && keys.every((fact) => seen.has(fact))) repeated++;
    keys.forEach((fact) => seen.add(fact));
  }
  return repeated;
}
/** Offset that orders unpriced candidates after every priced one under the `measured-first` policy. */
export const UNMEASURED_TIER = 1e9;

export function teachingObjective(setup: TeachingObjectiveSetup): CompleteProofObjective {
  const weights = setup.weights ?? TEACHING_WEIGHTS;
  const context = proofContext(setup.context);
  const plans = new Map(setup.plans.map((plan) => [plan.id, plan]));
  if (plans.size !== setup.plans.length) throw Error('Competing plans need distinct identities');
  // Everything that decides a rating except the candidate itself; part of every cache key, so that a rating can
  // never be reused for another registry, context, weight vector, plan or goal obligation.
  const environment = stableKey([
    TEACHING_OBJECTIVE_VERSION,
    weights,
    context,
    setup.registry.map((rule) => [rule.id, rule.revision, rule.cost, rule.family, rule.chapter, rule.print]),
  ]);
  const planIdentity = new Map(
    setup.plans.map((plan) => [
      plan.id,
      stableKey([plan.id, plan.snapshot.id, plan.goalPolicy?.id ?? null, plan.requiredChapters ?? null]),
    ]),
  );
  const policy = setup.incomplete ?? 'control-pool';
  // Pure memo retention is independent of examined work: eviction may rerate a candidate, never prune one.
  const ratings = new Map<string, ObjectiveRating | ObjectiveRejection>();
  const ratingSizes = new Map<string, number>();
  const ratingBytesLimit = 1024 * 1024;
  let ratingBytes = 0;
  const unknown = new Set<string>();
  let measured = 0,
    unmeasured = 0,
    rejected = 0;
  const rate = (plan: ObjectivePlan, proof: ReplayedProof): ObjectiveRating => {
    const owner = plans.get(plan.id);
    // The plan, not its snapshot, owns the goal, cycle and presentation obligations of a candidate.
    if (!owner || owner.snapshot.id !== plan.snapshot.id) throw Error('The candidate belongs to no competing plan');
    if (stableKey(proof.context) !== stableKey(context)) throw Error('The candidate was checked in another proof context');
    if (setup.admits && !setup.admits(owner, proof)) throw Error('Not admitted by the caller');
    let quality: TeachingQuality;
    try {
      quality = checkedTeachingQuality(plan.snapshot, proof, setup.registry);
    } catch (error) {
      // Ineligibility is a property of the candidate; a feature audit that cannot complete only leaves it unpriced.
      if (error instanceof TeachingEligibilityError) throw error;
      unknown.add('audit-failed');
      return {
        cost: UNMEASURED_TIER + (proof.quality?.cost ?? proof.cost) + repeatedFactApplications(proof),
        signature: proof.root.fact,
        measured: false,
        unknown: ['audit-failed'],
      };
    }
    const score = scoreTeachingQuality(quality, weights);
    if (score) return { cost: score.score + repeatedFactApplications(proof), signature: quality.signature, measured: true };
    quality.unknown.forEach((item) => unknown.add(item));
    return {
      cost: UNMEASURED_TIER + (proof.quality?.cost ?? proof.cost) + repeatedFactApplications(proof),
      signature: quality.signature,
      measured: false,
      unknown: quality.unknown,
    };
  };
  return {
    id: TEACHING_OBJECTIVE_VERSION,
    incomplete: policy,
    measurement: (): ObjectiveMeasurement => ({
      rated: measured + unmeasured,
      measured,
      unmeasured,
      rejected,
      unknown: [...unknown].sort(),
    }),
    rank(plan, proof) {
      const key = stableKey([environment, planIdentity.get(plan.id) ?? plan.id, plan.snapshot.id, proof.snapshot, proof.root]);
      const known = ratings.get(key);
      if (known) return known;
      let rating: ObjectiveRating | ObjectiveRejection;
      try {
        rating = rate(plan, proof);
        if (rating.measured) measured++;
        else unmeasured++;
      } catch (error) {
        rating = { rejected: String(error) };
        rejected++;
      }
      const bytes = 2 * (key.length + stableKey(rating).length) + 64;
      if (bytes <= ratingBytesLimit) {
        while (ratingBytes + bytes > ratingBytesLimit && ratings.size) {
          const oldest = ratings.keys().next().value!;
          ratingBytes -= ratingSizes.get(oldest)!;
          ratings.delete(oldest);
          ratingSizes.delete(oldest);
        }
        ratings.set(key, rating);
        ratingSizes.set(key, bytes);
        ratingBytes += bytes;
      }
      return rating;
    },
  };
}
