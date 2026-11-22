import type { V3 } from '../math/vec3';
import type { SegmentColor } from '../scene/palette';
import type { CoordinateAxis, CoordinatePlane } from './coordinateFrame';
import type { PlaneForm, PointPlaneForm, PointPlaneRef } from './planeRef';
import type { PlaneEquation } from './planeEquation';
import type { TeacherSolution } from './teacherSolution';
import type { SurfaceRouteDef, SurfaceRouteGeometry } from './surfaceRoute';

/** A typed length or the distance between two points of the scene. */
export type OffsetLength = { kind: 'expr'; value: string } | { kind: 'to-point'; from: string; to: string };

export type TriangleSupportPlane =
  | { kind: 'face'; refs: string[] }
  | { kind: 'section'; id: string }
  | { kind: 'coordinate'; plane: CoordinatePlane };

type PointPlane = PointPlaneRef & { refs: string[] };

/** The exact definition used to resolve a point. */
export type PointDef =
  | { kind: 'coords'; x: string; y: string; z: string }
  /**
   * The origin O of the coordinate frame (D-102). A separate assertion, not an alias of
   * `coords (0; 0; 0)` (D-039): «this is O» against «a free point that happens to be there».
   */
  | { kind: 'origin' }
  /**
   * A point of a plane, given by two of its coordinates: the coordinate named by `solve` follows
   * from the plane. The two written ones are the ones a press on the plane reads, in the order x, y, z.
   */
  | (PointPlane & { kind: 'on-plane'; solve: CoordinateAxis; first: string; second: string })
  /** The image of a point under the translation by the vector from `a` to `b`. */
  | { kind: 'translate'; point: string; a: string; b: string }
  /** A point on the ray from A through B, at the given distance from A. */
  | { kind: 'ray-length'; a: string; b: string; length: OffsetLength }
  /** The third vertex by two distances, on the chosen side of the directed base in its plane. */
  | { kind: 'sss-point'; a: string; b: string; plane: TriangleSupportPlane; fromA: OffsetLength; fromB: OffsetLength; side: 1 | -1 }
  /**
   * A vertex of the parallelepiped that has a tetrahedron's four vertices for the ends of its face
   * diagonals: (x + y + z − w) / 2 over the tetrahedron's vertices, where `minus` is the one taken
   * negatively. The four ways of choosing it are the four new vertices.
   */
  | { kind: 'tetrahedron-box'; plus: [string, string, string]; minus: string }
  /** The midpoint of segment AB. */
  | { kind: 'midpoint'; a: string; b: string }
  /** The point dividing AB in the ratio m : n, counted from A. */
  | { kind: 'ratio'; a: string; b: string; m: string; n: string }
  /** A centre whose mathematical meaning is verified from the referenced vertices. */
  | {
      kind: 'polyhedron-center';
      refs: string[];
      definition: 'center-of-symmetry' | 'regular-tetrahedron-center';
    }
  /** Centre of the sphere inscribed in / circumscribed about the convex polyhedron spanned by `refs` (its hull). */
  | { kind: 'polyhedron-sphere-center'; sphere: InscriptionKind; refs: string[] }
  /** Centre of the sphere inscribed in / circumscribed about the cone `bodyId` (must be a cone). */
  | { kind: 'cone-sphere-center'; sphere: InscriptionKind; bodyId: string }
  /** The uniquely determined centre of a genuine face of the polyhedron. */
  | {
      kind: 'face-center';
      /** The vertices of the genuine face in traversal order. */
      refs: string[];
      definition: 'triangle-medians' | 'parallelogram-diagonals' | 'regular-polygon-symmetry';
    }
  /**
   * Centre of the circle inscribed in a face, or of the one through its vertices.
   *
   * Kept apart from 'face-center' on purpose: that one names a single point in three
   * ways, while these are two other points — for a scalene triangle all three stand
   * apart, and it is these two that answer “foot of the cone height”.
   */
  | { kind: 'face-incenter'; refs: string[] }
  | { kind: 'face-circumcenter'; refs: string[] }
  /** Both circle-centre properties must remain true after every geometry edit. */
  | { kind: 'face-common-circle-center'; refs: string[] }
  /**
   * A point on a face: P = A + u·(B−A) + v·(D−A), where A, B and D are the first, second
   * and last vertices of the face, that is, two edges leaving one corner.
   * `refs` are all the vertices of the face around, as in the faces found by the hull.
   */
  | { kind: 'on-face'; refs: string[]; u: string; v: string }
  /** An exact relative point on a circle. */
  | { kind: 'on-circle'; circleId: string; chart: 'positive' | 'negative'; u: string }
  /**
   * A point on the line AB: P = A + t·(B−A). Unlike 'ratio', the coefficient is arbitrary,
   * including greater than one and negative — this is how a point on a continuation is given.
   */
  | { kind: 'on-line'; a: string; b: string; axis?: undefined; t: string }
  /** The point t·e on a coordinate axis: `t` is its coordinate along the axis (D-102). */
  | { kind: 'on-line'; a?: undefined; b?: undefined; axis: CoordinateAxis; t: string }
  /** Exact rational chart coordinates on a round solid's surface. */
  | {
      kind: 'on-body';
      bodyId: string;
      surface: 'base' | 'top' | 'side' | 'sphere';
      chart?: 'positive' | 'negative';
      u: string;
      v: string;
      t?: string;
    }
  /** An exact line-circle intersection, ordered along the directed line A → B. */
  | { kind: 'cross-circle'; circleId: string; a: string; b: string; branch: 'first' | 'second' }
  /** A line–sphere intersection, ordered along the directed line A → B. */
  | { kind: 'cross-sphere'; bodyId: string; a: string; b: string; branch: 'first' | 'second' }
  /** The intersection point of lines AB and CD. */
  | { kind: 'cross-lines'; a: string; b: string; along?: undefined; c: string; d: string }
  /** The same, the first line being «through A, parallel to the line `along[0]along[1]`». */
  | { kind: 'cross-lines'; a: string; b?: undefined; along: [string, string]; c: string; d: string }
  /**
   * The foot of the perpendicular from a point to the plane of a face — its projection.
   * Computed exactly: the quotient by the squared length of the normal stays within our radicals.
   * The same definition gives the point where an inscribed sphere touches a face.
   *
   * The plane is `refs` read with `form`, as every plane of a record is (D-097,
   * `PlaneRef`); without a form it is the plane through the first three refs. A projection may
   * also fall on a coordinate plane, or on the plane through a point perpendicular to an axis
   * (`PointPlaneForm`, D-102).
   */
  | (PointPlane & { kind: 'foot-plane'; point: string })
  /** The foot of the perpendicular from a point to the line AB — its projection onto the line. */
  | { kind: 'foot-line'; point: string; a: string; b: string; axis?: undefined }
  /** The same onto a coordinate axis: the other two coordinates become zero (D-102). */
  | { kind: 'foot-line'; point: string; a?: undefined; b?: undefined; axis: CoordinateAxis }
  /** The point symmetric to the given one about a point: the diametrically opposite one. */
  | { kind: 'reflect-point'; point: string; center: string }
  /** The image of a point under homothety about center, even when the point lies at center. */
  | { kind: 'homothety'; point: string; center: string; factor: string }
  /** The point symmetric to the given one about the plane of a face; the plane is as in `foot-plane`. */
  | { kind: 'reflect-plane'; point: string; refs: string[]; form?: PlaneForm }
  /**
   * `point` raised perpendicular to the plane (`refs` read with `form`, as in `foot-plane`) by
   * `length`, on the side of `toward` — or on the other side with `opposite`: the top vertex of
   * a right prism standing on a base. Exact: the length is an expression or the distance of two
   * points, and the step along the normal needs a root the field of radicals holds.
   */
  | { kind: 'normal-offset'; point: string; refs: string[]; form?: PlaneForm; length: OffsetLength; toward: string; opposite?: true }
  /**
   * A point on the base circle of a round body at a given angle.
   *
   * The angle is measured from the same zero direction as the body's surface chart, so 0° is
   * exactly the point that the “point on the base circle” button places.
   * Exact for angles that are multiples of 15°: for the others the cosine cannot be written with radicals.
   */
  | { kind: 'rim-angle'; bodyId: string; cap: 'base' | 'top'; angle: string }
  /**
   * A sphere point at a named latitude and longitude.
   *
   * Latitude starts at the horizontal great circle through the centre; longitude starts
   * at the task coordinate frame's Ox axis (D-083). A surface chart can locate the same
   * point but cannot assert “latitude 45°”. Because a point name is an assertion (D-013),
   * this is a distinct definition rather than an alias (D-039). Multiples of 15° resolve
   * exactly in the supported radical field.
   */
  | { kind: 'sphere-angle'; bodyId: string; latitude: string; longitude: string }
  /**
   * A cylinder or cone lateral point: angle around the axis and height share.
   *
   * The angle uses the same zero direction as `rim-angle`, so equal angles lie on one
   * generatrix. The height share starts at the base and divides that generatrix in the
   * ratio `t : (1-t)`.
   */
  | { kind: 'side-angle'; bodyId: string; angle: string; t: string }
  /**
   * The intersection point of the line AB with the plane of a face (the first three vertices define the plane),
   * or with any plane a record can write: `refs` read with `form` (D-097, `PlaneRef`), so a
   * corner of a section given by parallelism is written against that very construction.
   *
   * `shift` moves that plane parallel to itself, the way a section's “Translation”
   * moves its own (`SceneSection.shift`): the same rational share of the polyhedron's extent
   * across the plane, so a corner built on a moved section is written against the very
   * plane the section draws. Absent means the plane through the three points itself.
   */
  | (PointPlane & {
      kind: 'cross-plane';
      a: string;
      b: string;
      along?: undefined;
      shift?: string;
      /** A trace endpoint stays on this edge of the named convex boundary. */
      bounds?: FaceTraceSource & { tip?: string };
    })
  /** The same, the line being «through A, parallel to the line `along[0]along[1]`»: a projection along it. */
  | (PointPlane & { kind: 'cross-plane'; a: string; b?: undefined; along: [string, string]; shift?: string })
  /** The unique intersection of an axis and a plane. */
  | { kind: 'cross-axis-plane'; axis: CoordinateAxis; plane: PointPlaneRef }
  /** A point at an integral offset from the foot from O to the intersection line. */
  | { kind: 'cross-planes'; planes: readonly [PointPlaneRef, PointPlaneRef]; offset: number }
  /**
   * A centre of the triangle on any three points of the scene, not only a face (D-013): the point is
   * what its `centre` says, or the definition fails with the reason.
   */
  | { kind: 'triangle-point'; centre: TriangleCentre; refs: [string, string, string] }
  /** The point where the bisector of the angle `a`, `at`, `b` (vertex `at`) meets the line `ab`: it divides `ab` as the adjacent sides do. */
  | { kind: 'bisector-foot'; at: string; a: string; b: string }
  /** The foot, on the line `on`, of the common perpendicular of the skew lines `on` and `other`. */
  | { kind: 'common-perpendicular'; on: [string, string]; other: [string, string] }
  /** A point on the perpendicular from `at` into the half-plane through `witness`, at a fixed share of its distance to the edge. */
  | { kind: 'dihedral-arm'; edge: [string, string]; at: string; witness: string; divisor: number }
  /** The fold point and its surface path through two chosen rectangular faces. */
  | SurfaceRouteDef;

