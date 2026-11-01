/** Temporary classroom notes. Coordinates belong to an independent screen frame, not geometry. */
import { smoothOpenPoints } from './sketch/sketchStroke';

export type InkPoint = [number, number];
export type InkTool = 'pencil' | 'marker' | 'text' | 'eraser';
export type InkItem =
  { id: string; kind: 'pencil' | 'marker'; points: InkPoint[] } | { id: string; kind: 'text'; at: InkPoint; text: string; size: InkPoint };
export interface InkHistory {
  past: InkItem[][];
  present: InkItem[];
  future: InkItem[][];
}
export const EMPTY_INK: InkHistory = { past: [], present: [], future: [] };
export const INK_WIDTH = { pencil: 3.5, marker: 24 };

/** Workspace-only notes state; it has no document reference by design. */
export interface InkSession {
  frame: { width: number; height: number } | null;
  history: InkHistory;
  visible: boolean;
  editing: boolean;
  tool: InkTool;
  textBackground: boolean;
}

export const EMPTY_INK_SESSION: InkSession = {
  frame: null,
  history: EMPTY_INK,
  visible: false,
  editing: false,
  tool: 'pencil',
  textBackground: false,
};

export function commitInk(history: InkHistory, items: InkItem[]): InkHistory {
  if (items === history.present) return history;
  return { past: [...history.past, history.present].slice(-60), present: items, future: [] };
}

export function travelInk(history: InkHistory, direction: 'undo' | 'redo'): InkHistory {
  const source = direction === 'undo' ? history.past : history.future;
  if (!source.length) return history;
  return direction === 'undo'
    ? { past: source.slice(0, -1), present: source[source.length - 1], future: [...history.future, history.present] }
    : { past: [...history.past, history.present], present: source[source.length - 1], future: source.slice(0, -1) };
}

/** One uniform transform for the independent screen frame, labels, notes, and pointer coordinates. */
export function fitInkFrame(width: number, height: number, availableWidth: number, availableHeight: number) {
  const scale = Math.max(0.001, Math.min(availableWidth / width, availableHeight / height));
  return { scale, x: (availableWidth - width * scale) / 2, y: (availableHeight - height * scale) / 2 };
}

/** Keep the reference frame and completed notes visible, with one scale and a fixed frame centre.
 * Extra room belongs to the drawing surface too; note coordinates may lie outside the reference frame.
 */
export function fitInkWorkspace(width: number, height: number, availableWidth: number, availableHeight: number, items: InkItem[]) {
  let halfWidth = width / 2,
    halfHeight = height / 2;
  for (const item of items) {
    const points: InkPoint[] = item.kind === 'text' ? [item.at, [item.at[0] + item.size[0], item.at[1] + item.size[1]]] : inkCurve(item);
    const padding = item.kind === 'text' ? 8 : INK_WIDTH[item.kind] / 2;
    for (const [x, y] of points) {
      halfWidth = Math.max(halfWidth, Math.abs(x - width / 2) + padding);
      halfHeight = Math.max(halfHeight, Math.abs(y - height / 2) + padding);
    }
  }
  const { scale } = fitInkFrame(halfWidth * 2, halfHeight * 2, availableWidth, availableHeight);
  const x = (availableWidth - width * scale) / 2,
    y = (availableHeight - height * scale) / 2;
  return { scale, x, y, left: -x / scale, top: -y / scale, right: (availableWidth - x) / scale, bottom: (availableHeight - y) / scale };
}

function distance(p: InkPoint, a: InkPoint, b: InkPoint): number {
  const dx = b[0] - a[0],
    dy = b[1] - a[1];
  const squared = dx * dx + dy * dy;
  const t = squared === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / squared));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

/** Continuous erasing: a fast sweep must hit a thin line between pointer samples too. */
export function segmentsNear(a: InkPoint, b: InkPoint, c: InkPoint, d: InkPoint, radius: number): boolean {
  const cross = (u: InkPoint, v: InkPoint, p: InkPoint) => (v[0] - u[0]) * (p[1] - u[1]) - (v[1] - u[1]) * (p[0] - u[0]);
  const abC = cross(a, b, c),
    abD = cross(a, b, d);
  const cdA = cross(c, d, a),
    cdB = cross(c, d, b);
  if (((abC < 0 && abD > 0) || (abC > 0 && abD < 0)) && ((cdA < 0 && cdB > 0) || (cdA > 0 && cdB < 0))) return true;
  return Math.min(distance(a, c, d), distance(b, c, d), distance(c, a, b), distance(d, a, b)) <= radius;
}

const curves = new WeakMap<InkItem, InkPoint[]>();
function inkCurve(item: Exclude<InkItem, { kind: 'text' }>): InkPoint[] {
  let points = curves.get(item);
  if (!points) {
    points = item.points.length === 1 ? item.points : smoothOpenPoints(item.points);
    curves.set(item, points);
  }
  return points;
}

export function hitsInkStroke(item: Exclude<InkItem, { kind: 'text' }>, from: InkPoint, to: InkPoint, radius: number): boolean {
  const points = inkCurve(item);
  const reach = radius + INK_WIDTH[item.kind] / 2;
  return points.some((point, index) => segmentsNear(from, to, point, points[Math.max(0, index - 1)], reach));
}

export function hitsInkBox(
  from: InkPoint,
  to: InkPoint,
  box: { x: number; y: number; width: number; height: number },
  radius: number,
): boolean {
  const { x, y, width, height } = box;
  if ([from, to].some(([px, py]) => px >= x && px <= x + width && py >= y && py <= y + height)) return true;
  const corners: InkPoint[] = [
    [x, y],
    [x + width, y],
    [x + width, y + height],
    [x, y + height],
  ];
  return corners.some((corner, index) => segmentsNear(from, to, corner, corners[(index + 1) % 4], radius));
}
