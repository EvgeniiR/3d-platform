/**
 * How far each coordinate half-axis extends.
 *
 * The axis length is not decoration but part of the drawing: it is how a reader finds the origin
 * and the directions in which x, y, z grow. So it has two requirements at once, and they pull in
 * opposite directions. An axis must reach **beyond** the figure, otherwise its arrowhead end hides
 * inside the body and the label lands on the edges. And it must stay **inside the frame** of
 * «fit to view», otherwise the arrow with its letter runs off the edge of the canvas — which is
 * what happened while the length was constant: for a cube the x and z labels stood beyond the
 * boundary, and for a sphere of radius 3 the axes ran from −1 to +5, ending inside the body.
 *
 * The module deliberately does not depend on three.js — only numbers — so the rule is checked by
 * sweeping over figures rather than by looking at a scene.
 */

export interface AxisFrame {
  /** The figure's box together with the bodies and the origin: minimum and maximum per axis. */
  min: [number, number, number];
  max: [number, number, number];
  /** The centre of the «fit to view» frame and its radius — the very sphere the camera aims at. */
  centre: [number, number, number];
  radius: number;
  /** The scene's screen unit: the offsets for the arrowhead and the letter are measured from it. */
  unit: number;
}

/** A numeric box independent of three.js: minimum and maximum along the three axes. */
export interface Box3Like {
  min: [number, number, number];
  max: [number, number, number];
}

/**
 * The figure's box, ready for both the camera and the axes: it always includes the origin and is
 * never empty.
 *
 * A figure without points and bodies — the ordinary state of «Sketch» and the result of
 * «Empty scene» in the templates, not a rare edge case — has no box of its own. Previously the
 * camera and the axes had two different fallbacks for this case: an asymmetric box with its
 * centre shifted away from the origin for the camera (so the orbit did not rotate about zero) and
 * a box collapsed to a point for the axes (so their length degenerated to one cell). Here there
 * is one variant for both places — a box symmetric about the origin: then the centre coincides
 * with the origin, and the axes get their length the same way as for any other figure.
 */
export function resolveFigureBox(gathered: Box3Like | null): Box3Like {
  const base = gathered ?? { min: [-2, -2, -2], max: [2, 2, 2] };
  return {
    min: [Math.min(base.min[0], 0), Math.min(base.min[1], 0), Math.min(base.min[2], 0)],
    max: [Math.max(base.max[0], 0), Math.max(base.max[1], 0), Math.max(base.max[2], 0)],
  };
}

/** The axis length is rounded to a quarter of a unit: otherwise the axes would be rebuilt every frame. */
export function quantizeAxis(value: number, outward = false): number {
  return Math.max((outward ? Math.ceil(value * 4) : Math.round(value * 4)) / 4, 0.25);
}

/**
 * How far the axis may extend in this direction so that the arrowhead with its letter stay in
 * the frame.
 *
 * The «fit to view» frame is a sphere of radius `radius · 1.25` around the middle of the scene.
 * We intersect it with the axis ray and leave room for the letter itself.
 */
export function axisReach(frame: AxisFrame, dir: readonly [number, number, number], labelGap: number): number {
  const limit = Math.max(frame.radius, 1) * 1.25 - labelGap;
  const along = frame.centre[0] * dir[0] + frame.centre[1] * dir[1] + frame.centre[2] * dir[2];
  const centreLengthSq = frame.centre[0] ** 2 + frame.centre[1] ** 2 + frame.centre[2] ** 2;
  const perpendicular = Math.max(centreLengthSq - along * along, 0);
  const half = Math.sqrt(Math.max(limit * limit - perpendicular, 0));
  // The radius already reserves the label offset. The intersection is positive
  // because the figure box includes the origin; a minimum fraction of the scene
  // radius could push the letter outside the frame in a shifted figure.
  return Math.max(along + half, 0);
}

/** Both halves of one axis: forward along the direction and backward against it. */
export function axisSpan(frame: AxisFrame, axis: 0 | 1 | 2): { forward: number; backward: number } {
  const dir: [number, number, number] = [0, 0, 0];
  dir[axis] = 1;
  const back: [number, number, number] = [0, 0, 0];
  back[axis] = -1;
  // The arrowhead stands clear of the vertex the axis passes through. An axis that ends at the
  // figure's own corner puts its arrowhead on that vertex, and the edge it runs along then reads
  // as a vector of the figure (an edge AB of a cube standing on the origin A, with the x axis
  // along it). A gap of a third of the unit leaves the head clearly beyond the corner.
  const gap = frame.unit * 0.32;
  const labelGap = frame.unit * 0.1;

  const outward = Math.max(frame.max[axis], 0) + gap;
  // The negative half is no shorter than a quarter of the positive one: otherwise, for a figure
  // lying entirely in the first octant, the axes look like two sticks from a corner rather than
  // like a coordinate system.
  const inward = Math.max(-Math.min(frame.min[axis], 0) + gap, outward * 0.22);
  return {
    // Rounding inward can consume the small space available beyond an axial vertex.
    // One outward quarter-unit is the existing fit tolerance for axis decoration.
    forward: quantizeAxis(Math.min(outward, axisReach(frame, dir, labelGap)), true),
    backward: quantizeAxis(Math.min(inward, axisReach(frame, back, labelGap))),
  };
}

/** Keep the whole arrow cone beyond the figure, including a vertex's visible marker. */
export function axisHeadHeight(frame: AxisFrame, axis: 0 | 1 | 2, forward: number, drawScale: number): number {
  const wanted = frame.unit * 0.07 * drawScale;
  const vertexRadius = Math.max(frame.unit * 0.017, 0.02) * drawScale;
  const readingGap = frame.unit * 0.02;
  const available = forward - Math.max(frame.max[axis], 0) - vertexRadius - readingGap;
  // At the largest classroom scale a full-size head and its letter may not both fit.
  // Shorten the decorative head rather than extend the frame or cover a vertex.
  return Math.min(wanted, Math.max(available, 0));
}
