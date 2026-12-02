/** Coordinate algebra is its own proof language; none of these outputs are school claims. */
import type { CoordinateRegularSource } from './regularSources';
import type { Rad } from '../../math/rad';
import type { V3 } from '../../math/vec3';
import type { PlaneRef } from '../../model/planeRef';
import type { CoordinateBudget } from './budget';
import type { Scene } from '../../model/types';
import type { GivenPlane } from '../types';

export type CoordinateEdge = readonly [string, string];
type CoordinateTriple = readonly [string, string, string];
export type CoordinateRequest = { readonly kind: 'section'; readonly given: GivenPlane };
/** Capability is explicit; supplying an execution ledger never widens admission. */
export type CoordinateOptions =
  { readonly slice?: 'c1'; readonly budget?: CoordinateBudget } | { readonly slice: 'c2a'; readonly budget?: CoordinateBudget };
export type CoordinatePlaneDefinition =
  | { readonly form: 'points'; readonly through: CoordinateTriple }
  | { readonly form: 'parallel-line'; readonly through: CoordinateEdge; readonly line: CoordinateEdge }
  | { readonly form: 'parallel-lines'; readonly through: string; readonly lines: readonly [CoordinateEdge, CoordinateEdge] }
  | { readonly form: 'parallel-plane'; readonly through: string; readonly reference: readonly [string, string, string, ...string[]] };
export type CoordinateTarget =
  | { readonly kind: 'section'; readonly through: CoordinateTriple; readonly displayOrder: CoordinateTriple }
  | {
      readonly kind: 'section-defined';
      readonly definition: Exclude<CoordinatePlaneDefinition, { form: 'points' }>;
      readonly display: PlaneRef;
    };
export interface CoordinateDivision {
  readonly point: string;
  readonly name: string;
  readonly from: string;
  readonly to: string;
  readonly share: Rad;
  readonly definition: 'midpoint' | 'ratio' | 'on-line';
  readonly ratio?: { readonly m: Rad; readonly n: Rad };
}
export interface CoordinateSource {
  readonly fingerprint: string;
  readonly originalScene: Scene;
  readonly template: 'cube' | 'box' | 'prism' | 'pyramid';
  readonly regular?: CoordinateRegularSource;
  readonly mode: 'edge' | 'edges' | 'regular-direct';
  readonly vertices: readonly string[];
  readonly points: Readonly<Record<string, { readonly name: string; readonly position: V3 }>>;
  readonly lengths: readonly {
    readonly edge: CoordinateEdge;
    readonly givenEdge: CoordinateEdge;
    readonly parameter: 'a' | 'b' | 'c';
    readonly value: Rad;
  }[];
  readonly faces: readonly (readonly string[])[];
  readonly edges: readonly CoordinateEdge[];
  readonly target: CoordinateTarget;
  readonly divisions?: Readonly<Record<string, CoordinateDivision>>;
  readonly reservedNames: readonly string[];
}
export type CoordinatePreparation =
  | { readonly status: 'ready'; readonly source: CoordinateSource }
  | { readonly status: 'outside-slice' }
  | { readonly status: 'refused'; readonly reason: 'source' | 'plane' | 'input' | 'limit' };

