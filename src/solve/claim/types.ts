import type { InferenceWorkspace } from './inferenceWorkspace';
import type { CheckedFragmentData } from './checkedFragments';
import type { PreparedCheckedContinuation } from './checkedFragmentWorkspace';
import type { ExtractionStats } from './inferenceExtraction';
import type { RuleCheckMemo } from './ruleCheckMemo';
import type { ProofQuality } from './proofQuality';
import type { SchoolContinuationPolicy, SchoolRenderPlan } from './schoolRenderPlanTypes';
import type { PlaneRef } from '../../model/planeRef';
import type { Rad } from '../../math/rad';
import type { RootSumTerm } from '../../math/format';
import type { V3 } from '../../math/vec3';
import type { Scene, PointDef } from '../../model/types';
import type { GraphRenderBlock, GraphRenderPlan, GraphNamingContext, GraphBlockTemplate, GraphRenderedProof } from './renderGraphTypes';

/** The pilot uses semantic IDs, never names or coordinate equality (D-039). */
export type PointId = string;
export type PlaneId = string;
type FactKey = string;
export type AppId = string;
type SourceId = string;
export type LineRef = readonly [PointId, PointId];
export type Triple = readonly [PointId, PointId, PointId];
export type Cycle = readonly PointId[];
export type Tetra = readonly [PointId, PointId, PointId, PointId];
export type Square = readonly [PointId, PointId, PointId, PointId];
export type PartRole = 'whole' | 'small' | 'remainder';
export type Carrier = { readonly kind: 'line'; readonly line: LineRef } | { readonly kind: 'plane'; readonly plane: PlaneId };

/** Exact angle in [0, pi]; the sign retains obtuse rays and specified half-planes. */
export interface AngleValue {
  readonly cosSquared: Rad;
  readonly cosSign: -1 | 0 | 1;
}
export type AngleTarget =
  | { readonly kind: 'rays'; readonly at: PointId; readonly first: PointId; readonly second: PointId }
  | { readonly kind: 'lines'; readonly first: LineRef; readonly second: LineRef }
  | { readonly kind: 'line-plane'; readonly line: LineRef; readonly plane: PlaneId }
  | { readonly kind: 'planes'; readonly first: PlaneId; readonly second: PlaneId }
  | { readonly kind: 'dihedral'; readonly edge: LineRef; readonly first: PointId; readonly second: PointId };

export type SectionShapeProperty =
  | 'parallelogram'
  | 'rectangle'
  | 'rhombus'
  | 'equilateral-triangle'
  | 'isosceles-triangle'
  | 'trapezoid'
  | 'right-trapezoid'
  | 'isosceles-trapezoid';
export type SectionKindValue = SectionShapeProperty | 'square' | 'isosceles-right-triangle' | 'regular-polygon' | 'polygon';
export interface DivisionRef {
  readonly point: PointId;
  readonly a: PointId;
  readonly b: PointId;
}
export interface Placement {
  readonly point: PointId;
  readonly edge: LineRef;
}
/** Three faces O A U B share the apex O; U lies opposite O between successive reference vertices A and B. */
export interface TrihedralCorner {
  readonly apex: PointId;
  readonly reference: Triple;
  readonly opposite: Triple;
}
/** The first two contour vertices divide AU and BU from A and B. Repeat cyclically around O. */
export interface TrihedralCut extends TrihedralCorner {
  readonly cycle: Cycle;
}
/** Three equally oriented parallel edges, with the chord joining points on the first two. */
export interface TranslatedChord {
  readonly firstEdge: LineRef;
  readonly secondEdge: LineRef;
  readonly thirdEdge: LineRef;
  readonly end: PointId;
  readonly first: PointId;
  readonly second: PointId;
}
interface SectionRequest {
  readonly kind: 'section' | 'section-kind';
  readonly plane: PlaneId;
  readonly goalCorners: readonly Placement[];
}

/** Distinct parallel lines need a proved witness of separation, not just equal directions. */
type ParallelLinesWitness =
  | { readonly kind: 'noncollinear'; readonly point: PointId }
  | { readonly kind: 'outside-plane'; readonly point: PointId; readonly plane: PlaneId };

interface BipyramidFrame {
  readonly equator: Square;
  readonly poles: LineRef;
  readonly centre: PointId;
  readonly plane: PlaneId;
}

export type Claim =
  | { readonly kind: 'regular-tetrahedron'; readonly vertices: Tetra }
  | ({ readonly kind: 'bipyramid-partition' } & BipyramidFrame)
  /** The hull of a strictly convex planar base and its translate along a normal is a right prism. */
  | { readonly kind: 'prism-body'; readonly base: Cycle; readonly top: Cycle }
  /** The hull of a strictly convex planar base and a point outside its plane is a pyramid. */
  | { readonly kind: 'pyramid-body'; readonly base: Cycle; readonly apex: PointId }
  | { readonly kind: 'bipyramid-poles'; readonly equator: Square; readonly poles: LineRef; readonly centre: PointId }
  | { readonly kind: 'square-bipyramid-boundary'; readonly equator: Square; readonly poles: LineRef; readonly faces: readonly Triple[] }
  | {
      readonly kind: 'polyhedron-kind';
      readonly vertices: readonly PointId[];
      readonly value: 'regular-octahedron' | 'regular-tetrahedron';
    }
  | { readonly kind: 'segments-concurrent'; readonly segments: readonly [LineRef, LineRef, LineRef]; readonly point: PointId }
  | { readonly kind: 'polyhedron-volume-sq'; readonly vertices: readonly PointId[]; readonly value: Rad }
  | { readonly kind: 'volume-ratio'; readonly numerator: readonly PointId[]; readonly denominator: readonly PointId[]; readonly value: Rad }
  | { readonly kind: 'pyramid-partition'; readonly apex: PointId; readonly base: Square; readonly cut: Square }
  | { readonly kind: 'tetrahedron-partition'; readonly tetra: Tetra; readonly cut: Triple }
  | { readonly kind: 'not-in-plane'; readonly point: PointId; readonly plane: PlaneId }
  | {
      readonly kind: 'line-position';
      readonly first: LineRef;
      readonly second: LineRef;
      readonly value: 'parallel' | 'coincident' | 'skew';
    }
  | {
      readonly kind: 'line-position';
      readonly first: LineRef;
      readonly second: LineRef;
      readonly value: 'intersecting';
      readonly point: PointId;
    }
  | { readonly kind: 'line-plane-parallel'; readonly line: LineRef; readonly plane: PlaneId }
  | { readonly kind: 'planes-parallel'; readonly first: PlaneId; readonly second: PlaneId }
  | { readonly kind: 'noncollinear'; readonly triangle: Triple }
  | { readonly kind: 'not-parallel-directions'; readonly first: LineRef; readonly second: LineRef }
  | { readonly kind: 'direction-in-plane'; readonly line: LineRef; readonly plane: PlaneId }
  | { readonly kind: 'parallel-plane-directions'; readonly first: PlaneId; readonly second: PlaneId }
  | { readonly kind: 'directed-scale'; readonly first: LineRef; readonly second: LineRef; readonly scale: Rad }
  | { readonly kind: 'parallel-triangles'; readonly first: Triple; readonly second: Triple; readonly scale: Rad }
  | { readonly kind: 'length-less'; readonly first: LineRef; readonly second: LineRef }
  | { readonly kind: 'unequal-length'; readonly first: LineRef; readonly second: LineRef }
  | { readonly kind: 'not-orthogonal-directions'; readonly first: LineRef; readonly second: LineRef }
  | { readonly kind: 'equal-length'; readonly first: LineRef; readonly second: LineRef }
  | { readonly kind: 'convex-polygon'; readonly cycle: Cycle }
  | { readonly kind: 'polygon-partition'; readonly cycle: Cycle; readonly parts: readonly Cycle[] }
  | { readonly kind: 'shape'; readonly cycle: Cycle; readonly property: SectionShapeProperty }
  | { readonly kind: 'polygon-area-sq'; readonly cycle: Cycle; readonly value: Rad }
  | { readonly kind: 'section-boundary'; readonly plane: PlaneId; readonly cycle: Cycle }
  | { readonly kind: 'section-area-sq'; readonly plane: PlaneId; readonly cycle: Cycle; readonly value: Rad }
  | { readonly kind: 'section-kind'; readonly plane: PlaneId; readonly cycle: Cycle; readonly value: SectionKindValue }
  | { readonly kind: 'angle'; readonly target: AngleTarget; readonly value: AngleValue }
  | { readonly kind: 'planes-perpendicular'; readonly first: PlaneId; readonly second: PlaneId }
  | { readonly kind: 'distance-to-line-sq'; readonly point: PointId; readonly line: LineRef; readonly value: Rad }
  | { readonly kind: 'distance-between-lines-sq'; readonly first: LineRef; readonly second: LineRef; readonly value: Rad }
  | { readonly kind: 'regular-polygon'; readonly cycle: Cycle }
  | { readonly kind: 'polygon-centre'; readonly point: PointId; readonly cycle: Cycle }
  | { readonly kind: 'triangle-centroid'; readonly point: PointId; readonly triangle: Triple }
  | { readonly kind: 'parallelogram-centre'; readonly point: PointId; readonly cycle: Square }
  | { readonly kind: 'parallel-directions'; readonly first: LineRef; readonly second: LineRef }
  | { readonly kind: 'equal-directed-segments'; readonly first: LineRef; readonly second: LineRef }
  | { readonly kind: 'foot-plane'; readonly point: PointId; readonly plane: PlaneId; readonly foot: PointId }
  | { readonly kind: 'equal-plane-distances'; readonly first: PointId; readonly second: PointId; readonly plane: PlaneId }
  | { readonly kind: 'triangle-area-sq'; readonly triangle: Triple; readonly value: Rad }
  | { readonly kind: 'tetra-volume-sq'; readonly tetra: Tetra; readonly value: Rad }
  | { readonly kind: 'solid-volume-sq'; readonly vertices: readonly PointId[]; readonly value: Rad }
  | { readonly kind: 'solid-surface-area'; readonly vertices: readonly PointId[]; readonly terms: readonly Readonly<RootSumTerm>[] }
  | { readonly kind: 'square'; readonly cycle: Square }
  | { readonly kind: 'centre'; readonly point: PointId; readonly square: Square }
  | { readonly kind: 'division'; readonly point: PointId; readonly a: PointId; readonly b: PointId; readonly t: Rad }
  | { readonly kind: 'in-plane'; readonly point: PointId; readonly plane: PlaneId }
  | { readonly kind: 'on-line'; readonly point: PointId; readonly line: LineRef }
  | { readonly kind: 'line-in-plane'; readonly line: LineRef; readonly plane: PlaneId }
  | { readonly kind: 'orthogonal-directions'; readonly first: LineRef; readonly second: LineRef }
  | { readonly kind: 'line-perp-plane'; readonly line: LineRef; readonly plane: PlaneId }
  | { readonly kind: 'foot-line'; readonly point: PointId; readonly line: LineRef; readonly foot: PointId }
  | { readonly kind: 'length-sq'; readonly segment: LineRef; readonly value: Rad }
  | { readonly kind: 'length-ratio-sq'; readonly numerator: LineRef; readonly denominator: LineRef; readonly value: Rad }
  | { readonly kind: 'distance-sq'; readonly point: PointId; readonly plane: PlaneId; readonly value: Rad };

