/** Standalone assembly; production dispatch and activation remain with the caller. */
import type { RuleRegistry } from '../claim/types';
import { ANGLE_RULES } from '../angles/registry';
import { POINT_LINE_RULES } from '../pointLine/registry';
import { SKEW_DISTANCE_RULES } from '../rules/skewDistance';
import { SECTION_SHAPE_RULES } from '../rules/sectionShapes';
import { parallelTransitive, regularParallelChords } from '../rules/parallelProperties';
import { sectionNoncollinearArea, sectionNonparallel } from '../rules/sectionIncidence';
import { pyramidFaceApothem, requestedPyramidFaceApothem } from '../rules/pyramidDimensions';

export const SKEW_ACTIVATION_ENABLED: boolean = true;

const composed: RuleRegistry = [
  ...ANGLE_RULES.map((rule) => (rule === requestedPyramidFaceApothem ? pyramidFaceApothem : rule)),
  ...POINT_LINE_RULES,
  ...SECTION_SHAPE_RULES,
  ...SKEW_DISTANCE_RULES,
  regularParallelChords,
  parallelTransitive,
  sectionNoncollinearArea,
  sectionNonparallel,
];
const unique = new Map<string, RuleRegistry[number]>();
for (const rule of composed) {
  const previous = unique.get(rule.id);
  if (previous && previous !== rule) throw new Error(`Conflicting skew rule implementation: ${rule.id}`);
  unique.set(rule.id, rule);
}
export const SKEW_RULES: RuleRegistry = Object.freeze([...unique.values()]);