/** The four remarkable points of a triangle. */
export const TRIANGLE_CENTRES = ['centroid', 'incentre', 'circumcentre', 'orthocentre'] as const;
export type TriangleCentre = (typeof TRIANGLE_CENTRES)[number];

export interface ScenePoint {
  id: string;
  name: string;
  /** 'vertex' — a vertex of the polyhedron, 'aux' — an auxiliary point (the midpoint of an edge, etc.). */
  role: 'vertex' | 'aux';
  def: PointDef;
  /** The point appeared as the end of a construction and is deleted when nothing needs it any more. */
  origin?: 'segment';
  /**
   * Taken off every drawing while it stays in the document (D-055).
   *
   * Only a construction carries this field. A vertex of the polyhedron never does: the
   * figure *is* its vertices, so a hidden one would describe a different body.
   */
  hidden?: true;
}

/**
 * A segment: an edge of the polyhedron itself or a constructed segment between vertices.
 *
 * The styling — arrow, colour, weight — is optional: without it the segment looks exactly
 * as before, so previously saved tasks and links read unchanged.
 */
/** The hull and the ordered vertices of the face that supplies a bounded trace. */
export interface FaceTraceSource {
  refs: string[];
  /** Absent for the main figure. */
  owner?: string;
}

export interface Segment {
  id: string;
  a: string;
  b: string;
  kind: 'edge' | 'drawn';
  /** This segment exists while this face of the owning hull exists. */
  faceTrace?: FaceTraceSource;
  /** Whether to continue the line beyond the ends: dashed, and points can be placed on it. */
  extend?: boolean;
  /** An arrow at end b — the segment becomes a vector. */
  arrow?: boolean;
  /** The colour name from `SEGMENT_COLORS`; without it, the colour of its own kind. */
  color?: SegmentColor;
  /** A bold line. */
  bold?: boolean;
  /** Removed from the drawings but kept in the document (D-055). Only for `kind: 'drawn'`. */
  hidden?: true;
  /**
   * Drawn dashed over its whole length in every drawing, whether or not the body hides it: the
   * school auxiliary line, as the perpendicular of a projection. Only for `kind: 'drawn'`.
   */
  dashed?: true;
}

