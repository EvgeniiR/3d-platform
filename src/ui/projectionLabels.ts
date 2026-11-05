/**
 * Where the words of the flat drawings stand so that none lies on another, on a point or on
 * a right-angle mark.
 *
 * Every label has a place the drawing gives it with nothing in the way: a name up and to the right
 * of its point, a height under it, a length on the middle of its edge, an angle's text off its
 * corner. Those places are the first candidates, so a drawing with no collision is laid out as it
 * always was; where two meet — the height under a cube's corner lands on the corner's right-angle
 * mark, the centre's name on the length of the diagonal through it — the label of lower priority
 * moves, by the solver the 3D scene lays its labels out with (`scene/labelPlacement.ts`).
 *
 * Pure layout in drawing units: boxes in, positions out. The SVG adapter supplies actual painted
 * glyph bounds; a conservative estimate covers the first render before measurement.
 */

import type { FlatLabelMetrics } from './flatLabelMetrics';
import type { Pt2 } from '../geometry/vec';
import { measureOffsets, placeLabels, type Box, type LabelRequest, type Offset } from '../scene/labelPlacement';
import { CHARACTER_WIDTH } from './projectionCues';

export interface ProjectionLabel {
  id: string;
  text: string;
  /** The place the drawing gives it with nothing in the way: the text's anchor, in SVG coordinates. */
  at: Pt2;
  /** The font size, in drawing units. */
  size: number;
  /** `start`: `at` is the left end of the baseline; `middle`: `at` is the centre of the text. */
  anchor: 'start' | 'middle';
  /** The line a length names, in SVG coordinates: the label steps across it before anywhere else. */
  along?: readonly [Pt2, Pt2];
  /** The mathematical point a displaced name or cue belongs to. */
  target?: Pt2;
  /** Boxes this label alone keeps clear of (the lines of the axes, for a plane's letter or a length), in SVG coordinates. */
  avoid?: readonly Box[];
  /** How far, in fonts, it may stand from its default place before a line ties it back to its target; a name or a length tolerates more than a height. */
  tether?: number;
}

/** The box the text occupies at its default place, by the generous width estimate. */
export function labelBox(label: ProjectionLabel, metrics?: FlatLabelMetrics): Box {
  const measured = metrics?.get(label.id);
  if (measured?.text === label.text && measured.size === label.size) {
    return { ...measured.box, left: label.at[0] + measured.box.left, top: label.at[1] + measured.box.top };
  }
  const width =
    [...label.text].reduce((sum, letter) => sum + (/[MW]/.test(letter) ? 0.95 : /[A-Z]/.test(letter) ? 0.8 : CHARACTER_WIDTH), 0) *
    label.size;
  // Include the painted halo and font overhang, not only the typographic advance.
  const pad = label.size * 0.2;
  const height = label.size * 1.1;
  return label.anchor === 'start'
    ? { left: label.at[0] - pad, top: label.at[1] - label.size * 0.85 - pad, width: width + pad * 2, height: height + pad * 2 }
    : { left: label.at[0] - width / 2 - pad, top: label.at[1] - height / 2 - pad, width: width + pad * 2, height: height + pad * 2 };
}

/** The smallest box holding the points. */
export function boxAround(points: readonly Pt2[], margin = 0): Box {
  const xs = points.map((point) => point[0]);
  const ys = points.map((point) => point[1]);
  const left = Math.min(...xs) - margin;
  const top = Math.min(...ys) - margin;
  return { left, top, width: Math.max(...xs) + margin - left, height: Math.max(...ys) + margin - top };
}

/**
 * The outline of a polygon as a row of small boxes along its sides: a name or a length set across the
 * border of a plane's window reads as part of the border, so the layout keeps the labels off it. The
 * boxes are `step` apart along a side and `margin` thick on each side of it.
 */
export function outlineObstacles(polygon: readonly Pt2[], step: number, margin: number): Box[] {
  return polygon.flatMap((from, index) => {
    const to = polygon[(index + 1) % polygon.length];
    const parts = Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / step));
    return Array.from({ length: parts + 1 }, (_, part): Box => {
      const at: Pt2 = [from[0] + ((to[0] - from[0]) * part) / parts, from[1] + ((to[1] - from[1]) * part) / parts];
      return boxAround([at], margin);
    });
  });
}

