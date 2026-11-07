/** Exact round-body identities, independent of production measurement and section routines. */
import { radAdd, radEq, radIsZero, radMul, radMulRat, radSign, radSqrt, radSquare, radSub, type Rad } from '../../math/rad';
import { rat } from '../../math/rational';
import { vDot, vLenSq, vParallel, vSub } from '../../math/vec3';
import type { BodyGeometry } from '../../model/bodies';
import { dist2, div, need, q, type ReferenceContext } from './references.geometry';
import type { MetricReferenceExpected } from './references.expected';

export function bodyInvariant(body: BodyGeometry, kind: 'body-radius2' | 'body-radius6' | 'body-slant2'): Rad {
  if (kind === 'body-radius2') return body.radiusSq;
  if (kind === 'body-radius6') return radMul(radSquare(body.radiusSq), body.radiusSq);
  if (body.kind !== 'cone') throw new Error('Reference validation: slant check requires a cone');
  return radAdd(body.radiusSq, vLenSq(vSub(body.apex, body.base)));
}

export function roundMeasure(body: BodyGeometry, ctx: ReferenceContext): Omit<MetricReferenceExpected, 'tex'> {
  const { source, target, check } = ctx;
  const r2 = body.radiusSq;
  if (radSign(r2) <= 0) throw new Error('Reference validation: nonpositive radius');
  const axis = body.kind === 'sphere' ? null : vSub(body.kind === 'cone' ? body.apex : body.top, body.base);
  const h2 = axis && vLenSq(axis);
  if (h2 && radSign(h2) <= 0) throw new Error('Reference validation: nonpositive height');
  if (body.kind === 'frustum' && source.kind !== 'section') {
    // With R, r the radii and h the height: V = πh(R² + Rr + r²)/3 and S = π(R² + r² + (R + r)l), l² = h² + (R − r)².
    const r1 = body.topRadiusSq;
    const cross = need(radSqrt(radMul(r2, r1)), 'unsupported frustum radii product');
    const height2 = need(h2, 'missing height');
    if (source.kind === 'solid-volume') {
      const sum = radAdd(radAdd(r2, cross), r1);
      return { quantity: 'volume', squared: radMulRat(radMul(height2, radSquare(sum)), rat(1, 9)), piPower: 1 };
    }
    const slant2 = radAdd(height2, radSub(radAdd(r2, r1), radMulRat(cross, rat(2))));
    const lateral = need(radSqrt(radMul(radAdd(radAdd(r2, r1), radMulRat(cross, rat(2))), slant2)), 'unsupported frustum lateral area');
    return { quantity: 'area', squared: radSquare(radAdd(radAdd(r2, r1), lateral)), piPower: 1 };
  }
  if (source.kind === 'solid-volume') {
    const squared =
      body.kind === 'sphere'
        ? radMulRat(radMul(radSquare(r2), r2), rat(16, 9))
        : radMulRat(radMul(radSquare(r2), need(h2, 'missing height')), rat(1, body.kind === 'cone' ? 9 : 1));
    return { quantity: 'volume', squared, piPower: 1 };
  }
  if (source.kind === 'solid-surface-area') {
    let coefficient: Rad;
    if (body.kind === 'sphere') coefficient = radMulRat(r2, rat(4));
    else if (body.kind === 'cone')
      coefficient = radAdd(r2, need(radSqrt(radMul(r2, radAdd(r2, need(h2, 'missing height')))), 'unsupported cone slant product'));
    else coefficient = radMulRat(radAdd(r2, need(radSqrt(radMul(r2, need(h2, 'missing height'))), 'unsupported lateral area')), rat(2));
    return { quantity: 'area', squared: radSquare(coefficient), piPower: 1 };
  }
  if (source.kind !== 'section') throw new Error('Reference validation: unsupported round-body task kind');
  const cut = target();
  if (body.kind === 'sphere') {
    const radius2 = radSub(r2, dist2(body.center, cut));
    if (radSign(radius2) <= 0) throw new Error('Reference validation: empty or tangent sphere section');
    check('The cutting plane meets the sphere in a nondegenerate disk', true, 'construction');
    return { quantity: 'area', squared: radSquare(radius2), piPower: 1 };
  }
  const u = need(axis, 'missing axis');
  const height2 = need(h2, 'missing height');
  if (vParallel(u, cut.normal)) {
    const t = div(vDot(vSub(cut.point, body.base), u), height2);
    if (radSign(t) < 0 || radSign(radSub(q(1), t)) < 0) throw new Error('Reference validation: transverse plane outside the solid');
    const radius2 = body.kind === 'cylinder' ? r2 : radMul(r2, radSquare(radSub(q(1), t)));
    if (radIsZero(radius2)) throw new Error('Reference validation: tangent cone section');
    check('The transverse plane is perpendicular to the axis and lies between the end levels', true, 'construction');
    return { quantity: 'area', squared: radSquare(radius2), piPower: 1 };
  }
  if (radIsZero(vDot(u, cut.normal)) && radIsZero(vDot(vSub(body.base, cut.point), cut.normal))) {
    check('The cutting plane contains the full axis', true, 'construction');
    return { quantity: 'area', squared: radMulRat(radMul(r2, height2), rat(body.kind === 'cylinder' ? 4 : 1)) };
  }
  throw new Error('Reference validation: unsupported oblique round section');
}

export function roundAnswerMatches(expected: MetricReferenceExpected, actual: Omit<MetricReferenceExpected, 'tex'>): boolean {
  return expected.quantity === actual.quantity && expected.piPower === actual.piPower && radEq(expected.squared, actual.squared);
}