const FACE_CIRCLE_KINDS = ['face-incircle', 'face-circumcircle'] as const;
export type FaceCircleKind = (typeof FACE_CIRCLE_KINDS)[number];
export const SCENE_CIRCLE_KINDS = [...FACE_CIRCLE_KINDS, 'three-point', 'center-radius'] as const;

export type CircleRadius = Extract<BodyRadius, { kind: 'expr' | 'to-point' }>;

export type CircleDefinition =
  | { kind: FaceCircleKind; refs: string[] }
  | { kind: 'three-point'; refs: [string, string, string] }
  | { kind: 'center-radius'; center: string; planeId: string; radius: CircleRadius };

export type SceneCircle = CircleDefinition & {
  id: string;
  color?: SegmentColor;
  bold?: boolean;
  /** Removed from the drawings but kept in the document (D-055). */
  hidden?: true;
};

export type FaceCircle = Extract<SceneCircle, { kind: FaceCircleKind }>;

/**
 * A convex polyhedron spanned by chosen points of the scene: stored as those points, its
 * faces derived (D-030). It is drawn and measured, never cut, unfolded or pointed on
 * (D-001), so it is not a second figure.
 */
export interface ScenePolyhedron {
  /** Derived from the definition: `polyhedron-` + the ref ids sorted and joined with `+` (D-039). */
  id: string;
  /** Point ids, in the order the teacher chose them: the order names it, “polyhedron MNKPQR” (a polyhedron MNKPQR). */
  refs: string[];
  /** The selected base and apex of a construction on a bounded planar object. */
  pyramidBase?: { kind: 'section' | 'polygon'; id: string; apex: string };
  /** The colour name from `SEGMENT_COLORS`; without it, the construction's colour. */
  color?: SegmentColor;
  bold?: boolean;
  /** Removed from the drawings but kept in the document (D-055). */
  hidden?: true;
}

