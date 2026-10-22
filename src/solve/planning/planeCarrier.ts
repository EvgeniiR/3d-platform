/**
 * The plane through three authored points that all divide the rays of one apex at the same directed share is the
 * homothetic image (centre the apex, ratio the share) of the plane through the three ray ends, so it is parallel
 * to that reference plane. This module only recognises that carrier from the points' own definitions; consumers
 * prove the parallelism and everything built on it by theorem requests (`section.thales-converse` for each pair of
 * rays, then the plane directions). Coordinates reject degenerate candidates and never supply a premise.
 */
import { RAD_ONE, radEq, radIsZero, radSub, type Rad } from '../../math/rad';
import { vCross, vDot, vIsZero, vSub } from '../../math/vec3';
import { compare } from '../claim/identity';
import { planeTriple } from '../claim/planes';
import { resolvePoint } from '../claim/truth';
import type { PointId, ProofSnapshot, Triple } from '../claim/types';
import type { ClaimDemand } from './demandTypes';
import { MetricSpine } from './metricDemands';

export interface HomotheticRay {
  /** The point of the carrier plane, authored on the ray. */
  readonly through: PointId;
  /** The other end of the ray, which belongs to the reference plane. */
  readonly image: PointId;
  /** The authored division, exactly as the point's definition states it. */
  readonly division: Extract<ClaimDemand, { kind: 'division' }>;
}
export interface HomotheticCarrier {
  readonly plane: string;
  readonly apex: PointId;
  /** Directed share of every ray from the apex: through = apex + share * (image - apex). */
  readonly share: Rad;
  /** In the order of the carrier plane's triple. */
  readonly rays: readonly [HomotheticRay, HomotheticRay, HomotheticRay];
  /** The ray ends in the same order; their plane is parallel to the carrier. */
  readonly reference: Triple;
}

/** The homothety form of the plane `plane`, or null when its points are not an equal-share section of one apex. */
export function homotheticCarrier(base: ProofSnapshot, plane: string): HomotheticCarrier | null {
  const triple = planeTriple(base, plane);
  if (!triple) return null;
  const spine = new MetricSpine(base);
  const divisions = triple.map((point) => spine.division(point));
  if (divisions.some((d) => !d)) return null;
  const ends = divisions.map((d) => [d!.a, d!.b]);
  const apex = ends[0].find((candidate) => ends.every((pair) => pair.includes(candidate)));
  if (!apex) return null;
  const rays = triple.map((through, at) => {
    const d = divisions[at]!;
    return { through, image: d.a === apex ? d.b : d.a, division: d, share: d.a === apex ? d.t : radSub(RAD_ONE, d.t) };
  });
  const share = rays[0].share;
  if (rays.some((ray) => !radEq(ray.share, share)) || radIsZero(share) || radEq(share, RAD_ONE)) return null;
  const images = rays.map((ray) => ray.image);
  if (new Set([apex, ...images, ...triple]).size !== 7 || triple.some((point) => point === apex)) return null;
  // The reference triangle must span a plane that misses the apex (positions only reject a degenerate candidate).
  const [p, q, r, a] = [...images, apex].map((id) => resolvePoint(base, id));
  if (!p || !q || !r || !a) return null;
  const normal = vCross(vSub(q, p), vSub(r, p));
  if (vIsZero(normal) || radIsZero(vDot(normal, vSub(a, p)))) return null;
  return {
    plane,
    apex,
    share,
    rays: rays.map(({ through, image, division }) => ({ through, image, division })) as unknown as HomotheticCarrier['rays'],
    reference: images as unknown as Triple,
  };
}

/** Every plane of the snapshot that has the homothety form, in a stable order. */
export function homotheticCarriers(base: ProofSnapshot): readonly HomotheticCarrier[] {
  return Object.keys(base.planes)
    .sort(compare)
    .flatMap((plane) => {
      const carrier = homotheticCarrier(base, plane);
      return carrier ? [carrier] : [];
    });
}
