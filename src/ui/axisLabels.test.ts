import { describe, expect, it } from 'vitest';
import { drawnAxes, type DrawnAxis } from '../geometry/drawnAxes';
import { project, spaceToFlat } from '../geometry/project';
import { v3int } from '../math/vec3';
import type { Box } from '../scene/labelPlacement';
import { axisLineBoxes, axisNumbers, axisNumberStep, axisNumberBand, placeAxisNumbers, placeImportantNumbers } from './axisLabels';
import { labelBox } from './projectionLabels';

type Xyz = [number, number, number];
/** The coordinate planes: the axes the drawing on each carries and the direction it looks along. */
const BASES = [
  {
    name: 'Oxy',
    along: [0, 0, -1],
    axes: [
      ['x', 0],
      ['y', 1],
    ],
  },
  {
    name: 'Oyz',
    along: [-1, 0, 0],
    axes: [
      ['y', 1],
      ['z', 2],
    ],
  },
  {
    name: 'Ozx',
    along: [0, -1, 0],
    axes: [
      ['z', 2],
      ['x', 0],
    ],
  },
] as const;
const UNIT: Xyz[] = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];

function drawingOf(points: readonly [string, Xyz][], base: (typeof BASES)[number]) {
  const drawing = project(
    {
      points: points.map(([name, xyz]) => ({ id: name, name, role: 'aux' as const, xyz })),
      segments: [],
      faces: [],
      circles: [],
      sections: [],
      bodies: [],
    },
    { kind: 'direction', direction: v3int(...(base.along as unknown as Xyz)), through: v3int(0, 0, 0) },
  );
  const axes = drawnAxes(
    drawing,
    base.axes.map(([name, index]) => ({ name, direction: UNIT[index] })),
  );
  return { drawing, axes, flat: points.map(([, xyz]) => spaceToFlat(drawing, xyz)) };
}

function axesOf(points: readonly [string, Xyz][]): DrawnAxis[] {
  return drawingOf(points, BASES[0]).axes;
}

const overlap = (a: Box, b: Box) =>
  a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height;

