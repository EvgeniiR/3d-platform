/** Exact coordinate calculations form a separate finite mathematical language, never an ordinary school-proof certificate. */
import type { AppLocale } from '../../i18n/locale';
import type { RootSumTerm } from '../../math/format';
import type { Rad } from '../../math/rad';
import type { V3 } from '../../math/vec3';
import type { Plane } from '../../geometry/section';
import type { Scene } from '../../model/types';
import type { GivenPlane, Pt, SolutionMethod, TaskKind } from '../types';
import type { RouteCode } from '../routes';

export interface CalculationSource {
  readonly profile: 'exact-coordinate-source-v1';
  readonly kind: TaskKind;
  /** A fresh original definition arena; absent only for explicitly supplied coordinate fixtures. */
  readonly scene?: Scene;
  readonly points: Readonly<Record<string, Pt>>;
  readonly slots: Readonly<Record<string, readonly string[]>>;
  readonly planes: Readonly<Record<string, GivenPlane>>;
  readonly faces: readonly (readonly string[])[];
  readonly targetSlots: Readonly<Record<string, string>>;
  readonly targets: Readonly<Record<string, string>>;
  readonly fingerprint: string;
}

export type CalculationLabel =
  | { readonly kind: 'point'; readonly point: string }
  | { readonly kind: 'segment' | 'vector'; readonly a: string; readonly b: string }
  | { readonly kind: 'symbol'; readonly name: 'u' | 'v' | 'w' | 'n' | 'n1' | 'n2' | 'd' | 'S' | 'V' | 'k' | 't' | 'phi' };

/** References address previous instructions. Computed results do not occur in this proposed program. */
export type CalculationOperation =
  | { readonly kind: 'point'; readonly point: string }
  | { readonly kind: 'coefficient'; readonly value: string }
  | { readonly kind: 'difference' | 'vector-add' | 'cross' | 'dot'; readonly first: number; readonly second: number }
  | { readonly kind: 'scale'; readonly vector: number; readonly scalar: number }
  | { readonly kind: 'orthogonal-component'; readonly vector: number; readonly direction: number }
  | { readonly kind: 'norm-squared'; readonly vector: number }
  | { readonly kind: 'absolute' | 'square' | 'positive-root'; readonly scalar: number }
  | { readonly kind: 'scalar-add' | 'scalar-multiply' | 'scalar-divide'; readonly first: number; readonly second: number }
  | { readonly kind: 'triple'; readonly vectors: readonly [number, number, number] }
  | { readonly kind: 'plane-normal'; readonly slot: string }
  | { readonly kind: 'angle'; readonly first: number; readonly second: number; readonly reading: 'directions' | 'line-plane' | 'oriented' }
  | { readonly kind: 'segment-length'; readonly a: string; readonly b: string; readonly vector: number }
  | {
      readonly kind: 'segment-ratio';
      readonly first: readonly [string, string];
      readonly second: readonly [string, string];
      readonly firstVector: number;
      readonly secondVector: number;
    }
  | {
      readonly kind: 'distance-point-line';
      readonly point: string;
      readonly line: readonly [string, string];
      readonly direction: number;
      readonly offset: number;
    }
  | {
      readonly kind: 'distance-point-plane';
      readonly point: string;
      readonly plane: string;
      readonly normal: number;
      readonly offset: number;
    }
  | {
      readonly kind: 'distance-lines';
      readonly first: readonly [string, string];
      readonly second: readonly [string, string];
      readonly firstVector: number;
      readonly secondVector: number;
      readonly offset: number;
    }
  | { readonly kind: 'triangle-area'; readonly points: readonly [string, string, string]; readonly first: number; readonly second: number }
  | {
      readonly kind: 'tetra-volume';
      readonly points: readonly [string, string, string, string];
      readonly vectors: readonly [number, number, number];
    };

export interface CalculationInstruction {
  readonly operation: CalculationOperation;
  readonly label?: CalculationLabel;
}
export interface CalculationStage {
  readonly id: string;
  readonly topic:
    'source' | 'vectors' | 'normal' | 'scalar-product' | 'cross-product' | 'lengths' | 'angle' | 'distance' | 'area' | 'volume' | 'ratio';
  readonly instructions: readonly number[];
}
export interface CalculationProgram {
  readonly profile: 'coordinate-calculation-program-v1';
  readonly method: SolutionMethod;
  readonly frame: 'metric' | 'affine';
  readonly algorithm: string;
  readonly instructions: readonly CalculationInstruction[];
  readonly stages: readonly CalculationStage[];
  readonly root: number;
}
export type CalculationValue =
  | { readonly kind: 'point' | 'vector'; readonly value: V3; readonly dimension: number }
  | { readonly kind: 'scalar'; readonly value: Rad; readonly dimension: number }
  | { readonly kind: 'positive-root'; readonly squared: Rad; readonly dimension: number }
  | { readonly kind: 'root-sum'; readonly terms: readonly RootSumTerm[]; readonly dimension: number }
  | { readonly kind: 'angle'; readonly cosSquared: Rad; readonly cosSign: -1 | 0 | 1; readonly sine: boolean; readonly dimension: 0 }
  | { readonly kind: 'plane'; readonly value: Plane; readonly dimension: 1 };
export interface CheckedCalculation {
  readonly source: CalculationSource;
  readonly program: CalculationProgram;
  readonly values: readonly CalculationValue[];
  readonly primitiveWork: number;
}
export interface CoordinateCalculationDiagnostics {
  readonly kind: 'coordinate-calculation';
  readonly calculation: CheckedCalculation;
  readonly selectionIntent: CoordinateCalculationIntent;
  readonly publication: {
    readonly contract: 'coordinate-calculation-publication-v1';
    readonly locale: AppLocale;
    readonly blocks: Readonly<Record<string, readonly number[]>>;
  };
}

export interface CoordinateCalculationIntent {
  readonly profile: 'coordinate-calculation-v1';
  readonly kind: TaskKind;
  readonly context: { readonly method: 'coordinate' };
  readonly route: RouteCode | null;
  readonly sourceFingerprint: string;
  readonly algorithm: string;
  readonly program: CalculationProgram;
}
