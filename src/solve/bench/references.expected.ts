/** Exact reference answer carriers. Text is presentation only; no boolean is a numeric magnitude. */
import type { Rad } from '../../math/rad';
import type { PolygonKindCode } from '../../geometry/polygonKind';
import type { PolyhedronKindCode } from '../../geometry/polyhedronKind';
import type { Pair, Triple, ReferencePoint } from './references.exact';

export interface MetricReferenceExpected {
  readonly quantity: 'distance' | 'area' | 'sine-angle' | 'cosine-angle' | 'length' | 'volume' | 'ratio';
  /** Exact squared magnitude, or squared coefficient of π when piPower is 1. */
  readonly squared: Rad;
  /** Required for dihedral half-planes; non-obtuse line/plane angles do not need a sign. */
  readonly cosineSign?: -1 | 0 | 1;
  readonly piPower?: 1;
  readonly tex: string;
}
export type ReferenceExpected =
  | MetricReferenceExpected
  | ({ readonly tex: string } & (
      | {
          readonly quantity: 'verdict';
          readonly predicate: 'prove-lines-parallel' | 'prove-lines-skew' | 'prove-line-plane-parallel' | 'prove-planes-parallel';
          readonly holds: boolean;
        }
      | {
          readonly quantity: 'line-position';
          readonly position: 'parallel' | 'coincident' | 'intersecting' | 'skew';
          readonly intersection?: ReferencePoint;
        }
      | { readonly quantity: 'concurrency'; readonly point: ReferencePoint; readonly shares: readonly [Rad, Rad, Rad] }
      | {
          readonly quantity: 'plane';
          readonly frame: { readonly origin: ReferencePoint; readonly axes: readonly [Pair, Pair, Pair] };
          readonly coefficients: readonly [Rad, Rad, Rad, Rad];
        }
      | { readonly quantity: 'polygon-kind'; readonly kind: PolygonKindCode; readonly boundary: readonly ReferencePoint[] }
      | {
          readonly quantity: 'polyhedron-kind';
          readonly kind: PolyhedronKindCode;
          readonly vertices: readonly ReferencePoint[];
          readonly faces: readonly (readonly number[])[];
        }
      | {
          readonly quantity: 'construction';
          readonly object:
            | { readonly kind: 'point'; readonly point: ReferencePoint }
            | { readonly kind: 'line'; readonly through: ReferencePoint; readonly direction: Pair; readonly chord: Pair }
            | {
                readonly kind: 'sections';
                readonly sections: readonly { readonly plane: Triple; readonly boundary: readonly ReferencePoint[] }[];
              };
        }
    ));
