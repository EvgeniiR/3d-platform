import { describe, expect, it } from 'vitest';
import { gridClickToDef } from './onGrid';

describe('a press on the grid', () => {
  it('gives a point of the plane Oxy on whole units, in every quadrant', () => {
    expect(gridClickToDef([2.2, 3.4, 0], { snap: true })).toEqual({ kind: 'coords', x: '2', y: '3', z: '0' });
    expect(gridClickToDef([-2.2, -3.6, 0], { snap: true })).toEqual({ kind: 'coords', x: '-2', y: '-4', z: '0' });
    expect(gridClickToDef([-0.1, 0.2, 0], { snap: true })).toEqual({ kind: 'coords', x: '0', y: '0', z: '0' });
  });

  it('gives a point of an axis when the snapped place lies on it', () => {
    expect(gridClickToDef([4.7, -0.4, 0], { snap: true })).toEqual({ kind: 'on-line', axis: 'x', t: '5' });
    expect(gridClickToDef([-0.4, 3.2, 0], { snap: true })).toEqual({ kind: 'on-line', axis: 'y', t: '3' });
  });

  it('is whole over a sweep of presses, within half a unit of each', () => {
    for (let x = -8; x <= 8; x += 0.31) {
      for (let y = -8; y <= 8; y += 0.37) {
        const def = gridClickToDef([x, y, 0], { snap: true });
        if (def.kind !== 'coords' && def.kind !== 'on-line') throw new Error('unexpected definition');
        const at = def.kind === 'coords' ? [Number(def.x), Number(def.y)] : def.axis === 'x' ? [Number(def.t), 0] : [0, Number(def.t)];
        expect(Number.isInteger(at[0]) && Number.isInteger(at[1]), `${x}, ${y}`).toBe(true);
        expect(Math.abs(at[0] - x)).toBeLessThanOrEqual(0.5 + 1e-9);
        expect(Math.abs(at[1] - y)).toBeLessThanOrEqual(0.5 + 1e-9);
      }
    }
  });

  it('keeps the decimals of the press when snapping is off, and always the height 0', () => {
    expect(gridClickToDef([2.2, -3.4, 0.0001], { snap: false })).toEqual({ kind: 'coords', x: '2.2', y: '-3.4', z: '0' });
  });
});