/** An auxiliary triangle or convex polygon with a teacher-defined boundary (D-039). */
export interface ScenePolygon {
  id: string;
  /** Point ids in the cyclic order the teacher chose, independent of the figure's faces. */
  refs: string[];
  name?: string;
  color?: SegmentColor;
  bold?: boolean;
  hidden?: true;
}

/**
 * A plane section of the figure, stored as the cutting plane rather than as its polygon.
 *
 * The scene keeps what the object *is* — the construction fixing the plane — and the polygon
 * is recomputed from the current figure every time, exactly as a face circle is
 * (`SceneCircle` → `resolveCircles`). A frozen list of intersection points would be a
 * snapshot of an answer: move a vertex, and the plane lands on a different set of edges
 * while the drawing goes on showing the old closed chain (D-092).
 */
export const SPACE_TARGET = 'space';

export interface SceneSection {
  /**
   * Derived from the definition, like `segmentId` and `circleId`: the same plane asked for
   * twice is the same section rather than a second one (D-039).
   */
  id: string;
  /**
   * The cutting plane as the teacher gave it (D-097): the point ids of its construction,
   * laid out as `PlaneRef.refs` for `form` (`src/model/planeRef.ts`). Without a form these
   * are exactly three points in the order the teacher named them — the order is what the
   * name “section MNK” is read from.
   */
  plane: string[];
  /**
   * How `plane` fixes the plane; absent means through its three points. A frame plane (a coordinate plane,
   * or the plane through a point perpendicular to an axis) is held only by a plane in space (D-102, D-103).
   */
  form?: PointPlaneForm;
  equation?: PlaneEquation;
  /**
   * What is cut. Absent means the polyhedron, exactly as an empty task field does.
   *
   * A round solid is named here by its id, and the parser checks that the scene holds it.
   * `SPACE_TARGET` means nothing is cut: the object is the plane itself, drawn as a window (D-103).
   * The polyhedron keeps the absent field it always had, so a document written before
   * round cuts existed keeps the section ids it was written with (`sectionId`).
   */
  target?: string;
  /** The letter a plane is called by on the drawing (α, β…); only a plane in space has one. */
  name?: string;
  /**
   * The plane moved parallel to itself: a rational share `s` of the cut body's extent
   * across the plane, written in the platform's exact notation (`"-1/8"`, `"5/24"`).
   *
   * With n the normal of the definition (`resolvePlaneDef`: (P₂ − P₁) × (P₃ − P₁) for three
   * points), P its first through point, and lo, hi the least and greatest n·x over the body,
   * the cutting plane is n·x = n·P + s·(hi − lo). A share rather than a distance, so the plane
   * follows the figure proportionally when its dimensions change: the object is its
   * definition, not a position (D-039). Absent means 0 — the plane of the definition itself,
   * which is the only plane a task field can name (`sectionOfTaskField`).
   */
  shift?: string;
  /** The colour name from `SEGMENT_COLORS`; without it, the construction's own colour. */
  color?: SegmentColor;
  bold?: boolean;
  /** Removed from the drawings but kept in the document (D-055). */
  hidden?: true;
}

/**
 * A teacher's claim drawn on the figure: an angle, a right angle, equal segments, parallel
 * lines (class 2 of the manual-solving model). It names only points, so it follows the figure
 * (D-039), and the exact model decides whether it is true (`src/model/marks.ts`): a false claim
 * is refused when it is made, and one a later edit makes false stays here with its reason and
 * is not drawn.
 */
interface MarkCommon {
  /** Derived from the definition (`markId`): the same claim made twice is one mark (D-039). */
  id: string;
  color?: SegmentColor;
  /** Removed from the drawings but kept in the document (D-055). */
  hidden?: true;
}

/** How many arcs, ticks or arrows a mark carries: the textbook way to tell several claims apart. */
export type MarkCount = 1 | 2 | 3;

/** A line given by two points. */
export type MarkLine = [string, string];

