import { CUBE_C, HALF, SUN_RANGE, clampSun, type SunRange } from './model';

const RANGES: Readonly<Record<string, SunRange>> = {
  // The pyramid is wider and taller than the cube: past these suns its shadow, or a letter beside it, would leave the page.
  edges: { u0: 0.18, u1: 0.42, v0: 0.24, v1: 0.6 },
  // The camera stands close here, and past these suns the rail on the sheet would run under the bands. Across, the disc has only the
  // room between the cube and the table: with its ring clear of the table at the one end, below u = 0.2 it would come onto the cube.
  ratio: { ...SUN_RANGE, u0: 0.2, v0: 0.04, v1: 0.46 },
  // From the level view the highest suns rise steeply on the screen: to keep them under the band the disc would have to come in so
  // far that it stood on the corner of the cube. The case of the step, a right angle that stays right or not, needs none of them.
  // The lowest suns across bring the ring onto the number of the right angle by the corner.
  ang: { ...SUN_RANGE, v0: -0.09, v1: 0.4 },
  // Every trace and a long run of each line across the page stay on the page: with less u the drawing runs into the corner of the
  // page and a trace onto its edge. Below v = 0 the edges only come apart again into lines too close to tell from one, so the
  // range ends on the special position itself, which the hand reaches by going down.
  par: { ...SUN_RANGE, u0: 0.25, v0: 0 },
};

/**
 * What the answer line says, as a function of where the sun has stopped. Each caption names the
 * claims it makes (`checks`), and the regression sweep walks the whole reachable range of every step
 * through the same snapping and tests each claim on the geometry, so a caption cannot be false
 * anywhere the teacher can put the sun. A caption is asked only of a sun at rest: the words never
 * react to a sun that is passing through.
 */

const SNAP = 0.022;
/**
 * At `par` a rest snaps by the angle of the sun to a special position, not by a distance: what decides whether two traces read as
 * two lines is how far apart they stand, and that goes with the angle. Past this angle the pairs stand well apart on any screen.
 */
const SNAP_TURN: Readonly<Record<string, number>> = { par: Math.sin((5 * Math.PI) / 180) };
const isZero = (x: number) => Math.abs(x) < 1e-9;

/** The special positions a step can come to rest on: lines of the (u, v) plane, a*u + b*v = 0. */
const LINES: Readonly<Record<string, readonly (readonly [number, number])[]>> = {
  ang: [[0, 1]],
  par: [
    [0, 1],
    [1, -1],
  ],
};

export const rangeOf = (step: string): SunRange => RANGES[step] ?? SUN_RANGE;

/** Where the sun comes to rest: inside the range, and exactly on a special position if it stopped near one. */
export function snapSun(step: string, sunU: number, sunV: number): readonly [number, number] {
  const range = rangeOf(step);
  let [u, v] = clampSun(sunU, sunV, range);
  for (const [a, b] of LINES[step] ?? []) {
    const l = Math.hypot(a, b);
    const d = (a * u + b * v) / l;
    const turn = SNAP_TURN[step];
    if (turn ? Math.abs(d) < turn * Math.hypot(u, v) : Math.abs(d) < SNAP) {
      [u, v] = clampSun(u - (a / l) * d, v - (b / l) * d, range);
      // Clamped off the line at a side of the range: slide along that side onto the line. Left a hair off it, the sun would
      // stand where the drawing shows two edges on one line and the caption says they are apart.
      if (!isZero(a * u + b * v)) {
        if ((v === range.v0 || v === range.v1) && !isZero(a)) [u, v] = clampSun((-b * v) / a, v, range);
        else if ((u === range.u0 || u === range.u1) && !isZero(b)) [u, v] = clampSun(u, (-a * u) / b, range);
      }
      if (isZero(a * u + b * v)) break;
    }
  }
  return [u + 0, v + 0];
}

