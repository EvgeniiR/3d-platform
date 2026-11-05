import { describe, expect, it } from 'vitest';
import { VIEW_MARGIN, leavesView } from './inView';

describe('new points against the canvas', () => {
  it('keeps the view when every point is inside it, over a grid of positions', () => {
    for (let x = -0.9; x <= 0.9; x += 0.1) {
      for (let y = -0.9; y <= 0.9; y += 0.1) {
        expect(leavesView([{ x, y, z: 0.5 }]), `${x}, ${y}`).toBe(false);
      }
    }
  });

  it('asks for a fit when any one point is outside the canvas, near its edge or behind the camera', () => {
    const inside = { x: 0, y: 0, z: 0.5 };
    expect(leavesView([inside, { x: 1.4, y: 0, z: 0.5 }])).toBe(true);
    expect(leavesView([inside, { x: 0, y: -1.01, z: 0.5 }])).toBe(true);
    expect(leavesView([{ x: VIEW_MARGIN + 0.01, y: 0, z: 0.5 }])).toBe(true);
    expect(leavesView([{ x: 0, y: 0, z: 1.2 }])).toBe(true);
    expect(leavesView([{ x: Number.NaN, y: 0, z: 0 }])).toBe(true);
  });

  it('has nothing to fit without points', () => {
    expect(leavesView([])).toBe(false);
  });
});
