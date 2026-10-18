import { METRIC_COMPLETION_REFERENCES } from './references.metric-completion';
import { ROUND_REFERENCES } from './references.round';
import { SEGMENT_PLANE_REFERENCES } from './references.segment-plane';
import { CONSTRUCTION_REFERENCES } from './references.constructions';
import { RELATION_REFERENCES } from './references.relations';
import { ANGLE_REFERENCES } from './references.angles';
import { DISTANCE_COMPLETION_REFERENCES, DISTANCE_REFERENCES } from './references.distances';
import { SECTION_REFERENCES } from './references.sections';
import { MEASURE_REFERENCES } from './references.measures';
export const EXPANDED_REFERENCES = [
  ...DISTANCE_REFERENCES,
  ...ANGLE_REFERENCES,
  ...SECTION_REFERENCES,
  ...MEASURE_REFERENCES,
  ...RELATION_REFERENCES,
  ...CONSTRUCTION_REFERENCES,
  ...SEGMENT_PLANE_REFERENCES,
  ...METRIC_COMPLETION_REFERENCES,
  ...ROUND_REFERENCES,
  ...DISTANCE_COMPLETION_REFERENCES,
];
