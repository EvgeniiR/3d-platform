/** Exact measurements used by the round-solid solvers and drawing labels. */

import { radAdd, radMul, type Rad } from '../math/rad';
import { rat, type Rat } from '../math/rational';
import { vLenSq, vSub } from '../math/vec3';
import type { BodyGeometry } from './bodies';

/** A positive term `coefficient * sqrt(radicand)`. */
export interface RadicalMeasureTerm {
  coefficient: Rat;
  radicand: Rad;
}

export interface SolidMeasures {
  radiusSq: Rad;
  heightSq: Rad | null;
  slantSq: Rad | null;
  /** The exact factor before pi in the volume. */
  volumeFactor: RadicalMeasureTerm[];
  /** The exact factor before pi in the total surface area. */
  surfaceFactor: RadicalMeasureTerm[];
}

const term = (coefficient: Rat, radicand: Rad): RadicalMeasureTerm => ({ coefficient, radicand });

/**
 * Keep the geometry layer exact even when an individual length cannot be unnested into
 * `Rad`. Every school formula needed here is a sum of positive rational multiples of
 * square roots of exact `Rad` values, so retaining the radicands loses no information.
 */
export function measuresOfSolid(body: BodyGeometry): SolidMeasures {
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

  const far = body.kind === 'cylinder' ? body.top : body.apex;
  const heightSq = vLenSq(vSub(far, body.base));
  const volumeRadicand = radMul(radiusFourth, heightSq);

  if (body.kind === 'cylinder') {
    return {
      radiusSq,
      heightSq,
      slantSq: null,
      // V = pi*r^2*h; S = 2*pi*r^2 + 2*pi*r*h.
      volumeFactor: [term(rat(1n), volumeRadicand)],
      surfaceFactor: [
        term(rat(2n), radiusFourth),
        term(rat(2n), radMul(radiusSq, heightSq)),
      ],
    };
  }

  const slantSq = radAdd(radiusSq, heightSq);
  return {
    radiusSq,
    heightSq,
    slantSq,
    // V = 1/3*pi*r^2*h; S = pi*r^2 + pi*r*l.
    volumeFactor: [term(rat(1n, 3n), volumeRadicand)],
    surfaceFactor: [
      term(rat(1n), radiusFourth),
      term(rat(1n), radMul(radiusSq, slantSq)),
    ],
  };
}