/** Authored relative definitions remain relative even when admitted before search. */
export type PointDefinition =
  | { readonly kind: 'authored-intersection'; readonly definition: Extract<PointDef, { kind: 'cross-lines' | 'cross-plane' }> }
  | { readonly kind: 'parallel-plane-intersection'; readonly through: PointId; readonly direction: LineRef; readonly plane: Triple }
  | { readonly kind: 'face-center'; readonly definition: 'triangle-medians'; readonly refs: Triple }
  | { readonly kind: 'face-center'; readonly definition: 'parallelogram-diagonals'; readonly refs: Square }
  | { readonly kind: 'line-intersection'; readonly first: LineRef; readonly second: LineRef }
  | { readonly kind: 'parallel-intersection'; readonly through: PointId; readonly direction: LineRef; readonly carrier: LineRef }
  | { readonly kind: 'translation'; readonly origin: PointId; readonly from: PointId; readonly to: PointId }
  | { readonly kind: 'fixed'; readonly position: V3 }
  | { readonly kind: 'division'; readonly a: PointId; readonly b: PointId; readonly t: Rad }
  | { readonly kind: 'midpoint'; readonly a: PointId; readonly b: PointId }
  | { readonly kind: 'foot-line'; readonly point: PointId; readonly line: LineRef }
  | { readonly kind: 'foot-plane'; readonly point: PointId; readonly plane: Triple };
export interface PointRecord {
  readonly definition: PointDefinition;
  readonly origin: 'given' | 'auxiliary';
  /** Given labels are preserved; auxiliary labels are allocated only after selection. */
  readonly name?: string;
  readonly preferredName?: string;
}
export type PlaneRecord =
  | { readonly triple: Triple; readonly displayOrder?: Triple }
  | {
      readonly definition:
        | { readonly form: 'parallel-line'; readonly points: LineRef; readonly line: LineRef }
        | { readonly form: 'parallel-lines'; readonly point: PointId; readonly lines: readonly [LineRef, LineRef] }
        | { readonly form: 'parallel-plane'; readonly point: PointId; readonly reference: Triple };
    };
export interface SourceFact {
  readonly claim: Claim;
  readonly origin:
    | { readonly kind: 'template'; readonly clause: string }
    | { readonly kind: 'point-definition'; readonly point: PointId }
    | { readonly kind: 'carrier'; readonly plane: PlaneId };
}

/** Original direct base givens; rebuilt lengths never become source data. */
export type GeneralBaseGiven =
  | {
      readonly kind: 'triangle';
      readonly cycle: Triple;
      readonly given:
        | { readonly mode: 'sas'; readonly a: Rad; readonly b: Rad; readonly angle: '60' | '90' }
        | { readonly mode: 'sss'; readonly a: Rad; readonly b: Rad; readonly c: Rad };
    }
  | {
      readonly kind: 'parallelogram';
      readonly cycle: Square;
      readonly given: { readonly mode: 'sas'; readonly a: Rad; readonly b: Rad; readonly angle: '60' | '90' };
    };
interface DirectHeightGiven {
  readonly mode: 'height';
  readonly value: Rad;
  readonly foot:
    { readonly kind: 'base-vertex'; readonly point: PointId } | { readonly kind: 'parallelogram-centre'; readonly cycle: Square };
}
export type GeneralFigureSource =
  | {
      readonly kind: 'general-prism';
      readonly templateId: 'parallelepiped' | 'general-prism';
      readonly base: GeneralBaseGiven;
      readonly top: Triple | Square;
      readonly basePlane: PlaneId;
      readonly vertical: DirectHeightGiven;
    }
  | {
      readonly kind: 'general-pyramid';
      readonly templateId: 'parallelogram-pyramid' | 'general-triangular-pyramid' | 'general-tetrahedron';
      readonly base: GeneralBaseGiven;
      readonly apex: PointId;
      readonly basePlane: PlaneId;
      readonly vertical: DirectHeightGiven;
    };
/** Geometry metadata and authored dimension authority have separate roles. */
type BoxSource = {
  readonly kind: 'box';
  readonly bottom: Square;
  readonly top: Square;
  readonly edges: readonly [Rad, Rad, Rad];
} & (
  | { readonly mode: 'edges'; readonly given?: never }
  | { readonly mode: 'cube-face-diagonal'; readonly given: { readonly mode: 'cube-face-diagonal'; readonly diagonal: Rad } }
  | { readonly mode: 'cube-space-diagonal'; readonly given: { readonly mode: 'cube-space-diagonal'; readonly diagonal: Rad } }
  | {
      readonly mode: 'space-diagonal';
      readonly given: { readonly mode: 'space-diagonal'; readonly a: Rad; readonly b: Rad; readonly diagonal: Rad };
    }
  | {
      readonly mode: 'face-diagonals';
      readonly given: { readonly mode: 'face-diagonals'; readonly base: Rad; readonly first: Rad; readonly second: Rad };
    }
);
export interface SixEdgeTetrahedronSource {
  readonly kind: 'six-edge-tetrahedron';
  readonly templateId: 'general-tetrahedron';
  readonly mode: 'six-edges';
  readonly vertices: Tetra;
  /** AB, AC, BC, AD, BD, CD in native authored slots. */
  readonly edges: readonly [Rad, Rad, Rad, Rad, Rad, Rad];
}
export type FigureSource =
  | SixEdgeTetrahedronSource
  | GeneralFigureSource
  | {
      readonly kind: 'regular-octahedron';
      readonly equator: Square;
      readonly poles: LineRef;
      readonly edge: Rad;
      readonly mode: 'edge';
    }
  | BoxSource
  | {
      readonly kind: 'regular-prism';
      readonly bottom: Cycle;
      readonly top: Cycle;
      readonly side: Rad;
      readonly height: Rad;
      readonly mode: 'side-height';
    }
  | ({
      readonly kind: 'regular-pyramid';
      readonly base: Cycle;
      readonly basePlane: PlaneId;
      readonly apex: PointId;
      readonly side: Rad;
    } & (
      | { readonly mode: 'side-height'; readonly height: Rad }
      | { readonly mode: 'side-lateral-edge'; readonly lateralEdge: Rad }
      | { readonly mode: 'side-apothem'; readonly apothem: Rad }
    ))
  | { readonly kind: 'regular-tetrahedron'; readonly vertices: Tetra; readonly edge: Rad; readonly mode: 'edge' };
/** Construct with freezeSnapshot: copied deeply, content-addressed and frozen at runtime. */
export interface ProofSnapshot {
  readonly id: string;
  readonly points: Readonly<Record<PointId, PointRecord>>;
  readonly planes: Readonly<Record<PlaneId, PlaneRecord>>;
  readonly sources: Readonly<Record<SourceId, SourceFact>>;
  /** Original semantic authority, retained so admission rules can revalidate sources. */
  readonly admission?: {
    readonly scene: Scene;
    readonly selected: readonly PointId[];
    /** Authenticated eligible definitions and active discovery membership have separate lifetimes. */
    readonly lifecycle?: 'definition-arena-v1';
    readonly initialSelected?: readonly PointId[];
    readonly question?: { readonly kind: 'section' | 'section-kind'; readonly plane: Readonly<PlaneRef> };
  };
  readonly section?: SectionRequest;
  /** A richer constructor domain changes the content-addressed workspace namespace. */
  readonly constructors?: import('./constructorCatalogue').ConstructorCatalogue;
  readonly figure?: FigureSource;
  readonly reservedNames: readonly string[];
}
export type SnapshotInput = Omit<ProofSnapshot, 'id'>;

interface BindingFields {
  'area.regular-hexagon': { readonly cycle: Cycle };

  'section.cube-midpoint-chords': { readonly plane: PlaneId; readonly cycle: Cycle };
  'section.parallel-edge-cuts': TrihedralCut & { readonly plane: PlaneId };
  'section.area-three-similar-cuts': TrihedralCut;
  'area.square-face-diagonals': TrihedralCorner;

  'angle.area-projection': { readonly first: PlaneId; readonly second: PlaneId; readonly triangle: Triple; readonly projected: Triple };

  'pyramid.apothem-height': { readonly apex: PointId; readonly centre: PointId; readonly base: PlaneId };
  'pyramid.face-apothem': { readonly apex: PointId; readonly midpoint: PointId; readonly side: LineRef; readonly centre?: PointId };
  'pyramid.projected-median-length': {
    readonly apex: PointId;
    readonly vertex: PointId;
    readonly side: LineRef;
    readonly midpoint: PointId;
    readonly centre: PointId;
    readonly point: PointId;
    readonly projection: PointId;
  };

  'pyramid.stated-apothem': { readonly apex: PointId; readonly midpoint: PointId; readonly side: LineRef };

  'inverse.volume-source': { readonly source: SourceId };
  'inverse.volume-length': { readonly segment: LineRef };
  'inverse.box-edge': { readonly axis: 0 | 1 | 2 };