export type CoordinateBinding =
  | { readonly kind: 'source.regular-dimension'; readonly parameter: 'a' | 'h' }
  | { readonly kind: 'regular.frame'; readonly frame: string }
  | { readonly kind: 'regular.base'; readonly frame: string }
  | { readonly kind: 'regular.vertex'; readonly frame: string; readonly point: string }
  | { readonly kind: 'source.division'; readonly point: string }
  | { readonly kind: 'point.affine'; readonly point: string; readonly frame: string }
  | { readonly kind: 'plane.equation-defined'; readonly normal: string; readonly plane: string }
  | { readonly kind: 'edge.meet-authored'; readonly plane: string; readonly edge: CoordinateEdge; readonly point: string }
  | { readonly kind: 'section.parallelogram'; readonly plane: string }
  | { readonly kind: 'area.parallelogram-cross'; readonly plane: string; readonly symbol: string }
  | { readonly kind: 'area.from-parallelogram'; readonly plane: string; readonly cross: string }
  | { readonly kind: 'area.from-axis-trapezoid'; readonly plane: string }
  | { readonly kind: 'source.length'; readonly edge: CoordinateEdge }
  | { readonly kind: 'length.from-source'; readonly edge: CoordinateEdge }
  | { readonly kind: 'frame'; readonly frame: string }
  | { readonly kind: 'template.vertex'; readonly frame: string; readonly point: string }
  | { readonly kind: 'vector.difference'; readonly from: string; readonly to: string; readonly symbol: string }
  | { readonly kind: 'plane.normal'; readonly first: string; readonly second: string; readonly symbol: string }
  | { readonly kind: 'plane.equation'; readonly through: CoordinateTriple; readonly normal: string; readonly plane: string }
  | { readonly kind: 'plane.value'; readonly plane: string; readonly point: string; readonly symbol: string }
  | { readonly kind: 'edge.meet'; readonly plane: string; readonly edge: CoordinateEdge }
  | { readonly kind: 'section.boundary'; readonly plane: string }
  | { readonly kind: 'area.fan-cross'; readonly plane: string; readonly index: number; readonly symbol: string; readonly origin?: number }
  | { readonly kind: 'area.edge-cross'; readonly plane: string; readonly index: number; readonly symbol: string }
  | { readonly kind: 'vector.sum'; readonly first: string; readonly second: string; readonly symbol: string }
  | { readonly kind: 'area.from-cross'; readonly plane: string; readonly sum: string };

export interface CoordinateCorner {
  readonly point: string;
  readonly position: V3;
}
export type CoordinateEdgeMeeting =
  | { readonly kind: 'none' }
  | { readonly kind: 'endpoint'; readonly corner: CoordinateCorner }
  | { readonly kind: 'contained'; readonly corners: readonly [CoordinateCorner, CoordinateCorner] }
  | { readonly kind: 'crossing'; readonly share: Rad; readonly corner: CoordinateCorner };
export type CoordinateOutput =
  | { readonly kind: 'dimension'; readonly parameter: 'a' | 'h'; readonly value: Rad }
  | {
      readonly kind: 'regular-base';
      readonly frame: string;
      readonly base: readonly V3[];
      readonly center: V3;
      readonly vertices: readonly V3[];
    }
  | {
      readonly kind: 'division';
      readonly point: string;
      readonly from: string;
      readonly to: string;
      readonly share: Rad;
      readonly definition: CoordinateDivision['definition'];
      readonly ratio?: CoordinateDivision['ratio'];
    }
  | {
      readonly kind: 'parallelogram';
      readonly frame: string;
      readonly plane: string;
      readonly cycle: readonly [string, string, string, string];
      readonly sides: readonly [V3, V3, V3, V3];
    }
  | {
      readonly kind: 'plane';
      readonly frame: string;
      readonly symbol: string;
      readonly definition: Exclude<CoordinatePlaneDefinition, { form: 'points' }>;
      readonly anchor: string;
      readonly normal: V3;
      readonly offset: Rad;
    }
  | {
      readonly kind: 'length';
      readonly edge: CoordinateEdge;
      readonly givenEdge: CoordinateEdge;
      readonly parameter: 'a' | 'b' | 'c';
      readonly value: Rad;
    }
  | {
      readonly kind: 'frame';
      readonly symbol: string;
      readonly origin: string | null;
      readonly position: V3;
      readonly axes: readonly [V3, V3, V3];
      readonly ends: CoordinateTriple | null;
      readonly lengths: readonly [Rad, Rad, Rad];
    }
  | { readonly kind: 'position'; readonly frame: string; readonly point: string; readonly value: V3 }
  | {
      readonly kind: 'vector';
      readonly frame: string;
      readonly symbol: string;
      readonly value: V3;
      /** A normal is cut by the common positive factor of its coordinates; `cross` is the product it was cut from, present when they differ. */
      readonly cross?: V3;
      readonly role: 'difference' | 'normal' | 'fan' | 'sum' | 'parallelogram' | 'edge-cross';
      readonly from?: string;
      readonly to?: string;
      readonly plane?: string;
      readonly triangles?: readonly number[];
      readonly fanOrigin?: number;
      readonly boundaryEdges?: readonly number[];
      readonly cycle?: readonly [string, string, string, string];
    }
  | {
      readonly kind: 'plane';
      readonly frame: string;
      readonly symbol: string;
      readonly through: CoordinateTriple;
      readonly normal: V3;
      readonly offset: Rad;
    }
  | {
      readonly kind: 'evaluation';
      readonly frame: string;
      readonly symbol: string;
      readonly plane: string;
      readonly point: string;
      readonly value: Rad;
    }
  | {
      readonly kind: 'edge';
      readonly frame: string;
      readonly plane: string;
      readonly edge: CoordinateEdge;
      readonly meeting: CoordinateEdgeMeeting;
    }
  | {
      readonly kind: 'boundary';
      readonly frame: string;
      readonly plane: string;
      readonly normal: V3;
      readonly cycle: readonly CoordinateCorner[];
      readonly coincidesWithFace: boolean;
    }
  | {
      readonly kind: 'area';
      readonly frame: string;
      readonly plane: string;
      readonly squared: Rad;
      readonly trapezoid?: {
        readonly start: number;
        readonly bases: readonly [Rad, Rad];
        readonly offset: readonly [Rad, Rad];
        readonly heightSquared: Rad;
      };
    };
