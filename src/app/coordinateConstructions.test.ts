import { describe, expect, it } from 'vitest';
import { RAD_ZERO, radEq, radFromInt, radSqrt, type Rad } from '../math/rad';
import { v3, vEq } from '../math/vec3';
import { COORDINATE_AXES, COORDINATE_PLANES, frameFoot, type FrameTarget } from '../model/coordinateFrame';
import { resolveScene } from '../model/resolveScene';
import { findPointByDefinition } from '../model/sceneObjects';
import type { PointDef } from '../model/types';
import { run } from '../test/storeHarness';
import { objectContext } from '../test/storeHarness';
import { createInitialState, reducer, type Action, type AppState } from './store';
import { frameActions, coordinateGroupOpen } from './coordinateActions';
import { frameFootDef } from './coordinateConstructions';

const sqrt2 = radSqrt(radFromInt(2)) as Rad;
const TARGETS: readonly FrameTarget[] = [
  ...COORDINATE_PLANES.map((plane): FrameTarget => ({ kind: 'plane', plane })),
  ...COORDINATE_AXES.map((axis): FrameTarget => ({ kind: 'axis', axis })),
];

/** A figureless scene with the point M(x; y; z), as the coordinate lesson starts. */
function withPoint(x: string, y: string, z: string, ...more: Action[]): { state: AppState; id: string } {
  const state = run(
    createInitialState(),
    { type: 'set-template', id: 'empty' },
    { type: 'add-derived-point', def: { kind: 'coords', x, y, z }, name: 'M' },
    ...more,
  );
  return { state, id: state.scene.points.find((point) => point.name === 'M')!.id };
}

const positionOf = (state: AppState, id: string) => resolveScene(state.scene).byId.get(id)?.position ?? null;
const named = (state: AppState, name: string) => state.scene.points.find((point) => point.name === name);