export type SceneMark = MarkCommon &
  (
    | {
        /** The angle a–at–b. Two angle marks with the same `arcs` assert equal angles. */
        kind: 'angle';
        at: string;
        a: string;
        b: string;
        arcs: MarkCount;
      }
    | { kind: 'right-angle'; at: string; a: string; b: string }
    /** Segments of equal length: at least two. */
    | { kind: 'equal'; lines: MarkLine[]; ticks: MarkCount }
    /** Lines that are parallel and distinct: at least two. */
    | { kind: 'parallel'; lines: MarkLine[]; arrows: MarkCount }
  );

/** Which of the two spheres (or bodies) a definition speaks of. */
export type InscriptionKind = 'inscribed' | 'circumscribed';

/**
 * The radius of a round body. Like everything in the scene, it is given by meaning, not by
 * a number: “radius of the inscribed circle of the base” (the radius of the base's inscribed
 * circle) survives a change of the pyramid's dimensions, while a number written in its place does not.
 */
export type BodyRadius =
  /** An expression: `2`, `5/2`, `√3`. */
  | { kind: 'expr'; value: string }
  /** The distance between two points — this is how a sphere circumscribed about a polyhedron is given. */
  | { kind: 'to-point'; from: string; to: string }
  /** The radius of the inscribed or circumscribed circle of a face — this is how a cone and a cylinder are inscribed. */
  | { kind: 'face-incircle'; refs: string[] }
  | { kind: 'face-circumcircle'; refs: string[] }
  /** Distance from point `from` to the plane of `refs` (a face cycle; the plane through the first three) — the radius of an inscribed sphere. */
  | { kind: 'to-plane'; from: string; refs: string[] }
  /** The radius of round body `bodyId` times an exact positive factor; an absent factor means 1 (never written as '1'). */
  | { kind: 'body-radius'; bodyId: string; factor?: string };

/**
 * A round body: a cylinder, a cone, a frustum of a cone or a sphere.
 *
 * It is not described by a list of faces and therefore lives beside the polyhedron, not
 * inside it. The axis and centre are given by scene points: then “cone inscribed in a pyramid” (a cone inscribed in a pyramid) is the vertex S, the centre of the base's
 * inscribed circle and its radius, that is, exactly what the problem statement says.
 */
export type SceneBody =
  | {
      id: string;
      kind: 'cylinder';
      /** The centres of the bases. */
      base: string;
      top: string;
      radius: BodyRadius;
      color?: SegmentColor;
      bold?: boolean;
      /** Removed from the drawings but kept in the document (D-055). */
      hidden?: true;
    }
  | {
      id: string;
      kind: 'cone';
      base: string;
      apex: string;
      radius: BodyRadius;
      color?: SegmentColor;
      bold?: boolean;
      /** Removed from the drawings but kept in the document (D-055). */
      hidden?: true;
    }
  | {
      id: string;
      kind: 'frustum';
      /** The centres of the lower and the upper base; the upper radius is the smaller. */
      base: string;
      top: string;
      radius: BodyRadius;
      topRadius: BodyRadius;
      color?: SegmentColor;
      bold?: boolean;
      /** Removed from the drawings but kept in the document (D-055). */
      hidden?: true;
    }
  | {
      id: string;
      kind: 'sphere';
      center: string;
      radius: BodyRadius;
      color?: SegmentColor;
      bold?: boolean;
      /** Removed from the drawings but kept in the document (D-055). */
      hidden?: true;
    };

/**
 * A body before it received a name. The conditional type distributes over the variants —
 * a plain `Omit` would collapse the discriminated union into one object without the
 * discriminating field, and `body.kind` would stop narrowing the type.
 */
type WithoutId<T> = T extends unknown ? Omit<T, 'id'> : never;

export type NewBody = WithoutId<SceneBody>;

/**
 * How a topology edge is presented — the whole of what a teacher may say about an edge
 * without touching the figure.
 *
 * The edge itself is never stored: it comes out of the hull's faces (D-030), and this
 * record only dresses the line the hull already draws. That is also why a second, drawn
 * segment over an edge stays refused (`withSegment`): one line would then answer twice
 * about its colour, its thickness and its visibility. So the vocabulary an ordinary drawn
 * line has — a dashed continuation past both ends, and an arrowhead that makes it a
 * vector — lives here instead, in the edge's own presentation, and carries no claim that
 * the teacher built anything.
 */
export interface EdgeStyleOverride {
  /** Canonical key `minId|maxId`; the edge itself comes only from the hull's faces. */
  key: string;
  color?: SegmentColor;
  bold?: boolean;
  /** Continue the line past both ends: dashed, and points can be placed along it. */
  extend?: true;
  /**
   * The end that carries the arrowhead — the edge is read as a vector towards it.
   *
   * An end id and not a flag: the key is sorted by id and so says nothing about
   * direction, while `A → B` and `B → A` are two different vectors. Must be one of the
   * two ids in `key`, and excludes `extend`: a vector ends at its arrowhead.
   */
  arrowTo?: string;
}

