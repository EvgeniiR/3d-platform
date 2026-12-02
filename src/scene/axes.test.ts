import { describe, expect, it } from 'vitest';
import { LESSON_EXTENT, boxRadius, figureBox, figureUnit, isFigureless, resolveFigureBox, type Box3Like } from '../geometry/extent';
import { gridLinePositions, gridPlan, gridStep } from '../geometry/gridScale';
import { PLAIN_SCALE, SYMBOL_SCALE, unitScale } from '../math/dimension';
import {
  axisExtents,
  axisHeadHeight,
  axisPickSpans,
  axisSpan,
  drawnFlags,
  frameWithUnitVectors,
  quantizeAxis,
  tickLabelStep,
  unitVectorsLongEnough,
  axisNumbersDrawn,
  unitVectorArrows,
  unitVectorLabelAnchor,
  unitVectorsAvailable,
  unitVectorsDrawn,
  type AxisFrame,
} from './axes';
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

describe('the axes as pick targets', () => {
  it('are the drawn lines of the three axes while the axes are shown, and nothing while they are hidden', () => {
    for (const { name, frame } of figures) {
      const extents = axisExtents(frame);
      expect(axisPickSpans(extents, false), name).toEqual([]);
      const spans = axisPickSpans(extents, true);
      expect(
        spans.map((span) => span.id),
        name,
      ).toEqual(['x', 'y', 'z']);
      spans.forEach((span, index) => {
        // The span is the very line the axis is drawn over: from -backward to +forward on its own axis.
        const { forward, backward } = axisSpan(frame, index as 0 | 1 | 2);
        expect(span.a[index], name).toBe(-backward);
        expect(span.b[index], name).toBe(forward);
        for (const other of [0, 1, 2].filter((k) => k !== index)) {
          expect(span.a[other], name).toBe(0);
          expect(span.b[other], name).toBe(0);
        }
      });
    }
  });
});

describe('the unit vectors i, j, k', () => {
  it('are three arrows of length 1 from the origin along Ox, Oy, Oz', () => {
    const arrows = unitVectorArrows();
    expect(arrows.map((arrow) => [arrow.name, arrow.axis])).toEqual([
      ['i', 'x'],
      ['j', 'y'],
      ['k', 'z'],
    ]);
    arrows.forEach((arrow, index) => {
      expect(arrow.from).toEqual([0, 0, 0]);
      expect(arrow.to[index]).toBe(1);
      expect(Math.hypot(...arrow.to)).toBe(1);
    });
  });

  it('are drawn with the axes and only where a tick is a number of units', () => {
    expect(unitVectorsDrawn({ axes: true, unitVectors: true })).toBe(true);
    expect(unitVectorsDrawn({ axes: false, unitVectors: true })).toBe(false);
    expect(unitVectorsDrawn({ axes: true, unitVectors: false })).toBe(false);
    expect(unitVectorsAvailable(PLAIN_SCALE)).toBe(true);
    expect(unitVectorsAvailable(unitScale('cm'))).toBe(true);
    expect(unitVectorsAvailable(SYMBOL_SCALE)).toBe(false);
    const flags = { axes: true, unitVectors: true, axisNumbers: true };
    expect(drawnFlags(flags, PLAIN_SCALE)).toBe(flags);
    expect(drawnFlags(flags, SYMBOL_SCALE)).toEqual({ axes: true, unitVectors: false, axisNumbers: false });
  });

  it('put each letter beyond its own arrow tip, nearer to it than to any other tip, off the axis line', () => {
    const arrows = unitVectorArrows();
    const distance = (a: readonly number[], b: readonly number[]) => Math.hypot(...a.map((value, index) => value - b[index]));
    for (const head of [0.02, 0.05, 0.1, 0.2, 0.3, 0.4]) {
      for (const [gapShare, sideShare] of [
        [0.9, 0.6],
        [0.5, 0.3],
        [1.2, 0.9],
        [1, 0],
      ]) {
        for (const arrow of arrows) {
          const anchor = unitVectorLabelAnchor(arrow, head * gapShare, head * sideShare);
          const own = distance(anchor, arrow.to);
          for (const other of arrows.filter((candidate) => candidate !== arrow)) {
            expect(own, `${arrow.name} at head ${head}`).toBeLessThan(distance(anchor, other.to));
          }
          // Beyond the tip along its own vector.
          const along = arrow.axis === 'x' ? 0 : arrow.axis === 'y' ? 1 : 2;
          expect(anchor[along], arrow.name).toBeGreaterThan(1);
          // Off the axis line when it is given a side.
          if (sideShare > 0) expect(Math.hypot(...anchor.filter((_, index) => index !== along)), arrow.name).toBeGreaterThan(0);
        }
      }
    }
  });

  it('keep every axis beyond the tip of its arrow, for every figure including a tiny one', () => {
    for (const { name, frame } of figures) {
      const wide = frameWithUnitVectors(frame, true);
      expect(frameWithUnitVectors(frame, false), name).toBe(frame);
      for (const axis of [0, 1, 2] as const) {
        expect(wide.max[axis], name).toBeGreaterThanOrEqual(1);
        expect(wide.min[axis], name).toBeLessThanOrEqual(0);
        const { forward } = axisSpan(wide, axis);
        const limit = Math.max(wide.radius, 1) * 1.25;
        expect(forward >= 1 || forward >= limit - wide.unit, `${name}, axis ${axis} reaches the arrow's tip`).toBe(true);
      }
    }
  });
});