describe('the projection of a point onto the coordinate frame', () => {
  it('puts the projection of M(3; -2; √2) exactly onto Oxy and onto Ox', () => {
    const { state, id } = withPoint('3', '-2', '√2');
    const onPlane = run(state, { type: 'project-onto-frame', point: id, onto: { kind: 'plane', plane: 'xy' } });
    const foot = named(onPlane, 'M4')!;
    expect(vEq(positionOf(onPlane, foot.id)!, v3(radFromInt(3), radFromInt(-2), RAD_ZERO))).toBe(true);

    const onAxis = run(onPlane, { type: 'project-onto-frame', point: id, onto: { kind: 'axis', axis: 'x' } });
    const onX = named(onAxis, 'M1')!;
    expect(vEq(positionOf(onAxis, onX.id)!, v3(radFromInt(3), RAD_ZERO, RAD_ZERO))).toBe(true);
  });

  it('agrees with the pure foot for every target and keeps √2 exact', () => {
    const { state, id } = withPoint('3', '-2', '√2');
    const at = positionOf(state, id)!;
    expect(radEq(at.z, sqrt2)).toBe(true);
    for (const target of TARGETS) {
      const built = run(state, { type: 'project-onto-frame', point: id, onto: target });
      const foot = findPointByDefinition(built.scene, frameFootDef(id, target));
      expect(foot, JSON.stringify(target)).not.toBeNull();
      expect(vEq(positionOf(built, foot!.id)!, frameFoot(at, target))).toBe(true);
    }
  });

  it('leaves one new point and one dashed segment as one undo step', () => {
    const { state, id } = withPoint('3', '-2', '5');
    const built = run(state, { type: 'project-onto-frame', point: id, onto: { kind: 'plane', plane: 'yz' } });
    expect(built.scene.points).toHaveLength(state.scene.points.length + 1);
    const foot = named(built, 'M5')!;
    expect(foot.def).toEqual({ kind: 'foot-plane', point: id, refs: [], form: 'coordinate-yz' });
    expect(built.scene.segments).toHaveLength(1);
    expect(built.scene.segments[0]).toMatchObject({ kind: 'drawn', dashed: true });
    expect([built.scene.segments[0].a, built.scene.segments[0].b].sort()).toEqual([id, foot.id].sort());
    expect(built.created).toEqual({ kind: 'point', id: foot.id });

    const undone = reducer(built, { type: 'undo' });
    expect(undone.scene).toBe(state.scene);
  });

  it('is disabled with the existing point named once both the point and the segment stand', () => {
    const { state, id } = withPoint('3', '-2', '5');
    const target: FrameTarget = { kind: 'plane', plane: 'xy' };
    const built = run(state, { type: 'project-onto-frame', point: id, onto: target });
    const entry = frameActions(objectContext(built), id).find((action) => action.id === 'project-xy')!;
    expect(entry.disabled).toBe(true);
    expect(entry.hint).toBe('Эта точка уже построена: M₄');
    // Pressed anyway, the reducer says the same and builds nothing.
    const again = reducer(built, { type: 'project-onto-frame', point: id, onto: target });
    expect(again.scene).toBe(built.scene);
    expect(again.message?.text).toBe('Эта точка уже построена: M₄');
  });

  it('draws only the perpendicular when the foot stands without it, and leaves a styled segment alone', () => {
    const { state, id } = withPoint('3', '-2', '5');
    const target: FrameTarget = { kind: 'plane', plane: 'xy' };
    const built = run(state, { type: 'project-onto-frame', point: id, onto: target });
    const foot = named(built, 'M4')!;
    const segmentId = built.scene.segments[0].id;

    const bare = run(built, { type: 'remove-segment', id: segmentId });
    const redrawn = run(bare, { type: 'project-onto-frame', point: id, onto: target });
    expect(redrawn.scene.points).toHaveLength(bare.scene.points.length);
    expect(redrawn.scene.segments).toHaveLength(1);
    expect(redrawn.scene.segments[0].dashed).toBe(true);
    expect(redrawn.created).toEqual({ kind: 'segment', id: segmentId, pointIds: [id, foot.id] });

    // A segment the teacher made solid and red is not turned dashed again.
    const styled = run(built, { type: 'toggle-segment-dashed', id: segmentId }, { type: 'set-segment-color', id: segmentId, color: 'red' });
    const pressed = reducer(styled, { type: 'project-onto-frame', point: id, onto: target });
    expect(pressed.scene.segments).toEqual(styled.scene.segments);
  });

  it('refuses a point that lies on the axis or in the plane: its projection is itself', () => {
    const { state, id } = withPoint('3', '0', '0');
    const onX = reducer(state, { type: 'project-onto-frame', point: id, onto: { kind: 'axis', axis: 'x' } });
    expect(onX.scene).toBe(state.scene);
    expect(onX.message?.text).toBe('Точка M лежит на оси Ox: её проекция — она сама');
    const inXy = reducer(state, { type: 'project-onto-frame', point: id, onto: { kind: 'plane', plane: 'xy' } });
    expect(inXy.message?.text).toBe('Точка M лежит в плоскости Oxy: её проекция — она сама');
    const entries = frameActions(objectContext(state), id);
    expect(entries.find((action) => action.id === 'project-xy')?.disabled).toBe(true);
    expect(entries.find((action) => action.id === 'project-y')?.disabled).toBe(false);
  });

  it('refuses a foot where another point already stands, and says which', () => {
    const { state, id } = withPoint('3', '-2', '5', {
      type: 'add-derived-point',
      def: { kind: 'coords', x: '3', y: '-2', z: '0' },
      name: 'K',
    });
    const refused = reducer(state, { type: 'project-onto-frame', point: id, onto: { kind: 'plane', plane: 'xy' } });
    expect(refused.scene).toBe(state.scene);
    expect(refused.message?.text).toBe('Здесь уже есть точка K');
  });

  it('names the feet as the textbook does: M₁, M₂, M₃ on Ox, Oy, Oz and M₄, M₅, M₆ on Oxy, Oyz, Ozx, whatever was built first', () => {
    const wanted: [FrameTarget, string][] = [
      [{ kind: 'axis', axis: 'x' }, 'M1'],
      [{ kind: 'axis', axis: 'y' }, 'M2'],
      [{ kind: 'axis', axis: 'z' }, 'M3'],
      [{ kind: 'plane', plane: 'xy' }, 'M4'],
      [{ kind: 'plane', plane: 'yz' }, 'M5'],
      [{ kind: 'plane', plane: 'zx' }, 'M6'],
    ];
    const { state, id } = withPoint('3', '-2', '5');
    for (const order of [wanted, [...wanted].reverse(), [wanted[3], wanted[1], wanted[5], wanted[0], wanted[4], wanted[2]]]) {
      const built = run(state, ...order.map(([onto]): Action => ({ type: 'project-onto-frame', point: id, onto })));
      for (const [onto, name] of order) {
        expect(named(built, name)?.def, name).toEqual(frameFootDef(id, onto));
      }
    }
  });

  it('falls back to the least free index when the preferred name is taken', () => {
    const { state, id } = withPoint('3', '-2', '5', {
      type: 'add-derived-point',
      def: { kind: 'coords', x: '9', y: '9', z: '9' },
      name: 'M3',
    });
    const built = run(state, { type: 'project-onto-frame', point: id, onto: { kind: 'axis', axis: 'z' } });
    expect(named(built, 'M1')?.def).toEqual({ kind: 'foot-line', point: id, axis: 'z' } satisfies PointDef);
  });

  it('projects a point of an axis onto another axis or a plane through it as the origin, with a dashed perpendicular', () => {
    for (const target of [
      { kind: 'axis', axis: 'y' },
      { kind: 'axis', axis: 'z' },
      { kind: 'plane', plane: 'yz' },
    ] as FrameTarget[]) {
      const { state, id } = withPoint('3', '0', '0');
      const built = run(state, { type: 'project-onto-frame', point: id, onto: target });
      const origin = built.scene.points.filter((point) => point.def.kind === 'origin');
      expect(origin, JSON.stringify(target)).toHaveLength(1);
      expect(origin[0].name).toBe('O');
      expect(built.scene.points).toHaveLength(2);
      expect(built.scene.segments).toHaveLength(1);
      expect(built.scene.segments[0]).toMatchObject({ kind: 'drawn', dashed: true });
      expect([built.scene.segments[0].a, built.scene.segments[0].b].sort()).toEqual([id, origin[0].id].sort());
      const where = target.kind === 'axis' ? `на ось O${target.axis}` : `на плоскость O${target.plane}`;
      expect(built.message?.text).toBe(`Проекция точки M ${where} — начало координат O; перпендикуляр проведён штриховой линией`);
      // Built, the entry is disabled and says the segment stands; undo is one step.
      const entry = frameActions(objectContext(built), id).find(
        (action) => action.id === `project-${target.kind === 'axis' ? target.axis : target.plane}`,
      )!;
      expect(entry.disabled).toBe(true);
      expect(entry.hint).toBe('Отрезок MO уже проведён');
      expect(reducer(built, { type: 'undo' }).scene).toBe(state.scene);
    }
  });

  it('takes the origin that already stands, however it was made, and draws only the perpendicular', () => {
    const { state, id } = withPoint('3', '0', '0', {
      type: 'add-derived-point',
      def: { kind: 'coords', x: '0', y: '0', z: '0' },
      name: 'K',
    });
    const built = run(state, { type: 'project-onto-frame', point: id, onto: { kind: 'axis', axis: 'y' } });
    expect(built.scene.points).toHaveLength(state.scene.points.length);
    expect(built.scene.segments).toHaveLength(1);
    expect(built.message?.text).toBe('Проекция точки M на ось Oy — начало координат K; перпендикуляр проведён штриховой линией');
  });

  it('keeps the plain refusal for a point that is its own projection', () => {
    const { state, id } = withPoint('3', '0', '0');
    const again = run(state, { type: 'project-onto-frame', point: id, onto: { kind: 'axis', axis: 'x' } });
    expect(again.scene).toBe(state.scene);
    expect(again.message?.text).toContain('её проекция — она сама');
  });

  it('is offered on a cube vertex and on a lone point alike: the box, the radius vector and six projections, in the coordinate group, and the three parallel planes', () => {
    const cube = createInitialState();
    // The vertices on the axes and the origin have no box to build, and so no entry for it.
    const vertex = cube.scene.points.find((point) => {
      const at = positionOf(cube, point.id);
      return point.role === 'vertex' && !!at && ![at.x, at.y, at.z].some((value) => radEq(value, RAD_ZERO));
    })!;
    const lone = withPoint('1', '2', '3');
    for (const [state, id] of [[cube, vertex.id] as const, [lone.state, lone.id] as const]) {
      const entries = frameActions(objectContext(state), id);
      // The plane through the point parallel to a coordinate plane is a plane in space, offered beside a polyhedron too (D-103).
      const planes = ['plane-through-xy', 'plane-through-yz', 'plane-through-zx'];
      expect(entries.map((action) => action.id)).toEqual([
        'coordinate-box',
        'radius-vector',
        'project-xy',
        'project-yz',
        'project-zx',
        'project-x',
        'project-y',
        'project-z',
        ...planes,
      ]);
      expect(entries.every((action) => action.group === 'coordinates')).toBe(true);
    }
  });

  it('opens the coordinate group by default only for a bare scene with the axes shown', () => {
    const cube = createInitialState();
    const bare = withPoint('1', '2', '3').state;
    const shown = (state: AppState, axes: boolean): AppState => ({
      ...state,
      presentation: { ...state.presentation, flags: { ...state.presentation.flags, axes } },
    });
    expect(coordinateGroupOpen(shown(bare, true))).toBe(true);
    expect(coordinateGroupOpen(shown(bare, false))).toBe(false);
    expect(coordinateGroupOpen(shown(cube, true))).toBe(false);
  });
});
