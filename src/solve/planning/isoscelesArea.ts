import { radEq } from '../../math/rad';
import { vLenSq, vSub } from '../../math/vec3';
import type { Triple } from '../claim/types';
import { resolvePoint } from '../claim/truth';
import { MetricSpine, lengthDemand as length } from './metricDemands';
import { planarAltitude } from './planeProjection';

/** The vertex whose two sides are equal (exact positions decide the candidate only; the proof proves the equality). */
export function isoscelesApex(s: MetricSpine, triangle: Triple): string | null {
  const points = triangle.map((point) => resolvePoint(s.snapshot, point));
  if (points.some((point) => !point)) return null;
  const side = (i: number, j: number) => vLenSq(vSub(points[i]!, points[j]!));
  // An equilateral triangle has its own formula.
  if (radEq(side(0, 1), side(1, 2)) && radEq(side(1, 2), side(2, 0))) return null;
  return triangle.find((_, at) => radEq(side(at, (at + 1) % 3), side(at, (at + 2) % 3))) ?? null;
}

/**
 * Half the base times the altitude for a triangle with equal sides at `vertex`: the midpoint of the base is the foot
 * of the altitude (the median of an isosceles triangle), whose length the isosceles-altitude theorem gives.
 */
export function appendIsoscelesBaseAltitudeArea(s: MetricSpine, triangle: Triple, vertex: string): boolean {
  const [a, b] = triangle.filter((point) => point !== vertex);
  return (
    s.commitValue(
      (t) => {
        const altitude = planarAltitude(t, vertex, [a, b]);
        if (!altitude || !t.ensureLength(a, b)) return null;
        t.add({ kind: 'area.base-altitude', triangle, vertex, foot: altitude.foot }, [length(a, b), ...altitude.premises]);
        return true;
      },
      { supported: true },
    ) !== null
  );
}
