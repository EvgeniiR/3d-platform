/**
 * Where a placing gesture resolves on the “Sketch” page: the one entry point the live preview
 * (every pointer move) and the commit (the tap that ends the gesture) both call, on the event
 * each actually has, so a preview can never promise a placement the tap does not deliver.
 * What is snapped to, and why, is in `sketchSnap.ts`; this module feeds it the current
 * pointer, sketch and switches.
 */

import type { InteractionMode } from '../../app/store';
import { pickRadiusPx } from '../../input/gesture';
import type { Sketch, SketchPoint } from '../../model/types';
import { lineDisplayEnds } from './sketchGeometry';
import { resolveDrawSnap, type PreparedSketchSnap, type SketchLineRef, type SketchSnapResult } from './sketchSnap';
import type { Pt2, SketchPointer, SketchView } from './sketchView';

/**
 * How far off round a circle drag may be and still be pulled onto a true circle — a
 * relative tolerance, so it means the same thing for a small circle and a big one. Wide
 * enough that a hand tracing a circle by eye lands on one; far short of the flattening any
 * useful base ellipse has (a base foreshortened enough to read as one is under half as tall
 * as it is wide).
 */
const CIRCLE_ROUND_TOLERANCE = 0.12;

/**
 * Every drawn line as a snap candidate. `a`/`b` describe the visible stroke so picking
 * follows the drawing; the authored pair stays separate so a ray's rendered extension
 * cannot masquerade as one of its defining endpoints.
 */
export function sketchLineRefs(sketch: Sketch, pointsById: ReadonlyMap<string, SketchPoint>): SketchLineRef[] {
  const refs: SketchLineRef[] = [];
  for (const line of sketch.lines) {
    const a = pointsById.get(line.a);
    const b = pointsById.get(line.b);
    if (!a || !b) continue;
    const [from, to] = lineDisplayEnds([a.x, a.y], [b.x, b.y], line.kind ?? 'segment');
    refs.push({ id: line.id, a: from, b: to, authoredA: [a.x, a.y], authoredB: [b.x, b.y] });
  }
  return refs;
}

export interface PlacementContext {
  sketch: Sketch;
  mode: InteractionMode;
  pointsById: ReadonlyMap<string, SketchPoint>;
  /** The first point of the line in progress, if any. */
  lineStart: string | null;
  anchorSnap: boolean;
  gridSnap: boolean;
  /** The grid step of the frame as drawn: the same number the grid is drawn with and snapped to. */
  gridStep: number;
  /** How far an alignment may pull a placement (`alignReachFor`). */
  alignReach: number;
  lineRefs: readonly SketchLineRef[];
  preparedSnap: PreparedSketchSnap;
  view: SketchView;
}

export function resolvePlacement(context: PlacementContext, pointer: SketchPointer): SketchSnapResult | null {
  const raw = context.view.toModel(pointer);
  if (!raw) return null;
  if (context.mode === 'label') {
    // A label has no direction and no reuse — only the grid applies.
    return resolveDrawSnap({
      raw,
      start: null,
      points: [],
      lines: [],
      pointRadius: 0,
      options: { anchor: false, grid: context.gridSnap, gridStep: context.gridStep },
    });
  }
  const startPoint = context.mode === 'draw' && context.lineStart ? context.pointsById.get(context.lineStart) : undefined;
  const start: Pt2 | null = startPoint ? [startPoint.x, startPoint.y] : null;
  return resolveDrawSnap({
    raw,
    start,
    points: context.sketch.points.map((point) => ({ id: point.id, at: [point.x, point.y] as Pt2 })),
    lines: context.lineRefs,
    circles: context.sketch.circles,
    prepared: context.preparedSnap,
    pointRadius: pickRadiusPx(pointer.pointerType) * context.view.unitsPerPixel,
    options: { anchor: context.anchorSnap, grid: context.gridSnap, gridStep: context.gridStep, alignReach: context.alignReach },
  });
}

/**
 * The circle a drag from `centre` out to `spot` describes: the two half-extents are read off
 * the two axes separately, so one gesture draws both shapes the page needs — a true circle
 * for a planimetry problem, and the flattened ellipse a textbook draws for the base of a cone
 * or a cylinder standing on the page.
 *
 * With “Snap to directions” on, a drag that came out nearly round is rounded to exactly round,
 * the same service the direction ladder does for a line that came out nearly horizontal;
 * off, the ellipse stays exactly as it was drawn. Both ends of the drag are resolved
 * placements, so the two are measured against each other in the same coordinates.
 */
export function circleFrom(centre: Pt2, spot: Pt2, anchorSnap: boolean): { cx: number; cy: number; rx: number; ry: number } {
  let rx = Math.abs(spot[0] - centre[0]);
  let ry = Math.abs(spot[1] - centre[1]);
  if (anchorSnap && Math.abs(rx - ry) <= Math.max(rx, ry) * CIRCLE_ROUND_TOLERANCE) {
    rx = (rx + ry) / 2;
    ry = rx;
  }
  return { cx: centre[0], cy: centre[1], rx, ry };
}
