/** Original-rule versions are bounded data; only the registered version grants replay authority. */
export const MAX_RULE_REVISION = 65_535;
export function validRuleRevision(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 && value <= MAX_RULE_REVISION;
}
