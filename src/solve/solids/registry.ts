/** Actual shared theorem objects; activation belongs to the future public seam. */
import type { RuleRegistry } from '../claim/types';
import { METRIC_RULES } from '../rules/metricRegistry';
import { SECTION_SHAPE_RULES } from '../rules/sectionShapes';
import { SECTION_AREA_RULES } from '../rules/sectionAreas';
import { SECTION_INCIDENCE_RULES } from '../rules/sectionIncidence';
import { SOLID_RULES as SOLID_LEAVES } from '../rules/solids';
import { SOLID_MEASURE_RULES } from '../rules/solidMeasures';
import { perpendicularThree } from '../rules/angleProjection';
import { NATIVE_SOLID_PROPERTY_RULES } from '../rules/nativeSolidProperties';
import { MEASURE_RULES } from '../measures/registry';

export function composeSolidRules(...families: readonly RuleRegistry[]): RuleRegistry {
  const unique = new Map<string, RuleRegistry[number]>();
  for (const rule of families.flat()) {
    const previous = unique.get(rule.id);
    if (previous && previous !== rule) throw Error(`Conflicting solid rule implementation: ${rule.id}`);
    unique.set(rule.id, rule);
  }
  return Object.freeze([...unique.values()]);
}
export const SOLID_RULES = composeSolidRules(
  METRIC_RULES,
  SECTION_INCIDENCE_RULES,
  SECTION_SHAPE_RULES,
  SOLID_MEASURE_RULES,
  SECTION_AREA_RULES,
  SOLID_LEAVES,
  MEASURE_RULES,
  NATIVE_SOLID_PROPERTY_RULES,
  [perpendicularThree],
);

/** Public activation of the whole-solid families. */
export const SOLID_ACTIVATION_ENABLED: boolean = true;
