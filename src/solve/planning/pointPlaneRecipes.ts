/** Reusable native box volume demands; callers keep their own target readings and competition. */
import { planeTriple } from '../claim/planes';
import type { LineRef, Triple } from '../claim/types';
import type { ClaimDemand } from './demandTypes';
import { MetricSpine, metricLine as line, lengthDemand as length, orthogonalDemand as orthogonal } from './metricDemands';

const normal = (carrier: LineRef, plane: string): ClaimDemand => ({ kind: 'line-perp-plane', line: line(...carrier), plane });
const member = (point: string, plane: string): ClaimDemand => ({ kind: 'in-plane', point, plane });
export const BOX_VERTEX_BITS = [
  [0, 0, 0],
  [1, 0, 0],
  [1, 1, 0],
  [0, 1, 0],
  [0, 0, 1],
  [1, 0, 1],
  [1, 1, 1],
  [0, 1, 1],
] as const;

/** Append an independently measured lateral tetrahedron and its point-plane distance reading. */
export function appendBoxLateralVolume(plan: MetricSpine, far: string, plane: string): boolean {
  const figure = plan.base.figure;
  if (figure?.kind !== 'box') return false;
  const vertices = [...figure.bottom, ...figure.top],
    base = planeTriple(plan.snapshot, plane);
  if (!base || !base.every((point) => vertices.includes(point)) || !vertices.includes(far) || base.includes(far)) return false;
  const bits = (point: string) => BOX_VERTEX_BITS[vertices.indexOf(point)];
  const right = (triangle: Triple): string | undefined =>
    triangle.find((point) =>
      triangle
        .filter((other) => other !== point)
        .every((other) => bits(point).filter((value, axis) => value !== bits(other)[axis]).length === 1),
    );
  for (const apex of base) {
    const support = [far, ...base.filter((point) => point !== apex)] as unknown as Triple;
    for (const axis of [0, 1, 2])
      for (const bit of [0, 1]) {
        if (bits(apex)[axis] === bit || !support.every((point) => bits(point)[axis] === bit)) continue;
        const supportPlane = plan.carrier(support),
          footBits = bits(apex).map((value, i) => (i === axis ? bit : value));
        const foot = vertices[BOX_VERTEX_BITS.findIndex((value) => value.every((v, i) => v === footBits[i]))];
        const supportRight = right(support),
          baseRight = right(base);
        if (!supportRight) continue;
        for (const [triangle, rightVertex] of [
          [support, supportRight],
          [base, baseRight],
        ] as const) {
          if (!rightVertex) {
            const [a, b, c] = triangle;
            if (!plan.ensureLength(a, b) || !plan.ensureLength(b, c) || !plan.ensureLength(c, a)) return false;
            // Both genuine area arguments compete inside this one material recipe.
            for (const kind of ['area.equilateral', 'area.heron'] as const)
              plan.add({ kind, triangle }, [length(a, b), length(b, c), length(c, a)]);
            continue;
          }
          const [a, b] = triangle.filter((point) => point !== rightVertex);
          if (!plan.ensureLength(rightVertex, a) || !plan.ensureLength(rightVertex, b)) return false;
          plan.add({ kind: 'area.right-triangle', triangle, rightVertex }, [
            orthogonal([rightVertex, a], [rightVertex, b]),
            length(rightVertex, a),
            length(rightVertex, b),
          ]);
        }
        if (!plan.ensureLength(apex, foot)) return false;
        for (const point of [...support, foot]) if (!plan.membership(point, { kind: 'plane', plane: supportPlane })) return false;
        const tetra = [apex, ...support] as const;
        plan.add({ kind: 'volume.base-height', tetra, apex, base: support, basePlane: supportPlane, foot }, [
          { kind: 'triangle-area-sq', triangle: support },
          ...support.map((point) => member(point, supportPlane)),
          member(foot, supportPlane),
          normal([apex, foot], supportPlane),
          length(apex, foot),
        ]);
        for (const point of base) if (!plan.membership(point, { kind: 'plane', plane })) return false;
        // Match the inverse-volume proposer's carrier order from the actual volume producer.
        const distanceBase = tetra.filter((point) => point !== far) as unknown as Triple;
        plan.add({ kind: 'distance.from-volume', point: far, plane, base: distanceBase }, [
          { kind: 'tetra-volume-sq', tetra: [far, ...base] },
          { kind: 'triangle-area-sq', triangle: base },
          ...distanceBase.map((point) => member(point, plane)),
        ]);
        return true;
      }
  }
  return false;
}
