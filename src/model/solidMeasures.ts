/** Exact measurements used by the round-solid solvers and drawing labels. */

import { radAdd, radMul, radMulRat, radSqrt, radSub, type Rad } from '../math/rad';
import { rat, type Rat } from '../math/rational';
import { vLenSq, vSub } from '../math/vec3';
import type { BodyGeometry } from './bodies';

/** A positive term `coefficient * sqrt(radicand)`. */
interface RadicalMeasureTerm {
  coefficient: Rat;
  radicand: Rad;
}

export interface SolidMeasures {
  radiusSq: Rad;
  /** The upper base's radius squared, for a frustum only. */
  topRadiusSq?: Rad;
  heightSq: Rad | null;
  /**
   * The slant height squared. For a frustum `h² + (r − r₂)²`, which holds the product `r·r₂` and is
   * therefore `null` when that product is outside the radical field; the surface is then not given.
   */
  slantSq: Rad | null;
  /** `(r − r₂)²` of a frustum: the squared difference of the radii, when `r·r₂` is in the radical field. */
  radiusGapSq?: Rad | null;
  /** The exact factor before pi in the volume. */
  volumeFactor: RadicalMeasureTerm[];
  /** The exact factor before pi in the requested surface area (total by default). */
  surfaceFactor: RadicalMeasureTerm[];
}

const term = (coefficient: Rat, radicand: Rad): RadicalMeasureTerm => ({ coefficient, radicand });

/**
 * Keep the geometry layer exact even when an individual length cannot be unnested into
 * `Rad`. Every school formula needed here is a sum of positive rational multiples of
 * square roots of exact `Rad` values, so retaining the radicands loses no information.
 */
export function measuresOfSolid(body: BodyGeometry, surface?: 'lateral'): SolidMeasures {
  const radiusSq = body.radiusSq;
  const radiusFourth = radMul(radiusSq, radiusSq);

  if (body.kind === 'sphere') {
    return {
      radiusSq,
      heightSq: null,
      slantSq: null,
      // V = 4/3*pi*r^3; S = 4*pi*r^2.
      volumeFactor: [term(rat(4n, 3n), radMul(radiusFourth, radiusSq))],
      surfaceFactor: [term(rat(4n), radiusFourth)],
    };
  }

  const far = body.kind === 'cone' ? body.apex : body.top;
  const heightSq = vLenSq(vSub(far, body.base));
  const volumeRadicand = radMul(radiusFourth, heightSq);

  if (body.kind === 'frustum') {
    const topSq = body.topRadiusSq;
    const product = radSqrt(radMul(radiusSq, topSq));
    const gapSq = product === null ? null : radSub(radAdd(radiusSq, topSq), radMulRat(product, rat(2n)));
    const slantSq = gapSq === null ? null : radAdd(heightSq, gapSq);
    const third = rat(1n, 3n);
    return {
      radiusSq,
      topRadiusSq: topSq,
      heightSq,
      slantSq,
      radiusGapSq: gapSq,
      // V = 1/3*pi*h*(r^2 + r*r2 + r2^2), each product written under one root.
      volumeFactor: [
        term(third, volumeRadicand),
        term(third, radMul(heightSq, radMul(radiusSq, topSq))),
        term(third, radMul(heightSq, radMul(topSq, topSq))),
      ],
      // S = pi*(r^2 + r2^2 + (r + r2)*l).
      surfaceFactor:
        slantSq === null
          ? []
          : [
              ...(surface === 'lateral' ? [] : [term(rat(1n), radiusFourth), term(rat(1n), radMul(topSq, topSq))]),
              term(rat(1n), radMul(radiusSq, slantSq)),
              term(rat(1n), radMul(topSq, slantSq)),
            ],
    };
  }

  if (body.kind === 'cylinder') {
    return {
      radiusSq,
      heightSq,
      slantSq: null,
      // V = pi*r^2*h; S = 2*pi*r^2 + 2*pi*r*h.
      volumeFactor: [term(rat(1n), volumeRadicand)],
      surfaceFactor: [...(surface === 'lateral' ? [] : [term(rat(2n), radiusFourth)]), term(rat(2n), radMul(radiusSq, heightSq))],
    };
  }

  const slantSq = radAdd(radiusSq, heightSq);
  return {
    radiusSq,
    heightSq,
    slantSq,
    // V = 1/3*pi*r^2*h; S = pi*r^2 + pi*r*l.
    volumeFactor: [term(rat(1n, 3n), volumeRadicand)],
    surfaceFactor: [...(surface === 'lateral' ? [] : [term(rat(1n), radiusFourth)]), term(rat(1n), radMul(radiusSq, slantSq))],
  };
}
