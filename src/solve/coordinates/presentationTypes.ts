/** Closed presentation vocabulary over retained, independently checked coordinate applications. */
import type { Rad } from '../../math/rad';
import type { CoordinateLimits, CoordinateUsage } from './types';

export interface CoordinatePresentationOptions {
  readonly layout: 'c1' | 'c2a';
}
export interface CoordinateSectionExecution {
  readonly slice: 'c2a';
  readonly limits: CoordinateLimits;
  readonly usage: CoordinateUsage;
  readonly candidates: 1 | 2;
  readonly planning: 'complete' | 'bounded';
  readonly cap?: keyof CoordinateLimits;
}

export type CoordinateAxis = 'x' | 'y' | 'z';
export type CoordinateIndex = 0 | 1 | 2;
export type CoordinateScalarSlot = { readonly owner: string } & (
  | { readonly kind: 'length.value' | 'evaluation.value' | 'plane.offset' | 'area.squared' | 'root.exact' }
  | { readonly kind: 'frame.position' | 'position.value' | 'vector.value' | 'normal.cross' | 'plane.normal'; readonly axis: CoordinateAxis }
  | { readonly kind: 'frame.axis'; readonly index: CoordinateIndex; readonly axis: CoordinateAxis }
  | { readonly kind: 'frame.length'; readonly index: CoordinateIndex }
  | { readonly kind: 'edge.share' | 'division.share' }
  | { readonly kind: 'affine.delta'; readonly axis: CoordinateAxis }
  | { readonly kind: 'parallelogram.side'; readonly side: 0 | 1 | 2 | 3; readonly axis: CoordinateAxis }
  | { readonly kind: 'edge.corner' | 'boundary.corner'; readonly index: number; readonly axis: CoordinateAxis }
  | { readonly kind: 'fan-side-component'; readonly side: 1 | 2; readonly axis: CoordinateAxis }
);

export type CoordinatePresentationPayload =
  | { readonly kind: 'operation'; readonly phase: 'whole' | 'formula' | 'substitution' | 'completion' }
  | { readonly kind: 'operation'; readonly phase: 'fan-side'; readonly side: 1 | 2 }
  | { readonly kind: 'operation'; readonly phase: 'equality'; readonly pair: 0 | 1 }
  | { readonly kind: 'operation'; readonly phase: 'component'; readonly slot: CoordinateScalarSlot }
  | {
      readonly kind: 'scalar-prefix';
      readonly slot: CoordinateScalarSlot;
      /** Exclusive end in the canonical Rad terms; starts at two, advances by one. */
      readonly prefixEnd: number;
      readonly previous: string | null;
    }
  | { readonly kind: 'scalar-alias'; readonly slot: CoordinateScalarSlot; readonly prefix: string };

export interface CoordinatePresentationNode {
  readonly id: string;
  readonly owner: string;
  /** Geometric introductions belong only to the owner's first fragment. */
  readonly introduces: readonly string[];
  readonly payload: CoordinatePresentationPayload;
}
export interface CoordinatePresentation {
  readonly nodes: readonly CoordinatePresentationNode[];
}

/** A symbol is presentation data, never a point ID or a new mathematical premise. */
export type CoordinateScalarReference =
  | { readonly kind: 'literal'; readonly slot: CoordinateScalarSlot }
  | { readonly kind: 'term'; readonly slot: CoordinateScalarSlot; readonly index: number }
  | { readonly kind: 'symbol'; readonly slot: CoordinateScalarSlot; readonly symbol: string; readonly node: string };

export interface CoordinateScalarDefinition {
  readonly id: string;
  readonly node: string;
  readonly owner: string;
  readonly slot: CoordinateScalarSlot;
  readonly kind: 'prefix' | 'alias';
  /** The symbol denotes exactly [0,prefixEnd) of the slot, with original signs. */
  readonly prefixEnd: number;
}
export interface CoordinateScalarRecord {
  readonly slot: CoordinateScalarSlot;
  readonly value: Rad;
  readonly valueKey: string;
  readonly termCount: number;
}
export interface CoordinateRowProfile {
  /** Additive content includes nested factors and matrix cells. */
  readonly summands: number;
  readonly scalars: readonly CoordinateScalarReference[];
}
export interface CoordinateFragmentProfile {
  readonly rows: readonly CoordinateRowProfile[];
  readonly physicalRows: number;
  readonly maxSummands: number;
}
export interface CoordinateNodeMetadata {
  readonly dependencies: readonly string[];
  readonly symbolDefinitions: readonly string[];
  readonly symbolUses: readonly string[];
  readonly pointUses: readonly string[];
  /** Every fragment inherits the geometry of this original operation. */
  readonly cueOwner: string;
  readonly profile: CoordinateFragmentProfile;
}
export interface CheckedCoordinatePresentation extends CoordinatePresentation {
  readonly kind: 'checked-coordinate-presentation';
  /** Absent on the byte-compatible C1 layout. */
  readonly layout?: 'c2a';
  readonly metadata: ReadonlyMap<string, CoordinateNodeMetadata>;
  readonly scalars: ReadonlyMap<string, CoordinateScalarRecord>;
  readonly symbols: ReadonlyMap<string, CoordinateScalarDefinition>;
  readonly nativeSymbols: ReadonlyMap<string, { readonly owner: string; readonly node: string }>;
  /** Fully defined alias for each expanded slot, keyed by coordinateScalarKey. */
  readonly aliases: ReadonlyMap<string, CoordinateScalarReference & { readonly kind: 'symbol' }>;
  readonly completion: ReadonlyMap<string, string>;
  readonly introductions: ReadonlyMap<string, string>;
  readonly counts: {
    readonly scalarTerms: number;
    readonly scalarNodes: number;
    readonly operationNodes: number;
    readonly nodes: number;
  };
}
