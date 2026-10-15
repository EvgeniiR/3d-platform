/**
 * Where the words of the orthographic drawing stand so that none lies on another, on a point or on
 * a right-angle mark.
 *
 * Every label has a place the drawing gives it with nothing in the way: a name up and to the right
 * of its point, a height under it, a length on the middle of its edge, an angle's text off its
 * corner. Those places are the first candidates, so a drawing with no collision is laid out as it
 * always was; where two meet — the height under a cube's corner lands on the corner's right-angle
 * mark, the centre's name on the length of the diagonal through it — the label of lower priority
 * moves, by the solver the 3D scene lays its labels out with (`scene/labelPlacement.ts`).
 *
 * Pure layout in drawing units: boxes in, positions out. The text has no font to measure, so its
 * width is the estimate the cues use (`CHARACTER_WIDTH`), a generous one.
 */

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
}

/** The box the text occupies at its default place, by the generous width estimate. */
export function labelBox(label: ProjectionLabel): Box {
  const width = [...label.text].length * CHARACTER_WIDTH * label.size;
  const height = label.size * 1.1;
  return label.anchor === 'start'
    ? { left: label.at[0], top: label.at[1] - label.size * 0.85, width, height }
    : { left: label.at[0] - width / 2, top: label.at[1] - height / 2, width, height };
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
 * The position of every label, by id, in the order given: earlier labels keep their place, later
 * ones step aside. `obstacles` are the marks no label may cover.
 */
export function layoutProjectionLabels(labels: readonly ProjectionLabel[], obstacles: readonly Box[], font: number): Map<string, Pt2> {
  const boxes = labels.map(labelBox);
  const bounds = boxAround(
    [...boxes, ...obstacles].flatMap((box): Pt2[] => [
      [box.left, box.top],
      [box.left + box.width, box.top + box.height],
    ]),
    font * 40,
  );
  // One unit of the solver's distances is the chip of the 3D scene, about thirteen pixels tall.
  const step = font / 16;
  const requests = labels.map((label, index): LabelRequest => {
    const base = boxes[index];
    const preferred: Offset[] = [[0, 0]];
    if (label.along) {
      const [a, b] = label.along;
      const from = (point: Pt2): Offset => [point[0] - bounds.left, point[1] - bounds.top];
      preferred.push(...measureOffsets(bounds, from(a), from(b), base, step));
    }
    return { kind: 'anchored', id: label.id, base, preferred };
  });
  const placed = placeLabels(bounds, step, requests, obstacles);
  return new Map(
    labels.map((label, index): [string, Pt2] => {
      const [x, y] = placed[index].offset;
      return [label.id, [label.at[0] + x, label.at[1] + y]];
    }),
  );
}
