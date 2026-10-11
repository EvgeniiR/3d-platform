/**
 * The camera's flight to the viewpoint of a solution step (“View …”, "Look at …").
 *
 * The rules live apart from `viewport.ts`, like `frame.ts` beside them: they are arithmetic
 * over a camera offset and a direction, and a test sweeps them over a grid of both without
 * a WebGL context.
 *
 * The camera orbits the point it looks at and keeps its distance; the direction it looks
 * from turns. It turns the way the orbit itself turns — in the camera's own spherical
 * coordinates about the vertical `Oz`, azimuth and elevation together — rather than along a
 * great circle. A great circle between two sides of the figure runs over the pole, where an
 * orbit whose up is fixed spins the whole picture about the line of sight; turning azimuth
 * and elevation never passes the pole on the way and reaches it only when the step asks to
 * look straight down or up.
 *
 * There the world vertical has no image, and which way the picture is turned is decided by
 * the same rule the flat drawing of that step uses (`drawingAxes`), so the class sees the
 * figure turned the same way in both. The camera then stands a ten-thousandth off the exact
 * vertical, as the standard views do: exactly on it, the up of the frame is undefined.
 *
 * A look along a line has one more thing to do. The orbit rig is a perspective camera, and
 * in perspective a line shows end-on — the edge of a dihedral angle as a point, its faces as
 * two rays — only from a point of that line; from anywhere else it still shows as a short
 * stroke running to the vanishing point. In parallel projection any camera on the look
 * direction sees the line end-on, but it stands off the middle of the frame unless the
 * orbit centre is on it. So when the step names such a line (`StepView.aim`), the centre of
 * the orbit slides onto it, the shortest way, while the camera turns — the line then
 * stands at the middle in either projection; and since the figure is now framed around
 * another centre, the camera draws back just enough for the sphere the figure stood in to
 * stay as far inside the frame as it was.
 *
 * An overlay drawer — a side column on a narrow screen — covers part of the canvas, and a
 * flight aimed at the middle of the whole canvas would leave the figure against the
 * drawer's edge. So the flight aims at the middle of what the drawer leaves (`FlightOptions.strip`):
 * the orbit centre is drawn that many pixels off the canvas middle, by moving the camera's
 * principal point rather than the camera, since only a camera on the line sees it end-on.
 * The offset is part of the pose and turns with the flight (`CameraPose.shift`). It is
 * applied to the rig (`applyScreenShift`), and the parallel camera copies it from there
 * (`syncParallelCamera`).
 */

import type { PerspectiveCamera } from 'three';
import { drawingAxes, rightFor } from '../geometry/project';
import type { Vec } from '../geometry/vec';

/** How long the flight takes: long enough to follow, short enough not to wait for. */
export const FLIGHT_MS = 600;

/** How far off the exact vertical a look straight down or up stands — as in the standard views. */
export const POLE_MARGIN = 1e-4;

export type Triple = readonly [number, number, number];

/** Where a camera stands and the point its orbit turns about. */
export interface CameraPose {
  position: Triple;
  target: Triple;
  /**
   * Where the orbit centre is drawn: CSS pixels right of the canvas middle (negative to
   * the left). Absent means the middle, where every camera but a flight's draws it.
   */
  shift?: number;
  /** The same below the canvas middle (negative above it): the room a caption takes at the bottom. */
  shiftY?: number;
}

export interface Flight {
  /** Milliseconds; zero when the camera jumps. */
  readonly duration: number;
  /** The camera and the centre of its orbit at `elapsed` milliseconds. */
  poseAt(elapsed: number): CameraPose;
  /** The flight has arrived. */
  done(elapsed: number): boolean;
}

export interface FlightOptions {
  /** The drawing's up for a look straight down or up (`StepView.up`). */
  up?: Triple | null;
  /** A point of the line the look runs along (`StepView.aim`). */
  aim?: Triple | null;
  /** The sphere the figure stands in, kept as far inside the frame when the centre moves. */
  figure?: { centre: Triple; radius: number } | null;
  /** The reader's system asks for no animation: the first frame is the last. */
  reducedMotion?: boolean;
  /**
   * The part of the canvas an overlay drawer leaves (`stripFrame`): the flight ends with
   * the orbit centre drawn `shift` pixels off the canvas middle, at the middle of that
   * part, and the camera `scale` times farther so the figure fits it.
   */
  strip?: { shift: number; shiftY?: number; scale: number } | null;
}

/** Slow out of the start and into the end: nothing jerks at either end of the turn. */
export function easeInOut(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x < 0.5 ? 4 * x * x * x : 1 - ((-2 * x + 2) ** 3) / 2;
}

function unit(v: Triple): Triple | null {
  const size = Math.hypot(v[0], v[1], v[2]);
  return size > 1e-12 && Number.isFinite(size) ? [v[0] / size, v[1] / size, v[2] / size] : null;
}

