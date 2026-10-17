/** Diagnostic aliases only: reference prose and provisional names never authorize a proof. */
import type { RuleId } from '../claim/types';

const REFERENCE_RULE_ALIASES: Readonly<Record<string, readonly RuleId[]>> = Object.freeze({
  'perpendicular-line-plane': Object.freeze(['perpendicular.plane-direction', 'perpendicular.two-directions'] as const),
  pythagoras: Object.freeze(['metric.pythagoras'] as const),
  'altitude-via-area': Object.freeze(['metric.right-triangle-altitude'] as const),
  'distance-scales-along-line': Object.freeze(['distance.affine-scale', 'distance.share-scale'] as const),
});

/** Missing aliases are outside this registry, not evidence of an invalid alternative proof. */
export function referenceRuleAliases(labels: readonly string[]): readonly RuleId[] {
  return [...new Set(labels.flatMap((label) => REFERENCE_RULE_ALIASES[label] ?? []))].sort();
}
