/**
 * Tiered competition: primary plans (recipes and techniques) compete first, `goal.*` fallbacks only when no primary plan
 * publishes. The policy is off in every family until a family's grid shows its fallbacks winning only where no structural
 * argument exists (PD-1); the grid's `--no-tier` audit forces it off everywhere to list the questions whose winner differs.
 */
import { compete, type CompetitionRequest, type CompetitionResult } from '../../claim/competition';
import type { SchoolContinuationPolicy } from '../../claim/schoolRenderPlanTypes';
import { planTier } from './legacy';

export type TierFamily = 'angles' | 'pointLine' | 'pointPlane' | 'skew' | 'positions' | 'perpendicular' | 'measures';

/** The production setting; flipping a family is a reviewed, separate step. */
export const TIERING: Readonly<Record<TierFamily, boolean>> = Object.freeze({
  angles: false,
  pointLine: false,
  pointPlane: false,
  skew: false,
  positions: false,
  perpendicular: false,
  measures: false,
});

let scoped: ((family: TierFamily) => boolean) | undefined;
/** Engineering seam: a scoped replacement of the setting (the grid's `--no-tier`, tests), never a production input. */
export function withTiering<T>(enabled: (family: TierFamily) => boolean, run: () => T): T {
  const outer = scoped;
  scoped = enabled;
  try {
    return run();
  } finally {
    scoped = outer;
  }
}
export const tieringEnabled = (family: TierFamily): boolean => (scoped ?? ((f: TierFamily) => TIERING[f]))(family);

/**
 * `compete` for a family. With tiering off, or when one tier is empty, it is `compete`. Otherwise the primary plans compete
 * alone; a proved result publishes, else the fallbacks compete alone and publish if they prove, and the primary result
 * stands as the refusal (the precedent is skew's projection pass).
 */
export function competeTiered<Value>(family: TierFamily, request: CompetitionRequest<Value>): CompetitionResult<Value>;
export function competeTiered<Value>(
  family: TierFamily,
  request: CompetitionRequest<Value, SchoolContinuationPolicy | undefined>,
): ReturnType<typeof compete<Value>>;
export function competeTiered<Value>(family: TierFamily, request: CompetitionRequest<Value, SchoolContinuationPolicy | undefined>) {
  if (!tieringEnabled(family) || request.finite) return compete<Value>(request);
  const primary = request.plans.filter((plan) => planTier(plan.id) === 'primary'),
    fallback = request.plans.filter((plan) => planTier(plan.id) === 'fallback');
  if (!primary.length || !fallback.length) return compete<Value>(request);
  const first = compete<Value>({ ...request, plans: primary });
  if (first.status === 'proved') return first;
  const second = compete<Value>({ ...request, plans: fallback });
  return second.status === 'proved' ? second : first;
}
