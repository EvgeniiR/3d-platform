import { describe, expect, it } from 'vitest';
import type { FlatLabelMetric } from './flatLabelMetrics';
import type { Pt2 } from '../geometry/vec';
import type { Box } from '../scene/labelPlacement';
import { boxAround, labelBox, layoutProjectionLabels, outlineObstacles, uniqueFlatMarks, type ProjectionLabel } from './projectionLabels';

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
  return { result, boxes: result.map((label) => labelBox(label)) };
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
  it('merges coincident copies on folds without merging cut copies or distinct points', () => {
    for (const scale of [0.001, 0.1, 1, 1000]) {
      for (const drift of [-1e-14, 0, 1e-14]) {
        const marks = [
          { id: 'S', at: [0, 0] as Pt2 },
          { id: 'S', at: [drift * scale, -drift * scale] as Pt2 },
          { id: 'S', at: [scale, 0] as Pt2 },
          { id: 'another', at: [0, 0] as Pt2 },
        ];
        expect(uniqueFlatMarks(marks)).toEqual([marks[0], marks[2], marks[3]]);
      }
    }
  });

  it('places every caption when the normal local search is completely occupied', () => {
    for (const font of [0.01, 0.2, 1]) {
      for (const count of [10, 40, 80]) {
        const labels: ProjectionLabel[] = Array.from({ length: count }, (_, index) => ({
          id: `crowded-${index}`,
          text: 'B₁D₁ = 4√2',
          at: [0, 0],
          size: font,
          anchor: 'middle',
        }));
        const obstacles = [
          boxAround([
            [-font * 50, -font * 50],
            [font * 50, font * 50],
          ]),
        ];
        expectClear(labels, obstacles, font, `${count} captions, font ${font}`);
      }
    }
  });

  it('keeps every label clear in the captured tall-pyramid layout across font sizes', () => {
    // Actual default anchors from the tall a=2, h=4 pyramid, including the coincident face
    // copies that exhausted the original finite search. Deduplication is a separate contract.
    const input: readonly [string, number, number, 'start' | 'middle'][] = [
      ['A', 4.071236166328, -2.243650631615, 'start'],
      ['A', 4.071236166328, -2.243650631615, 'start'],
      ['A', 4.071236166328, -2.243650631615, 'start'],
      ['B', 6.014886797943, -2.715055152406, 'start'],
      ['B', 2.761779164131, -3.755378900649, 'start'],
      ['B', 2.761779164131, -3.755378900649, 'start'],
      ['C', 6.486291318734, -0.771404520791, 'start'],
      ['C', 0.90526012546, -4.499245191761, 'start'],
      ['C', 4.071236166328, 1.643650631615, 'start'],
      ['D', 4.542640687119, -0.3, 'start'],
      ['D', 4.542640687119, -0.3, 'start'],
      ['D', 4.542640687119, -0.3, 'start'],
      ['S', 0.3, -0.3, 'start'],
      ['S', 0.3, -0.3, 'start'],
      ['S', 0.3, -0.3, 'start'],
      ['S', 0.3, -0.3, 'start'],
      ['M', 5.278763742531, -1.507527576203, 'start'],
      ['N', 5.043061482136, -2.479352892011, 'start'],
      ['N', 3.41650766523, -2.999514766132, 'start'],
      ['2', 5.214466002927, -0.235702260396, 'middle'],
      ['2', 5.950589058339, -1.443229836599, 'middle'],
      ['2', 4.743061482136, -2.179352892011, 'middle'],
      ['2', 4.006938426724, -0.971825315808, 'middle'],
      ['2', 3.11650766523, -2.699514766132, 'middle'],
      ['3√2', 1.230889582065, -1.727689450325, 'middle'],
      ['3√2', 1.885618083164, -0.971825315808, 'middle'],
      ['3√2', 2.12132034356, 0.0, 'middle'],
      ['2', 1.533519644796, -3.827312046205, 'middle'],
      ['3√2', 0.30263006273, -2.099622595881, 'middle'],
      ['2', 4.006938426724, 0.971825315808, 'middle'],
      ['3√2', 1.885618083164, 0.971825315808, 'middle'],
      ['√17', 1.558253832615, -1.349757383066, 'middle'],
    ];
    for (const font of [0.2, 0.4, 0.8, 1, 1.2]) {
      const labels = input.map(([text, x, y, anchor], index): ProjectionLabel => ({
        id: `pyramid-${index}`,
        text,
        anchor,
        size: font * (anchor === 'start' ? 1 : 0.72),
        at: anchor === 'start' ? [x - 0.3 + font * 0.3, y + 0.3 - font * 0.3] : [x, y],
      }));
      const obstacles = input.filter((row) => row[3] === 'start').map(([, x, y]) => boxAround([[x - 0.3, y + 0.3]], font * 0.26));
      expectClear(labels, obstacles, font, `tall pyramid font ${font}`);
    }
  });

  it('stay where the drawing puts them when nothing is in their way', () => {
    const font = 0.3;
    const labels: ProjectionLabel[] = [
      { id: 'name', text: 'A', at: [1 + font * 0.6, 1 - font * 0.6], size: font, anchor: 'start' },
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
    expect(placed.get('name')).toEqual([1 + font * 0.6, 1 - font * 0.6]);
    expect(placed.get('length')).toEqual([5, 5]);
  });

  it('uses the actual mixed-notation glyph bounds and rejects metrics for changed text or font', () => {
    for (const font of [0.08, 0.2, 0.4, 0.8]) {
      const labels: ProjectionLabel[] = [
        { id: 'side', text: 'B₁D₁', at: [0, 0], size: font, anchor: 'middle' },
        { id: 'angle', text: '∠B₁AD₁', at: [0, -font], size: font, anchor: 'middle' },
      ];
      const metrics = new Map<string, FlatLabelMetric>(
        labels.map((label) => [
          label.id,
          {
            text: label.text,
            size: font,
            box: { left: -font * 2.5, top: -font * 1.1, width: font * 5, height: font * 1.6 },
          },
        ]),
      );
      const placed = layoutProjectionLabels(labels, [], font, metrics);
      const boxes = labels.map((label) => labelBox({ ...label, at: placed.get(label.id)! }, metrics));
      expect(overlap(boxes[0], boxes[1])).toBe(false);
      expect(labelBox(labels[0], metrics).height).toBeCloseTo(font * 1.6);
      expect(labelBox({ ...labels[0], text: 'changed' }, metrics)).toEqual(labelBox({ ...labels[0], text: 'changed' }));
      expect(labelBox({ ...labels[0], size: font * 2 }, metrics)).toEqual(labelBox({ ...labels[0], size: font * 2 }));
    }
  });

  it('keeps the same relative layout at every geometry scale', () => {
    const base = square(4, 0.4, 0.25);
    const reference = layoutProjectionLabels(base.labels, base.obstacles, 0.4);
    for (const scale of [0.001, 0.03, 1, 30, 1000]) {
      const labels = base.labels.map((label): ProjectionLabel => ({
        ...label,
        size: label.size * scale,
        at: [label.at[0] * scale, label.at[1] * scale],
        along: label.along?.map((point) => [point[0] * scale, point[1] * scale]) as ProjectionLabel['along'],
      }));
      const obstacles = base.obstacles.map((box) => ({
        left: box.left * scale,
        top: box.top * scale,
        width: box.width * scale,
        height: box.height * scale,
      }));
      const placed = layoutProjectionLabels(labels, obstacles, 0.4 * scale);
      for (const label of labels) {
        expect(placed.get(label.id)![0] / scale).toBeCloseTo(reference.get(label.id)![0], 10);
        expect(placed.get(label.id)![1] / scale).toBeCloseTo(reference.get(label.id)![1], 10);
      }
      expectClear(labels, obstacles, 0.4 * scale, `scale ${scale}`);
    }
  });

  it('separates crowded apex names, exact lengths and movable solution cues', () => {
    for (const font of [0.08, 0.2, 0.4, 0.8]) {
      for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 12) {
        const along: readonly [Pt2, Pt2] = [
          [-Math.cos(angle), -Math.sin(angle)],
          [Math.cos(angle), Math.sin(angle)],
        ];
        const labels: ProjectionLabel[] = [
          { id: 'apex', text: 'S', at: [font * 0.3, -font * 0.3], size: font, anchor: 'start' },
          ...['3√2', '4', '√17', 'AD₁'].map((text, i): ProjectionLabel => ({
            id: `word-${i}`,
            text,
            at: [0, font * i * 0.15],
            size: font * 0.9,
            anchor: 'middle',
            along,
          })),
        ];
        expectClear(labels, [boxAround([[0, 0]], font * 0.26)], font, `apex font ${font}, angle ${angle}`);
      }
    }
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

describe('the border of a plane window', () => {
  it('keeps a height off the border wherever the border crosses its default place', () => {
    // A slanted window side swept through the place under a point where a height stands by default.
    for (let degrees = 0; degrees < 180; degrees += 7.5) {
      for (const font of [0.2, 0.37]) {
        const angle = (degrees * Math.PI) / 180;
        const a: Pt2 = [-3 * Math.cos(angle), -3 * Math.sin(angle)];
        const b: Pt2 = [3 * Math.cos(angle), 3 * Math.sin(angle)];
        // A window whose side passes through the origin, where the point and its height are.
        const window: Pt2[] = [a, b, [b[0] + 4, b[1] + 4], [a[0] + 4, a[1] + 4]];
        const label: ProjectionLabel = {
          id: 'height',
          text: '10√22/11',
          at: [font * 0.34, font * 0.95],
          size: font * 0.66,
          anchor: 'start',
        };
        const border = outlineObstacles(window, font * 0.5, font * 0.12);
        const placed = layoutProjectionLabels([label], [boxAround([[0, 0]], font * 0.3), ...border], font).get('height') as Pt2;
        const box = labelBox(moved(label, placed));
        expect(
          border.some((part) => overlap(box, part)),
          `window side at ${degrees}°, font ${font}`,
        ).toBe(false);
      }
    }
  });
});

describe('a label that keeps clear of a line of its own', () => {
  it('stands beside an axis, never across it, for a plane letter and a length at any slant', () => {
    for (let degrees = 0; degrees < 180; degrees += 7.5) {
      for (const font of [0.2, 0.37]) {
        const angle = (degrees * Math.PI) / 180;
        const a: Pt2 = [-3 * Math.cos(angle), -3 * Math.sin(angle)];
        const b: Pt2 = [3 * Math.cos(angle), 3 * Math.sin(angle)];
        const line = outlineObstacles([a, b], font * 0.25, font * 0.125);
        const labels: ProjectionLabel[] = [
          { id: 'plane', text: 'Oyz', at: [0, 0], size: font * 0.9, anchor: 'start', avoid: line },
          { id: 'len', text: '3√2', at: [0, 0], size: font * 0.72, anchor: 'middle', along: [a, b], avoid: line },
        ];
        const placed = layoutProjectionLabels(labels, [], font);
        for (const label of labels) {
          const box = labelBox(moved(label, placed.get(label.id) as Pt2));
          expect(
            line.some((part) => overlap(box, part)),
            `${label.id} at ${degrees}°, font ${font}`,
          ).toBe(false);
        }
      }
    }
  });
});
