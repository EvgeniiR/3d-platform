import { describe, expect, it } from 'vitest';
import type { Pt2 } from '../geometry/vec';
import type { Box } from '../scene/labelPlacement';
import { boxAround, labelBox, layoutProjectionLabels, type ProjectionLabel } from './projectionLabels';

/**
 * The words of the detached drawing, laid out as the panel lays them: a name up and to the right
 * of its point, a height under it, a length on the middle of its edge. The layouts below are the
 * ones a teacher saw collide — a height on the right-angle mark of a cube's corner, the name of
 * a diagonal's middle point on the length written there — swept over the size of the letters, the
 * size of the mark and the direction of the diagonal rather than taken at one example.
 */

const overlap = (a: Box, b: Box): boolean =>
  a.left < b.left + b.width && a.left + a.width > b.left && a.top < b.top + b.height && a.top + a.height > b.top;

const moved = (label: ProjectionLabel, at: Pt2): ProjectionLabel => ({ ...label, at });

/** A square drawn with its corner at `origin` in SVG coordinates (y down): its dots, right-angle marks, names, heights and lengths. */
function square(side: number, font: number, mark: number, origin: Pt2 = [0, 0]) {
  const corners: Pt2[] = [
    [origin[0], origin[1]],
    [origin[0] + side, origin[1]],
    [origin[0] + side, origin[1] + side],
    [origin[0], origin[1] + side],
  ];
  const labels: ProjectionLabel[] = [];
  const obstacles: Box[] = [];
  corners.forEach((corner, index) => {
    // The arms of the corner point to its two neighbours; the mark stands inside the square.
    const before = corners[(index + 3) % 4];
    const after = corners[(index + 1) % 4];
    const toward = (to: Pt2): Pt2 => [Math.sign(to[0] - corner[0]) * mark, Math.sign(to[1] - corner[1]) * mark];
    const one = toward(before);
    const two = toward(after);
    obstacles.push(
      boxAround(
        [
          [corner[0] + one[0], corner[1] + one[1]],
          [corner[0] + one[0] + two[0], corner[1] + one[1] + two[1]],
          [corner[0] + two[0], corner[1] + two[1]],
        ],
        font * 0.25,
      ),
      boxAround([corner], font * 0.26),
    );
    labels.push({
      id: `name-${index}`,
      text: `V${index}`,
      at: [corner[0] + font * 0.34, corner[1] - font * 0.34],
      size: font,
      anchor: 'start',
    });
  });
  corners.forEach((corner, index) => {
    const next = corners[(index + 1) % 4];
    labels.push({
      id: `len-${index}`,
      text: '4',
      at: [(corner[0] + next[0]) / 2, (corner[1] + next[1]) / 2],
      size: font * 0.72,
      anchor: 'middle',
      along: [corner, next],
    });
  });
  corners.forEach((corner, index) => {
    labels.push({
      id: `height-${index}`,
      text: '4',
      at: [corner[0] + font * 0.34, corner[1] + font * 0.95],
      size: font * 0.66,
      anchor: 'start',
    });
  });
  return { labels, obstacles };
}

/** Where every label went, and the boxes it then occupies. */
function laid(labels: readonly ProjectionLabel[], obstacles: readonly Box[], font: number) {
  const placed = layoutProjectionLabels(labels, obstacles, font);
  const result = labels.map((label) => moved(label, placed.get(label.id)!));
  return { result, boxes: result.map(labelBox) };
}

function expectClear(labels: readonly ProjectionLabel[], obstacles: readonly Box[], font: number, where: string): void {
  const { result, boxes } = laid(labels, obstacles, font);
  boxes.forEach((box, index) => {
    obstacles.forEach((obstacle, other) => {
      expect(overlap(box, obstacle), `${where}: ${result[index].id} on mark ${other}`).toBe(false);
    });
    for (let other = index + 1; other < boxes.length; other += 1) {
      expect(overlap(box, boxes[other]), `${where}: ${result[index].id} on ${result[other].id}`).toBe(false);
    }
  });
}

describe('the words of the projection', () => {
  it('stay where the drawing puts them when nothing is in their way', () => {
    const font = 0.3;
    const labels: ProjectionLabel[] = [
      { id: 'name', text: 'A', at: [1 + font * 0.34, 1 - font * 0.34], size: font, anchor: 'start' },
      {
        id: 'length',
        text: '4',
        at: [5, 5],
        size: font * 0.72,
        anchor: 'middle',
        along: [
          [4, 5],
          [6, 5],
        ],
      },
    ];
    const placed = layoutProjectionLabels(labels, [boxAround([[1, 1]], font * 0.26)], font);
    expect(placed.get('name')).toEqual([1 + font * 0.34, 1 - font * 0.34]);
    expect(placed.get('length')).toEqual([5, 5]);
  });

  it('keep a cube corner’s height off its right-angle mark, whatever the size of the letters and the mark', () => {
    let crowded = 0;
    for (let ratio = 0.15; ratio <= 1.6; ratio += 0.05) {
      for (const font of [0.2, 0.37, 0.8]) {
        const { labels, obstacles } = square(4, font, font * ratio);
        const unmoved = labels.filter((label) => labelBox(label) && obstacles.some((obstacle) => overlap(labelBox(label), obstacle)));
        crowded += unmoved.length;
        expectClear(labels, obstacles, font, `font ${font}, mark ${ratio.toFixed(2)} of it`);
      }
    }
    // The sweep reaches layouts where the default places do collide: it is not vacuous.
    expect(crowded).toBeGreaterThan(20);
  });

  it('keep the name of a diagonal’s middle point and the length written on the diagonal apart, in every direction', () => {
    let crowded = 0;
    for (let degrees = 0; degrees < 360; degrees += 7.5) {
      for (const font of [0.2, 0.37]) {
        const angle = (degrees * Math.PI) / 180;
        const a: Pt2 = [-2 * Math.cos(angle), -2 * Math.sin(angle)];
        const b: Pt2 = [2 * Math.cos(angle), 2 * Math.sin(angle)];
        const labels: ProjectionLabel[] = [
          { id: 'name-O', text: 'O', at: [font * 0.34, -font * 0.34], size: font, anchor: 'start' },
          { id: 'len', text: '4√2', at: [0, 0], size: font * 0.72, anchor: 'middle', along: [a, b] },
        ];
        const obstacles = [boxAround([[0, 0]], font * 0.26)];
        if (overlap(labelBox(labels[1]), labelBox(labels[0]))) crowded += 1;
        expectClear(labels, obstacles, font, `diagonal at ${degrees}°, font ${font}`);
        // The length stays with its line: within a few letter heights of the middle.
        const { result } = laid(labels, obstacles, font);
        expect(Math.hypot(result[1].at[0], result[1].at[1]), `diagonal at ${degrees}°, font ${font}`).toBeLessThan(font * 4);
      }
    }
    expect(crowded).toBeGreaterThan(10);
  });
});
