/** Standalone checked rule composition; production activation belongs to the outer dispatch. */
import type { RuleRegistry } from '../claim/types';
import { METRIC_RULES } from '../rules/metricRegistry';
import { ELEMENTARY_METRIC_RULES } from '../rules/elementaryMetric';
import { parallelOnLine } from '../rules/angleMetric';
import { TRANSLATION_RULES } from '../rules/translation';
import { definitionOctahedron } from '../rules/definitionOctahedron';
import { regularCentralAngle, regularChord } from '../rules/regularPolygon';
import { perpendicularPlanes, perpendicularPlaneSection, perpendicularThree } from '../rules/angleProjection';
import { DISTANCE_READING_RULES } from '../rules/distanceReadings';
import { DIVISION_PAIR_RULES } from '../rules/divisionPair';
import { pyramidFaceApothem } from '../rules/pyramidDimensions';

/** Activation is a parent-owned gate after the focused family integration checks. */
export const POINT_LINE_ACTIVATION_ENABLED: boolean = true;

const composed: RuleRegistry = [
  ...METRIC_RULES,
  pyramidFaceApothem,
  ...ELEMENTARY_METRIC_RULES,
  parallelOnLine,
  ...TRANSLATION_RULES,
  definitionOctahedron,
  regularCentralAngle,
  regularChord,
  perpendicularPlanes,
  perpendicularPlaneSection,
  perpendicularThree,
  ...DISTANCE_READING_RULES,
  ...DIVISION_PAIR_RULES,
];
const unique = new Map(composed.map((rule) => [rule.id, rule]));
for (const rule of composed) if (unique.get(rule.id) !== rule) throw new Error(`Conflicting point-line rule implementation: ${rule.id}`);
export const POINT_LINE_RULES: RuleRegistry = Object.freeze([...unique.values()]);
