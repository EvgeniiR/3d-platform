/** Planner-facing structural facts about a figure (what its definition states) and about a proof snapshot (what exact coordinates show). */
import type { V3 } from '../../../math/vec3';
import type { Cycle, LineRef, PlaneId, PointDefinition, PointId, ProofSnapshot, Triple } from '../../claim/types';

/** Which admitted rule states that a native line is a normal of its ring's plane. */
type NormalSource = 'box-edge' | 'prism-lateral' | 'pyramid-axis' | 'general-height';

/** A cycle of the figure the prover treats as a unit: a base, a regular face or a square section. */
export interface FigureRing {
  readonly cycle: Cycle;
  /** A regular polygon by the figure's definition (a box face counts when its sides are equal). */
  readonly regular: boolean;
  readonly square: boolean;
  /** A base of the solid: a box, prism or pyramid base (not a lateral face). */
  readonly base: boolean;
  /** The figure's definition states the cycle regular (`definition.regular-base`), as opposed to a box face that happens to be a square. */
  readonly stated: boolean;
}

/** A native line the figure's definition makes perpendicular to the plane of `ring`. */
export interface FigureNormal {
  readonly line: LineRef;
  readonly ring: Cycle;
  /** The vertex of the ring the line meets, or `'centre'`: the canonical centre of the ring (the line's other end names it). */
  readonly foot: PointId | 'centre';
  readonly source: NormalSource;
}

/** What the figure's definition states, independent of any base size, source mode or vertex label. */
export interface FigureStructure {
  /** All native faces, in the order of `claim/sectionTruth.figureFaces`. */
  readonly faces: readonly Cycle[];
  readonly rings: readonly FigureRing[];
  /** Lateral edges `[bottom vertex, top vertex]` of a prism-like figure (box, prism, general prism), in base-cycle order. */
  readonly laterals: readonly (readonly [PointId, PointId])[];
  readonly normals: readonly FigureNormal[];
  /** Native edge classes the definitions state parallel. */
  readonly parallelClasses: readonly (readonly LineRef[])[];
  /** Native edge classes the definitions state equal in length. */
  readonly equalClasses: readonly (readonly LineRef[])[];
}

/** A plane named by its id in the snapshot, or by three points of the index (domain, virtual or auxiliary). */
export type PlaneInput = PlaneId | Triple;

/** A line perpendicular to a plane and the index point where it meets the plane, if there is one. */
export interface NormalLine {
  readonly line: LineRef;
  readonly foot: PointId | null;
}

/** Two lines through one point meeting at a right angle. */
export type RightAnglePair = readonly [LineRef, LineRef];

/**
 * Exact truth over a bounded point set: the given points of the snapshot (`domain`) and canonical constructible
 * points (`virtual`), at most 64 together. Every answer is decided by exact arithmetic (`math/vec3`); it proposes
 * roles to a planner and is never itself a proof. Results list domain points before virtual ones.
 *
 * A *line* of the index is the carrier of at least two index points; it is named by the pair of its two
 * lowest-ranked points (domain by id, then virtual by construction priority), ids sorted.
 */
export interface StructuralIndex {
  readonly base: ProofSnapshot;
  readonly structure: FigureStructure;
  /** Given points whose position resolves, ordered by id. */
  readonly domain: readonly PointId[];
  /** Canonical midpoints and centres not coinciding with a domain point; the key is `auxiliaryId(definition)`. */
  readonly virtual: ReadonlyMap<PointId, PointDefinition>;
  /** `domain` followed by the `virtual` keys. */
  readonly all: readonly PointId[];
  /** The exact position of an index point, or of any point of the snapshot; `null` if it does not resolve. */
  position(id: PointId): V3 | null;
  /** The index point at a position. */
  locate(position: V3): PointId | null;
  /** Maps a canonical auxiliary id that coincides with a domain or other virtual point to that point; otherwise the id itself. */
  canonical(id: PointId): PointId;
  /** The index point halfway between two points, if there is one. */
  midpoint(a: PointId, b: PointId): PointId | null;
  /** The centre of a triangle or an even-sided polygon, if it is an index point. */
  centre(cycle: Cycle): PointId | null;
  /** Index points on the plane, ids sorted as in `all`. */
  pointsIn(plane: PlaneInput): readonly PointId[];
  /** Index points on the line through the two points, including them. */
  onLine(line: LineRef): readonly PointId[];
  /** Other index lines with the same direction, fewest virtual points first. */
  parallels(line: LineRef): readonly LineRef[];
  /** Index lines perpendicular to the plane that pass through a domain point. */
  normals(plane: PlaneInput): readonly NormalLine[];
  /** The foot of the perpendicular from a point to the plane, when it is an index point. */
  foot(point: PointId, plane: PlaneInput): PointId | null;
  /** The foot of the perpendicular from a point to the line, when it is an index point. */
  footOnLine(point: PointId, line: LineRef): PointId | null;
  /** Pairs of index lines through `at` (one end a domain point) meeting at 90 degrees. */
  rightAngles(at: PointId): readonly RightAnglePair[];
  /** Other index segments exactly as long as the segment. */
  equalSegments(line: LineRef): readonly LineRef[];
  /** Whether the point (an index point or a position) lies in the closed hull of the figure. */
  inside(point: PointId | V3): boolean;
  /** Whether the point lies strictly outside the closed hull of the figure; false when the figure has no hull. */
  outside(point: PointId | V3): boolean;
}
