import { radEq } from '../../math/rad';
import { vLenSq, vSub } from '../../math/vec3';
import type { Triple } from '../claim/types';
import { resolvePoint } from '../claim/truth';
import { MetricSpine, lengthDemand as length, orthogonalDemand as orthogonal } from './metricDemands';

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
  const foot = s.addAux({ kind: 'midpoint', a, b }, 'M');
  const division = s.division(foot);
  if (!division || !s.construct(foot) || ![a, b].every((end) => s.ensureLength(vertex, end)) || !s.ensureLength(a, b)) return false;
  s.add({ kind: 'metric.isosceles-altitude', vertex, a, b, midpoint: foot }, [
    division,
    length(vertex, a),
    length(vertex, b),
    length(a, b),
  ]);
  if (!s.membership(foot, { kind: 'line', line: [a, b] })) return false;
  s.add({ kind: 'area.base-altitude', triangle, vertex, foot }, [
    { kind: 'on-line', point: foot, line: [a, b] },
    orthogonal([vertex, foot], [a, b]),
    length(a, b),
    length(vertex, foot),
  ]);
  return true;
}