  'definition.general-base': { readonly source: 'figure' };
  'definition.general-extrusion': { readonly source: 'figure' };
  'definition.general-height': { readonly apex: PointId; readonly foot: PointId; readonly base: PlaneId };
  'angle.parallelogram-supplement': { readonly cycle: Square };
  'metric.perpendicular-offset-length': {
    readonly corner: PointId;
    readonly firstEnd: PointId;
    readonly secondEnd: PointId;
    readonly first: PointId;
    readonly second: PointId;
    readonly point: PointId;
  };
  'relation.hypotenuse-comparison': {
    readonly at: PointId;
    readonly first: PointId;
    readonly second: PointId;
    readonly reference: LineRef;
  };
  'relation.isosceles-nonorthogonal': { readonly triangle: Triple; readonly vertex: PointId };
  'relation.scaled-lengths-unequal': { readonly first: LineRef; readonly second: LineRef; readonly reference: LineRef };
  'relation.pythagoras-exclusion': { readonly at: PointId; readonly a: PointId; readonly b: PointId };
  'relation.equidistant-axis': { readonly axis: LineRef; readonly ends: LineRef };
  'relation.plane-nonorthogonal': {
    readonly normal: LineRef;
    readonly reference: LineRef;
    readonly target: LineRef;
    readonly witness: LineRef;
    readonly plane: PlaneId;
  };
  'relation.nonorthogonal-transfer': { readonly first: LineRef; readonly second: LineRef; readonly reference: LineRef };
  'relation.divided-chords-unequal': {
    readonly first: Triple;
    readonly second: Triple;
    readonly firstChord: LineRef;
    readonly secondChord: LineRef;
  };
  'length.cosine': { readonly at: PointId; readonly first: PointId; readonly second: PointId };
  'definition.native-rectangle': { readonly cycle: Square };
  'octahedron.central-axes': {
    readonly equator: Square;
    readonly poles: readonly [PointId, PointId];
    readonly centre: PointId;
    readonly plane: PlaneId;
  };
  'incidence.convex-triangle': { readonly triangle: Triple };
  'section.area-homothety': { readonly apex: PointId; readonly first: Cycle; readonly second: Cycle };
  'area.projected-right-triangle': {
    readonly triangle: Triple;
    readonly vertex: PointId;
    readonly projection: PointId;
    readonly foot: PointId;
    readonly plane: PlaneId;
  };
  'area.triangle-homothety': { readonly apex: PointId; readonly first: Triple; readonly second: Triple };
  'section.area-parallel-bases': {
    readonly cycle: Square;
    readonly bases: readonly [LineRef, LineRef];
    readonly vertex: PointId;
    readonly foot: PointId;
  };
  'section.area-trapezoid-strip': {
    readonly cycle: Cycle;
    readonly parts: readonly [Square, Square];
    readonly bases: readonly [LineRef, LineRef, LineRef];
    readonly transversal: LineRef;
  };
  'classification.cube-equator': { readonly equator: Square; readonly poles: LineRef; readonly centre: PointId };
  'classification.cube-poles': { readonly equator: Square; readonly poles: LineRef; readonly centre: PointId };
  'classification.bipyramid-boundary': { readonly equator: Square; readonly poles: LineRef; readonly centre: PointId };
  'classification.cube-centre-edges': { readonly equator: Square; readonly poles: LineRef; readonly centre: PointId };
  'classification.regular-octahedron': { readonly equator: Square; readonly poles: LineRef; readonly centre: PointId };
  'position.concurrent': { readonly segments: readonly [LineRef, LineRef, LineRef]; readonly point: PointId };
  'volume.pyramid-whole': { readonly apex: PointId; readonly base: Square };
  'volume.pyramid-cut': { readonly apex: PointId; readonly base: Square; readonly cut: Square };
  'volume.pyramid-partition-ratio': {
    readonly apex: PointId;
    readonly base: Square;
    readonly cut: Square;
    readonly numerator: PartRole;
    readonly denominator: PartRole;
  };
  'volume.selected-tetrahedron': { readonly tetra: Tetra };
  'volume.tetrahedron-cut': { readonly tetra: Tetra; readonly cut: Triple };
  'volume.partition-ratio': { readonly tetra: Tetra; readonly cut: Triple; readonly numerator: PartRole; readonly denominator: PartRole };
  'volume.part-scale': { readonly target: readonly PointId[]; readonly whole: readonly PointId[] };
  'volume.ratio-identity': { readonly vertices: readonly PointId[] };
  'regular.hexagon-directions': { readonly cycle: Cycle };
  'regular.hexagon-centre-directions': { readonly cycle: Cycle; readonly centre: PointId };
  'regular.parallel-chords': { readonly cycle: Cycle; readonly first: LineRef; readonly second: LineRef };
  'parallel.transitive': { readonly first: LineRef; readonly via: LineRef; readonly second: LineRef };
  'measure.ratio-lengths': { readonly numerator: LineRef; readonly denominator: LineRef };
  'measure.ratio-scale': { readonly numerator: LineRef; readonly denominator: LineRef };
  'incidence.noncollinear': { readonly triangle: Triple };
  'incidence.noncollinear-plane': { readonly triangle: Triple; readonly plane: PlaneId };
  'projection.division': {
    readonly point: PointId;
    readonly a: PointId;
    readonly b: PointId;
    readonly foot: PointId;
    readonly firstFoot: PointId;
    readonly secondFoot: PointId;
    readonly plane: PlaneId;
  };
  'section.area-perpendicular-diagonals': { readonly cycle: Square };
  'centre.triangle-median': { readonly centre: PointId; readonly triangle: Triple; readonly midpoint: PointId };
  'centre.parallelogram-diagonals': { readonly centre: PointId; readonly cycle: Square };
  /** The medians from `triangle[0]` to `first` (midpoint of the opposite side) and from `triangle[1]` to `second` cross at `point`. */
  'centre.medians-cross': { readonly point: PointId; readonly triangle: Triple; readonly first: PointId; readonly second: PointId };
  'centre.medians-nonparallel': { readonly triangle: Triple; readonly first: PointId; readonly second: PointId };
  'position.native-outside': { readonly point: PointId; readonly plane: PlaneId; readonly face: Cycle };
  /**
   * `point`, `through` lie in the plane `support` and are not collinear, while `apart` does not: a plane through `through` and `apart`
   * is not `support`, so it does not contain `point`.
   */
  'position.outside-spanned': {
    readonly point: PointId;
    readonly plane: PlaneId;
    readonly support: PlaneId;
    readonly through: LineRef;
    readonly apart: PointId;
  };
  /** A point whose division ratio is 0 or 1 is that end of the segment: the end lies wherever the point does. */
  'position.parallel-plane-traces': {
    readonly first: LineRef;
    readonly second: LineRef;
    readonly firstPlane: PlaneId;
    readonly secondPlane: PlaneId;
    readonly cutting: PlaneId;
  };
  'position.endpoint-identification': { readonly point: PointId; readonly endpoint: PointId; readonly plane: PlaneId };
  'position.division-outside': { readonly point: PointId; readonly a: PointId; readonly b: PointId; readonly plane: PlaneId };
  'position.parallel-lines': { readonly first: LineRef; readonly second: LineRef; readonly witness: ParallelLinesWitness };
  'position.parallel-carrier-outside': { readonly point: PointId; readonly line: LineRef; readonly plane: PlaneId };
  'position.line-in-parallel-plane': { readonly line: LineRef; readonly carrier: PlaneId; readonly plane: PlaneId };
  'position.prism-base-planes': { readonly first: PlaneId; readonly second: PlaneId };
  'position.parallel-line-plane': { readonly line: LineRef; readonly plane: PlaneId; readonly witness: PointId };
  'position.plane-directions': {
    readonly first: PlaneId;
    readonly second: PlaneId;
    readonly directions: readonly [LineRef, LineRef];
    readonly definingTriangle?: true;
  };
  'position.parallel-planes': { readonly first: PlaneId; readonly second: PlaneId; readonly witness: PointId };
  /** A point of a line parallel to another is not on it: `witness` of the first line is off the plane `plane` through the second. */
  'position.parallel-apart': {
    readonly first: LineRef;
    readonly second: LineRef;
    readonly point: PointId;
    readonly witness: PointId;
    readonly plane: PlaneId;
  };
  'position.intersection': { readonly first: LineRef; readonly second: LineRef; readonly point: PointId };
  'position.coincident': { readonly first: LineRef; readonly second: LineRef };
  'position.skew': {
    readonly first: LineRef;
    readonly second: LineRef;
    readonly plane: PlaneId;
    readonly intersection: PointId;
    readonly outside: PointId;
  };
  'section.plane-definition': { readonly plane: PlaneId };
  'section.native-face': { readonly cycle: Cycle; readonly plane: PlaneId };
  'section.noncollinear': { readonly triangle: Triple; readonly cycle: Cycle };
  'section.noncollinear-area': { readonly triangle: Triple };
  'section.noncollinear-transfer': { readonly triangle: Triple; readonly reference: Triple };
  'section.nonparallel': { readonly first: LineRef; readonly second: LineRef; readonly triangle: Triple };
  'section.collinear-directions': { readonly first: LineRef; readonly second: LineRef; readonly carrier: LineRef };
  'section.direction-contained': { readonly line: LineRef; readonly plane: PlaneId };
  'section.direction-transfer': { readonly line: LineRef; readonly reference: LineRef; readonly plane: PlaneId };
  'section.plane-direction-transfer': { readonly line: LineRef; readonly first: PlaneId; readonly second: PlaneId };
  'section.nonparallel-transfer': {
    readonly first: LineRef;
    readonly second: LineRef;
    readonly referenceFirst: LineRef;
    readonly referenceSecond: LineRef;
  };
  'construction.parallel-plane-intersection': {
    readonly point: PointId;
    readonly through: PointId;
    readonly direction: LineRef;
    readonly plane: PlaneId;
  };
  'projection.parallel-division': {
    readonly point: PointId;
    readonly a: PointId;
    readonly b: PointId;
    readonly foot: PointId;
    readonly firstFoot: PointId;
    readonly secondFoot: PointId;
    readonly direction: LineRef;
    readonly plane: PlaneId;
  };
  'projection.parallel-line': {
    readonly point: PointId;
    readonly a: PointId;
    readonly b: PointId;
    readonly foot: PointId;
    readonly firstFoot: PointId;
    readonly secondFoot: PointId;
    readonly direction: LineRef;
    readonly plane: PlaneId;
  };
  'projection.parallel-segment': {
    readonly first: LineRef;
    readonly second: LineRef;
    readonly reference: LineRef;
    readonly direction: LineRef;
    readonly plane: PlaneId;
  };
  'incidence.replace-carrier': { readonly point: PointId; readonly line: LineRef; readonly carrier: LineRef };
  'incidence.replace-collinear': { readonly triangle: Triple; readonly point: PointId };
  'construction.line-intersection': { readonly point: PointId; readonly first: LineRef; readonly second: LineRef; readonly plane: PlaneId };
  'construction.parallel-intersection': {
    readonly point: PointId;
    readonly through: PointId;
    readonly direction: LineRef;
    readonly carrier: LineRef;
    readonly plane: PlaneId;
  };
  'section.parallel-membership': {
    readonly point: PointId;
    readonly through: PointId;
    readonly direction: LineRef;
    readonly plane: PlaneId;
  };
  'section.triangle-scale': {
    readonly first: Triple;
    readonly second: Triple;
    readonly knownFirst: LineRef;
    readonly knownSecond: LineRef;
  };
  'measure.trace-meeting': {
    readonly point: PointId;
    readonly a: PointId;
    readonly b: PointId;
    readonly plane: PlaneId;
    readonly measure: 'ratio' | 'length';
  };
  'section.transversal-nonparallel': { readonly first: LineRef; readonly second: LineRef };
  'section.menelaus': { readonly triangle: Triple; readonly first: PointId; readonly second: PointId; readonly target: PointId };
  'section.thales': { readonly apex: PointId; readonly first: LineRef; readonly second: LineRef };
  'section.thales-converse': { readonly apex: PointId; readonly first: LineRef; readonly second: LineRef };
  'section.thales-nonparallel': { readonly apex: PointId; readonly first: LineRef; readonly second: LineRef };
  'section.midline-median': {
    readonly apex: PointId;
    readonly outer: LineRef;
    readonly inner: LineRef;
    readonly outerPoint: PointId;
    readonly innerPoint: PointId;
  };
  'section.division-scale': { readonly division: DivisionRef };
  'section.scale-as-division': { readonly point: PointId; readonly a: PointId; readonly b: PointId };
  'section.scale-compose': { readonly first: LineRef; readonly via: LineRef; readonly second: LineRef };
  'section.division-solve': {
    readonly equations: readonly [DivisionRef] | readonly [DivisionRef, DivisionRef];
    readonly target: DivisionRef;
  };
  'section.parallel-division-transfer': {
    readonly a: PointId;
    readonly b: PointId;
    readonly p: PointId;
    readonly q: PointId;
    readonly h: PointId;
    readonly m: PointId;
  };
  'section.parallelogram-trace-direction': {
    readonly cycle: Square;
    readonly first: PointId;
    readonly second: PointId;
    readonly mode: 'adjacent' | 'opposite';
  };
  'section.parallelogram-trace-division': {
    readonly cycle: Square;
    readonly first: PointId;
    readonly second: PointId;
    readonly mode: 'adjacent' | 'opposite';
    readonly point: PointId;
  };
  'section.hexagonal-prism-midlevel': {
    readonly base: Cycle;
    readonly upper: Triple;
    readonly midpoints: Triple;
    readonly basePlane: PlaneId;
    readonly plane: PlaneId;
  };
  'section.translated-chord-direction': TranslatedChord & { readonly plane: PlaneId };
  'section.translated-chord-intercept': TranslatedChord & { readonly through: PointId; readonly point: PointId };
  'section.parallel-chord-intercept': {
    readonly cycle: Square;
    readonly reference: PointId;
    readonly through: PointId;
    readonly point: PointId;
  };
  'section.parallel-intercept': {
    readonly a: PointId;
    readonly b: PointId;
    readonly p: PointId;
    readonly q: PointId;
    readonly h: PointId;
    readonly m: PointId;
  };
  'metric.altitude-sine': {
    readonly point: PointId;
    readonly foot: PointId;
    readonly at: PointId;
    readonly reference: PointId;
    readonly line: LineRef;
  };
  'metric.right-triangle-offset-altitude': {
    readonly point: PointId;
    readonly a: PointId;
    readonly b: PointId;
    readonly right: PointId;
    readonly foot: PointId;
    /** The line that names the foot, when it is not the line through the two ends. */
    readonly carrier?: LineRef;
    /** The common carrier of the projected point and the first leg of the reference triangle. */
    readonly legCarrier?: LineRef;
  };
  'section.rhombus-diagonals': { readonly cycle: Square };
  'section.area-parallelogram': { readonly cycle: Square };
  'section.area-trapezoid': { readonly cycle: Square; readonly bases: readonly [LineRef, LineRef] };
  'section.pyramid-lateral-congruence': { readonly cycle: Cycle; readonly apex: PointId; readonly centre: PointId };
  'section.pyramid-reflected-cut': {
    readonly mirror: Triple;
    readonly plane: PlaneId;
    readonly anchors: Triple;
    readonly pair: LineRef;
    readonly original: PointId;
    readonly point: PointId;
  };
  'section.congruent-cevians': {
    readonly source?: 'regular-pyramid';
    readonly firstTriangle: Triple;
    readonly secondTriangle: Triple;
    readonly first: PointId;
    readonly second: PointId;
  };
  'section.scale-length': { readonly first: LineRef; readonly second: LineRef };
  'section.homothetic-lateral-edges': { readonly centre: PointId; readonly image: Triple; readonly reference: Triple };
  'section.equal-length': { readonly first: LineRef; readonly second: LineRef };
  'section.parallelogram': { readonly cycle: Square };
  'section.diagonal-midpoints': { readonly cycle: Square; readonly point: PointId };
  'section.parallelogram-bimedian': { readonly cycle: Square; readonly centre: PointId; readonly first: PointId; readonly second: PointId };
  'section.shape': { readonly cycle: Cycle; readonly property: SectionShapeProperty };
  'section.boundary': {
    readonly plane: PlaneId;
    readonly cycle: Cycle;
    readonly placements: readonly Placement[];
    readonly faces: readonly Cycle[];
  };
  'section.area-rectangle': { readonly cycle: Square };
  'section.area-fan': { readonly cycle: Cycle; readonly triangles: readonly Triple[] };
  'section.area-interior-fan': { readonly cycle: Cycle; readonly centre: PointId; readonly diagonal: LineRef };
  'regular.transversal-direction': { readonly cycle: Cycle; readonly first: LineRef; readonly second: LineRef };
  'regular.transversal-division': { readonly cycle: Cycle; readonly first: LineRef; readonly second: LineRef; readonly point: PointId };
  'section.polygon-partition': { readonly cycle: Cycle; readonly parts: readonly Cycle[] };
  'section.area-partition': { readonly cycle: Cycle; readonly parts: readonly Cycle[] };
  'section.area-corner-cuts': {
    readonly rectangle: Square;
    readonly outline: Cycle;
    readonly cuts: readonly { readonly corner: 0 | 1 | 2 | 3; readonly incoming: PointId; readonly outgoing: PointId }[];
  };
  'section.area-triangle-cuts': {
    readonly triangle: Triple;
    readonly outline: Cycle;
    readonly cuts: readonly { readonly corner: 0 | 1 | 2; readonly incoming: PointId; readonly outgoing: PointId }[];
  };
  'polygon.projection-convex': { readonly cycle: Cycle; readonly projected: Cycle; readonly first: PlaneId; readonly second: PlaneId };
  'section.area-projection': { readonly cycle: Cycle; readonly projected: Cycle; readonly first: PlaneId; readonly second: PlaneId };
  'section.area-goal': { readonly plane: PlaneId; readonly cycle: Cycle };
  'section.kind-goal': { readonly plane: PlaneId; readonly cycle: Cycle; readonly value: SectionKindValue };
  'definition.octahedron': { readonly source: 'figure'; readonly planes?: readonly PlaneId[] };
  'construction.translation': { readonly point: PointId; readonly origin: PointId; readonly from: PointId; readonly to: PointId };
  'incidence.translation': {
    readonly point: PointId;
    readonly origin: PointId;
    readonly from: PointId;
    readonly to: PointId;
    readonly plane: PlaneId;
  };
  'incidence.translation-direction': {
    readonly point: PointId;
    readonly origin: PointId;
    readonly from: PointId;
    readonly to: PointId;
    readonly along: LineRef;
    readonly plane: PlaneId;
  };
  'incidence.parallel-carrier': {
    readonly point: PointId;
    readonly through: PointId;
    readonly along: LineRef;
    readonly plane: PlaneId;
  };
  'metric.division-pair': { readonly first: PointId; readonly second: PointId; readonly a: PointId; readonly b: PointId };
  'metric.division-length': { readonly point: PointId; readonly a: PointId; readonly b: PointId };
  'metric.translation-length': {
    readonly point: PointId;
    readonly origin: PointId;
    readonly from: PointId;
    readonly to: PointId;
    readonly vertex: PointId;
    readonly midpoint: PointId;
  };
  'metric.congruent-corner-cuts': {
    readonly carriers: readonly [Triple, Triple];
    readonly chords: readonly [LineRef, LineRef];
  };
  'metric.equilateral-cevians': { readonly point: PointId; readonly base: LineRef; readonly apexes: LineRef };
  'metric.affine-length': { readonly point: PointId; readonly a: PointId; readonly b: PointId; readonly vertex: PointId };
  'metric.pythagoras-converse': { readonly at: PointId; readonly a: PointId; readonly b: PointId };
  'metric.isosceles-altitude': { readonly vertex: PointId; readonly a: PointId; readonly b: PointId; readonly midpoint: PointId };
  'metric.isosceles-trapezoid-altitude': {
    readonly cycle: Square;
    readonly bases: readonly [LineRef, LineRef];
    readonly vertex: PointId;
    readonly foot: PointId;
  };
  'metric.foot-line-lengths': { readonly point: PointId; readonly a: PointId; readonly b: PointId; readonly foot: PointId };
  'angle.lines-directions': { readonly first: LineRef; readonly second: LineRef };
  'angle.rays-directions': { readonly at: PointId; readonly a: PointId; readonly b: PointId };
  'metric.congruent-right-triangles': { readonly first: Triple; readonly second: Triple };
  'angle.scaled-rays': { readonly at: PointId; readonly a: PointId; readonly b: PointId; readonly reference: Triple };
  'angle.equilateral-median': { readonly at: PointId; readonly side: PointId; readonly other: PointId; readonly midpoint: PointId };
  'angle.equilateral': { readonly at: PointId; readonly a: PointId; readonly b: PointId };
  'angle.cosine': { readonly at: PointId; readonly a: PointId; readonly b: PointId };
  'angle.right-ratio': { readonly at: PointId; readonly a: PointId; readonly b: PointId; readonly right: PointId };
  'angle.right-tangent': { readonly at: PointId; readonly a: PointId; readonly b: PointId; readonly right: PointId };
  'angle.lines': { readonly first: LineRef; readonly second: LineRef; readonly at: PointId; readonly a: PointId; readonly b: PointId };
  'metric.parallel-heights': {
    readonly first: PointId;
    readonly second: PointId;
    readonly firstFoot: PointId;
    readonly secondFoot: PointId;
    readonly firstTop: PointId;
    readonly secondTop: PointId;
    readonly helper: PointId;
    readonly plane: PlaneId;
  };
  'angle.line-plane-projection': {
    readonly line: LineRef;
    readonly plane: PlaneId;
    readonly at: PointId;
    readonly far: PointId;
    readonly foot: PointId;
  };
  'structure.box-centre-frame': BipyramidFrame;
  'volume.bipyramid-partition': BipyramidFrame;
  'area.prism-faces': { readonly base: Cycle; readonly top: Cycle };
  'body.prism': { readonly base: Cycle; readonly top: Cycle; readonly basePlane: PlaneId };
  'body.pyramid': { readonly base: Cycle; readonly apex: PointId; readonly foot: PointId; readonly basePlane: PlaneId };
  'body.regular-tetrahedron': { readonly vertices: Tetra; readonly squareFaces?: readonly Square[] };
  'volume.bipyramid-sum': BipyramidFrame;
  'angle.line-plane-section': {
    readonly line: LineRef;
    readonly plane: PlaneId;
    readonly section: PlaneId;
    readonly at: PointId;
    readonly far: PointId;
    readonly along: PointId;
  };
  'angle.line-plane-normal': { readonly line: LineRef; readonly plane: PlaneId; readonly normal: LineRef };
  /** A line parallel to a line of the plane (or lying in it) makes the angle zero. */
  'angle.line-plane-parallel': { readonly line: LineRef; readonly plane: PlaneId; readonly parallel: LineRef };
  /** Planes with the same directions make the same angle with a line. */
  'angle.line-plane-parallel-plane': { readonly line: LineRef; readonly plane: PlaneId; readonly reference: PlaneId };
  'perpendicular.planes': { readonly first: PlaneId; readonly second: PlaneId; readonly line: LineRef };
  'perpendicular.plane-section': {
    readonly first: PlaneId;
    readonly second: PlaneId;
    readonly edge: LineRef;
    readonly line: LineRef;
    readonly at: PointId;
  };
  'perpendicular.three': {
    readonly point: PointId;
    readonly projection: PointId;
    readonly foot: PointId;
    readonly plane: PlaneId;
    readonly line: LineRef;
  };
  'angle.linear-dihedral': {
    readonly edge: LineRef;
    readonly first: PointId;
    readonly second: PointId;
    readonly firstFoot: PointId;
    readonly secondFoot: PointId;
    readonly translated: PointId;
  };
  'angle.dihedral-half-plane': {
    readonly edge: LineRef;
    readonly first: PointId;
    readonly second: PointId;
    readonly firstSame: PointId;
    readonly secondSame: PointId;
  };
  'angle.dihedral-realization': {
    readonly edge: LineRef;
    readonly first: PointId;
    readonly second: PointId;
    readonly firstFoot: PointId;
    readonly secondFoot: PointId;
    readonly at: PointId;
    readonly firstRay: PointId;
    readonly secondRay: PointId;
  };
  'angle.planes': {
    readonly first: PlaneId;
    readonly second: PlaneId;
    readonly edge: LineRef;
    readonly firstSide: PointId;
    readonly secondSide: PointId;
  };
  'angle.line-plane-distance': {
    readonly line: LineRef;
    readonly plane: PlaneId;
    readonly at: PointId;
    readonly far: PointId;
    /** Optional perpendicular constructed by the sine lemma, with semantic ownership checked on replay. */
    readonly foot?: PointId;
  };
  'distance.lines-common-perpendicular': { readonly first: LineRef; readonly second: LineRef; readonly p: PointId; readonly q: PointId };
  'distance.lines-parallel': { readonly first: LineRef; readonly second: LineRef; readonly point: PointId };
  'distance.lines-coplanar': { readonly first: LineRef; readonly second: LineRef; readonly plane: PlaneId };
  'distance.lines-plane': {
    readonly first: LineRef;
    readonly second: LineRef;
    readonly plane: PlaneId;
    readonly carrier: LineRef;
    readonly point: PointId;
  };
  'distance.lines-volume': { readonly first: LineRef; readonly second: LineRef };
  'distance.to-line': { readonly point: PointId; readonly line: LineRef; readonly foot: PointId };
  'regular.diameter': { readonly cycle: Cycle; readonly centre: PointId; readonly diameter: LineRef };
  'regular.hexagon-diameter': { readonly cycle: Cycle; readonly diameter: LineRef; readonly side: LineRef };
  'regular.diameter-incidence': { readonly cycle: Cycle; readonly centre: PointId; readonly diameter: LineRef };
  'regular.inscribed-right-angle': { readonly cycle: Cycle; readonly diameter: LineRef; readonly vertex: PointId };
  'regular.chord': { readonly cycle: Cycle; readonly centre: PointId; readonly first: PointId; readonly second: PointId };
  'regular.central-angle': { readonly cycle: Cycle; readonly centre: PointId; readonly first: PointId; readonly second: PointId };
  'volume.box-corners': { readonly tetra: Tetra };

