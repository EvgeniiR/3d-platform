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
interface SectionRequest {
  readonly kind: 'section' | 'section-kind';
  readonly plane: PlaneId;
  readonly goalCorners: readonly Placement[];
}

/** Distinct parallel lines need a proved witness of separation, not just equal directions. */
type ParallelLinesWitness =
  | { readonly kind: 'noncollinear'; readonly point: PointId }
  | { readonly kind: 'outside-plane'; readonly point: PointId; readonly plane: PlaneId };

export interface BipyramidFrame {
  readonly equator: Square;
  readonly poles: LineRef;
  readonly centre: PointId;
  readonly plane: PlaneId;
}

export type Claim =
  | ({ readonly kind: 'bipyramid-partition' } & BipyramidFrame)
  | { readonly kind: 'bipyramid-poles'; readonly equator: Square; readonly poles: LineRef; readonly centre: PointId }
  | { readonly kind: 'square-bipyramid-boundary'; readonly equator: Square; readonly poles: LineRef; readonly faces: readonly Triple[] }
  | { readonly kind: 'polyhedron-kind'; readonly vertices: readonly PointId[]; readonly value: 'regular-octahedron' }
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
export type FigureSource =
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
    readonly question?: { readonly kind: 'section' | 'section-kind'; readonly plane: Readonly<PlaneRef> };
  };
  readonly section?: SectionRequest;
  readonly figure?: FigureSource;
  readonly reservedNames: readonly string[];
}
export type SnapshotInput = Omit<ProofSnapshot, 'id'>;

interface BindingFields {
  'angle.area-projection': { readonly first: PlaneId; readonly second: PlaneId; readonly triangle: Triple; readonly projected: Triple };

