/**
 * The drawing record every picture of the figure consumes, and the answers a click on the scene gives.
 *
 * `App` assembles one `RenderFigure` (per-object hiding already removed, D-055) and the scene, the net and
 * the projection read it; this module has no three.js in it, so the state, the panels and the solver-side
 * actions can name these types without pulling WebGL in (as `view.ts` does for the saved view).
 */

import type { Containment } from '../geometry/containment';
import type { Vec } from '../geometry/vec';
import type { CoordinateAxis } from '../model/coordinateFrame';
import type { MarkPart } from './markShapes';

export interface RenderPoint {
  /** Circle attachment: its supporting face also carries points beyond the polygon. */
  faceIds?: readonly string[];
  id: string;
  name: string;
  xyz: [number, number, number];
  role: 'vertex' | 'aux';
  /** The exact coordinate notation — «(0; 4; 5/2)». Shown in the label and on hover. */
  coords: string;
}

export interface RenderSegment {
  /** A circle construction may extend beyond its supporting face polygon. */
  faceIds?: readonly string[];
  id: string;
  /** The endpoints' identifiers — a click on the edge uses them to fill in the task statement. */
  aId: string;
  bId: string;
  a: [number, number, number];
  b: [number, number, number];
  kind: 'edge' | 'drawn';
  /** Whether to draw the dashed extension beyond the endpoints and let a click hit it. */
  extend?: boolean;
  /** The styling, already parsed: the colour name is turned into a number where the figure is assembled. */
  color: number;
  bold?: boolean;
  /** An arrowhead at end b — the segment is drawn as a vector. */
  arrow?: boolean;
  /**
   * Dashed over its whole length, whatever hides it: a drawn segment the teacher made dashed.
   * Edges and sides of a polyhedron never carry it — their dash means "hidden from here".
   */
  dashed?: true;
  /**
   * A side of this polyhedron on points: drawn as an edge of the figure and dashed by its own
   * faces. `kind` stays `'drawn'`: `'edge'` means a side of the figure itself.
   */
  polyhedron?: string;
  /** This stroke represents the route attached to the dependent crossing point. */
  routePoint?: string;
}

interface RenderFace {
  ids: string[];
  corners: [number, number, number][];
  /**
   * The colour a face is filled with, or `undefined` — the ordinary fill.
   *
   * It comes and goes together with the fill itself: the «Surface fill» switch says that the
   * body is not opaque, and an unfilled face has nothing to paint. The section stays filled
   * all the same — see `RenderSection`: that is the teacher's own mark, not a statement that
   * the body is opaque.
   */
  color?: number;
}

/**
 * A circle on a face, already expanded into a closed polyline.
 *
 * It gets its visibility from the face as a whole: on a convex body everything lying in the
 * plane of a face turned toward the viewer is visible, and everything else is hidden by the
 * body. There is no need to cut the arc into pieces like an arbitrary segment — hence `faceIds`
 * instead of geometry.
 */
export interface RenderCircle {
  id: string;
  faceIds: string[];
  center: [number, number, number];
  /** The normal of the circle's plane — both the polyline and the projection ellipse are built from it. */
  normal: [number, number, number];
  radius: number;
  color: number;
  bold?: boolean;
}

/**
 * A section by a plane — an already computed polygon.
 *
 * The scene stores the plane, not this polygon (D-092): here it arrives ready, like everything
 * else on the drawing. The outline's visibility is decided by the general rule — the section
 * lies inside the body, and its far half is hidden exactly as any drawn segment is.
 */
export interface RenderSection {
  id: string;
  /** The letter of a plane in space, drawn at the corner of its window. */
  label?: string;
  /** A plane in space drawn as its window: it takes a press that places a point. */
  window?: true;
  /**
   * The vertices in section traversal order: the fill is built from them.
   *
   * For a round section this is its own polyline: the fill of a disc and the fill of a polygon
   * are one and the same fan triangulation, and no second code is needed for it.
   */
  corners: [number, number, number][];
  /**
   * The sides that the section draws itself.
   *
   * It does not draw a side already drawn as a segment or running along a figure edge: two
   * coinciding strokes read as one inexplicably bold line. Which ones those are is decided by
   * the drawing assembly in `App.tsx`, one for all three drawings.
   */
  sides: { a: [number, number, number]; b: [number, number, number] }[];
  color: number;
  bold?: boolean;
  /**
   * A section of a round body: a circle lying on the surface of that body.
   *
   * The general visibility rule does not work here: all points of such a line lie exactly on
   * the surface, and «inside the body» is false for them — the far half would stay solid.
   * `hiddenOnOwnSurface` decides, exactly as for the outline of the bases, and the middle of a
   * piece is given by `arcMidpoint`: for an arc it does not coincide with the middle of the chord.
   */
  circle?: {
    /** The body on whose surface the circle lies; the others hide it in the ordinary way. */
    bodyId: string;
    center: Vec;
    normal: Vec;
    radius: number;
    /** Its own copy of the body: the section is visible even when the body itself is removed from the drawing. */
    solid: RenderSolid;
  };
  /**
   * An oblique section of a round body: the true conic, sampled (D-003), lying on the lateral
   * surface of that body. `corners` is its closed boundary and `sides` the chords across a base;
   * the spans are the curve between them, each with a point of the curve at its middle, which
   * `hiddenOnOwnSurface` needs and a chord's middle cannot give. The rule is the circle's.
   */
  curve?: {
    bodyId: string;
    solid: RenderSolid;
    spans: { from: Vec; to: Vec; mid: Vec }[];
  };
}