  'definition.box': { readonly source: 'figure'; readonly planes?: readonly PlaneId[] };
  'definition.prism': { readonly source: 'figure'; readonly planes?: readonly PlaneId[] };
  'recognition.regular-tetrahedron': { readonly vertices: Tetra };
  'definition.regular-base': { readonly source: 'figure'; readonly cycle: Cycle; readonly planes?: readonly PlaneId[] };
  'construction.division': { readonly point: PointId; readonly a: PointId; readonly b: PointId; readonly t: Rad };
  'regular.centre': { readonly cycle: Cycle; readonly centre: PointId; readonly medianMidpoint?: PointId };
  'regular.radius': { readonly cycle: Cycle; readonly centre: PointId; readonly vertex: PointId; readonly sideMidpoint?: PointId };
  'regular.hexagon-short-chords': { readonly cycle: Cycle; readonly start: PointId };
  'regular.side-altitude': { readonly cycle: Cycle; readonly vertex: PointId; readonly side: LineRef; readonly foot: PointId };
  'pyramid.height-direction': { readonly apex: PointId; readonly centre: PointId; readonly base: PlaneId };
  'parallel.on-line': { readonly first: LineRef; readonly second: LineRef };
  'parallel.midpoint-transfer': {
    readonly a: PointId;
    readonly b: PointId;
    readonly p: PointId;
    readonly q: PointId;
    readonly h: PointId;
    readonly m: PointId;
  };
  'parallel.perpendicular-transfer': { readonly first: LineRef; readonly second: LineRef; readonly normal: LineRef };
  'metric.equal-segment': { readonly first: LineRef; readonly second: LineRef };
  'distance.parallel-line': {
    readonly point: PointId;
    readonly other: PointId;
    readonly line: LineRef;
    readonly carrier: LineRef;
    readonly plane: PlaneId;
  };
  'distance.central-symmetry': { readonly first: PointId; readonly second: PointId; readonly centre: PointId; readonly plane: PlaneId };
  'distance.equal-transfer': { readonly point: PointId; readonly other: PointId; readonly plane: PlaneId };
  'projection.foot-line': { readonly point: PointId; readonly line: LineRef; readonly foot: PointId };
  'projection.common-foot': { readonly point: PointId; readonly other: PointId; readonly line: LineRef; readonly foot: PointId };
  'projection.foot-plane': { readonly point: PointId; readonly plane: PlaneId; readonly foot: PointId };
  'distance.from-foot': { readonly point: PointId; readonly plane: PlaneId; readonly foot: PointId };
  'area.base-altitude': { readonly triangle: Triple; readonly vertex: PointId; readonly foot: PointId };
  'area.right-triangle': { readonly triangle: Triple; readonly rightVertex: PointId };
  'area.equilateral': { readonly triangle: Triple };
  'area.isosceles': { readonly triangle: Triple; readonly vertex: PointId };
  'area.heron': { readonly triangle: Triple };
  'area.common-angle': {
    readonly at: PointId;
    readonly a: PointId;
    readonly b: PointId;
    readonly first: PointId;
    readonly second: PointId;
  };
  'area.edge-scale': { readonly fixed: PointId; readonly a: PointId; readonly b: PointId; readonly point: PointId };
  'area.triangle-polygon': { readonly cycle: Triple };
  'area.regular-fan': { readonly cycle: Cycle; readonly centre: PointId };
  'solid.tetrahedron-volume': { readonly vertices: Tetra };
  'solid.octahedron-volume': {
    readonly vertices: readonly PointId[];
    readonly equator: Square;
    readonly poles: LineRef;
    readonly centre: PointId;
    readonly plane: PlaneId;
  };
  'area.native-congruent-faces': { readonly representative: Cycle; readonly faces: readonly Cycle[] };
  'solid.surface-sum': { readonly vertices: readonly PointId[]; readonly faces: readonly Cycle[] };
  'solid.prism-volume': {
    readonly vertices: readonly PointId[];
    readonly base: Cycle;
    /** A selected prism names the translate of its base, vertex for vertex; a native prism omits it. */
    readonly top?: Cycle;
    readonly basePlane: PlaneId;
    readonly apex: PointId;
    readonly foot: PointId;
  };
  'solid.pyramid-volume': {
    readonly vertices: readonly PointId[];
    readonly base: Cycle;
    readonly basePlane: PlaneId;
    readonly apex: PointId;
    readonly foot: PointId;
  };
  'solid.pyramid-stated-height-volume': { readonly base: Cycle; readonly apex: PointId };
  'volume.base-height': {
    readonly tetra: Tetra;
    readonly apex: PointId;
    readonly base: Triple;
    readonly basePlane: PlaneId;
    readonly foot: PointId;
  };
  'volume.trirectangular': { readonly vertex: PointId; readonly ends: Triple };
  'volume.affine-scale': {
    readonly fixed: Triple;
    readonly a: PointId;
    readonly b: PointId;
    readonly point: PointId;
    readonly plane?: PlaneId;
  };
  'distance.from-volume': { readonly point: PointId; readonly plane: PlaneId; readonly base: Triple };

