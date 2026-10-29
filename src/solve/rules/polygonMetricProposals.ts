/** Exact coordinates screen possible metric roles only; these values never enter checked evidence. */
import { radDiv, radFromInt } from '../../math/rad';
import { vCross, vLenSq, vSub } from '../../math/vec3';
import { resolvePoint } from '../claim/truth';
import type { Claim, ClaimPattern, ProofSnapshot, Triple } from '../claim/types';

export function polygonMetricProposals(
  snapshot: ProofSnapshot,
  points: readonly string[],
  triangles: readonly Triple[],
  spend: () => boolean,
): readonly Claim[] {
  const facts: Claim[] = [];
  for (let first = 0; first < points.length; first++)
    for (let second = first + 1; second < points.length; second++) {
      if (!spend()) return facts;
      const a = resolvePoint(snapshot, points[first]),
        b = resolvePoint(snapshot, points[second]);
      if (a && b) facts.push({ kind: 'length-sq', segment: [points[first], points[second]], value: vLenSq(vSub(b, a)) });
    }
  for (const triangle of triangles) {
    if (!spend()) return facts;
    const [a, b, c] = triangle.map((point) => resolvePoint(snapshot, point));
    if (a && b && c)
      facts.push({ kind: 'triangle-area-sq', triangle, value: radDiv(vLenSq(vCross(vSub(b, a), vSub(c, a))), radFromInt(4))! });
  }
  return facts;
}

export function openPolygonMetric(claim: Claim): ClaimPattern {
  if (claim.kind === 'length-sq') return { kind: 'length-sq', segment: claim.segment };
  if (claim.kind === 'triangle-area-sq') return { kind: 'triangle-area-sq', triangle: claim.triangle };
  return claim;
}