/**
 * A scene without a figure holds the lesson's room, so a teacher can place a point at x = 5 on an
 * axis, and placing points inside that room changes neither the axes nor the frame.
 */
describe('the frame of a scene without a figure', () => {
  const frameFor = (points: [number, number, number][], figureless = true): AxisFrame => {
    const box = figureBox(points, [], figureless);
    const centre: [number, number, number] = [0, 1, 2].map((axis) => (box.min[axis] + box.max[axis]) / 2) as [number, number, number];
    return { min: box.min, max: box.max, centre, radius: boxRadius(box), unit: figureUnit(box, figureless) };
  };

  it('is a scene with neither vertices nor round bodies, whatever else it holds', () => {
    expect(isFigureless([], 0)).toBe(true);
    expect(isFigureless([{ role: 'aux' }, { role: 'aux' }], 0)).toBe(true);
    expect(isFigureless([{ role: 'vertex' }], 0)).toBe(false);
    expect(isFigureless([{ role: 'aux' }], 1)).toBe(false);
  });

  it('gives each axis at least 5 forward and 3 backward, inside the fit frame', () => {
    for (const points of [
      [],
      [[0, 0, 3]],
      [[3, 4, 5]],
      [[-3, 4, -4]],
      [
        [1, 1, 1],
        [5, 5, 5],
      ],
    ] as [number, number, number][][]) {
      const frame = frameFor(points);
      for (const axis of [0, 1, 2] as const) {
        const { forward, backward } = axisSpan(frame, axis);
        expect(forward, `${JSON.stringify(points)}, axis ${axis}`).toBeGreaterThanOrEqual(5);
        expect(backward, `${JSON.stringify(points)}, axis ${axis}`).toBeGreaterThanOrEqual(3);
        const limit = frame.radius * 1.25;
        expect(Math.abs(frame.centre[axis] + forward), `${JSON.stringify(points)}, axis ${axis}: forward end`).toBeLessThanOrEqual(limit);
        expect(Math.abs(frame.centre[axis] - backward), `${JSON.stringify(points)}, axis ${axis}: backward end`).toBeLessThanOrEqual(limit);
      }
    }
  });

  it('is unchanged by any point inside the room: the box, the axes and the screen unit stay', () => {
    const bare = frameFor([]);
    const bareAxes = axisExtents(bare);
    for (let x = -3; x <= 5; x += 2) {
      for (let y = -3; y <= 5; y += 2) {
        for (let z = -3; z <= 5; z += 2) {
          const frame = frameFor([[x, y, z]]);
          expect(frame, `(${x}; ${y}; ${z})`).toEqual(bare);
          expect(axisExtents(frame), `(${x}; ${y}; ${z})`).toEqual(bareAxes);
        }
      }
    }
  });

  it('grows the axes with a point that leaves the room, and keeps the screen unit', () => {
    const bare = frameFor([]);
    const far = frameFor([[9, 0, -6]]);
    expect(far.max[0]).toBe(9);
    expect(far.min[2]).toBe(-6);
    expect(axisSpan(far, 0).forward).toBeGreaterThanOrEqual(9);
    expect(axisSpan(far, 2).backward).toBeGreaterThanOrEqual(6);
    expect(far.unit).toBe(bare.unit);
    expect(far.unit).toBe(boxRadius(LESSON_EXTENT));
  });

  it('follows a point built far beyond the room, so that its marker is not a dot', () => {
    const bare = frameFor([]);
    for (const reach of [20, 50, 200, 5000]) {
      const frame = frameFor([[reach, reach * 0.8, reach * 0.6]]);
      expect(frame.unit).toBeGreaterThan(bare.unit);
      expect(frame.unit).toBeGreaterThanOrEqual(frame.radius / 1.5 - 1e-9);
    }
  });

  it('leaves a scene with a figure as its own box', () => {
    const cube: [number, number, number][] = [
      [0, 0, 0],
      [4, 4, 4],
    ];
    expect(figureBox(cube, [], false)).toEqual(resolveFigureBox({ min: [0, 0, 0], max: [4, 4, 4] }));
    const box = figureBox(cube, [], false);
    expect(figureUnit(box, false)).toBe(boxRadius(box));
  });
});