/**
 * How a face of the hull is presented — a colour a teacher paints it with.
 *
 * The same shape, and the same reason, as `EdgeStyleOverride` above: the face itself is
 * never stored, it comes out of the hull (D-030), and this record only dresses the surface
 * the hull already draws. “Paint face ABCD” is what a teacher does to point at one
 * without a laser pointer, and it carries no claim that anything was constructed.
 *
 * Unlike a section's fill, a face colour **goes away with “Fill surfaces”**: that
 * switch says the body is not opaque, and an unfilled face has no surface left to colour,
 * while a section is the teacher's own mark and stays. See `Scene.faceStyles` below and
 * the comment where the rule is applied.
 */
export interface FaceStyleOverride {
  /** Canonical key: the face's vertex ids sorted and joined — see `canonicalFaceKey`. */
  key: string;
  color: SegmentColor;
}

interface TemplateState {
  id: string;
  params: Record<string, string>;
}

/**
 * A point on the flat “Sketch” (sketch) page — a schematic textbook-style drawing,
 * not a vertex of the figure.
 *
 * Its coordinates are plain numbers, not the `Rad` the rest of the scene uses for exact
 * algebra. That is a deliberate departure from the product note that first sketched this
 * shape (it asked for `Rad`, "one document format, one drag grid"): `Rad`'s terms carry
 * `bigint`, and the document travels through `JSON.stringify` whole and often — file
 * export, share links, cloud sync, and an undo/redo equality check on every step
 * (`questionScene` in `app/questionScene.ts`) — none of which can serialize a `bigint`. A sketch
 * never needs exact algebra (D-013's radicals exist for lengths and angles a solver
 * proves; a sketch proves nothing), so a plain number loses nothing while staying
 * JSON-safe. It still snaps to a grid built on the same step a scene-point drag
 * uses (`COORD_STEP` in `model/drag.ts`) — the sketch's own grid subdivides and doubles
 * that step with the zoom (`ui/sketch/sketchGrid.ts`), so the two pages feel like one document
 * at the scale a sketch opens at.
 */
/**
 * Persisted placement of text that belongs to another sketch object.
 *
 * Offsets use sketch coordinates (positive Y points up), so the text follows its owner
 * while remaining adjustable. Missing means the renderer's automatic anchor and a
 * visible label. `hidden` stores only the exceptional value to keep old documents and
 * reset placements byte-small and semantically identical.
 */
export interface SketchLabelPlacement {
  offset?: [number, number];
  hidden?: true;
}

export interface SketchPoint {
  id: string;
  /** Own namespace, starting at «A» again — see `nextSketchPointName` in `model/sketch.ts`. */
  name: string;
  x: number;
  y: number;
  /**
   * The point appeared as a line's own endpoint and is deleted once nothing else needs
   * it — the sketch's own version of `ScenePoint.origin: 'segment'` above, set exactly
   * where that one is: tapping empty canvas with “Line / polyline” (`sketch-draw-at` in
   * `app/store/sketch.ts`), never “Place point” (`add-sketch-point`) or a preset
   * (`model/sketchPresets.ts`, built from named points on purpose). See
   * `deleteSketchLineWithOwnedPoints` below for the "nothing else needs it" test.
   */
  origin?: 'line';
  /**
   * Every sketch object carries an optional `accent` flag, and it means one thing
   * everywhere: “this is what is being talked about”. A schematic is read at a distance, in one look,
   * and the one thing a teacher needs to do to it that the pencil palette cannot express is
   * to lift a part of it out of the rest — the segment being proved equal, the plane the
   * section cuts. It is deliberately a flag and not a colour: a palette would invite a
   * drawing in five colours that means nothing in particular, while one accent keeps the
   * page readable and keeps the choice of colour with the theme rather than with the
   * document.
   */
  accent?: boolean;
  /** Manual adjustment of the point name; the point itself is never hidden. */
  labelPlacement?: SketchLabelPlacement;
}

/** How a sketch line's two points are read; the document parser checks the code against this list. */
export const SKETCH_LINE_KINDS = ['segment', 'ray', 'line', 'vector'] as const;
type SketchLineKind = (typeof SKETCH_LINE_KINDS)[number];

/** Which part of a sketch circle's outline is hidden: none, all of it, or the far half. */
export const SKETCH_CIRCLE_STYLES = ['solid', 'dashed', 'far-dashed'] as const;
type SketchCircleStyle = (typeof SKETCH_CIRCLE_STYLES)[number];

/** Light wash or textbook hatch of a closed sketch area. */
export const SKETCH_AREA_STYLES = ['fill', 'hatch'] as const;
type SketchAreaStyle = (typeof SKETCH_AREA_STYLES)[number];

