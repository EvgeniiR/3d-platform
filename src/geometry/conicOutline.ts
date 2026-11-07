/**
 * The true outline of an oblique plane section of a cylinder or a cone (D-003).
 *
 * The exact model keeps the plane and the body; the curve (an ellipse, a parabola or a hyperbola,
 * each cut by the bases of the solid) is sampled here, at drawing time, as a polyline of spans.
 * Every sample is a point of the plane and of the lateral surface, computed from the surface's own
 * parametrization `X(θ, k)` and the plane equation — not a fit to anything. The sample count adapts
 * to the curvature, and each span carries a point of the curve at its middle: the chord's middle
 * lies inside the solid, which would call every span "hidden" (`arcMidpoint` for a circle).
 *
 * The section of a convex solid is convex, so the boundary is one loop: runs of the curve on the
 * lateral surface, joined by straight chords where the plane crosses a base.
 *
 * Numbers only; no three.js, no React.
 */

import { circleFrame } from './circle';
import { add, dot, length, scale, sub, unit, type Vec } from './vec';

export type ConicSolid =
  | { kind: 'cylinder'; base: Vec; top: Vec; radius: number }
  | { kind: 'cone'; base: Vec; apex: Vec; radius: number };

export interface CurveSpan {
  from: Vec;
  to: Vec;
  /** A point of the curve between the ends. */
  mid: Vec;
}

export interface ConicOutline {
  /** The curve on the lateral surface, in traversal order. */
  spans: CurveSpan[];
  /** The straight sides across a base, in traversal order after the run they close. */
  chords: [Vec, Vec][];
  /** The closed boundary of the section: its fill and its area target. */
  loop: Vec[];
}

const TWO_PI = 2 * Math.PI;
const TOLERANCE = 1e-9;
/** The least number of pieces of a full turn, before the curvature refines them. */
const BASE_PIECES = 48;
const MAX_DEPTH = 7;