  'source.admit': { readonly source: SourceId };
  'construction.midpoint': { readonly point: PointId; readonly a: PointId; readonly b: PointId };
  'square.centre': { readonly square: Square; readonly centre: PointId };
  'square.midpoint-radius': { readonly square: Square; readonly centre: PointId; readonly midpoint: PointId };
  'square.diagonal-directions': { readonly square: Square };
  'square.diagonals': { readonly square: Square; readonly centre: PointId };
  'similarity.parallel-division': {
    readonly vertex: PointId;
    readonly first: PointId;
    readonly second: PointId;
    readonly point: PointId;
    readonly image: PointId;
  };
  'perpendicular.parallel-normal': { readonly line: LineRef; readonly normal: LineRef; readonly plane: PlaneId };
  'pyramid.stated-height': { readonly apex: PointId; readonly centre: PointId; readonly base: PlaneId };
  'incidence.definition': { readonly point: PointId; readonly carrier: Carrier };
  'incidence.affine': { readonly point: PointId; readonly carrier: Carrier };
  'incidence.line-in-plane': { readonly line: LineRef; readonly plane: PlaneId };
  'incidence.normal-projection': { readonly point: PointId; readonly foot: PointId; readonly line: LineRef; readonly plane: PlaneId };
  'incidence.point-on-contained-line': { readonly point: PointId; readonly line: LineRef; readonly plane: PlaneId };
  'perpendicular.plane-direction': { readonly normal: LineRef; readonly line: LineRef; readonly plane: PlaneId };
  'perpendicular.bisector-plane': {
    readonly ends: LineRef;
    readonly midpoint: PointId;
    readonly plane: PlaneId;
    readonly witnesses: Triple;
  };
  'perpendicular.two-directions': {
    readonly line: LineRef;
    readonly first: LineRef;
    readonly second: LineRef;
    readonly plane: PlaneId;
    readonly intersection: PointId;
  };
  'construction.foot-line': { readonly point: PointId; readonly line: LineRef; readonly foot: PointId };
  'construction.foot-plane': { readonly point: PointId; readonly plane: PlaneId; readonly foot: PointId };
  'metric.pythagoras-leg': { readonly at: PointId; readonly a: PointId; readonly b: PointId };
  'metric.pythagoras': { readonly at: PointId; readonly a: PointId; readonly b: PointId };
  'metric.right-triangle-altitude': { readonly at: PointId; readonly a: PointId; readonly b: PointId; readonly foot: PointId };
  'metric.altitude-area': { readonly at: PointId; readonly a: PointId; readonly b: PointId; readonly foot: PointId };
  'distance.perpendicular': { readonly point: PointId; readonly foot: PointId; readonly plane: PlaneId };
  'distance.zero': { readonly point: PointId; readonly plane: PlaneId };
  'distance.affine-scale': {
    readonly point: PointId;
    readonly a: PointId;
    readonly b: PointId;
    readonly plane: PlaneId;
    readonly inverse: boolean;
  };
  'distance.share-scale': { readonly point: PointId; readonly a: PointId; readonly b: PointId; readonly plane: PlaneId };
}
export type RuleId = keyof BindingFields;
export type RuleBinding = { [K in RuleId]: Readonly<{ kind: K } & BindingFields[K]> }[RuleId];
export interface EvidenceRef {
  readonly app: AppId;
  readonly output: number;
  readonly fact: FactKey;
}
export interface RuleProposal {
  readonly binding: RuleBinding;
  /** Ordered theorem hypotheses. Search selects immutable producers for these keys. */
  readonly premises: readonly FactKey[];
}
export interface RuleResult {
  readonly outputs: readonly Claim[];
  readonly introduces: readonly PointId[];
}
export interface FactEntry {
  readonly key: FactKey;
  readonly claim: Claim;
}
/** Search-owned immutable append-only revision; added contains precisely new entries since previous. */
export interface FactRevision {
  readonly previous?: FactRevision;
  readonly added: readonly FactEntry[];
}
/** Diagnostic attribution of existing proposal work; these are not independent budgets. */
export type ProposalWorkPhase =
  'queue' | 'index' | 'selection' | 'domain' | 'selector' | 'registration' | 'reconciliation' | 'notification' | 'legacy';