describe('the numbers on the ticks of the axes', () => {
  it('are drawn with the axes, and only where a tick is a number of units', () => {
    expect(axisNumbersDrawn({ axes: true, axisNumbers: true })).toBe(true);
    expect(axisNumbersDrawn({ axes: false, axisNumbers: true })).toBe(false);
    expect(axisNumbersDrawn({ axes: true, axisNumbers: false })).toBe(false);
    const flags = { axes: true, unitVectors: false, axisNumbers: true };
    expect(drawnFlags(flags, unitScale('cm'))).toBe(flags);
    expect(drawnFlags(flags, SYMBOL_SCALE).axisNumbers).toBe(false);
  });

  it('are thinned to 1, 2, 5, 10 so that no two touch, and not thinner than they must be, from every side', () => {
    const label = { width: 18, height: 16 };
    const gap = 6;
    // A look from every direction of a sphere of cameras, the axes of the frame drawn at several zooms.
    for (let azimuth = 0; azimuth < 360; azimuth += 10) {
      for (let elevation = -80; elevation <= 80; elevation += 10) {
        const a = (azimuth * Math.PI) / 180;
        const e = (elevation * Math.PI) / 180;
        // The page's right and up for a camera looking at the origin from (azimuth, elevation), z up.
        const right = [-Math.sin(a), Math.cos(a), 0];
        const up = [-Math.sin(e) * Math.cos(a), -Math.sin(e) * Math.sin(a), Math.cos(e)];
        for (const pixelsPerUnit of [4, 12, 30, 80, 200]) {
          for (const axis of [0, 1, 2]) {
            const unit: [number, number] = [right[axis] * pixelsPerUnit, -up[axis] * pixelsPerUnit];
            const step = tickLabelStep(unit, label, gap);
            if (Math.hypot(...unit) < 1e-3) {
              expect(step).toBe(Infinity);
              continue;
            }
            const clear = (n: number): boolean =>
              n * Math.abs(unit[0]) >= label.width + gap - 1e-9 || n * Math.abs(unit[1]) >= label.height + gap - 1e-9;
            expect(clear(step), `${azimuth}/${elevation}/${pixelsPerUnit}/${axis}`).toBe(true);
            expect([1, 2, 5]).toContain(step / 10 ** Math.floor(Math.log10(step)));
            // Every smaller step of the row would have touched: nothing is thinned that did not have to be.
            for (const smaller of [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].filter((candidate) => candidate < step))
              expect(clear(smaller), `${azimuth}/${elevation}/${pixelsPerUnit}/${axis} at ${smaller}`).toBe(false);
          }
        }
      }
    }
  });

  it('writes every mark while there is room (a stop of the ladder at most one unit), and none along an axis the camera looks along', () => {
    expect(tickLabelStep([60, 0], { width: 18, height: 16 }, 6)).toBe(0.5);
    expect(tickLabelStep([0, 40], { width: 18, height: 16 }, 6)).toBe(1);
    // Marks that stand tens apart: a number of units on the page does not thin them.
    expect(tickLabelStep([6, 0], { width: 18, height: 16 }, 6)).toBe(5);
    expect(tickLabelStep([0, 0], { width: 18, height: 16 }, 6)).toBe(Infinity);
  });
});

