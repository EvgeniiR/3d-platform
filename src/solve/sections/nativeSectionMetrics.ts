/** Native triangular and rectangular cuts share checked school metric requests. */
import { factKey, stableKey } from '../claim/identity';
import type { Cycle, LineRef, Square, Triple } from '../claim/types';
import type { ClaimDemand } from '../planning/demandTypes';
import { MetricSpine, lengthDemand as length, metricLine as line, orthogonalDemand as orthogonal } from '../planning/metricDemands';
const sameCycle = (a: Cycle, b: Cycle) => factKey({ kind: 'convex-polygon', cycle: a }) === factKey({ kind: 'convex-polygon', cycle: b });
const convex = (cycle: Cycle): ClaimDemand => ({ kind: 'convex-polygon', cycle });
const on = (point: string, carrier: LineRef): ClaimDemand => ({ kind: 'on-line', point, line: carrier });

/** A hexagonal short diagonal is an altitude at an existing vertex. A diameter is
 * the hypotenuse with that altitude and one side; neither route builds a centre. */
export function appendHexagonChordMetrics(s: MetricSpine, cycle: Cycle, a: string, b: string): boolean {
  // The original regular-metric proposer retains the source ring's traversal.
  // Equivalent section role rotations must request that same semantic binding.
  const figure = s.base.figure;
  if (figure?.kind === 'regular-prism')
    cycle =
      [figure.bottom, figure.top].find((ring) => ring.length === cycle.length && ring.every((point) => cycle.includes(point))) ?? cycle;
  const i = cycle.indexOf(a),
    j = cycle.indexOf(b),
    distance = Math.min((j - i + 6) % 6, (i - j + 6) % 6);
  if (cycle.length !== 6 || i < 0 || j < 0 || !distance) return false;
  if (distance === 1) return s.ensureLength(a, b);
  const short = (foot: string, vertex: string) => {
    const at = cycle.findIndex(
      (p, k) =>
        ((cycle.indexOf(vertex) - k + 6) % 6 === 4 && p === foot) ||
        ((cycle.indexOf(vertex) - k + 6) % 6 === 3 && cycle[(k + 1) % 6] === foot),
    );
    if (at < 0) return false;
    const side = line(cycle[at], cycle[(at + 1) % 6]);
    if (!s.ensureLength(...side) || !s.membership(foot, { kind: 'line', line: side })) return false;
    s.add({ kind: 'regular.side-altitude', cycle, vertex, side, foot }, [
      { kind: 'regular-polygon', cycle },
      length(...side),
      on(foot, side),
    ]);
    return true;
  };
  if (distance === 2) return short(a, b);
  const at = cycle[(i + 2) % 6];
  if (!short(at, a) || !s.ensureLength(at, b)) return false;
  for (const [first, second] of [
    [a, b],
    [b, a],
  ])
    s.add({ kind: 'metric.pythagoras', at, a: first, b: second }, [orthogonal(line(at, a), line(at, b)), length(at, a), length(at, b)]);
  return true;
}

/** Native rectangle properties and adjacent lengths, shared by area and kind goals. */
export function appendNativeRectangleMetrics(s: MetricSpine, cycle: Square, consume?: (cycle: Square) => void): boolean {
  const f = s.base.figure;
  if (!f) return false;
  if (f.kind === 'regular-octahedron') {
    const [a, b, c, d] = f.equator,
      [north, south] = f.poles;
    const square = [f.equator, [north, a, south, c], [north, b, south, d]].find((candidate) => sameCycle(candidate, cycle)) as
      Square | undefined;
    if (!square || !s.ensureLength(square[0], square[1]) || !s.ensureLength(square[1], square[2])) return false;
    consume?.(square);
    return true;
  }
  // At most the eight equivalent rectangle orientations, matching the original
  // directed equality proposer. No coordinate classification or inferred value.
  for (const direction of [cycle, [...cycle].reverse()])
    for (let start = 0; start < 4; start++) {
      const r = [...direction.slice(start), ...direction.slice(0, start)] as unknown as Square;
      const [a, b, c, d] = r;
      s.add({ kind: 'section.parallelogram', cycle: r }, [{ kind: 'equal-directed-segments', first: [a, b], second: [d, c] }]);
      if (!s.orthogonal(line(a, b), line(a, d))) continue;
      for (const [x, y] of [
        [a, b],
        [b, c],
      ]) {
        const ring = f.kind === 'regular-prism' ? [f.bottom, f.top].find((ring) => ring.includes(x) && ring.includes(y)) : undefined;
        if (!(ring ? appendHexagonChordMetrics(s, ring, x, y) : s.ensureLength(x, y))) return false;
      }
      s.add({ kind: 'section.shape', cycle: r, property: 'rectangle' }, [
        convex(r),
        { kind: 'shape', cycle: r, property: 'parallelogram' },
        orthogonal(line(a, b), line(a, d)),
      ]);
      consume?.(r);
    }
  return true;
}

/** A box cut with one authored edge point is measured by right triangles on its
 * incident faces. The endpoint shared by the other two corners is a native foot;
 * the two incident-face lengths need no additional face diagonals. */
export function appendNativeTriangleMetrics(s: MetricSpine, triangle: Triple): boolean {
  const f = s.base.figure;
  if (f?.kind === 'box') {
    const point = triangle.find((p) => s.division(p));
    const d = point && s.division(point);
    if (point && d) {
      const vertices = triangle.filter((p) => p !== point);
      const edges = [f.bottom, f.top, ...f.bottom.map((a, i) => [a, f.bottom[(i + 1) % 4], f.top[(i + 1) % 4], f.top[i]])].flatMap((face) =>
        face.map((p, i) => line(p, face[(i + 1) % 4])),
      );
      const nativeEdge = (a: string, b: string) => edges.some((edge) => stableKey(edge) === stableKey(line(a, b)));
      const foot = [d.a, d.b].find((candidate) => vertices.every((vertex) => nativeEdge(candidate, vertex)));
      if (!foot || !s.construct(point) || !s.ensureLength(vertices[0], vertices[1])) return false;
      return vertices.every((vertex) => s.pythagoras(foot, vertex, point));
    }
  }
  return triangle.every((point, at) => s.ensureLength(point, triangle[(at + 1) % 3]));
}
