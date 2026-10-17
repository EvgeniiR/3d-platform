/** Standalone composition; production measure dispatch has a separate activation gate. */
import type { RuleRegistry } from '../claim/types';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import { ELEMENTARY_METRIC_RULES } from '../rules/elementaryMetric';
import { ANGLE_METRIC_RULES } from '../rules/angleMetric';
import { MEASURE_READING_RULES } from '../rules/measureReadings';
import { triangleCentroidMedian } from '../rules/faceCentres';
import { incidenceNoncollinearPlane } from '../rules/incidenceSeparation';
import { positionNativeOutside } from '../rules/positions';

import { sectionThalesConverse, sectionScaleLength } from '../rules/sectionRatios';
import { sectionNativeFace, sectionNoncollinear } from '../rules/sectionIncidence';

export const MEASURE_ACTIVATION_ENABLED: boolean = false;

const unique = new Map<string, RuleRegistry[number]>();
for (const rule of [
  ...POINT_PLANE_RULES,
  ...ELEMENTARY_METRIC_RULES,
  ...ANGLE_METRIC_RULES,
  ...MEASURE_READING_RULES,
  triangleCentroidMedian,
  incidenceNoncollinearPlane,
  positionNativeOutside,
  sectionThalesConverse,
  sectionScaleLength,
  sectionNativeFace,
  sectionNoncollinear,
]) {
  const previous = unique.get(rule.id);
  if (previous && previous !== rule) throw Error(`Conflicting measure rule implementation: ${rule.id}`);
  unique.set(rule.id, rule);
}
export const MEASURE_RULES: RuleRegistry = Object.freeze([...unique.values()]);