describe('the unit vectors on a large figure', () => {
  it('are drawn while a unit is a readable arrow on the screen, with a margin so they do not flicker', () => {
    expect(unitVectorsLongEnough(true, 24)).toBe(true);
    expect(unitVectorsLongEnough(true, 23.9)).toBe(false);
    expect(unitVectorsLongEnough(false, 27.9)).toBe(false);
    expect(unitVectorsLongEnough(false, 28)).toBe(true);
    // A unit at the fit of the default cube and of the lesson room is far longer; at a figure of 50 it is a few pixels.
    for (const edge of [4, 6, 10]) expect(unitVectorsLongEnough(true, 300 / edge), `edge ${edge}`).toBe(true);
    for (const edge of [50, 200, 1000]) expect(unitVectorsLongEnough(true, 300 / edge), `edge ${edge}`).toBe(false);
  });
});

describe('the grid and the axes while a point is dragged out of a figure of any size', () => {
  /** The distinct things the viewport rebuilds the grid and the axes for, over the frames of one drag. */
  function rebuilds(edge: number): { keys: number; lines: number } {
    const keys = new Set<string>();
    let lines = 0;
    const frames = 120;
    for (let frame = 0; frame <= frames; frame += 1) {
      // A free point dragged from the middle of the figure out to three edges away, one step per frame.
      const reach = edge * (0.5 + (2.5 * frame) / frames);
      const box = figureBox(
        [
          [0, 0, 0],
          [edge, edge, edge],
          [reach, reach * 0.6, edge],
        ],
        [],
        false,
      );
      const radius = boxRadius(box);
      const step = gridStep(radius, false);
      const plan = gridPlan(box, step);
      const frameOf: AxisFrame = {
        min: box.min,
        max: box.max,
        centre: [0, 1, 2].map((axis) => (box.min[axis] + box.max[axis]) / 2) as [number, number, number],
        radius,
        unit: figureUnit(box, false),
        step,
      };
      const extents = axisExtents(frameOf);
      keys.add(`${step}|${plan.halfX}|${plan.halfY}|${extents.map((e) => `${e.forward}:${e.backward}`).join(',')}`);
      lines = Math.max(lines, gridLinePositions(plan.halfX, step).length + gridLinePositions(plan.halfY, step).length);
    }
    return { keys: keys.size, lines };
  }

  it('rebuilds at most for every other frame, no more often for a cube of 1000 than for a cube of 4, and never builds more than about a hundred lines', () => {
    const sizes = [0.1, 4, 50, 1000, 1e5];
    const counts = sizes.map((edge) => rebuilds(edge));
    for (const [index, edge] of sizes.entries()) {
      expect(counts[index].lines, `edge ${edge}`).toBeLessThanOrEqual(110);
      // Half the frames at most, and no more for a large figure than for the default one.
      expect(counts[index].keys, `edge ${edge}`).toBeLessThanOrEqual(60);
      if (edge > 4) expect(counts[index].keys, `edge ${edge}`).toBeLessThanOrEqual(counts[1].keys);
    }
  });
});
