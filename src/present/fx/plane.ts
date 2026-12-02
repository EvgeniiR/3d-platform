import { dot, type Vec } from '../../geometry/vec';
import { direction, shadow } from './geo';

/** The rectangle of the sheet: its centre and half sizes. */
export interface Window {
  readonly c: Vec;
  readonly w: number;
  readonly h: number;
}

export const CORNERS = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
] as const;

export const cornersOf = (win: Window): Vec[] => CORNERS.map(([i, j]) => [win.c[0] + i * win.w, win.c[1] + j * win.h, win.c[2]]);

/** Monotone cubic through knots: the plane may slow down, never turn back, and never jump in speed. */
export function monotone(xs: readonly number[], ys: readonly number[]): (x: number) => number {
  const n = xs.length;
  const slopes: number[] = [];
  for (let i = 0; i < n - 1; i++) slopes[i] = (ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]);
  const tangents = new Array<number>(n);
  tangents[0] = slopes[0];
  tangents[n - 1] = slopes[n - 2];
  for (let i = 1; i < n - 1; i++) {
    tangents[i] = slopes[i - 1] * slopes[i] <= 0 ? 0 : (2 * slopes[i - 1] * slopes[i]) / (slopes[i - 1] + slopes[i]);
  }
  return (x) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i];
    const t = (x - xs[i]) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    return (
      (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * tangents[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * tangents[i + 1]
    );
  };
}

export interface Front {
  /** The height of the plane along the rays. Lit where dot(q, s) >= h. */
  readonly h: number;
  /** The unit direction to the sun. */
  readonly s: Vec;
  /** The height of each vertex. */
  readonly hs: readonly number[];
  /** The height of the shadow of each vertex: where its first ray lands. */
  readonly land: readonly number[];
}

/** The plane of the light for a progress p, a pure function of the sun and the layout. */
export function frontAt(u: number, v: number, p: number, vertices: readonly Vec[], win: Window, top: number): Front {
  const s = direction([u, v, 1]);
  const hs = vertices.map((q) => dot(q, s));
  const heights = cornersOf(win).map((q) => dot(shadow(q, u, v), s));
  const land = vertices.map((q) => dot(shadow(q, u, v), s));
  const h0 = Math.max(...hs);
  const h1 = Math.min(...hs);
  const hEnd = Math.min(...heights) - 0.02;
  // Where the first ray of a vertex lands, or just past the body.
  const h2 = Math.min(Math.max(...land), h1 - 0.02);
  // The plane starts past the rim of the stage: at p = 0 the frame holds the sun and the dark, nothing else.
  const hTop = Math.max(top, h0 + 1) + 7;
  const f = monotone([0, 0.2, 0.46, 0.6, 1], [hTop, h0 + 0.05, h1, h2, hEnd]);
  return { h: p >= 1 ? -1e6 : f(p), s, hs, land };
}
