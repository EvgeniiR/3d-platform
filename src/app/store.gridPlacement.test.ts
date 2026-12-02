import { describe, expect, it } from 'vitest';
import { resolveScene } from '../model/resolveScene';
import { run } from '../test/storeHarness';
import { createInitialState, type AppState } from './store';
import { gridIsTarget } from './store/tools';

/** A scene without a figure with the grid drawn (a board starts without it). */
const figureless = (...more: Parameters<typeof run>[1][]): AppState =>
  run(createInitialState(), { type: 'set-template', id: 'empty' }, { type: 'set-flag', key: 'grid', value: true }, ...more);

describe('a point on the grid of a scene without a figure', () => {
  it('is placed by the Point tool in the plane Oxy, snapped to whole units, in every quadrant', () => {
    for (const [at, def] of [
      [[2.2, 3.4, 0], { x: '2', y: '3' }],
      [[-2.2, 3.6, 0], { x: '-2', y: '4' }],
      [[-2.2, -3.4, 0], { x: '-2', y: '-3' }],
      [[2.6, -3.4, 0], { x: '3', y: '-3' }],
    ] as const) {
      const state = run(figureless(), { type: 'set-mode', mode: 'points' }, { type: 'pick-grid', at: [...at] });
      expect(state.scene.points).toHaveLength(1);
      expect(state.scene.points[0]).toMatchObject({ role: 'aux', def: { kind: 'coords', ...def, z: '0' } });
      expect(resolveScene(state.scene).byId.get(state.scene.points[0].id)?.position).toBeDefined();
    }
  });

  it('gives a point of the axis when the snapped place lies on one, so it drags along it', () => {
    const start = run(figureless(), { type: 'set-mode', mode: 'points' });
    expect(run(start, { type: 'pick-grid', at: [4.7, -0.3, 0] }).scene.points[0].def).toEqual({ kind: 'on-line', axis: 'x', t: '5' });
    expect(run(start, { type: 'pick-grid', at: [0.4, -2.2, 0] }).scene.points[0].def).toEqual({ kind: 'on-line', axis: 'y', t: '-2' });
    expect(run(start, { type: 'pick-grid', at: [0.4, 0.2, 0] }).scene.points[0].def).toEqual({ kind: 'coords', x: '0', y: '0', z: '0' });
    // The point on an axis moves along it and nowhere else.
    const placed = run(start, { type: 'pick-grid', at: [4.7, -0.3, 0] });
    const id = placed.scene.points[0].id;
    const moved = run(placed, { type: 'drag-start', id }, { type: 'drag-move', id, at: [7.2, 3, 1] });
    expect(moved.scene.points[0].def).toEqual({ kind: 'on-line', axis: 'x', t: '7' });
  });

  it('keeps the decimals of the press when snapping is off', () => {
    const state = run(
      figureless(),
      { type: 'set-mode', mode: 'points' },
      { type: 'set-face-snap', value: false },
      { type: 'pick-grid', at: [2.2, 3.4, 0] },
    );
    expect(state.faceSnap).toBe(false);
    expect(state.scene.points[0].def).toEqual({ kind: 'coords', x: '2.2', y: '3.4', z: '0' });
  });

  it('reuses the point already standing at the spot and says so', () => {
    const placed = run(figureless(), { type: 'set-mode', mode: 'points' }, { type: 'pick-grid', at: [2.1, 3, 0] });
    const again = run(placed, { type: 'pick-grid', at: [1.9, 3.1, 0] });
    expect(again.scene.points).toHaveLength(1);
    expect(again.message?.text).toBe(`Здесь уже есть точка ${placed.scene.points[0].name}`);
    const typed = run(
      figureless({ type: 'add-derived-point', def: { kind: 'coords', x: '2', y: '3', z: '0' }, name: 'K' }),
      { type: 'set-mode', mode: 'points' },
      { type: 'pick-grid', at: [2, 3, 0] },
    );
    expect(typed.scene.points).toHaveLength(1);
    expect(typed.message?.text).toBe('Здесь уже есть точка K');
  });

  it('starts and ends a segment in the segment tool', () => {
    const state = run(
      figureless(),
      { type: 'set-mode', mode: 'draw' },
      { type: 'pick-grid', at: [1, 1, 0] },
      { type: 'pick-grid', at: [-2, 3, 0] },
    );
    expect(state.scene.points).toHaveLength(2);
    expect(state.scene.segments).toHaveLength(1);
  });

  it('is no target in a scene with a figure, while the grid is hidden, or in the select tool', () => {
    const cube = run(createInitialState(), { type: 'set-flag', key: 'grid', value: true }, { type: 'set-mode', mode: 'points' });
    expect(gridIsTarget(cube)).toBe(false);
    expect(run(cube, { type: 'pick-grid', at: [1, 1, 0] })).toBe(cube);

    const hidden = run(figureless(), { type: 'set-mode', mode: 'points' }, { type: 'set-flag', key: 'grid', value: false });
    expect(hidden.presentation.flags.grid).toBe(false);
    expect(gridIsTarget(hidden)).toBe(false);
    expect(run(hidden, { type: 'pick-grid', at: [1, 1, 0] })).toBe(hidden);

    const select = figureless();
    expect(select.mode).toBe('select');
    expect(run(select, { type: 'pick-grid', at: [1, 1, 0] })).toBe(select);
  });

  it('is a target in the coordinate lesson scene and in a scene that holds only points', () => {
    const lesson = run(createInitialState(), { type: 'set-template', id: 'coordinate-system' });
    expect(lesson.presentation.flags.grid).toBe(true);
    expect(gridIsTarget(lesson)).toBe(true);
    expect(gridIsTarget(run(lesson, { type: 'add-derived-point', def: { kind: 'coords', x: '1', y: '2', z: '3' }, name: 'M' }))).toBe(true);
  });

  it('rejects a place that is not finite', () => {
    const state = run(figureless(), { type: 'set-mode', mode: 'points' });
    expect(run(state, { type: 'pick-grid', at: [Number.NaN, 0, 0] })).toBe(state);
  });
});