describe('the numbers on the axes of a flat drawing', () => {
  const font = 0.2;

  it('writes every integer while there is room and thins them to 2, 5, 10 as the room goes', () => {
    const steps = [3, 1.2, 0.6, 0.3, 0.1, 0.01].map((size) => axisNumberStep(axesOf([['M', [4, 3, 0]]])[0], size));
    // A larger font in drawing units is a smaller drawing on the page: the step never decreases with it.
    for (let i = 1; i < steps.length; i += 1) expect(steps[i]).toBeLessThanOrEqual(steps[i - 1]);
    expect(steps[steps.length - 1]).toBe(1);
    expect(steps[0]).toBeGreaterThan(1);
    for (const step of steps) expect([1, 2, 5]).toContain(step / 10 ** Math.floor(Math.log10(step)));
  });

  it('keeps 2, 3 and 4 on the axis of a point (2; 3; 4)', () => {
    const { axes, flat } = drawingOf([['M', [2, 3, 4]]], BASES[0]);
    const numbers = axisNumbers(
      axes,
      font,
      axes.map((axis) => axisLineBoxes(axis, font)),
      flat,
    );
    const texts = (name: string) => numbers.filter((number) => number.id.startsWith(`axis-${name}-`)).map((number) => number.text);
    expect(texts('x')).toEqual(expect.arrayContaining(['1', '2']));
    expect(texts('y')).toEqual(expect.arrayContaining(['1', '2', '3']));
    expect(texts('x')).not.toContain('0');
  });

  it('puts each number beside its own tick: below a horizontal axis, left of a vertical one', () => {
    const axes = axesOf([['M', [2, 3, 4]]]);
    const lines = axes.map((axis) => axisLineBoxes(axis, font));
    const placed = placeAxisNumbers(axisNumbers(axes, font, lines), [], font);
    for (const number of axisNumbers(axes, font, lines)) {
      const at = placed.get(number.id)!;
      expect(at, number.id).toBeDefined();
      if (number.id.startsWith('axis-x-')) {
        expect(at[0]).toBeCloseTo(number.tick[0], 9);
        expect(at[1]).toBeGreaterThan(number.tick[1]);
      } else {
        expect(at[1]).toBeCloseTo(number.tick[1], 9);
        expect(at[0]).toBeLessThan(number.tick[0]);
      }
    }
  });

  it('never stands on a blocker, on the other axis or on another number; a number with no room is left out', () => {
    const axes = axesOf([['M', [5, 4, 0]]]);
    const lines = axes.map((axis) => axisLineBoxes(axis, font));
    const numbers = axisNumbers(axes, font, lines);
    // A blocker over the whole drawing: nothing can be written.
    const everywhere: Box = { left: -100, top: -100, width: 200, height: 200 };
    expect(placeAxisNumbers(numbers, [everywhere], font).size).toBe(0);
    // A blocker on one number's place leaves that number out, on its side of the axis, and the rest alone.
    const free = placeAxisNumbers(numbers, [], font);
    const target = numbers.find((number) => number.id === 'axis-x-2')!;
    const blocker = labelBox({ id: 'b', text: '2', at: free.get(target.id)!, size: target.size, anchor: 'middle' });
    const moved = placeAxisNumbers(numbers, [blocker], font);
    expect(moved.has(target.id)).toBe(false);
    for (const number of numbers) if (number.id !== target.id) expect(moved.get(number.id)).toEqual(free.get(number.id));
    // Every number of an axis stands on the same side of it.
    for (const [id, at] of free) {
      const number = numbers.find((candidate) => candidate.id === id)!;
      expect((at[0] - number.tick[0]) * number.normal[0] + (at[1] - number.tick[1]) * number.normal[1]).toBeGreaterThan(0);
    }
    // No placed number overlaps another.
    const boxes = [...free].map(([id, at]) => labelBox({ id, text: id, at, size: font * 0.6, anchor: 'middle' }));
    for (let i = 0; i < boxes.length; i += 1) for (let j = i + 1; j < boxes.length; j += 1) expect(overlap(boxes[i], boxes[j])).toBe(false);
  });

  it('writes the numbers at the coordinates of every point, on all three bases, whatever stands there', () => {
    const everywhere: Box = { left: -100, top: -100, width: 200, height: 200 };
    const scenes: [string, Xyz][][] = [
      [['B', [2, 3, 4]]],
      [
        ['A', [1, 2, 3]],
        ['M', [-2, 1, 4]],
        ['N', [3, -4, -1]],
      ],
      [
        ['P', [5, 0, -3]],
        ['Q', [0, 6, 2]],
        ['R', [-5, -5, -5]],
        ['S', [2, 2, 2]],
      ],
      [
        ['U', [1, 1, 1]],
        ['V', [4, 4, 4]],
        ['W', [-1, -2, -3]],
        ['X', [0, 0, 5]],
        ['Y', [6, -1, 0]],
      ],
    ];
    for (const scene of scenes) {
      for (const base of BASES) {
        const { axes, flat } = drawingOf(scene, base);
        const lines = axes.map((axis) => axisLineBoxes(axis, font));
        const numbers = axisNumbers(axes, font, lines, flat);
        // A blocker over everything: only the numbers at the points' coordinates are written.
        const placed = placeAxisNumbers(numbers, [everywhere], font);
        const wanted = new Set<string>();
        for (const [, xyz] of scene) {
          for (const [name, index] of base.axes) if (xyz[index] !== 0) wanted.add(`axis-${name}-${xyz[index]}`);
        }
        expect([...placed.keys()].sort(), `${base.name} ${JSON.stringify(scene)}`).toEqual([...wanted].sort());
        // They keep the side of the axis, as every other number does.
        for (const [id, at] of placed) {
          const number = numbers.find((candidate) => candidate.id === id)!;
          expect((at[0] - number.tick[0]) * number.normal[0] + (at[1] - number.tick[1]) * number.normal[1]).toBeGreaterThan(0);
        }
        // Standing first, they are the same with nothing in the way.
        expect(new Set(placeImportantNumbers(numbers, font).keys())).toEqual(wanted);
      }
    }
  });

  it('places the other numbers around those of the points, never over them', () => {
    const { axes, flat } = drawingOf([['B', [2, 3, 4]]], BASES[0]);
    const lines = axes.map((axis) => axisLineBoxes(axis, font));
    const numbers = axisNumbers(axes, font, lines, flat);
    const fixed = placeImportantNumbers(numbers, font);
    const placed = placeAxisNumbers(numbers, [], font);
    for (const [id, here] of fixed) expect(placed.get(id)).toEqual(here.at);
    for (const [id, at] of placed) {
      if (fixed.has(id)) continue;
      const box = labelBox({ id, text: id, at, size: font * 0.6, anchor: 'middle' });
      for (const here of fixed.values()) expect(overlap(box, here.box)).toBe(false);
    }
  });

  it('reserves the row of numbers along every axis, so that a length is not written where a tick would read it', () => {
    for (const base of BASES) {
      const { axes, flat } = drawingOf([['B', [2, 3, 4]]], base);
      const numbers = axisNumbers(
        axes,
        font,
        axes.map((axis) => axisLineBoxes(axis, font)),
        flat,
      );
      const band = axes.flatMap((axis) => axisNumberBand(axis, font));
      const placed = placeAxisNumbers(numbers, [], font);
      expect(placed.size).toBeGreaterThan(4);
      for (const [id, at] of placed) {
        const number = numbers.find((candidate) => candidate.id === id)!;
        const box = labelBox({ id, text: number.text, at, size: number.size, anchor: 'middle' });
        expect(
          band.some((part) => overlap(box, part)),
          `${base.name} ${id}`,
        ).toBe(true);
      }
    }
  });
});