/** Where combination work, paid from `combinations`, is spent. */
export type CombinationWorkPhase = 'queue' | 'frontier' | 'preparation' | 'leaf';
export interface RuleView {
  readonly snapshot: ProofSnapshot;
  readonly facts: readonly FactEntry[];
  /** New checked facts since this retained proposer last ran; a join hint, never extra evidence. */
  readonly changedFacts?: readonly FactEntry[];
  /** For a demand-scoped forward proposer: the open goal patterns of its output kinds. Absent in hand-built views. */
  readonly demandedOutputs?: readonly ClaimPattern[];
  /** Optional enumeration index hint, never evidence. Full facts remain authoritative. */
  readonly factRevision?: FactRevision;
  /** Key lookup over exactly `facts`, built once by the search-local index; absent for hand-built views. */
  readonly byKey?: ReadonlyMap<string, FactEntry>;
  /** Immutable shape buckets over exactly `facts`, in that slice's order; never a live index. */
  readonly byShape?: ReadonlyMap<string, readonly FactEntry[]>;
  /** Immutable kind buckets over exactly `facts`, in that slice's order; never a live index. */
  readonly byKind?: ReadonlyMap<Claim['kind'], readonly FactEntry[]>;
  /** Optional finite carrier hints for charged proposal enumeration; never theorem premises. */
  readonly requestedLines?: readonly LineRef[];
  /** Exact finite bindings for audited proposers only; never facts or permission to skip checking. */
  readonly requestedBindings?: readonly RuleBinding[];
  /** Ordered ratio goals are proposer hints, never evidence or permission to infer a value. */
  readonly requestedLengthRatios?: readonly { readonly numerator: LineRef; readonly denominator: LineRef }[];
  /** Exact finite direction-property bindings for enumeration, never theorem premises. */
  readonly requestedParallelBindings?: readonly Extract<
    RuleBinding,
    { readonly kind: 'regular.parallel-chords' | 'parallel.transitive' }
  >[];
  /** Explicit finite area-binding triangles for proposal enumeration; never theorem premises. */
  readonly requestedTriangles?: readonly Triple[];
  /** Goal-scoped area enumeration hints; they supply no polygon or metric evidence. */
  readonly requestedTriangleScope?: true;
  readonly requestedPolygons?: readonly Cycle[];
  /** Charge each enumerated binding, including rejected bindings, before expensive work. */
  spend(phase?: ProposalWorkPhase): boolean;
}
/** Paid access to the immutable actual fact slice captured for one certified binding. */
export interface BoundRuleView extends RuleView {
  lookup(claim: Claim): Claim | undefined;
  matchingShape<K extends Claim['kind']>(
    pattern: Extract<ClaimPattern, { kind: K }>,
    predicate?: (claim: Extract<Claim, { kind: K }>) => boolean,
  ): Iterable<Extract<Claim, { kind: K }>>;
  matching<K extends Claim['kind']>(
    kind: K,
    predicate?: (claim: Extract<Claim, { kind: K }>) => boolean,
  ): Iterable<Extract<Claim, { kind: K }>>;
  find<K extends Claim['kind']>(
    kind: K,
    predicate: (claim: Extract<Claim, { kind: K }>) => boolean,
  ): Extract<Claim, { kind: K }> | undefined;
}
interface BoundDiscovery {
  readonly version: 1;
  propose(view: RuleView, binding: RuleBinding, shapes?: readonly string[]): Iterable<RuleProposal>;
}
export type RuleFamily = 'definition' | 'planimetry' | 'stereometry' | 'formula' | 'construction' | 'strategy' | 'beyond-syllabus';
export type Chapter = 'foundations' | 'planimetry' | 'parallelism' | 'perpendicularity' | 'polyhedra' | 'volumes';
export interface ExplicitCurriculum {
  readonly provenance: 'explicit';
  /** The complete allowed set, not an inferred progress marker. */
  readonly chapters: readonly Chapter[];
}
export interface ProofContext {
  readonly curriculum?: ExplicitCurriculum;
  readonly chapter: Chapter;
  readonly method: 'synthetic' | 'volume' | 'traces';
  readonly allowBeyondSyllabus: false;
}
export interface GoalProofPolicy {
  readonly id: string;
  readonly accept: (snapshot: ProofSnapshot, proof: ReplayedProof) => boolean;
}
export interface ReplayOptions {
  readonly context: ProofContext;
  readonly goalPolicy?: GoalProofPolicy;
}
/** A demand selects semantic evidence without asserting a metric or angle value. */
export type ClaimPattern = {
  [K in Claim['kind']]: K extends 'section-kind' | 'line-position' | 'polyhedron-kind'
    ? Extract<Claim, { kind: K }>
    : Omit<Extract<Claim, { kind: K }>, 'value' | 'terms'>;
}[Claim['kind']];
interface DiscoveryDependencies {
  readonly kind: 'fact-shapes';
  /** Complete conservative reads of the proposer; empty means snapshot-only. */
  readonly shapes: readonly string[];
  /** Paired callback receives the already captured selected union; omitted callbacks see all facts. */
  propose?(view: RuleView): Iterable<RuleProposal>;
}
interface FiniteDiscoveryDemand {
  /** Orders ready goal levels cyclically; never a proof-quality score or a producer filter. */
  readonly goalDepth?: number;
  readonly binding: RuleBinding;
  readonly shapes: readonly string[];
}
interface FiniteDiscovery {
  readonly kind: 'finite-demands';
  readonly demands: readonly FiniteDiscoveryDemand[];
  /**
   * A demand's job is not queued until every one of its shapes has appeared, and is released when
   * nothing else can run, so a demand satisfied by other premises is delayed, never dropped.
   */
  readonly gated?: boolean;
  propose(view: RuleView, binding: RuleBinding, shapes?: readonly string[]): Iterable<RuleProposal>;
}
export interface AgendaDiagnostics {
  readonly inference?: {
    readonly manifest: 'compact-inference-v1';
    readonly inheritedTemplates: number;
    readonly concreteApplications: number;
    readonly extractionGoalLimit: number | null;
    readonly pendingTemplates: readonly { readonly rule: string; readonly reason: string }[];
    readonly pendingTemplateCount: number;
    readonly facts: number;
    readonly templates: number;
    readonly premiseLinks: number;
    readonly witnessLinks: number;
    readonly encodedBytes: number;
    readonly witnessValidations: number;
    readonly materializations: number;
    readonly materialization?: ReturnType<InferenceWorkspace['statistics']>['materialization'];
    readonly extractionCharges: number;
    readonly recoveryCaptureCells?: number;
    readonly recoveryCapturePeak?: number;
    readonly recoveryCaptureLimit?: number;
    readonly recoveryActive?: number;
    readonly recoveryActivePeak?: number;
    readonly recoveryDeferred?: number;
    readonly recoveryDeferredPeak?: number;
    readonly recoveryQueueCells?: number;
    readonly recoveryQueuePeak?: number;
    readonly recoveryQueueLimit?: number;
    readonly extraction: Readonly<ExtractionStats>;
  };
  /** Lookup counts belong to this search; retained capacity belongs to its bounded request-local memo. */
  readonly ruleCheckMemo?: {
    readonly hits: number;
    readonly misses: number;
    readonly evictions: number;
    readonly retained: number;
    readonly retainedBytes: number;
  };
  /** Exact partition of `stats.proposals`; optional on older cached attempts. */
  readonly proposalWork?: Readonly<Record<ProposalWorkPhase, number>>;
  /** Exact partition of `stats.combinations`. */
  readonly combinationWork: Readonly<Record<CombinationWorkPhase, number>>;
  /** Owner-attributed execution; notification work outside a job remains unattributed. */
  readonly combinationWorkByRule?: readonly { readonly rule: string; readonly work: Readonly<Record<CombinationWorkPhase, number>> }[];
  readonly rules: readonly {
    readonly rule: RuleId;
    readonly discoveryStarts: number;
    readonly discoveryResumes: number;
    readonly discoveryProposalCharges: number;
    readonly factWakeups: number;
  }[];
  readonly notificationProposalCharges: number;
  readonly unchangedVectors: number;
  readonly pendingRules?: readonly { readonly rule: string; readonly ready: number; readonly deferred: number; readonly gated: number }[];
  /** Search-local capture reuse; retainedFacts counts latest revisions, not revision history. */
  readonly frontierCaptures?: {
    readonly hits: number;
    readonly misses: number;
    readonly copiedEntries: number;
    readonly identityHits: number;
    readonly identityMisses: number;
    readonly retainedFacts: number;
  };
  /** First accepted application per rule, before finalization; at most two output keys of 1024 characters, with explicit omissions. */
  readonly firstAdmissions?: readonly {
    readonly rule: RuleId;
    readonly sequence: number;
    readonly outputs: readonly string[];
    readonly omittedOutputs: number;
    readonly truncatedOutputs: number;
  }[];
  readonly attemptedHits: number;
  readonly frontierAdditions: number;
  readonly frontierEvictions: number;
  readonly chargedGoals: readonly { readonly root: EvidenceRef; readonly accepted: boolean }[];
  /** Goals the presenter could not print: the first few with the error, and how many in all. */
  readonly renderRejected?: readonly { readonly root: EvidenceRef; readonly rule: string; readonly error: string }[];
  readonly renderRejectedCount?: number;
}
/** Planning metadata describes necessary evidence, never an established conclusion. */
export interface BackwardObligation {
  readonly binding: RuleBinding;
  readonly premises: readonly ClaimPattern[];
  /** Value constraints remain unknown until the original forward checker sees exact evidence. */
  readonly conditions: readonly ('positive-lengths' | 'equal-lengths' | 'positive-difference' | 'nondegenerate-triangle')[];
}
export interface BackwardView {
  /** Proposal-only exact geometry screening; original hypotheses and checkers remain mandatory. */
  readonly geometricScreening?: true;
  /** Actual checked conclusions; original hypotheses still retain their ordered producer ports. */
  readonly facts?: readonly Claim[];
  /** Checked conclusions of one kind through the engine's index, with the same subscription as `facts`. */
  readonly factsOfKind?: (kind: Claim['kind']) => readonly Claim[];
  readonly snapshot: ProofSnapshot;
  readonly goal: ClaimPattern;
  /** The patterns of the roots the whole search is asked to prove. */
  readonly requestedGoals?: () => readonly ClaimPattern[];
  /** Frozen finite object domain; metadata cannot invent a point or a numeric parameter. */
  readonly points: readonly PointId[];
  readonly spend: () => boolean;
  /** Set while a rule that declares `backwardEarly` proposes in the first scan of a goal; it proposes the rest in the ordinary scan. */
  readonly early?: boolean;
}
export interface RuleSpec {
  /** Reusable value-free declaration; original check remains the only theorem authority. */
  readonly theorem?: TheoremDeclaration;
  readonly backwardKinds?: readonly ClaimPattern['kind'][];
  backward?(view: BackwardView): Iterable<BackwardObligation>;
  /** Explicitly audited domain and local-selector capability, never inferred from a rule ID. */
  readonly boundDiscovery?: BoundDiscovery;
  /** Absent metadata reruns the proposer after new facts, one rule at a time in rule order once other work has drained. */
  readonly discovery?: DiscoveryDependencies | FiniteDiscovery;
  /** Independent fact-driven discovery, deferred behind descriptor jobs and resumed fairly per proposal. */
  deferredDiscovery?(view: RuleView): Iterable<RuleProposal>;
  /**
   * The complete read set of `deferredDiscovery`: it sees only facts of these kinds that `accepts`, so a new fact outside
   * the set cannot change its proposals and never wakes it. An empty set is snapshot-only (it runs once); absent reads all.
   */
  readonly deferredReads?: { readonly kinds: readonly Claim['kind'][]; accepts?(claim: Claim): boolean };
  /** Curriculum metadata is required for every registered rule. */
  readonly family: RuleFamily;
  readonly chapter: Chapter;
  readonly id: RuleId;
  readonly revision: number;
  /** Nonnegative integer, excluding the shared cost of point introductions. */
  readonly cost: number;
  readonly print: 'inline' | 'step';
  /** Deterministic incremental enumeration; call view.spend for rejected enumeration too. */
  propose(view: RuleView): Iterable<RuleProposal>;
  /** Pure, deterministic verification of the complete hypothesis schema and recomputation of all outputs. */
  check(snapshot: ProofSnapshot, binding: RuleBinding, premises: readonly Claim[]): RuleResult | null;
}
export interface ObjectDependencies {
  readonly points: readonly PointId[];
  readonly planes: readonly PlaneId[];
}
export interface TheoremDeclaration {
  /** Untrusted inverse/acquisition roles owned by this registered theorem package. */
  readonly inverse?: (
    view: import('../rules/incrementalGeometry').IncrementalGeometryView,
  ) => import('../rules/incrementalGeometry').IncrementalGeometryCursor;
  /**
   * Roles of a theorem that a first proof tends to route around: a deep repair of a proof opens every goal with them. Other searches do
   * not, because the row changes which support comes first, and a first support is what those searches are good for.
   */
  readonly repairRoles?: NonNullable<TheoremDeclaration['inverse']>;
  /** Absent kinds keep a finite adapter's theorem outside independent fact discovery. */
  readonly outputKinds?: readonly Claim['kind'][];
  readonly reads?: readonly Claim['kind'][];
  /** Checked-fact role discovery subscribes before broad source scans; true uses reads, a subset excludes already tabled operands. */
  readonly backwardFacts?: true | readonly Claim['kind'][];
  /** The rule proposes part of its backward roles before the broad source scans, and the remainder in the ordinary scan. */
  readonly backwardEarly?: true;
  /** The search holds the rule's backward rows back until the structural alternatives of their goal have stalled; a search-order hold, not a teaching price. */
  readonly deferred?: true;
  /** One retained original proposer joins checked facts for this rule, independently of the number of consumers. */
  readonly forwardFacts?: true | readonly Claim['kind'][];
  /**
   * The forward proposer fans out over every pair of its read facts, so it receives the unresolved goal patterns of its
   * output kinds (`RuleView.demandedOutputs`) and proposes only those pairs; it is idle while no such goal is open.
   */
  readonly demandScoped?: true;
  /** Goal kinds, besides the output kinds, whose open goals also demand this proposer: a consumer joins its outputs. */
  readonly demandedBy?: readonly Claim['kind'][];
  /** Value-free target roles; the original checker recomputes the full bundle, including numeric cooutputs. */
  outputs?(binding: RuleBinding): readonly ClaimPattern[] | undefined;
  /** Absent dependencies require conservative domain-change discovery. */
  dependencies?(binding: RuleBinding): ObjectDependencies | undefined;
}
export type RuleRegistry = readonly RuleSpec[];
export interface Application extends RuleResult {
  readonly id: AppId;
  readonly snapshot: string;
  readonly rule: RuleId;
  readonly revision: number;
  readonly binding: RuleBinding;
  readonly premises: readonly EvidenceRef[];
}
export interface Candidate {
  readonly root: EvidenceRef;
  readonly applications: readonly AppId[];
}
export type ApplicationStore = Readonly<Record<AppId, Application>>;
export interface SearchLimits {
  readonly facts: number;
  readonly applications: number;
  readonly proposals: number;
  readonly combinations: number;
  readonly expansions: number;
  readonly goals: number;
  readonly depth: number;
  readonly auxiliaries: number;
  /** Source-authorized section boundary introductions; default zero. */
  readonly goalCorners: number;
  readonly alternatives: number;
  readonly replayOperations: number;
}
/** Adapter authority must validate every given against the retained independent source. */
export interface SourceAuthority {
  readonly validate: (snapshot: ProofSnapshot) => boolean;
  readonly goalCorner?: (snapshot: ProofSnapshot, point: PointId) => { readonly plane: PlaneId; readonly edge: LineRef } | null;
  /** Original family policy for compatible growing definition/certificate domains, checked after both source admissions. */
  readonly compatibleExtension?: (previous: ProofSnapshot, next: ProofSnapshot) => boolean;
}
/** The actual focused registry and producer policy passed to one bounded search. */
export interface SearchExecution {
  readonly continuation?: {
    readonly manifest: 'checked-fragment-continuation-v1';
    readonly outputs: number;
    /** Charged once by the issued preparation; lowering does not replay the same private certificate. */
    readonly preparation: {
      readonly operations: number;
      readonly applications: number;
      readonly orderedRoles: number;
      readonly fullOutputs: number;
    };
  };
  readonly planning?: {
    readonly manifest: 'object-obligations-v1';
    readonly capReasons?: readonly string[];
    readonly missingCapabilities?: readonly string[];
    readonly depthBoundaryCount?: number;
    readonly scopeExamined: number;
    readonly goals: number;
    readonly alternatives: number;
    readonly examined: number;
    readonly capHit: boolean;
    readonly limits: { readonly work: number; readonly goals: number; readonly depth: number; readonly scope: number };
    readonly unresolved: readonly ClaimPattern[];
    readonly unresolvedCount: number;
  };
  readonly ruleIds: readonly string[];
  readonly producers: 'all' | 'first' | 'first-then-all';
}
export interface SearchStats {
  readonly proposals: number;
  readonly combinations: number;
  readonly expansions: number;
  readonly goals: number;
  readonly applications: number;
  readonly facts: number;
  readonly discarded: number;
  readonly pruned: readonly 'incompatible-producers'[];
  readonly caps: readonly (keyof SearchLimits)[];
}
export interface ReplayedProof {
  readonly quality?: ProofQuality;
  readonly context: ProofContext;
  readonly snapshot: string;
  readonly root: EvidenceRef;
  /** Unique applications, ordered by dependencies, independent of submitted array order. */
  readonly applications: readonly Application[];
  readonly points: Readonly<Record<PointId, V3>>;
  /** Legacy additive theorem and introduction accounting; mathematical choice uses quality.cost. */
  readonly cost: number;
}
export type ReplayResult = { readonly ok: true; readonly proof: ReplayedProof } | { readonly ok: false; readonly error: string };
export interface CompletedGoal<Plan extends GraphRenderPlan<unknown> = RenderPlan> {
  /** Independent concrete archive retained by a finite root or a prolonged incumbent snapshot. */
  readonly store?: ApplicationStore;
  readonly candidate: Candidate;
  readonly proof: ReplayedProof;
  readonly renderPlan: Plan;
}
/** The competing plan a complete candidate belongs to; several plans may share one snapshot. */
export interface ObjectivePlan {
  readonly id: string;
  readonly snapshot: ProofSnapshot;
}
export interface ObjectiveRejection {
  readonly rejected: string;
}
/**
 * What an objective reports for one eligible complete candidate. `measured` false means the objective could not
 * price part of the argument: `cost` then only orders such candidates among themselves and is not comparable to a
 * measured one. `unknown` names the unpriced work.
 */