/** The outline of the plane `point`, `normal` against the solid, or null when they do not meet obliquely. */
export function conicOutline(solid: ConicSolid, point: Vec, normal: Vec): ConicOutline | null {
  const end = solid.kind === 'cone' ? solid.apex : solid.top;
  const axis = sub(end, solid.base);
  const height = length(axis);
  const direction = unit(axis);
  const n = unit(normal);
  const frame = direction ? circleFrame(direction) : null;
  if (!direction || !n || !frame || height <= 0 || solid.radius <= 0) return null;

  const { radius } = solid;
  const level = dot(n, sub(solid.base, point));
  const n1 = dot(n, frame.u);
  const n2 = dot(n, frame.w);
  const along = dot(n, direction);
  if (solid.kind === 'cylinder' && Math.abs(along) < TOLERANCE) return null;

  /** The point of the lateral surface at angle θ that lies on the plane, or null outside the solid. */
  const at = (theta: number): Vec | null => {
    const m = n1 * Math.cos(theta) + n2 * Math.sin(theta);
    const rim = add(scale(frame.u, Math.cos(theta)), scale(frame.w, Math.sin(theta)));
    if (solid.kind === 'cylinder') {
      const s = -(level + radius * m) / along;
      if (!(s >= -TOLERANCE * height && s <= height * (1 + TOLERANCE))) return null;
      return add(add(solid.base, scale(rim, radius)), scale(direction, s));
    }
    const denominator = height * along - radius * m;
    if (Math.abs(denominator) < TOLERANCE) return null;
    const k = -(level + radius * m) / denominator;
    if (!(k >= -TOLERANCE && k <= 1 + TOLERANCE)) return null;
    return add(add(solid.base, scale(rim, (1 - k) * radius)), scale(direction, k * height));
  };

  // Where the curve meets a base: R·cos(θ − φ) = q, with R·cos(θ − φ) the in-base part of n·u(θ).
  const amplitude = Math.hypot(n1, n2);
  const phase = Math.atan2(n2, n1);
  const rootsAt = (q: number): number[] => {
    if (amplitude < TOLERANCE) return [];
    const ratio = q / amplitude;
    if (Math.abs(ratio) > 1 + 1e-12) return [];
    const spread = Math.acos(Math.max(-1, Math.min(1, ratio)));
    return [phase - spread, phase + spread];
  };
  const bases = solid.kind === 'cylinder' ? [-level / radius, (-level - height * along) / radius] : [-level / radius];
  const roots = bases
    .flatMap(rootsAt)
    .map((theta) => ((theta % TWO_PI) + TWO_PI) % TWO_PI)
    .sort((a, b) => a - b)
    .filter((theta, index, all) => index === 0 || theta - all[index - 1] > 1e-12);

  const size = Math.max(radius, height);
  const sample = (from: number, to: number): { nodes: Vec[]; spans: CurveSpan[] } | null => {
    const pieces = Math.max(2, Math.ceil(((to - from) / TWO_PI) * BASE_PIECES));
    const nodes: Vec[] = [];
    const spans: CurveSpan[] = [];
    const first = at(from);
    if (!first) return null;
    nodes.push(first);
    const refine = (a: number, b: number, pa: Vec, pb: Vec, depth: number): void => {
      const middle = (a + b) / 2;
      const pm = at(middle);
      const flat = pm ? length(sub(pm, scale(add(pa, pb), 0.5))) <= 1e-4 * size : true;
      if (!pm || flat || depth >= MAX_DEPTH) {
        spans.push({ from: pa, to: pb, mid: pm ?? scale(add(pa, pb), 0.5) });
        nodes.push(pb);
        return;
      }
      refine(a, middle, pa, pm, depth + 1);
      refine(middle, b, pm, pb, depth + 1);
    };
    let previous = first;
    for (let index = 1; index <= pieces; index += 1) {
      const theta = from + ((to - from) * index) / pieces;
      const point = at(theta);
      if (!point) return null;
      refine(from + ((to - from) * (index - 1)) / pieces, theta, previous, point, 0);
      previous = point;
    }
    return { nodes, spans };
  };

  // No base is met: the whole turn is the curve, or none of it is on the solid.
  if (roots.length === 0) {
    const whole = sample(0, TWO_PI);
    if (!whole) return null;
    return { spans: whole.spans, chords: [], loop: whole.nodes.slice(0, -1) };
  }

  // The arcs between consecutive roots are wholly on the solid or wholly off it.
  const arcs = roots.map((from, index) => {
    const to = index + 1 < roots.length ? roots[index + 1] : roots[0] + TWO_PI;
    return { from, to, on: at((from + to) / 2) !== null };
  });
  if (arcs.every((arc) => arc.on)) {
    const whole = sample(roots[0], roots[0] + TWO_PI);
    return whole ? { spans: whole.spans, chords: [], loop: whole.nodes.slice(0, -1) } : null;
  }
  const first = arcs.findIndex((arc, index) => arc.on && !arcs[(index + arcs.length - 1) % arcs.length].on);
  if (first < 0) return null;

  const runs: { nodes: Vec[]; spans: CurveSpan[] }[] = [];
  for (let step = 0; step < arcs.length; step += 1) {
    const arc = arcs[(first + step) % arcs.length];
    if (!arc.on) continue;
    const piece = sample(arc.from, arc.to);
    if (!piece) return null;
    const previous = arcs[(first + step + arcs.length - 1) % arcs.length];
    const last = runs[runs.length - 1];
    if (previous.on && last) {
      last.nodes.push(...piece.nodes.slice(1));
      last.spans.push(...piece.spans);
    } else runs.push(piece);
  }
  if (runs.length === 0) return null;

  const chords: [Vec, Vec][] = [];
  runs.forEach((run, index) => {
    const from = run.nodes[run.nodes.length - 1];
    const to = runs[(index + 1) % runs.length].nodes[0];
    if (length(sub(from, to)) > 1e-9 * size) chords.push([from, to]);
  });
  return { spans: runs.flatMap((run) => run.spans), chords, loop: runs.flatMap((run) => run.nodes) };
}
