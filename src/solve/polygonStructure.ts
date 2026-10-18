/** Exact contour identities shared by coordinate area and solid consumers. */
import { polygonAreaVector } from '../geometry/section';
import { radEq, radFromInt, radIsZero, radSign } from '../math/rad';
import { type V3, vCentroid, vCross, vDot, vEq, vLenSq, vScale, vSub } from '../math/vec3';

export type PolygonStructure =
  | { readonly kind: 'parallelogram'; readonly first: V3; readonly second: V3; readonly cross: V3; readonly sum: V3 }
  | {
      readonly kind: 'equal-central-triangles';
      readonly center: V3;
      readonly first: V3;
      readonly second: V3;
      readonly radiusSquared: ReturnType<typeof vLenSq>;
      readonly sideSquared: ReturnType<typeof vLenSq>;
      readonly cross: V3;
      readonly sum: V3;
      readonly count: number;
    };

/** Recognition never replaces the contour: winding, planarity and the final vector are checked independently. */
export function polygonStructure(polygon: readonly V3[]): PolygonStructure | null {
  if (polygon.length < 4 || polygon.length > 40) return null;
  const sum = polygonAreaVector(polygon);
  if (radIsZero(vLenSq(sum))) return null;
  if (polygon.some((p, i) => polygon.findIndex((q) => vEq(p, q)) !== i || !radIsZero(vDot(vSub(p, polygon[0]), sum)))) return null;
  for (let i = 0; i < polygon.length; i++) {
    const side = vSub(polygon[(i + 1) % polygon.length], polygon[i]);
    if (polygon.some((p) => radSign(vDot(vCross(side, vSub(p, polygon[i])), sum)) < 0)) return null;
  }
  if (polygon.length === 4) {
    const [a, b, c, d] = polygon;
    const first = vSub(b, a),
      second = vSub(d, a);
    if (vEq(first, vSub(c, d)) && vEq(second, vSub(c, b))) {
      const cross = vCross(first, second);
      if (vEq(sum, vScale(cross, radFromInt(2)))) return { kind: 'parallelogram', first, second, cross, sum };
    }
  }
  const center = vCentroid(polygon);
  const radii = polygon.map((point) => vSub(point, center));
  const first = radii[0],
    second = radii[1],
    cross = vCross(first, second);
  const radiusSquared = vLenSq(first),
    sideSquared = vLenSq(vSub(polygon[1], polygon[0]));
  if (radIsZero(radiusSquared) || radIsZero(sideSquared)) return null;
  for (let i = 0; i < polygon.length; i++) {
    const next = (i + 1) % polygon.length;
    // SSS gives equal central triangle areas; positive turns and the fan oracle fix orientation and completeness.
    if (!radEq(vLenSq(radii[i]), radiusSquared) || !radEq(vLenSq(vSub(polygon[next], polygon[i])), sideSquared)) return null;
    if (radSign(vDot(vCross(radii[i], radii[next]), sum)) <= 0) return null;
  }
  if (!vEq(sum, vScale(cross, radFromInt(polygon.length)))) return null;
  return { kind: 'equal-central-triangles', center, first, second, radiusSquared, sideSquared, cross, sum, count: polygon.length };
}
