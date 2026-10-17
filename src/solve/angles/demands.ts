/** Compatibility boundary for existing angle plans; the focus implementation is shared. */
import { focusRules } from '../planning/focus';
import type { RuleRegistry } from '../claim/types';
import type { PreparedAnglePlan } from './types';

export function focusAngleRules(prepared: PreparedAnglePlan, registry: RuleRegistry): RuleRegistry {
  return focusRules(prepared.snapshot, prepared.recipe.demands, registry, prepared.recipe.ruleIds);
}