export interface ObjectiveRating {
  readonly cost: number;
  readonly signature: string;
  readonly measured?: boolean;
  readonly unknown?: readonly string[];
}
/** How a competition ranks a pool in which the objective could not price every eligible candidate. */
export type IncompleteMeasurementPolicy =
  /** The whole pool falls back to the base control objective; no scalar of the objective is mixed with an unpriced one. */
  | 'control-pool'
  /** Priced candidates rank first, unpriced ones follow by the control order (a coverage fallback, not a quality judgment). */
  | 'measured-first';
/** Every candidate an objective has rated in one competition, including those later omitted by a retention limit. */
export interface ObjectiveMeasurement {
  /** Earlier examined candidates can determine pool fallback after their inferior payloads are released. */
  readonly historicalUnmeasured?: boolean;
  readonly historicalUnknown?: readonly string[];
  /** Actual evaluations; memo hits do not count, and evicted candidates may be evaluated again. */
  readonly rated: number;
  readonly measured: number;
  readonly unmeasured: number;
  readonly rejected: number;
  readonly unknown: readonly string[];
}
/** A bounded complete-certificate objective; partial discovery estimates remain separate. */
export interface CompleteProofObjective {
  readonly id: string;
  /** Pool policy for candidates the objective could not price; absent means the ratings are always comparable. */
  readonly incomplete?: IncompleteMeasurementPolicy;
  /** Diagnostic ledger of all ratings given so far; read by the competition after its candidates are rated. */
  readonly measurement?: () => ObjectiveMeasurement;
  /** A rejection makes the complete candidate ineligible, with its reason; it is never retained or selected. */
  readonly rank: (plan: ObjectivePlan, proof: ReplayedProof, registry: RuleRegistry) => ObjectiveRating | ObjectiveRejection;
}
export interface SearchRequest<Presentation extends SchoolContinuationPolicy | undefined = undefined> extends ReplayOptions {
  /** Prolonged scheduling removes cumulative work quotas; archive/retention/depth limits still apply. */
  readonly prolongedWork?: true;
  readonly onResidentCapacity?: () => void;
  readonly onCheckpoint?: (result: SearchResult<SchoolRenderPlan>) => void;
  readonly publicationClass?: (goal: CompletedGoal<SchoolRenderPlan>) => 'complete' | 'incomplete' | 'rejected';
  /** Untrusted concrete fragments: freshly checked and imported without promoting conclusions to givens. */
  readonly continuation?: readonly CheckedFragmentData[];
  /** Private freshly checked forest prepared before family construction-context enrollment. */
  readonly preparedContinuation?: PreparedCheckedContinuation;
  /** The owning compiler can recompile its same declared language using freshly verified value-free ports. */
  readonly continuationRules?: (snapshot: ProofSnapshot, known: readonly ClaimPattern[]) => RuleRegistry;
  /** Internal compact-engine boundary; public SolveInput and certificates keep their existing shape. */
  readonly workspace?: InferenceWorkspace;
  readonly retainWorkspace?: (workspace: InferenceWorkspace) => void;
  /** Optional request-local pure-check reuse; it cannot authorize a source or bypass replay. */
  readonly ruleCheckMemo?: RuleCheckMemo;
  readonly schoolPresentation?: Presentation;
  /** Retain completed goals within the existing goal bound for adapter-finalized competition. */
  readonly retainGoals?: boolean;
  readonly completeObjective?: CompleteProofObjective;
  /** Identity of the competing plan; required with a complete objective so that its rank sees the plan, not only the snapshot. */
  readonly planId?: string;
  readonly renderPolicy?: RenderPolicy;
  readonly authority: SourceAuthority;
  readonly snapshot: ProofSnapshot;
  readonly rules: RuleRegistry;
  readonly goal: (claim: Claim) => boolean;
  readonly limits?: Partial<SearchLimits>;
  /**
   * Which producers of a fact the agenda combines. `all` (default) keeps every configured alternative
   * from the start. `first` keeps the best producer of each fact and widens in the deferred ones only
   * when that pass finds no proof; `first-then-all` widens them in afterwards in any case, within a
   * budget no larger than the first pass spent. A skipped widening is reported as an alternatives cap.
   */
  readonly producers?: 'all' | 'first' | 'first-then-all';
}
export type SearchResult<Plan extends GraphRenderPlan<unknown> = RenderPlan> = {
  readonly agenda?: AgendaDiagnostics;
  /** Historical pricing observation, independent of which concrete candidates remain resident. */
  readonly objectiveObservation?: { readonly unmeasured: boolean; readonly unknown: readonly string[] };
} & (
  | {
      readonly status: 'proved';
      readonly completedGoals?: readonly CompletedGoal<Plan>[];
      readonly goalCollection?: { readonly retained: number; readonly omitted: number };
      readonly renderPlan: Plan;
      readonly candidate: Candidate;
      readonly proof: ReplayedProof;
      readonly store: ApplicationStore;
      readonly stats: SearchStats;
      readonly search: 'exhausted' | 'bounded';
    }
  | {
      readonly status: 'not-found';
      readonly reason: 'closure-exhausted' | 'budget' | 'pruned' | 'presentation';
      readonly store: ApplicationStore;
      readonly stats: SearchStats;
    }
);

export type RenderBlock = GraphRenderBlock<Application>;
/** Presentation-only refinement; context-sensitive admission never changes proof authority or quality. */
export interface RenderPolicy {
  readonly id: string;
  /** Semantic preference among dependency-ready blocks; never adds a proof dependency. */
  priority?(applications: readonly Application[], proof: ReplayedProof): number;
  /** Optional final semantic partition before heuristic inline absorption; independently checked. */
  partition?(proof: ReplayedProof): readonly (readonly AppId[])[] | null;
  /** Exact unions of complete blocks; validated before splitting. */
  group?(blocks: readonly RenderBlock[], proof: ReplayedProof): readonly (readonly AppId[])[];
  /** A final nonempty exact partition of this block; applications are never split or duplicated. */
  split(block: RenderBlock, proof: ReplayedProof): readonly (readonly AppId[])[];
}
export interface RenderPlanOptions {
  readonly requestedGroups?: readonly (readonly AppId[])[];
  readonly policy?: RenderPolicy;
}
export type RenderPlan = GraphRenderPlan<Application>;
export type NamingContext = GraphNamingContext;
export type BlockTemplate = GraphBlockTemplate<Application>;
export type RenderedProof = GraphRenderedProof;
