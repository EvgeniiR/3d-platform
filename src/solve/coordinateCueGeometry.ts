import { RAD_ONE, radAbs, radCmp, radDiv, radMulRat } from '../math/rad';
import { rat } from '../math/rational';
import { vAdd, vCross, vIsZero, vScale, vSub, type V3 } from '../math/vec3';
import type { Cue } from './types';

/** A normal has arbitrary positive scale. Choose an exact proportional representative
 * of readable size from exact component bounds, without changing its direction.
 */
export function normalPlaneCues(
  anchor: V3,
  directions: readonly [readonly [V3, V3], readonly [V3, V3]],
  label = 'n',
  outline?: V3[],
  showDirections = true,
  selectedNormal?: V3,
): Cue[] {
  const product = vCross(vSub(directions[0][1], directions[0][0]), vSub(directions[1][1], directions[1][0]));
  if (vIsZero(product)) return [];
  const normal = selectedNormal ?? product;
  if (vIsZero(normal) || !vIsZero(vCross(normal, product)))
    throw new Error('Selected normal must be nonzero and perpendicular to the same plane');
  const components = (value: V3) => [value.x, value.y, value.z].map(radAbs);
  const largest = (values: ReturnType<typeof components>) => values.reduce((a, b) => (radCmp(a, b) >= 0 ? a : b));
  const magnitude = largest(components(normal));
  const extent = largest(directions.flatMap(([a, b]) => components(vSub(b, a))));
  // Exact rescaling also handles normals whose raw components underflow the numeric viewport.
  const direction = vScale(normal, radDiv(RAD_ONE, magnitude) ?? RAD_ONE);
  const arrow = vScale(direction, radMulRat(extent, rat(11n, 20n)));
  return [
    { kind: 'plane', plane: { point: anchor, normal: direction }, color: 'aux', ...(outline ? { outline } : {}) },
    ...(showDirections
      ? directions.map(([from, to], index): Cue => ({ kind: 'vector', from, to, color: index ? 'b' : 'a', label: index ? 'v' : 'u' }))
      : []),
    { kind: 'vector', from: anchor, to: vAdd(anchor, arrow), color: 'result', label },
  ];
}
