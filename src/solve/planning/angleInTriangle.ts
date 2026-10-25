/** Reading the angle at a vertex of a triangle whose sides the school prover can measure: a right triangle's ratio, else the law of cosines. */
import { radEq } from '../../math/rad';
import { vLenSq, vSub } from '../../math/vec3';
import { compare } from '../claim/identity';
import { resolvePoint } from '../claim/truth';
import { readsByTangent } from '../rules/angleMetric';
import { lengthDemand, metricLine, orthogonalDemand, type MetricSpine } from './metricDemands';

/** Proves the angle at `at` between the rays to `a` and `b`; false when no side of the triangle is derivable. */
export function angleInTriangle(spine: MetricSpine, at: string, a: string, b: string): boolean {
  [a, b] = [a, b].sort(compare);
  if (new Set([at, a, b]).size !== 3) return false;
  if (!spine.noncollinear(at, a, b)) {
    const d = Object.keys(spine.snapshot.points)
      .sort(compare)
      .map((point) => spine.division(point))
      .find((d) => d && [d.point, d.a, d.b].every((point) => [at, a, b].includes(point)));
    if (!d || !spine.construct(d.point)) return false;
    spine.add({ kind: 'angle.rays-directions', at, a, b }, [d]);
    return true;
  }
  let proved = false;
  for (const right of [at, a, b]) {
    const [u, v] = [at, a, b].filter((point) => point !== right).sort(compare);
    if (!spine.orthogonal(metricLine(right, u), metricLine(right, v))) continue;
    if (spine.ensureLength(right, u) && spine.ensureLength(right, v)) {
      // An angle the answer writes with arctg is read from the two legs by its tangent.
      if (readsByTangent(spine.snapshot, at, a, b, right))
        spine.add({ kind: 'angle.right-tangent', at, a, b, right }, [
          orthogonalDemand([right, u], [right, v]),
          lengthDemand(right, u),
          lengthDemand(right, v),
        ]);
      else
        spine.add({ kind: 'angle.right-ratio', at, a, b, right }, [
          orthogonalDemand([right, u], [right, v]),
          lengthDemand(right, u),
          lengthDemand(right, v),
          lengthDemand(u, v),
        ]);
      proved = true;
    }
  }
  if (spine.ensureLength(at, a) && spine.ensureLength(at, b) && spine.ensureLength(a, b)) {
    const [p, q, r] = [at, a, b].map((point) => resolvePoint(spine.snapshot, point)!);
    const equilateral = radEq(vLenSq(vSub(p, q)), vLenSq(vSub(p, r))) && radEq(vLenSq(vSub(p, q)), vLenSq(vSub(q, r)));
    spine.add({ kind: equilateral ? 'angle.equilateral' : 'angle.cosine', at, a, b }, [
      lengthDemand(at, a),
      lengthDemand(at, b),
      lengthDemand(a, b),
    ]);
    proved = true;
  }
  return proved;
}