export type CoordinateOutputKind = CoordinateOutput['kind'];
export interface CoordinateRef<K extends CoordinateOutputKind = CoordinateOutputKind> {
  readonly app: string;
  readonly kind: K;
}
export interface CoordinateApplication {
  readonly id: string;
  readonly source: string;
  readonly binding: CoordinateBinding;
  readonly premises: readonly CoordinateRef[];
  readonly output: CoordinateOutput;
  readonly introduces: readonly string[];
  readonly defines: readonly string[];
  readonly uses: readonly string[];
}
export interface CoordinateLimits {
  readonly hullVertices: number;
  readonly hullEdges: number;
  readonly sectionCorners: number;
  readonly points: number;
  readonly depth: number;
  readonly candidates: number;
  readonly applications: number;
  readonly primitives: number;
}
export interface CoordinateUsage extends CoordinateLimits {}
/** Request-local accounting, distinct from the selected certificate's own verification usage. */
export interface CoordinateExecution {
  readonly limits: CoordinateLimits;
  readonly usage: CoordinateUsage;
  readonly caps: readonly (keyof CoordinateLimits)[];
  readonly recipes: readonly string[];
}
export interface CoordinateCandidate {
  readonly source: string;
  readonly recipe: 'box-native-fan' | 'box-affine-defined-fan' | 'box-parallelogram' | 'polygon-vector-area' | 'axis-trapezoid';
  readonly limits: CoordinateLimits;
  readonly applications: readonly CoordinateApplication[];
  readonly root: CoordinateRef<'area'>;
}
export interface CheckedCoordinateProof {
  readonly source: CoordinateSource;
  readonly candidate: CoordinateCandidate;
  readonly applications: readonly CoordinateApplication[];
  readonly cost: number;
  readonly usage: CoordinateUsage;
  /** Formatting belongs to the later shared rendering consumer. */
  readonly value: { readonly squared: Rad; readonly exact: Rad | null };
}
export type CoordinateReplayResult =
  | { readonly status: 'ok'; readonly proof: CheckedCoordinateProof }
  | {
      readonly status: 'invalid';
      readonly reason: 'source' | 'identity' | 'premise' | 'operation' | 'ancestry' | 'target' | 'limit' | 'oracle';
    };
export type CoordinatePlanningResult =
  | { readonly status: 'complete'; readonly candidates: readonly CoordinateCandidate[]; readonly usage: CoordinateUsage }
  | {
      readonly status: 'bounded';
      readonly candidates: readonly CoordinateCandidate[];
      readonly cap: keyof CoordinateLimits;
      readonly usage: CoordinateUsage;
    }
  | { readonly status: 'unsupported'; readonly reason: 'source' | 'arithmetic' | 'boundary' };

export type CoordinateBatchReplayResult =
  | { readonly status: 'ok'; readonly proofs: readonly CheckedCoordinateProof[]; readonly usage: CoordinateUsage }
  | {
      readonly status: 'invalid';
      readonly reason: 'candidates' | 'area' | Exclude<CoordinateReplayResult, { status: 'ok' }>['reason'];
      readonly usage: CoordinateUsage;
    };
