/** Small independent reference hull: supporting planes and exact oriented facet fans.
 * No production hull, classification, section, measure, or expected-answer oracle is used.
 */
import { RAD_ZERO, radAdd, radNeg, radSign, type Rad } from '../../math/rad';
import { vCentroid, vCross, vDot, vEq, vIsZero, vSub, vTriple, type V3 } from '../../math/vec3';
import { div, need, q } from './references.geometry';

export function referenceHull(
  ids: readonly string[],
  points: Readonly<Record<string, V3>>,
): { readonly volume: Rad; readonly faces: readonly (readonly string[])[] } {
  if (ids.length < 4 || ids.length > 40 || new Set(ids).size !== ids.length) throw new Error('Invalid selected vertex set');
  const p = ids.map((id) => need(points[id], `missing selected point ${id}`));
  if (p.some((a, i) => p.some((b, j) => i !== j && vEq(a, b)))) throw new Error('Coincident selected vertices');
  const facets = new Map<string, { indices: number[]; normal: V3 }>();
  for (let i = 0; i < p.length; i++)
    for (let j = i + 1; j < p.length; j++)
      for (let k = j + 1; k < p.length; k++) {
        const normal = vCross(vSub(p[j], p[i]), vSub(p[k], p[i]));
        if (vIsZero(normal)) continue;
        const sides = p.map((v) => radSign(vDot(normal, vSub(v, p[i]))));
        if (sides.every((s) => s === 0) || (sides.some((s) => s > 0) && sides.some((s) => s < 0))) continue;
        const indices = sides.flatMap((s, at) => (s === 0 ? [at] : []));
        facets.set(indices.join(','), {
          indices,
          normal: sides.some((s) => s > 0) ? { x: radNeg(normal.x), y: radNeg(normal.y), z: radNeg(normal.z) } : normal,
        });
      }
  if (facets.size < 4) throw new Error('Selected points do not span a solid');
  const center = vCentroid(p),
    faces: string[][] = [],
    used = new Set<number>();
  let sixVolume = RAD_ZERO;
  for (const { indices, normal } of facets.values()) {
    const next = new Map<number, number>();
    for (const a of indices)
      for (const b of indices)
        if (a !== b && indices.every((c) => c === a || c === b || radSign(vDot(vCross(vSub(p[b], p[a]), vSub(p[c], p[a])), normal)) > 0)) {
          if (next.has(a)) throw new Error('Non-convex reference facet');
          next.set(a, b);
        }
    // All selected points must be extreme: an interior/edge/face point may not silently disappear.
    if (next.size !== indices.length) throw new Error('Non-extreme selected point');
    const cycle = [indices[0]];
    while (cycle.length < indices.length) {
      const after = need(next.get(cycle[cycle.length - 1]), 'open facet');
      if (cycle.includes(after)) throw new Error('Broken facet cycle');
      cycle.push(after);
    }
    if (next.get(cycle[cycle.length - 1]) !== cycle[0]) throw new Error('Open facet cycle');
    cycle.forEach((i) => used.add(i));
    faces.push(cycle.map((i) => ids[i]));
    for (let i = 1; i + 1 < cycle.length; i++) {
      const determinant = vTriple(vSub(p[cycle[0]], center), vSub(p[cycle[i]], center), vSub(p[cycle[i + 1]], center));
      if (radSign(determinant) <= 0) throw new Error('Invalid outward facet');
      sixVolume = radAdd(sixVolume, determinant);
    }
  }
  if (used.size !== ids.length) throw new Error('Interior selected point');
  return { volume: div(sixVolume, q(6)), faces };
}
