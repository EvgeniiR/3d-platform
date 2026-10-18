/** The bounded regular-template coordinate construction, independently repeated in replay. */
import { RAD_ZERO, radDiv, radFromInt, radMul } from '../../math/rad';
import { parseExact } from '../../math/parse';
import { v3, vAdd, vSub } from '../../math/vec3';
import type { Rad } from '../../math/rad';
import type { V3 } from '../../math/vec3';

export interface CoordinateRegularSource {
  readonly kind: 'prism' | 'pyramid';
  readonly n: 3 | 4;
  readonly origin: 'vertex' | 'center';
  readonly side: Rad;
  readonly height: Rad;
}
/** This is a theorem construction from side and height, never a resolved coordinate premise. */
export function coordinateRegularTable(source: CoordinateRegularSource): { base: readonly V3[]; center: V3; vertices: readonly V3[] } {
  const { side: a, height: h } = source;
  const half = radDiv(a, radFromInt(2))!;
  const altitude = radMul(half, parseExact('sqrt(3)'));
  const zero = v3(RAD_ZERO, RAD_ZERO, RAD_ZERO);
  let base =
    source.kind === 'prism'
      ? [zero, v3(a, RAD_ZERO, RAD_ZERO), v3(half, altitude, RAD_ZERO)]
      : [zero, v3(a, RAD_ZERO, RAD_ZERO), v3(a, a, RAD_ZERO), v3(RAD_ZERO, a, RAD_ZERO)];
  let center = v3(half, source.kind === 'prism' ? radDiv(altitude, radFromInt(3))! : half, RAD_ZERO);
  let upper = source.kind === 'prism' ? base.map((p) => vAdd(p, v3(RAD_ZERO, RAD_ZERO, h))) : [vAdd(center, v3(RAD_ZERO, RAD_ZERO, h))];
  if (source.origin === 'center') {
    base = base.map((p) => vSub(p, center));
    upper = upper.map((p) => vSub(p, center));
    center = zero;
  }
  return { base, center, vertices: [...base, ...upper] };
}