/**
 * The position of every label, by id, in the order given: earlier labels keep their place, later
 * ones step aside. `obstacles` are the marks no label may cover.
 */
export function layoutProjectionLabels(
  labels: readonly ProjectionLabel[],
  obstacles: readonly Box[],
  font: number,
  metrics?: FlatLabelMetrics,
): Map<string, Pt2> {
  if (labels.length === 0) return new Map();
  // The shared solver operates in screen-like units: its inset and rounded search rings are
  // pixels. Normalize first so a millimetre-sized and a metre-sized drawing behave identically.
  const scale = 16 / font;
  const point = ([x, y]: Pt2): Pt2 => [x * scale, y * scale];
  const scaledBox = (box: Box): Box => ({
    left: box.left * scale,
    top: box.top * scale,
    width: box.width * scale,
    height: box.height * scale,
  });
  const boxes = labels.map((label) => scaledBox(labelBox(label, metrics)));
  const marks = obstacles.map(scaledBox);
  const ink = boxAround(
    [...boxes, ...marks].flatMap((box): Pt2[] => [
      [box.left, box.top],
      [box.left + box.width, box.top + box.height],
    ]),
  );
  const rowHeights = boxes.map((box) => box.height + 6);
  // Search bounds are not the visible frame. Reserve a last-resort row per caption beyond
  // every local candidate, so the shared solver never has to clamp a crowded label on another.
  const bounds = { left: ink.left, top: ink.top, width: ink.width, height: ink.height };
  const padding = Math.max(640, 560 + rowHeights.reduce((sum, height) => sum + height, 0));
  bounds.left -= padding;
  bounds.top -= padding;
  bounds.width += padding * 2;
  bounds.height += padding * 2;
  let rowTop = ink.top + ink.height + 544;
  const overflow: Offset[] = [];
  for (const radius of [96, 128, 160, 192, 256, 320, 384, 512]) {
    for (let direction = 0; direction < 32; direction += 1) {
      const angle = (direction * Math.PI) / 16;
      overflow.push([radius * Math.cos(angle), radius * Math.sin(angle)]);
    }
  }
  const requests = labels.map((label, index): LabelRequest => {
    const base = boxes[index];
    const preferred: Offset[] = [[0, 0]];
    if (label.along) {
      const from = (at: Pt2): Offset => {
        const [x, y] = point(at);
        return [x - bounds.left, y - bounds.top];
      };
      preferred.push(...measureOffsets(bounds, from(label.along[0]), from(label.along[1]), base, 1));
    }
    const fallback: Offset[] = [...overflow, [0, rowTop - base.top]];
    rowTop += rowHeights[index];
    return { kind: 'anchored', id: label.id, base, preferred, fallback, avoid: label.avoid?.map(scaledBox) };
  });
  const placed = placeLabels(bounds, 1, requests, marks);
  return new Map(
    labels.map((label, index): [string, Pt2] => {
      const [x, y] = placed[index].offset;
      return [label.id, [label.at[0] + x / scale, label.at[1] + y / scale]];
    }),
  );
}

/** A displaced caption is tied back to its content, stopping at its painted box. */
export function labelLeader(label: ProjectionLabel, at: Pt2, font: number, metrics?: FlatLabelMetrics): readonly [Pt2, Pt2] | null {
  if (Math.hypot(at[0] - label.at[0], at[1] - label.at[1]) <= font * (label.tether ?? 1.75)) return null;
  const target = label.target ?? label.at;
  const box = labelBox({ ...label, at }, metrics);
  const edge: Pt2 = [
    Math.max(box.left, Math.min(target[0], box.left + box.width)),
    Math.max(box.top, Math.min(target[1], box.top + box.height)),
  ];
  return [target, edge];
}

/** Face copies on a shared fold print one point; separated copies on cut edges remain distinct. */
export function uniqueFlatMarks<T extends { id: string; at: Pt2 }>(marks: readonly T[]): T[] {
  if (marks.length === 0) return [];
  const bounds = boxAround(marks.map((mark) => mark.at));
  const tolerance = Math.max(bounds.width, bounds.height, Number.EPSILON) * 1e-10;
  const unique: T[] = [];
  for (const mark of marks) {
    if (!unique.some((other) => other.id === mark.id && Math.hypot(other.at[0] - mark.at[0], other.at[1] - mark.at[1]) <= tolerance))
      unique.push(mark);
  }
  return unique;
}