/** An auxiliary polygon carries its boundary through the same drawing layer as plane cuts. */
export type RenderPolygon = Pick<RenderSection, 'id' | 'corners' | 'sides' | 'color' | 'bold'> & {
  kind: 'polygon';
  refs: string[];
};

/**
 * A round body in numbers. The shape is the same as the visibility geometry sees it: one record
 * for both uses, so that drawing and occlusion do not diverge in their understanding of the body.
 */
export type RenderSolid =
  | { kind: 'cylinder'; base: Vec; top: Vec; radius: number }
  | { kind: 'cone'; base: Vec; apex: Vec; radius: number }
  | { kind: 'frustum'; base: Vec; top: Vec; radius: number; topRadius: number }
  | { kind: 'sphere'; center: Vec; radius: number };

/**
 * A teacher's mark, already drawn into strokes (`markShapes.ts`): a few short polylines in space beside the
 * lines it speaks of. Only a mark that is true and not hidden reaches the drawing, so nothing here can be a
 * claim the figure does not bear out, and nothing hidden stays an active area (D-073).
 */
export interface RenderMark {
  id: string;
  /** The pieces a mark is made of, each standing on its own points: the net places each where its points lie (`MarkPart`). */
  parts: MarkPart[];
  /** The size of the figure the strokes were scaled by; a flat drawing scales the same pieces by it. */
  size: number;
  /** Every stroke of every part, in space. */
  strokes: [number, number, number][][];
  color: number;
  /** The place the mark is about: where a menu opens from it. */
  anchor: [number, number, number];
}

export interface RenderBody {
  id: string;
  solid: RenderSolid;
  color: number;
  bold?: boolean;
}

/**
 * A polyhedron on points as every drawing sees it: its faces and its fill. What contains it, so that it
 * is drawn through that body (D-070), is in `RenderFigure.containment`. Structurally a `PolyhedronShell`.
 */
export interface RenderPolyhedron {
  id: string;
  faces: { ids: string[]; corners: [number, number, number][] }[];
  /** An interior point of the body: the faces are oriented away from it. */
  centre: Vec;
  /** The ink of its sides. */
  color: number;
  /** The translucent fill of its faces. */
  fill: number;
  bold?: boolean;
}

export interface RenderFigure {
  points: RenderPoint[];
  segments: RenderSegment[];
  faces: RenderFace[];
  /** The polyhedra on points that are drawn: not hidden, and buildable. */
  polyhedra: RenderPolyhedron[];
  circles: RenderCircle[];
  sections: RenderSection[];
  polygons?: RenderPolygon[];
  bodies: RenderBody[];
  marks: RenderMark[];
  /**
   * Which body lies in which — the figure, the round bodies, the polyhedra on points (`geometry/containment.ts`).
   * A body is drawn through its containers and a click inside it goes to it, not to them (D-070, D-073);
   * decided once where the figure is assembled so the scene and both flat drawings read the same answer.
   */
  containment: Containment;
}

/** What appears on a click: a place and a verbal description — «midpoint of AB», «centre of ABCD». */
export interface FacePreview {
  at: [number, number, number];
  label: string;
}

export type BodySurface = 'base' | 'top' | 'side' | 'sphere';

export interface BodyPreview extends FacePreview {
  surface: BodySurface;
}

/** Exactly where the ray hit the face — enough to place a point there. */
export interface FacePickHit {
  corners: [number, number, number][];
  at: [number, number, number];
}

export interface BodyPickHit {
  at: [number, number, number];
}

/**
 * Exactly where the click landed: the object under the pointer together with the place on it — as one thing.
 *
 * A click knows both, and they must not be separated: a point is placed by the place, and a
 * place without an object means nothing. A face carries its own corners in the same coordinates
 * in which the ray hit, from which the fractions are computed, and while the figure is being
 * unfolded they stay correct even though the face has already moved away from its vertices in the scene.
 */
export type ScenePickHit =
  | ({ kind: 'face'; ids: string[] } & FacePickHit)
  | ({ kind: 'body'; id: string } & BodyPickHit)
  | { kind: 'circle'; id: string; at: [number, number, number] }
  /** An axis of the coordinate frame; the point takes its coordinate from `at`. */
  | { kind: 'axis'; axis: CoordinateAxis; at: [number, number, number] }
  /** A plane in space: the point is written by two of its coordinates (`on-plane`). A section of a body takes no point. */
  | { kind: 'plane'; id: string; at: [number, number, number] }
  | { kind: 'line'; pointIds: [string, string]; at: [number, number, number] };

/**
 * What the fixed introduction asks a teacher to press on the drawing.
 *
 * A lesson step waits either for a point or for a whole line — the edge an action starts
 * from, the second line of an intersection. Both are marked the same way: a ring at the
 * place to press, and, for a line, the line itself lit along its length.
 */
export type PracticeTarget = { kind: 'point'; id: string } | { kind: 'line'; a: string; b: string };
