/**
 * The description of the scene view — without the scene itself.
 *
 * These types belong to the saved document, while `viewport.ts` drags three.js along with it:
 * keeping them there would pull WebGL into the save tests. Here they are read by the document,
 * by the state and by the viewport itself.
 */

/** Drawing switches: what exactly is drawn in the scene. */
export interface ViewportFlags {
  labels: boolean;
  axes: boolean;
  grid: boolean;
  faces: boolean;
  /** Whether to show the coordinates right in the point's label. */
  coords: boolean;
  /** Whether to draw lines hidden by the body dashed, as on a drawing. */
  dashed: boolean;
  /**
   * Whether the axes carry the frame's own unit vectors i, j, k (D-102). Part of the frame
   * drawing, not a scene object: drawn only while the axes are, never stored as a construction.
   */
  unitVectors: boolean;
  /**
   * Whether the ticks of the axes carry their integers. Part of the frame drawing like the unit
   * vectors: drawn only with the axes, thinned to the room on screen, never a scene object.
   */
  axisNumbers: boolean;
}

export type StandardView = 'iso' | 'top' | 'bottom' | 'front' | 'side';

/** Where dragging a free point leads: horizontally or in height. */
export type DragAxis = 'plane' | 'vertical';

/**
 * How the 3D scene is drawn: in perspective, as the eye sees it, or in the parallel
 * projection a school textbook draws in — parallel lines stay parallel, midpoints stay
 * midpoints. A code, saved with the lesson (`PresentationState.projection`).
 */
export type Projection = 'perspective' | 'parallel';
export const PROJECTIONS: readonly Projection[] = ['perspective', 'parallel'];

/**
 * What intercepts a click. The round body comes last: a point, an edge and a face on it or next
 * to it must win — the body is large and would otherwise swallow everything under it.
 *
 * A section has two drawn parts and therefore two kinds of target under one name: the outline is
 * a thin target with line priority, the fill is an area competing by depth. Inside a closed body
 * a click on the fill therefore goes to the nearest face, and that is correct (D-073): the
 * object catalogue leads to the section itself.
 *
 * The fill of a polyhedron on points is an area target of the same kind as a section's fill:
 * it takes the press ahead of the figure's surfaces while "Fill surfaces" is on (D-073). Its
 * sides are ordinary `'segment'` targets.
 *
 * An axis of the coordinate frame is a thin target searched on screen right after the lines, so a
 * drawn segment along it wins; it exists only while the axes are shown (D-073, D-102).
 *
 * The grid is the last target and only the tools that place a point ask for it: in a scene without a
 * figure, while it is drawn, a press on the plane Oxy inside it gives a point (D-102). It is never
 * among the kinds a selection or a menu asks for.
 *
 * `window` is `section` restricted to the windows of planes in space: the tools that place a point ask
 * for it, and a section of a body stays out of their way (D-103).
 */
export type PickKind =
  | 'point'
  | 'segment'
  | 'axis'
  | 'grid'
  | 'circle'
  | 'section'
  | 'polygon'
  | 'mark'
  | 'window'
  | 'polyhedron'
  | 'polyhedron-face'
  | 'face'
  | 'body';

/**
 * How large the readable parts of a drawing are: the letters, the point markers, the
 * line widths and the arrowheads.
 *
 * One setting rather than three, because the cause is one — «not visible from the back
 * desk». Enlarging only the letters would leave them standing over hairlines, so the
 * step multiplies everything a person reads from a distance. It is a preparation
 * choice like the switches beside it: saved with the lesson, never applied on its own
 * when the walkthrough starts, because a teacher who prepared one drawing must not meet
 * another in front of the class.
 */
export type LabelScale = 'normal' | 'large' | 'huge';

/** The steps in the order the control offers them, and the order the factors grow in. */
export const LABEL_SCALES: readonly LabelScale[] = ['normal', 'large', 'huge'];

export interface LabelScaleStep {
  /**
   * Multiplies every readable size: label text and the offsets that keep labels off
   * their own markers, point markers, line widths, arrowheads. It multiplies and never
   * replaces, so a bold line stays bolder than a plain one at every step.
   */
  readonly factor: number;
  /**
   * Opacity of the chip behind a label. A larger translucent block reads worse, not
   * better — the drawing shows through more of it — so the enlarged steps let less
   * through.
   */
  readonly veil: number;
}

/**
 * The single table of steps. The scene, both flat drawings, the stylesheet and the
 * tests read it from here; there is no second copy of these numbers anywhere. The top
 * step is close to double, which is what the last row of a classroom needs.
 */
export const LABEL_SCALE_STEPS: Readonly<Record<LabelScale, LabelScaleStep>> = {
  normal: { factor: 1.12, veil: 0.88 },
  large: { factor: 1.6, veil: 0.95 },
  huge: { factor: 2, veil: 0.95 },
};

export function labelScaleFactor(scale: LabelScale): number {
  return LABEL_SCALE_STEPS[scale].factor;
}