/**
 * A line between two sketch points: solid or dashed (textbook shorthand for "hidden
 * behind the plane/body"), carrying the tick marks a schematic uses instead of measured
 * lengths — equal-length ticks and parallelism arrows.
 */
export interface SketchLine {
  id: string;
  /** Ids of two `SketchPoint`s — this sketch's own namespace, never a `ScenePoint`. */
  a: string;
  b: string;
  dashed: boolean;
  /**
   * How the two defining points are read. Missing means the legacy/default segment:
   * old v13 documents therefore keep exactly the same drawing after this feature lands.
   */
  kind?: SketchLineKind;
  /**
   * Plane clouds whose visible area hides this line. The renderer splits the stroke at
   * every named cloud: outside stays solid, inside becomes dashed. This is an explicit
   * schematic relation — geometric overlap alone cannot distinguish a line behind a
   * plane from a line lying in it.
   */
  occludedBy?: string[];
  /**
   * A teacher-authored perpendicular-to-plane mark at one defining point. As with every
   * sketch mark, this asserts the relation without asking the exact model to prove it.
   */
  perpendicularTo?: { blobId: string; at: 'a' | 'b' };
  /** Equal-length tick marks: none, or one to three strokes across the line. */
  equalMarks: 0 | 1 | 2 | 3;
  /** Parallelism arrows: none, single or double chevrons. */
  parallelMarks: 0 | 1 | 2;
  /**
   * A caption riding at the middle of the line — «a», “5 cm”, «h» — offset just off the
   * stroke so it never sits on it. Unlike a `SketchLabel`, which is placed at a spot of
   * its own and stays there, this one is stored on the line and therefore follows both
   * ends wherever they are dragged: the whole reason a length or a name written beside a
   * segment exists as its own field rather than as free text parked next to it.
   */
  caption?: string;
  /** Manual adjustment of `caption`; the line and its relation marks are unaffected. */
  labelPlacement?: SketchLabelPlacement;
  /** Marked out in the accent colour — see `SketchPoint.accent`. */
  accent?: boolean;
}

/**
 * A freehand stroke: whatever the teacher traced with “Pencil”, kept as the polyline
 * it was drawn as (thinned by `simplifyStroke` in `ui/sketch/sketchStroke.ts`, never resampled
 * into anything regular) and rendered as a smooth open curve.
 *
 * It names no points and nothing names it. That is the point of the tool: an arrow to
 * the thing being discussed, a wavy brace, a hatched corner — the marks a teacher makes
 * at the board that no object type in this model will ever have a name for. Being
 * nobody's endpoint, it moves and deletes as one whole, exactly like a `SketchBlob`.
 */
export interface SketchStroke {
  id: string;
  /** At least two points, in sketch coordinates. */
  path: [number, number][];
  dashed: boolean;
  /** Arrowhead on the final end turns a free stroke into a curved leader/connector. */
  arrow?: boolean;
  accent?: boolean;
}

/**
 * A circle or an ellipse — one type, because in a schematic they are the same object
 * seen from two places: head-on it is the circle of a planimetry problem, and tilted
 * away it is the foreshortened base of a cone or a cylinder, which a textbook draws as
 * an ellipse. Drawn out from its centre, so `rx` and `ry` are independent half-extents;
 * they are equal exactly when the teacher drew (or snapped to) a true circle.
 *
 * It has no centre point and no radius segment in the model. A circle here is a mark on
 * the page like every other sketch object, not a locus: nothing is computed from it, and
 * a point placed on its outline is placed there by the teacher's own hand.
 */
export interface SketchCircle {
  id: string;
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  /** Rotation in degrees. Optional so every existing circle remains an unrotated one. */
  rotation?: number;
  /**
   * `'solid'` — the whole outline; `'dashed'` — the whole outline hidden behind
   * something; `'far-dashed'` — the near half solid and the far half dashed, which is how
   * a textbook draws the base of a solid standing on the page. The three are one control
   * rather than a boolean plus an extra flag because they are three mutually exclusive
   * answers to one question: which part of this outline is hidden.
   */
  style: SketchCircleStyle;
  accent?: boolean;
}

/**
 * An angle mark at a vertex: the arc (or the little square of a right angle) a textbook
 * draws between two rays, with an optional caption — «α», «30°», «?».
 *
 * It is written in terms of three existing sketch points, so it follows them when they
 * are dragged; deleting any of the three deletes the mark (`deleteSketchPoint` in
 * `model/sketch.ts`), the same way a line goes with its endpoint. The three points do
 * not have to be joined by lines — a teacher marks the angle between two rays that are
 * often only implied — and the mark asserts nothing: `square` is the teacher saying "this
 * is a right angle", not a measurement of the drawn coordinates, exactly as `equalMarks`
 * on a line asserts equality the drawing does not have to honour.
 */