  'pyramid.apothem-height': { readonly apex: PointId; readonly centre: PointId; readonly base: PlaneId };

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
  'position.native-outside': { readonly point: PointId; readonly plane: PlaneId; readonly face: Cycle };
  'position.division-outside': { readonly point: PointId; readonly a: PointId; readonly b: PointId; readonly plane: PlaneId };
  'position.parallel-lines': { readonly first: LineRef; readonly second: LineRef; readonly witness: ParallelLinesWitness };
  'position.parallel-carrier-outside': { readonly point: PointId; readonly line: LineRef; readonly plane: PlaneId };
  'position.parallel-line-plane': { readonly line: LineRef; readonly plane: PlaneId; readonly witness: PointId };
  'position.plane-directions': { readonly first: PlaneId; readonly second: PlaneId; readonly directions: readonly [LineRef, LineRef] };
  'position.parallel-planes': { readonly first: PlaneId; readonly second: PlaneId; readonly witness: PointId };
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
  'section.parallel-intercept': {
    readonly a: PointId;
    readonly b: PointId;
    readonly p: PointId;
    readonly q: PointId;
    readonly h: PointId;
    readonly m: PointId;
  };
  'metric.right-triangle-offset-altitude': {
    readonly point: PointId;
    readonly a: PointId;
    readonly b: PointId;
    readonly right: PointId;
    readonly foot: PointId;
  };
  'section.rhombus-diagonals': { readonly cycle: Square };
  'section.area-parallelogram': { readonly cycle: Square };
  'section.pyramid-lateral-congruence': { readonly cycle: Square; readonly apex: PointId; readonly centre: PointId };
  'section.congruent-cevians': {
    readonly firstTriangle: Triple;
    readonly secondTriangle: Triple;
    readonly first: PointId;
    readonly second: PointId;
  };
  'section.scale-length': { readonly first: LineRef; readonly second: LineRef };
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
  'regular.transversal-direction': { readonly cycle: Cycle; readonly first: LineRef; readonly second: LineRef };
  'regular.transversal-division': { readonly cycle: Cycle; readonly first: LineRef; readonly second: LineRef; readonly point: PointId };
  'section.polygon-partition': { readonly cycle: Cycle; readonly parts: readonly Cycle[] };
  'section.area-partition': { readonly cycle: Cycle; readonly parts: readonly Cycle[] };
  'section.area-corner-cuts': {
    readonly rectangle: Square;
    readonly outline: Cycle;
    readonly cuts: readonly { readonly corner: 0 | 1 | 2 | 3; readonly incoming: PointId; readonly outgoing: PointId }[];
  };
  'polygon.projection-convex': { readonly cycle: Cycle; readonly projected: Cycle; readonly first: PlaneId; readonly second: PlaneId };
  'section.area-projection': { readonly cycle: Cycle; readonly projected: Cycle; readonly first: PlaneId; readonly second: PlaneId };
  'section.area-goal': { readonly plane: PlaneId; readonly cycle: Cycle };
  'section.kind-goal': { readonly plane: PlaneId; readonly cycle: Cycle; readonly value: SectionKindValue };
  'definition.octahedron': { readonly source: 'figure' };
  'construction.translation': { readonly point: PointId; readonly origin: PointId; readonly from: PointId; readonly to: PointId };
  'incidence.translation': {
    readonly point: PointId;
    readonly origin: PointId;
    readonly from: PointId;
    readonly to: PointId;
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
  'metric.affine-length': { readonly point: PointId; readonly a: PointId; readonly b: PointId; readonly vertex: PointId };
  'metric.pythagoras-converse': { readonly at: PointId; readonly a: PointId; readonly b: PointId };
  'metric.isosceles-altitude': { readonly vertex: PointId; readonly a: PointId; readonly b: PointId; readonly midpoint: PointId };
  'metric.foot-line-lengths': { readonly point: PointId; readonly a: PointId; readonly b: PointId; readonly foot: PointId };
  'angle.lines-directions': { readonly first: LineRef; readonly second: LineRef };
  'angle.rays-directions': { readonly at: PointId; readonly a: PointId; readonly b: PointId };
  'metric.congruent-right-triangles': { readonly first: Triple; readonly second: Triple };
  'angle.scaled-rays': { readonly at: PointId; readonly a: PointId; readonly b: PointId; readonly reference: Triple };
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
  'regular.diameter-incidence': { readonly cycle: Cycle; readonly centre: PointId; readonly diameter: LineRef };
  'regular.inscribed-right-angle': { readonly cycle: Cycle; readonly diameter: LineRef; readonly vertex: PointId };
  'regular.chord': { readonly cycle: Cycle; readonly centre: PointId; readonly first: PointId; readonly second: PointId };
  'regular.central-angle': { readonly cycle: Cycle; readonly centre: PointId; readonly first: PointId; readonly second: PointId };
  'volume.box-corners': { readonly tetra: Tetra };

  'definition.box': { readonly source: 'figure' };
  'definition.prism': { readonly source: 'figure' };
  'definition.regular-base': { readonly source: 'figure'; readonly cycle: Cycle };
  'construction.division': { readonly point: PointId; readonly a: PointId; readonly b: PointId; readonly t: Rad };
  'regular.centre': { readonly cycle: Cycle; readonly centre: PointId; readonly medianMidpoint?: PointId };
  'regular.radius': { readonly cycle: Cycle; readonly centre: PointId; readonly vertex: PointId; readonly sideMidpoint?: PointId };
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
  'distance.equal-transfer': { readonly point: PointId; readonly other: PointId; readonly plane: PlaneId };
  'projection.foot-line': { readonly point: PointId; readonly line: LineRef; readonly foot: PointId };
  'projection.foot-plane': { readonly point: PointId; readonly plane: PlaneId; readonly foot: PointId };
  'distance.from-foot': { readonly point: PointId; readonly plane: PlaneId; readonly foot: PointId };
  'area.base-altitude': { readonly triangle: Triple; readonly vertex: PointId; readonly foot: PointId };
  'area.right-triangle': { readonly triangle: Triple; readonly rightVertex: PointId };
  'area.equilateral': { readonly triangle: Triple };
  'area.heron': { readonly triangle: Triple };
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
  'volume.base-height': {
    readonly tetra: Tetra;
    readonly apex: PointId;
    readonly base: Triple;
    readonly basePlane: PlaneId;
    readonly foot: PointId;
  };
  'volume.trirectangular': { readonly vertex: PointId; readonly ends: Triple };
  'volume.affine-scale': { readonly fixed: Triple; readonly a: PointId; readonly b: PointId; readonly point: PointId };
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
  'incidence.point-on-contained-line': { readonly point: PointId; readonly line: LineRef; readonly plane: PlaneId };
  'perpendicular.plane-direction': { readonly normal: LineRef; readonly line: LineRef; readonly plane: PlaneId };
  'perpendicular.two-directions': {
    readonly line: LineRef;
    readonly first: LineRef;
    readonly second: LineRef;
    readonly plane: PlaneId;
    readonly intersection: PointId;
  };
  'construction.foot-line': { readonly point: PointId; readonly line: LineRef; readonly foot: PointId };
  'metric.pythagoras-leg': { readonly at: PointId; readonly a: PointId; readonly b: PointId };
  'metric.pythagoras': { readonly at: PointId; readonly a: PointId; readonly b: PointId };
  'metric.right-triangle-altitude': { readonly at: PointId; readonly a: PointId; readonly b: PointId; readonly foot: PointId };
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
  /** Optional enumeration index hint, never evidence. Full facts remain authoritative. */
  readonly factRevision?: FactRevision;
  /** Key lookup over exactly `facts`, built once by the search-local index; absent for hand-built views. */
  readonly byKey?: ReadonlyMap<string, FactEntry>;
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
  propose(view: RuleView, binding: RuleBinding): Iterable<RuleProposal>;
}
export type RuleFamily = 'definition' | 'planimetry' | 'stereometry' | 'formula' | 'construction' | 'strategy' | 'beyond-syllabus';
export type Chapter = 'foundations' | 'planimetry' | 'parallelism' | 'perpendicularity' | 'polyhedra' | 'volumes';
export interface ProofContext {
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
  propose(view: RuleView, binding: RuleBinding): Iterable<RuleProposal>;
}
export interface AgendaDiagnostics {
  /** Exact partition of `stats.proposals`; optional on older cached attempts. */
  readonly proposalWork?: Readonly<Record<ProposalWorkPhase, number>>;
  /** Exact partition of `stats.combinations`. */
  readonly combinationWork: Readonly<Record<CombinationWorkPhase, number>>;
  readonly rules: readonly {
    readonly rule: RuleId;
    readonly discoveryStarts: number;
    readonly discoveryResumes: number;
    readonly discoveryProposalCharges: number;
    readonly factWakeups: number;
  }[];
  readonly notificationProposalCharges: number;
  readonly unchangedVectors: number;
  readonly attemptedHits: number;
  readonly frontierAdditions: number;
  readonly frontierEvictions: number;
  readonly chargedGoals: readonly { readonly root: EvidenceRef; readonly accepted: boolean }[];
  /** Goals the presenter could not print: the first few with the error, and how many in all. */
  readonly renderRejected?: readonly { readonly root: EvidenceRef; readonly rule: string; readonly error: string }[];
  readonly renderRejectedCount?: number;
}
export interface RuleSpec {
  /** Explicitly audited domain and local-selector capability, never inferred from a rule ID. */
  readonly boundDiscovery?: BoundDiscovery;
  /** Absent metadata reruns the proposer after new facts, one rule at a time in rule order once other work has drained. */
  readonly discovery?: DiscoveryDependencies | FiniteDiscovery;
  /** Independent fact-driven discovery, deferred behind descriptor jobs and resumed fairly per proposal. */
  deferredDiscovery?(view: RuleView): Iterable<RuleProposal>;
  /** Curriculum metadata is required for every registered rule. */
  readonly family: RuleFamily;
  readonly chapter: Chapter;
  readonly id: RuleId;
  readonly revision: 1;
  /** Nonnegative integer, excluding the shared cost of point introductions. */
  readonly cost: number;
  readonly print: 'inline' | 'step';
  /** Deterministic incremental enumeration; call view.spend for rejected enumeration too. */
  propose(view: RuleView): Iterable<RuleProposal>;
  /** Pure, deterministic verification of the complete hypothesis schema and recomputation of all outputs. */
  check(snapshot: ProofSnapshot, binding: RuleBinding, premises: readonly Claim[]): RuleResult | null;
}
export type RuleRegistry = readonly RuleSpec[];
export interface Application extends RuleResult {
  readonly id: AppId;
  readonly snapshot: string;
  readonly rule: RuleId;
  readonly revision: 1;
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
}
/** The actual focused registry and producer policy passed to one bounded search. */
export interface SearchExecution {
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
export interface SearchRequest<Presentation extends SchoolContinuationPolicy | undefined = undefined> extends ReplayOptions {
  readonly schoolPresentation?: Presentation;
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
export type SearchResult<Plan extends SchoolRenderPlan = RenderPlan> = { readonly agenda?: AgendaDiagnostics } & (
  | {
      readonly status: 'proved';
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
/** Pure semantic refinement, valid for partial proofs and independent of locale or rendered text. */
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