/** Wrap an angle difference into (−π, π]: the azimuth turns the short way round. */
function shortest(delta: number): number {
  let wrapped = delta % (2 * Math.PI);
  if (wrapped > Math.PI) wrapped -= 2 * Math.PI;
  if (wrapped <= -Math.PI) wrapped += 2 * Math.PI;
  return wrapped;
}

/**
 * Where the camera ends: behind the figure as seen along `direction`, in spherical
 * coordinates about `Oz` — the elevation from the vertical and the azimuth.
 */
function endOf(view: Triple, up: Triple | null): { theta: number; phi: number } {
  const back: Triple = [-view[0], -view[1], -view[2]];
  const phi = Math.acos(Math.min(1, Math.max(-1, back[2])));
  if (Math.sin(phi) >= POLE_MARGIN) return { theta: Math.atan2(back[1], back[0]), phi };
  // Straight down or up. A camera a hair off the vertical towards `h` sees `−h` as up when
  // it stands above the figure and `h` when it stands below; the up wanted is the one the
  // flat drawing has.
  const { ey } = drawingAxes(view as Vec, rightFor(view as Vec, up as Vec | null));
  const above = back[2] > 0;
  const toward = above ? [-ey[0], -ey[1]] : [ey[0], ey[1]];
  return { theta: Math.atan2(toward[1], toward[0]), phi: above ? POLE_MARGIN : Math.PI - POLE_MARGIN };
}

const minus = (a: Triple, b: Triple): Triple => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Triple, b: Triple): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const along = (a: Triple, v: Triple, k: number): Triple => [a[0] + v[0] * k, a[1] + v[1] * k, a[2] + v[2] * k];

/**
 * The flight from the camera as it stands to a look along `direction`.
 *
 * `null` when there is nowhere to fly: a camera sitting on its target, or no direction.
 */
export function planFlight(from: CameraPose, direction: Triple, options: FlightOptions = {}): Flight | null {
  const offset = minus(from.position, from.target);
  const distance = Math.hypot(offset[0], offset[1], offset[2]);
  const start = unit(offset);
  const view = unit(direction);
  if (!start || !view || !(distance > 0)) return null;

  const end = endOf(view, options.up ? unit(options.up) : null);
  const phi0 = Math.acos(Math.min(1, Math.max(-1, start[2])));
  // A camera exactly on the vertical has no azimuth; the orbit never leaves one there, but
  // a caller may, and then the turn takes the azimuth of the end.
  const theta0 = Math.hypot(start[0], start[1]) > 0 ? Math.atan2(start[1], start[0]) : end.theta;
  const turn = shortest(end.theta - theta0);
  const rise = end.phi - phi0;

  // The centre slides onto the line through the aim, to its point nearest the old centre.
  const aim = options.aim ?? null;
  const target = aim ? along(aim, view, dot(minus(from.target, aim), view)) : from.target;
  const figure = options.figure;
  const reach = (centre: Triple): number => figure ? figure.radius + Math.hypot(...minus(centre, figure.centre)) : 1;
  const farther = (figure && aim ? Math.max(1, reach(target) / reach(from.target)) : 1) * Math.max(1, options.strip?.scale ?? 1);
  const shift0 = from.shift ?? 0;
  const shift1 = options.strip?.shift ?? 0;
  const shiftY0 = from.shiftY ?? 0;
  const shiftY1 = options.strip?.shiftY ?? 0;
  const duration = options.reducedMotion ? 0 : FLIGHT_MS;

  return {
    duration,
    poseAt(elapsed) {
      const share = duration > 0 ? easeInOut(elapsed / duration) : 1;
      if (share <= 0) return { position: from.position, target: from.target, shift: shift0, shiftY: shiftY0 };
      const theta = theta0 + turn * share;
      const phi = phi0 + rise * share;
      const at = along(from.target, minus(target, from.target), share);
      const radius = distance * (1 + (farther - 1) * share);
      return {
        target: at,
        position: [
          at[0] + radius * Math.sin(phi) * Math.cos(theta),
          at[1] + radius * Math.sin(phi) * Math.sin(theta),
          at[2] + radius * Math.cos(phi),
        ],
        shift: shift0 + (shift1 - shift0) * share,
        shiftY: shiftY0 + (shiftY1 - shiftY0) * share,
      };
    },
    done(elapsed) {
      return elapsed >= duration;
    },
  };
}

/**
 * Draw the camera's orbit centre `shift` CSS pixels right of and `shiftY` below the middle of a `width` ×
 * `height` canvas — the principal point moves, the camera does not. Zero clears it. The
 * projection matrix is rebuilt either way, so a caller that changed the aspect gets it
 * applied with the offset.
 */
export function applyScreenShift(camera: PerspectiveCamera, shift: number, width: number, height: number, shiftY = 0): void {
  if ((Math.abs(shift) < 1e-3 && Math.abs(shiftY) < 1e-3) || width <= 0 || height <= 0) camera.clearViewOffset();
  else camera.setViewOffset(width, height, -shift, -shiftY, width, height);
}
