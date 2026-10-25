/** The distance of a point to a plane is the perpendicular to the foot the figure already has. */
import type { PointId } from '../../claim/types';
import { lengthDemand, type MetricSpine } from '../metricDemands';
import { footOnPlane } from './distanceSupport';

/** The foot is an index point: `foot(P, plane)` is derivable and its length is known. */
export function buildFootDistance(s: MetricSpine, point: PointId, plane: string): boolean {
  const foot = footOnPlane(s, point, plane);
  if (!foot || foot === point || !s.ensureLength(point, foot)) return false;
  s.add({ kind: 'distance.from-foot', point, foot, plane }, [{ kind: 'foot-plane', point, foot, plane }, lengthDemand(point, foot)]);
  return true;
}
