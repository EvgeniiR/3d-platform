/**
 * How much of a vessel the liquid fills, read from the geometry like every other relation of bodies (D-013).
 *
 * A part in the colour of water that lies inside a bigger solid is a liquid level: a cylinder on the same axis
 * and radius, a frustum of the cone it stands in, the cone with the same apex, or a polyhedron inside the
 * figure. The share is exact; for a round vessel it is a ratio of lengths along the axis, with no π in it.
 * The readout sits behind the closed reveal (D-059) next to the other measures.
 */

import { RAD_ONE, radDiv, radEq, radMul, radSign, radSub, type Rad } from '../math/rad';
import type { MeasureScale } from '../math/dimension';
import { vDot, vEq, vLenSq, vSub, type V3 } from '../math/vec3';
import { tr } from '../i18n/messages';
import { type BodyHost, figureHull, similaritiesOf } from './bodyRelations';
import { resolveBodies, type BodyGeometry } from './bodies';
import { type Measurement, ratioText } from './measures';
import { resolvedPolyhedraOf } from './polyhedra';
import { measuresOfPolyhedron } from './polyhedronMeasures';
import { resolveScene } from './resolveScene';
import type { Scene } from './types';

export interface Filling {
  part: BodyHost;
  whole: BodyHost;
  /** The volume of the liquid over the volume of the vessel, exact. */
  share: Rad;
}

/** Where `point` stands on the axis from `from` to `to`, as a share of its length: 0 at `from`, 1 at `to`; null off the axis. */
function alongAxis(from: V3, to: V3, point: V3): Rad | null {
  const axis = vSub(to, from);
  const arm = vSub(point, from);
  const t = radDiv(vDot(arm, axis), vLenSq(axis));
  if (t === null) return null;
  // On the axis: the arm is that share of the axis, both ways.
  const onAxis = radEq(vLenSq(arm), radMul(radMul(t, t), vLenSq(axis)));
  return onAxis ? t : null;
}

const between = (t: Rad): boolean => radSign(t) > 0 && radSign(radSub(RAD_ONE, t)) > 0;

function cylinderFilling(
  part: Extract<BodyGeometry, { kind: 'cylinder' }>,
  whole: Extract<BodyGeometry, { kind: 'cylinder' }>,
): Rad | null {
  if (!radEq(part.radiusSq, whole.radiusSq)) return null;
  const [a, b] = [alongAxis(whole.base, whole.top, part.base), alongAxis(whole.base, whole.top, part.top)];
  if (a === null || b === null || radSign(radSub(a, RAD_ONE)) > 0 || radSign(radSub(b, RAD_ONE)) > 0 || radSign(a) < 0 || radSign(b) < 0)
    return null;
  const gap = radSub(b, a);
  const share = radSign(gap) < 0 ? radSub(a, b) : gap;
  return radSign(radSub(RAD_ONE, share)) > 0 && radSign(share) > 0 ? share : null;
}

/** A frustum on the base of a cone: one minus the cube of the share of the height that is left above it. */
function frustumFilling(part: Extract<BodyGeometry, { kind: 'frustum' }>, whole: Extract<BodyGeometry, { kind: 'cone' }>): Rad | null {
  if (!vEq(part.base, whole.base) || !radEq(part.radiusSq, whole.radiusSq)) return null;
  const t = alongAxis(whole.base, whole.apex, part.top);
  if (t === null || !between(t)) return null;
  const left = radSub(RAD_ONE, t);
  if (!radEq(part.topRadiusSq, radMul(radMul(left, left), whole.radiusSq))) return null;
  return radSub(RAD_ONE, radMul(radMul(left, left), left));
}

/** Every liquid level of the scene: the water-coloured parts that lie in a vessel, with the share each fills. */
export function fillings(scene: Scene): Filling[] {
  const found: Filling[] = [];
  const resolved = resolveBodies(scene, resolveScene(scene));
  for (const part of resolved) {
    if (part.color !== 'water' || !part.geometry) continue;
    for (const other of resolved) {
      if (other.id === part.id || !other.geometry) continue;
      const [p, w] = [part.geometry, other.geometry];
      let share: Rad | null = null;
      if (p.kind === 'cylinder' && w.kind === 'cylinder') share = cylinderFilling(p, w);
      else if (p.kind === 'frustum' && w.kind === 'cone') share = frustumFilling(p, w);
      if (share !== null) found.push({ part: { kind: 'body', id: part.id }, whole: { kind: 'body', id: other.id }, share });
    }
    // A cone with the apex of a cone and its axis is a similar part: the share is the cube of the ratio of heights.
    if (part.geometry.kind === 'cone') {
      for (const similarity of similaritiesOf(scene, { kind: 'body', id: part.id })) {
        if (similarity.part.kind === 'body' && similarity.part.id === part.id) {
          found.push({ part: similarity.part, whole: similarity.whole, share: radMul(radMul(similarity.k, similarity.k), similarity.k) });
        }
      }
    }
  }
  const hull = figureHull(scene);
  const whole = hull ? measuresOfPolyhedron(hull.faces.map((face) => face.positions)) : null;
  if (whole) {
    for (const part of resolvedPolyhedraOf(scene)) {
      if (scene.polyhedra.find((item) => item.id === part.id)?.color !== 'water' || part.error !== null || part.faces.length === 0)
        continue;
      const measured = measuresOfPolyhedron(part.faces.map((face) => face.positions));
      const share = measured ? radDiv(measured.volume, whole.volume) : null;
      if (share !== null && radSign(share) > 0 && radSign(radSub(RAD_ONE, share)) > 0) {
        found.push({ part: { kind: 'polyhedron', id: part.id }, whole: { kind: 'figure' }, share });
      }
    }
  }
  return found;
}

/** The share the host is filled to, or the one it fills; the first liquid level it takes part in. */
export function fillingRows(scene: Scene, host: BodyHost, scale: MeasureScale): Measurement[] {
  const same = (a: BodyHost, b: BodyHost): boolean => a.kind === b.kind && (a.kind === 'figure' || (b.kind !== 'figure' && a.id === b.id));
  const filling = fillings(scene).find((item) => same(item.part, host) || same(item.whole, host));
  return filling ? [{ label: tr('Доля объёма, занятая жидкостью'), value: ratioText(filling.share, scale) }] : [];
}
