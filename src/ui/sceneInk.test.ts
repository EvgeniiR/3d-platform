import { describe, expect, it } from 'vitest';
import {
  commitInk,
  EMPTY_INK,
  fitInkFrame,
  fitInkWorkspace,
  hitsInkBox,
  hitsInkStroke,
  segmentsNear,
  travelInk,
  type InkItem,
  type InkPoint,
} from './sceneInk';

describe('temporary classroom notes', () => {
  it('scales the whole screen reference frame uniformly over a grid of panel sizes', () => {
    for (const width of [240, 640, 1100, 1920])
      for (const height of [220, 600, 1080]) {
        for (const availableWidth of [200, 500, 1000, 2560])
          for (const availableHeight of [200, 800, 1440]) {
            const frame = fitInkFrame(width, height, availableWidth, availableHeight);
            expect(frame.x).toBeGreaterThanOrEqual(-1e-9);
            expect(frame.y).toBeGreaterThanOrEqual(-1e-9);
            for (let x = 0; x <= width; x += width / 4)
              for (let y = 0; y <= height; y += height / 4) {
                const screen = [frame.x + x * frame.scale, frame.y + y * frame.scale];
                expect((screen[0] - frame.x) / frame.scale).toBeCloseTo(x, 8);
                expect((screen[1] - frame.y) / frame.scale).toBeCloseTo(y, 8);
              }
          }
      }
  });

  it('erases every crossing between sparse samples over directions and positions', () => {
    for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 16) {
      for (let t = -80; t <= 80; t += 10) {
        const rotate = (x: number, y: number): InkPoint => [
          x * Math.cos(angle) - y * Math.sin(angle),
          x * Math.sin(angle) + y * Math.cos(angle),
        ];
        expect(segmentsNear(rotate(-100, 0), rotate(100, 0), rotate(t, -50), rotate(t, 50), 2)).toBe(true);
        expect(segmentsNear(rotate(-100, 0), rotate(100, 0), rotate(t, 10), rotate(t, 50), 2)).toBe(false);
      }
    }
  });

  it('does not erase disjoint collinear segments or invisible space beside a stroke', () => {
    expect(segmentsNear([0, 0], [5, 0], [10, 0], [20, 0], 1)).toBe(false);
    const stroke = {
      id: 'one',
      kind: 'pencil',
      points: [
        [0, 0],
        [100, 0],
      ],
    } as const;
    const item: InkItem = {
      ...stroke,
      points: [
        [0, 0],
        [100, 0],
      ],
    };
    expect(hitsInkStroke(item, [50, -20], [50, 20], 1)).toBe(true);
    expect(hitsInkStroke(item, [50, 10], [60, 10], 1)).toBe(false);
    expect(hitsInkStroke({ id: 'dot', kind: 'marker', points: [[40, 40]] }, [40, 50], [40, 50], 1)).toBe(true);
    expect(hitsInkBox([0, 30], [100, 30], { x: 20, y: 20, width: 40, height: 40 }, 1)).toBe(true);
  });

  it('undoes clear and a whole eraser sweep, and drops redo when drawing branches', () => {
    const one: InkItem = { id: 'one', kind: 'pencil', points: [[10, 20]] };
    const two: InkItem = { id: 'two', kind: 'text', text: '30°', at: [20, 30], size: [80, 40] };
    const drawn = commitInk(commitInk(EMPTY_INK, [one]), [one, two]);
    const erased = commitInk(drawn, []);
    expect(travelInk(erased, 'undo').present).toEqual([one, two]);
    expect(travelInk(travelInk(erased, 'undo'), 'redo').present).toEqual([]);
    expect(commitInk(travelInk(erased, 'undo'), [two]).future).toEqual([]);
    expect(commitInk(drawn, drawn.present)).toBe(drawn);
    expect(EMPTY_INK.present).toEqual([]);
  });
});

describe('drawing over the complete workspace', () => {
  it('keeps the reference frame and margin notes together across a grid of aspect ratios', () => {
    const items: InkItem[] = [
      { id: 'left', kind: 'text', at: [-300, 100], size: [180, 80], text: 'AB = CD' },
      {
        id: 'right',
        kind: 'marker',
        points: [
          [900, 120],
          [1050, 400],
        ],
      },
      {
        id: 'top',
        kind: 'pencil',
        points: [
          [100, -200],
          [300, -100],
        ],
      },
      { id: 'bottom', kind: 'text', at: [200, 700], size: [180, 80], text: '30°' },
    ];
    for (const width of [640, 1024, 1790, 2400])
      for (const height of [480, 876, 1200]) {
        const view = fitInkWorkspace(800, 600, width, height, items);
        expect(view.x + view.left * view.scale).toBeCloseTo(0, 8);
        expect(view.y + view.top * view.scale).toBeCloseTo(0, 8);
        expect(view.x + view.right * view.scale).toBeCloseTo(width, 8);
        expect(view.y + view.bottom * view.scale).toBeCloseTo(height, 8);
        for (const [x, y] of [
          [0, 0],
          [800, 600],
          [-308, 92],
          [-112, 188],
          [1062, 412],
          [98.25, -201.75],
          [388, 788],
        ]) {
          expect(view.x + x * view.scale).toBeGreaterThanOrEqual(-1e-8);
          expect(view.y + y * view.scale).toBeGreaterThanOrEqual(-1e-8);
          expect(view.x + x * view.scale).toBeLessThanOrEqual(width + 1e-8);
          expect(view.y + y * view.scale).toBeLessThanOrEqual(height + 1e-8);
        }
      }
  });

  it('does not shift the reference frame when marks fit in the existing empty margins', () => {
    const before = fitInkWorkspace(800, 600, 1600, 600, []);
    const after = fitInkWorkspace(800, 600, 1600, 600, [{ id: 'left', kind: 'text', at: [-300, 100], size: [180, 80], text: 'AB = CD' }]);
    expect(after).toEqual(before);
  });
});