export type Claim =
  | 'raysParallel'
  | 'depthEdgeChanges'
  | 'flatEdgeKept'
  | 'angleRight'
  | 'angleNotRight'
  | 'faceKept'
  | 'lineStraight'
  | 'mergeTwo'
  | 'mergeOne'
  | 'depthParallelDistinct'
  | 'midpointKept'
  | 'equalParts'
  | 'pyrEdgesStraight'
  | 'heightKept';

export interface Caption {
  readonly key: string;
  readonly checks: readonly Claim[];
  /** A Russian message source. */
  readonly answer: string;
}

export function caption(step: string, u: number, v: number): Caption | null {
  switch (step) {
    case 'rays':
      return {
        key: 'rays',
        checks: ['raysParallel'],
        answer: 'Солнце далеко, поэтому в нашей модели его лучи параллельны. Тень каркаса на листе — параллельная проекция куба.',
      };
    case 'len':
      return {
        key: 'len',
        checks: ['depthEdgeChanges', 'flatEdgeKept'],
        answer: 'Не всегда: ребро вглубь меняется, а ребро, параллельное листу, — нет.',
      };
    case 'ang':
      return isZero(v)
        ? {
            key: 'ang.right',
            checks: ['angleRight', 'faceKept'],
            answer: 'При таком солнце этот угол случайно остался прямым. Это особый случай.',
          }
        : {
            key: 'ang',
            checks: ['angleNotRight', 'faceKept'],
            answer: 'Не всегда. Фигуры, параллельные листу, не меняются: поэтому две грани остались квадратами.',
          };
    case 'line':
      return {
        key: 'line',
        checks: ['lineStraight'],
        answer: 'Да. Исключение одно: прямая вдоль лучей становится точкой, как диагональ только что.',
      };
    case 'par':
      return isZero(v) || isZero(u - v)
        ? {
            key: 'par.merge',
            checks: [isZero(v) ? 'mergeTwo' : 'mergeOne'],
            answer: 'Здесь рёбра легли на одну прямую: параллельные могут слиться.',
          }
        : {
            key: 'par',
            checks: ['depthParallelDistinct'],
            answer: 'Здесь тени параллельны. Если тени параллельных прямых — прямые, они параллельны или совпадают.',
          };
    case 'ratio':
      return {
        key: 'ratio',
        checks: ['midpointKept', 'equalParts'],
        answer: 'Луч из середины ребра делит его тень пополам. По теореме Фалеса параллельные лучи отсекают на тени два равных отрезка.',
      };
    case 'edges':
      return {
        key: 'edges',
        checks: ['pyrEdgesStraight', 'heightKept'],
        answer: 'Вверх: высота параллельна листу и не искажается. Так находим S. Соединяем S с вершинами — это боковые рёбра.',
      };
    default:
      return null;
  }
}

/** Where the images of A1B and DC1 cross, as parameters along each. They always cross as lines. */
export function trapCross(u: number, v: number): { readonly t: number; readonly r: number } {
  const h = HALF;
  const zf = CUBE_C[2] + h;
  const zb = CUBE_C[2] - h;
  const cx = CUBE_C[0];
  const cy = CUBE_C[1];
  const a0 = [cx - h - u * zf, cy + h - v * zf];
  const a1 = [cx + h - u * zf, cy - h - v * zf];
  const b0 = [cx - h - u * zb, cy - h - v * zb];
  const b1 = [cx + h - u * zb, cy + h - v * zb];
  const d1 = [a1[0] - a0[0], a1[1] - a0[1]];
  const d2 = [b1[0] - b0[0], b1[1] - b0[1]];
  const m = [b0[0] - a0[0], b0[1] - a0[1]];
  const den = d1[0] * d2[1] - d1[1] * d2[0];
  return { t: (m[0] * d2[1] - m[1] * d2[0]) / den, r: (m[0] * d1[1] - m[1] * d1[0]) / den };
}
