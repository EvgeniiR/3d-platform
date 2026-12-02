import { describe, expect, it } from 'vitest';
import { RAD_ZERO, radEq, radFromInt, radSqrt, type Rad } from '../math/rad';
import { v3, vEq } from '../math/vec3';
import { resolveScene } from '../model/resolveScene';
import { run } from '../test/storeHarness';
import { createInitialState, type AppState } from './store';

const figureless = (...more: Parameters<typeof run>[1][]): AppState =>
  run(createInitialState(), { type: 'set-template', id: 'empty' }, ...more);

const positionOf = (state: AppState, name: string) => {
  const point = state.scene.points.find((candidate) => candidate.name === name);
  return point ? (resolveScene(state.scene).byId.get(point.id)?.position ?? null) : null;
};

describe('a point on a coordinate axis', () => {
  it('is placed by the Point tool at the coordinate of the press, on whole units, as an exact on-line point', () => {
    const state = run(figureless(), { type: 'set-mode', mode: 'points' }, { type: 'pick-axis', axis: 'y', at: [0.3, 2.62, -0.2] });
    expect(state.scene.points).toHaveLength(1);
    expect(state.scene.points[0]).toMatchObject({ name: 'M', role: 'aux', def: { kind: 'on-line', axis: 'y', t: '3' } });
    expect(vEq(positionOf(state, 'M')!, v3(RAD_ZERO, radFromInt(0), RAD_ZERO))).toBe(false);
    const at = positionOf(state, 'M')!;
    expect(radEq(at.x, RAD_ZERO) && radEq(at.z, RAD_ZERO)).toBe(true);
  });

  it('refuses to make a second point at a place that is taken, and names the one that stands there', () => {
    const state = run(figureless(), { type: 'set-mode', mode: 'points' }, { type: 'pick-axis', axis: 'x', at: [3.1, 0, 0] });
    const again = run(state, { type: 'pick-axis', axis: 'x', at: [2.9, 0, 0] });
    expect(again.scene.points).toHaveLength(1);
    expect(again.message?.text).toBe('Здесь уже есть точка M');
    // A point standing there by another definition takes the place as well.
    const free = run(
      figureless(),
      { type: 'add-derived-point', def: { kind: 'coords', x: '0', y: '0', z: '4' }, name: 'K' },
      { type: 'set-mode', mode: 'points' },
    );
    const onZ = run(free, { type: 'pick-axis', axis: 'z', at: [0, 0, 4.05] });
    expect(onZ.scene.points).toHaveLength(1);
    expect(onZ.message?.text).toBe('Здесь уже есть точка K');
  });

  it('is placed by the menu entry, whichever tool is in use, as one undo step', () => {
    const state = figureless();
    const placed = run(state, { type: 'place-point-at', hit: { kind: 'axis', axis: 'z', at: [0, 0, -1.6] } });
    expect(placed.scene.points[0].def).toEqual({ kind: 'on-line', axis: 'z', t: '-2' });
    expect(run(placed, { type: 'undo' }).scene).toBe(state.scene);
  });

  it('is not placed by the select tool, which selects the axis instead', () => {
    const state = figureless();
    expect(run(state, { type: 'pick-axis', axis: 'x', at: [1, 0, 0] })).toBe(state);
  });

  it('starts or ends a segment in the segment tool', () => {
    const drawn = run(
      figureless(),
      { type: 'set-mode', mode: 'draw' },
      { type: 'pick-axis', axis: 'x', at: [1, 0, 0] },
      { type: 'pick-axis', axis: 'y', at: [0, 2, 0] },
    );
    expect(drawn.scene.points.map((point) => point.def)).toEqual([
      { kind: 'on-line', axis: 'x', t: '1' },
      { kind: 'on-line', axis: 'y', t: '2' },
    ]);
    expect(drawn.scene.segments).toHaveLength(1);
  });

  it('moves with its coordinate field and keeps the exact value typed', () => {
    const state = figureless({ type: 'add-derived-point', def: { kind: 'on-line', axis: 'x', t: '2' }, name: 'P' });
    const id = state.scene.points[0].id;
    const edited = run(state, { type: 'set-point-param', id, key: 't', value: '√2' });
    expect(radEq(positionOf(edited, 'P')!.x, radSqrt(radFromInt(2)) as Rad)).toBe(true);
    expect(run(edited, { type: 'undo' }).scene.points[0].def).toEqual({ kind: 'on-line', axis: 'x', t: '2' });
  });

  it('follows a drag along its axis, taking only the coordinate along it', () => {
    const state = figureless({ type: 'add-derived-point', def: { kind: 'on-line', axis: 'z', t: '1' }, name: 'P' });
    const id = state.scene.points[0].id;
    const moved = run(state, { type: 'drag-start', id }, { type: 'drag-move', id, at: [4, -3, 2.4] });
    expect(moved.scene.points[0].def).toEqual({ kind: 'on-line', axis: 'z', t: '2' });
  });
});

describe('the snapping step of a point on an axis', () => {
  it('is whole in a scene without a figure and half in a scene with one, over a sweep of presses', () => {
    const lesson = run(figureless(), { type: 'set-mode', mode: 'points' });
    const cube = run(createInitialState(), { type: 'set-flag', key: 'axes', value: true }, { type: 'set-mode', mode: 'points' });
    for (let at = -7.9; at <= 7.9; at += 0.37) {
      const whole = run(lesson, { type: 'pick-axis', axis: 'x', at: [at, 0, 0] });
      const half = run(cube, { type: 'pick-axis', axis: 'x', at: [at, 0, 0] });
      const wholeDef = whole.scene.points[0].def;
      if (wholeDef.kind !== 'on-line') throw new Error('not an axis point');
      expect(wholeDef.t, `${at}`).toMatch(/^-?\d+$/);
      expect(Math.abs(Number(wholeDef.t) - at)).toBeLessThanOrEqual(0.5 + 1e-9);
      // On a cube a press by a vertex takes the vertex; every other press makes a point on the grid of halves.
      const halfDef = half.scene.points.find((point) => point.def.kind === 'on-line')?.def;
      if (!halfDef || halfDef.kind !== 'on-line') continue;
      const [num, den = '1'] = halfDef.t.split('/');
      expect(Math.abs(Number(num) / Number(den) - at)).toBeLessThanOrEqual(0.25 + 1e-9);
      expect(Number(den)).toBeLessThanOrEqual(2);
    }
  });

  it('keeps the press as typed when snapping is off', () => {
    const state = run(
      figureless(),
      { type: 'set-mode', mode: 'points' },
      { type: 'set-face-snap', value: false },
      { type: 'pick-axis', axis: 'x', at: [2.37, 0, 0] },
    );
    expect(state.scene.points[0].def).toEqual({ kind: 'on-line', axis: 'x', t: '2.37' });
  });
});
