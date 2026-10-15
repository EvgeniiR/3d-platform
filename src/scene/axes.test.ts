import { describe, expect, it } from 'vitest';
import { resolveFigureBox, type Box3Like } from '../geometry/extent';
import { axisHeadHeight, axisSpan, quantizeAxis, type AxisFrame } from './axes';
import { LABEL_SCALE_STEPS } from './view';

/**
 * Axis length is checked by sweeping over figures, not by eyeballing a single cube.
 *
 * The defect closed here was found by hand: for a cube the x and z labels stood beyond the edge
 * of the canvas, and for a sphere of radius 3 the axes ran from −1 to +5 — the negative halves
 * ended inside the body. The two properties — «extends beyond the figure» and «stays in the
 * frame» — pull in opposite directions, and a luckily chosen example shows only one of them.
 */

/** A figure inscribed in a box: the way the scene sees it after «fit to view». */
function frameOf(min: [number, number, number], max: [number, number, number], unit = 1): AxisFrame {
  const centre: [number, number, number] = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
  const radius = Math.max(Math.hypot(max[0] - centre[0], max[1] - centre[1], max[2] - centre[2]), 1);
  return { min, max, centre, radius, unit };
}

/** Figures of different shape and position, including those that produced the defect. */
const figures: { name: string; frame: AxisFrame }[] = [
  { name: 'cube from the origin', frame: frameOf([0, 0, 0], [4, 4, 4]) },
  { name: 'cube with edge 12', frame: frameOf([0, 0, 0], [12, 12, 12]) },
  { name: 'flat box', frame: frameOf([0, 0, 0], [8, 8, 1]) },
  { name: 'sphere around the origin', frame: frameOf([-3, -3, -3], [3, 3, 3]) },
  { name: 'sphere shifted from the origin', frame: frameOf([-1, -1, 2], [5, 5, 8]) },
  { name: 'figure in the negative octant', frame: frameOf([-6, -6, -6], [0, 0, 0]) },
  { name: 'elongated cylinder', frame: frameOf([-2, -2, 0], [2, 2, 20]) },
  { name: 'tiny figure', frame: frameOf([0, 0, 0], [0.5, 0.5, 0.5]) },
  // The empty scene is the ordinary state of «Sketch» and the result of «Empty scene» in the
  // templates, not an edge case. The box comes from `resolveFigureBox(null)`, symmetric about
  // the origin.
  { name: 'empty scene', frame: frameOf(resolveFigureBox(null).min, resolveFigureBox(null).max) },
];

describe('coordinate axis length', () => {
  it('the axis extends beyond the figure as far as the frame allows', () => {
    for (const { name, frame } of figures) {
      for (const axis of [0, 1, 2] as const) {
        const { forward, backward } = axisSpan(frame, axis);
        const limit = Math.max(frame.radius, 1) * 1.25;
        // Either the axis reached past the figure's edge or ran into the «fit to view» frame boundary.
        const outward = Math.max(frame.max[axis], 0);
        const inward = -Math.min(frame.min[axis], 0);
        expect(forward >= outward || forward >= limit - frame.unit, `${name}, forward along axis ${axis}`).toBe(true);
        expect(backward >= inward || backward >= limit - frame.unit, `${name}, backward along axis ${axis}`).toBe(true);
      }
    }
  });

  it('the arrowhead stands clear of the figure, not on its corner, wherever the frame leaves room', () => {
    // The defect: the x axis of a cube standing on the origin ended at vertex B, so edge AB read as
    // a vector. Clear means a quarter of the unit past the figure's extreme, unless the frame
    // boundary is nearer.
    for (const { name, frame } of figures) {
      for (const axis of [0, 1, 2] as const) {
        const { forward } = axisSpan(frame, axis);
        const limit = Math.max(frame.radius, 1) * 1.25;
        const outward = Math.max(frame.max[axis], 0);
        expect(
          forward >= outward + frame.unit * 0.25 || forward >= limit - frame.unit * 0.25,
          `${name}, axis ${axis}: arrowhead at ${forward} against the figure's ${outward}`,
        ).toBe(true);
      }
    }
  });

  it('clears axial vertex markers and keeps labels fitted across aspect ratios, scales and origins', () => {
    const failures: string[] = [];
    const aspects = [0.25, 1, 4, 12];
    const scales = [0.05, 0.1, 0.25, 0.5, 1, 2, 8, 32];
    const origins = [-1, 0, 1];
    for (const x of aspects)
      for (const y of aspects)
        for (const z of aspects)
          for (const scale of scales) {
            for (const ox of origins)
              for (const oy of origins)
                for (const oz of origins) {
                  const sizes = [x * scale, y * scale, z * scale];
                  const modes = [ox, oy, oz];
                  const min = sizes.map((size, index) => (modes[index] <= 0 ? -size : 0)) as AxisFrame['min'];
                  const max = sizes.map((size, index) => (modes[index] >= 0 ? size : 0)) as AxisFrame['max'];
                  const frame = frameOf(min, max);
                  // Match the viewport: all drawing sizes use the actual scene radius as their unit.
                  frame.unit = frame.radius;
                  for (const axis of [0, 1, 2] as const)
                    for (const [labelScale, { factor }] of Object.entries(LABEL_SCALE_STEPS)) {
                      const tip = axisSpan(frame, axis).forward;
                      const head = axisHeadHeight(frame, axis, tip, factor);
                      const marker = Math.max(frame.unit * 0.017, 0.02) * factor;
                      const description = `${sizes.join(':')}, origin ${modes.join(':')}, axis ${axis}, ${labelScale}`;
                      if (!(head > 0 && tip - head >= max[axis] + marker + frame.unit * 0.02 - 1e-9))
                        failures.push(`overlap: ${description}`);
                      if (head > frame.unit * 0.07 * factor + 1e-9) failures.push(`oversized head: ${description}`);
                      const letter = [0, 0, 0];
                      letter[axis] = tip + frame.unit * 0.1;
                      const distance = Math.hypot(...letter.map((coordinate, index) => coordinate - frame.centre[index]));
                      // A sphere bound covers every viewing direction; only outward quarter-unit
                      // quantization is allowed beyond the frame reserved for the letter.
                      if (distance > frame.radius * 1.25 + 0.25 + 1e-9) failures.push(`outside frame: ${description}`);
                    }
                }
          }
    expect(failures).toEqual([]);
  });

  it('the axis end stays inside the «fit to view» frame', () => {
    for (const { name, frame } of figures) {
      for (const axis of [0, 1, 2] as const) {
        const { forward, backward } = axisSpan(frame, axis);
        const limit = Math.max(frame.radius, 1) * 1.25 + frame.unit * 0.25;
        for (const [end, side] of [
          [forward, 'forward'],
          [-backward, 'backward'],
        ] as const) {
          const at = [0, 0, 0];
          at[axis] = end;
          const distance = Math.hypot(at[0] - frame.centre[0], at[1] - frame.centre[1], at[2] - frame.centre[2]);
          expect(distance, `${name}, ${side} along axis ${axis} — end is outside the frame`).toBeLessThanOrEqual(limit);
        }
      }
    }
  });

  it('both halves of the axis are visible: a coordinate system, not two sticks from a corner', () => {
    for (const { name, frame } of figures) {
      for (const axis of [0, 1, 2] as const) {
        const { forward, backward } = axisSpan(frame, axis);
        expect(forward, `${name}: positive half of axis ${axis}`).toBeGreaterThan(0);
        expect(backward, `${name}: negative half of axis ${axis}`).toBeGreaterThan(0);
      }
    }
  });

  it('the length does not decrease as the figure grows and is rounded to a quarter', () => {
    let previous = 0;
    for (const size of [1, 2, 4, 8, 16]) {
      const { forward } = axisSpan(frameOf([0, 0, 0], [size, size, size]), 0);
      expect(forward, `figure ${size}`).toBeGreaterThanOrEqual(previous);
      // Rounding keeps grid rebuilds rare: without it the axes are reassembled on every
      // frame of a point drag, because the figure's box breathes continuously.
      expect(Math.round(forward * 4)).toBeCloseTo(forward * 4, 10);
      previous = forward;
    }
    expect(quantizeAxis(0.01)).toBe(0.25);
    expect(quantizeAxis(3.3)).toBe(3.25);
  });
});