export interface SketchAngle {
  id: string;
  /** Ids of three distinct `SketchPoint`s: the corner, and one point on each ray. */
  vertex: string;
  a: string;
  b: string;
  /** Free text at the mark — empty when the angle is left unnamed. */
  label: string;
  /** Manual adjustment of `label`; the arc/square remains visible. */
  labelPlacement?: SketchLabelPlacement;
  /** Draw the right-angle square instead of arcs. */
  square: boolean;
  /** How many concentric arcs, the angle counterpart of `equalMarks`: one to three. Ignored while `square`. */
  arcs: 1 | 2 | 3;
  accent?: boolean;
}

/** A closed face/section on the schematic, defined by existing sketch points. */
export interface SketchArea {
  id: string;
  /** Three or more distinct point ids in boundary order. */
  points: string[];
  /** Light wash or textbook hatch; the boundary remains visible in either style. */
  style: SketchAreaStyle;
  accent?: boolean;
}

/**
 * The freehand "cloud" a textbook draws for an unspecified plane: a labelled area, not
 * a polygon with vertices that participate in anything. `path` is display-only — moving
 * or reshaping the blob never touches a point or a line.
 */
export interface SketchBlob {
  id: string;
  /** A Greek letter the teacher typed in, e.g. «α» — not a computed name. */
  label: string;
  path: [number, number][];
  /**
   * Accumulated visual rotation in degrees. The turn is already baked into `path` and
   * must not be applied again by a renderer; this value records the local frame for the
   * next transform. Width and height are derived after removing it, so numeric fields
   * and direct handles share the cloud's intrinsic axes.
   */
  rotation?: number;
  /** Manual adjustment of `label`; the plane cloud remains visible. */
  labelPlacement?: SketchLabelPlacement;
  accent?: boolean;
}

/** Free text placed and dragged like a point. */
export interface SketchLabel {
  id: string;
  x: number;
  y: number;
  text: string;
  accent?: boolean;
}

/**
 * The “Sketch” page: a schematic, textbook-style drawing kept beside the exact scene.
 *
 * This is the hard boundary the product decision drew (schematic-diagrams-proposal,
 * "the boundary with the exact model"): a sketch has no expressions, no convex hull, and never
 * resolves to `ResolvedScene`. It never enters a solver, never appears in a
 * `StatementReference`, and is never exported as coordinates — illustrating a problem
 * statement is not the same claim as measuring one, and the platform must not blur the
 * two (AGENTS.md: "do not present an approximate visualization as exact mathematics").
 */
export interface Sketch {
  points: SketchPoint[];
  lines: SketchLine[];
  blobs: SketchBlob[];
  labels: SketchLabel[];
  strokes: SketchStroke[];
  circles: SketchCircle[];
  angles: SketchAngle[];
  areas: SketchArea[];
}

export interface Scene {
  title: string;
  /** The template the figure came from (for regeneration by parameters). */
  template: TemplateState | null;
  points: ScenePoint[];
  segments: Segment[];
  circles: SceneCircle[];
  /** Polyhedra on chosen points: the points are stored, the faces are recomputed (D-030). */
  polyhedra: ScenePolyhedron[];
  /** Auxiliary polygons on chosen points, absent while there are none. */
  polygons?: ScenePolygon[];
  /** Sections by a plane: the plane is stored, the polygon is recomputed (D-092). */
  sections: SceneSection[];
  /** Round bodies beside the polyhedron: it remains the body of the vertices, they the body of their own. */
  bodies: SceneBody[];
  /**
   * Claims drawn on the figure; they name points only (see `SceneMark`). Absent while there are none, like
   * `Scene.polyhedra` in the key of a question: what a solver is handed is measured by its search budgets,
   * so a scene without marks must stay byte-for-byte what it was. Read it through `sceneMarks`.
   */
  marks?: SceneMark[];
  /**
   * The teacher's own solution, presented in the walkthrough and never checked (D-104). Like the sketch it is
   * not part of the question a solver reads, so it never stales a computed solution. Absent while there is none.
   */
  teacherSolution?: TeacherSolution;
  edgeStyles: EdgeStyleOverride[];
  /**
   * Colours a teacher painted faces with. Keyed canonically, like `edgeStyles`: a face
   * that stops existing simply stops being drawn, and its stale entry is ignored.
   */
  faceStyles: FaceStyleOverride[];
  /** The flat schematic page beside the exact figure — see `Sketch` for the boundary. */
  sketch: Sketch;
}

export interface ResolvedPoint {
  id: string;
  name: string;
  role: 'vertex' | 'aux';
  /** The exact position, or null if the definition has an error. */
  position: V3 | null;
  error: string | null;
  surfaceRoute?: SurfaceRouteGeometry;
}

export interface ResolvedScene {
  points: ResolvedPoint[];
  byId: Map<string, ResolvedPoint>;
  faceTraceErrors: ReadonlyMap<string, string>;
  /** Points with correct coordinates — the solvers work with them. */
  valid: (ResolvedPoint & { position: V3 })[];
  errors: { pointId: string; name: string; message: string }[];
}