/**
 * `resolveFigureBox` is the only place that decides what the camera and the axes see when a
 * figure has no box of its own. Previously the camera and the axes each had their own fallback:
 * an asymmetric box (0,0,0)–(4,4,4) for the camera — its centre is (2,2,2), not the origin, and
 * the orbit rotated about it — and no fallback box at all for the axes, which collapsed to a
 * point after `expandByPoint(0,0,0)` and gave axes one cell long. The sweep checks both
 * properties at once for any box, not only for the empty scene.
 */
describe('the figure box for the camera and the axes', () => {
  const boxes: { name: string; gathered: Box3Like | null }[] = [
    { name: 'empty scene (no points, no bodies)', gathered: null },
    { name: 'cube from the origin', gathered: { min: [0, 0, 0], max: [4, 4, 4] } },
    { name: 'figure entirely in the first octant', gathered: { min: [1, 1, 1], max: [5, 5, 5] } },
    { name: 'figure in the negative octant', gathered: { min: [-6, -6, -6], max: [0, 0, 0] } },
    { name: 'figure already contains the origin', gathered: { min: [-3, -2, -1], max: [3, 2, 5] } },
    { name: 'sphere around the origin', gathered: { min: [-3, -3, -3], max: [3, 3, 3] } },
    { name: 'figure degenerate to a point away from the origin', gathered: { min: [2, 2, 2], max: [2, 2, 2] } },
  ];

  it('the box always contains the origin', () => {
    for (const { name, gathered } of boxes) {
      const box = resolveFigureBox(gathered);
      for (const axis of [0, 1, 2] as const) {
        expect(box.min[axis], `${name}, axis ${axis}: minimum`).toBeLessThanOrEqual(0);
        expect(box.max[axis], `${name}, axis ${axis}: maximum`).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('the empty scene gives a box symmetric about the origin', () => {
    const box = resolveFigureBox(null);
    for (const axis of [0, 1, 2] as const) {
      expect(box.min[axis], `axis ${axis}`).toBe(-box.max[axis]);
      expect(box.max[axis], `axis ${axis}`).toBeGreaterThan(0);
    }
  });

  it('a figure with geometry is neither shifted nor scaled — it only includes the origin', () => {
    for (const { name, gathered } of boxes) {
      if (!gathered) continue;
      const box = resolveFigureBox(gathered);
      for (const axis of [0, 1, 2] as const) {
        expect(box.min[axis], `${name}, axis ${axis}: minimum`).toBe(Math.min(gathered.min[axis], 0));
        expect(box.max[axis], `${name}, axis ${axis}: maximum`).toBe(Math.max(gathered.max[axis], 0));
      }
    }
  });
});
