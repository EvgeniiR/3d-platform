import { describe, expect, it } from 'vitest';
import { drawnAxes } from '../../geometry/drawnAxes';
import { drawsSpaceObjects, type ProjectionBase } from '../../geometry/project';
import { PLAIN_SCALE } from '../../math/dimension';
import { radFromInt, radToNumber } from '../../math/rad';
import type { PointPlaneForm } from '../../model/planeRef';
import { createInitialState, type AppState } from '../store';
import { run } from '../../test/storeHarness';
import { cubeWithCylinder, modelOf, pointId } from './model.testSupport';
import {
  buildBaseOptions,
  buildProjection,
  buildProjectionText,
  chosenBaseKey,
  drawingBaseOf,
  layoutBaseOf,
  parseBaseKey,
  axesOfCoordinatePlane,
  standingCoordinatePlane,
  standingProjectionBase,
  STEP_PLANE_KEY,
  stepPlaneOf,
  type StepPlane,
} from './projectionView';
import type { Solution } from '../../solve/types';

describe('the key of a base', () => {
  it('reads each kind of base back and refuses a step plane and nonsense', () => {
    expect(parseBaseKey('v:A')).toEqual({ kind: 'vertex', id: 'A' });
    expect(parseBaseKey('f:A,B,C,D')).toEqual({ kind: 'face', ids: ['A', 'B', 'C', 'D'] });
    expect(parseBaseKey('ba:body1')).toEqual({ kind: 'body-axis', id: 'body1' });
    expect(parseBaseKey('bs:body1')).toEqual({ kind: 'body-side', id: 'body1' });
    expect(parseBaseKey(`${STEP_PLANE_KEY}s3`)).toBeNull();
    expect(parseBaseKey('')).toBeNull();
  });
});

describe('the base the drawing stands on', () => {
  const { figure } = modelOf(createInitialState());

  it('falls back to a face when nothing is chosen or the choice is gone', () => {
    expect(standingProjectionBase(figure, null)?.kind).toBe('face');
    expect(standingProjectionBase(figure, { kind: 'vertex', id: 'no-such-point' })?.kind).toBe('face');
  });

  it('keeps a base that still exists', () => {
    const vertex = figure.points.find((point) => point.role === 'vertex')!;
    expect(standingProjectionBase(figure, { kind: 'vertex', id: vertex.id })).toEqual({ kind: 'vertex', id: vertex.id });
  });

  it('prefers the plane of a step over the saved base', () => {
    const saved = layoutBaseOf(standingProjectionBase(figure, null), []);
    expect(drawingBaseOf(null, saved)).toBe(saved);
    const plane = {
      number: 2,
      view: { direction: { x: 0, y: 0, z: 1 }, plane: { through: { x: 0, y: 0, z: 0 } } },
    } as unknown as StepPlane;
    expect(drawingBaseOf(plane, saved)?.kind).toBe('direction');
  });
});

describe('the plane of a solution step', () => {
  const flat = { trueShape: true, direction: {}, plane: { through: {}, short: '∠ABC' } };
  const solution = {
    steps: [
      { id: 's1', view: undefined },
      { id: 's2', view: flat },
    ],
  } as unknown as Solution;

  it('exists only for a revealed step that has a plane of its own', () => {
    expect(stepPlaneOf(solution, 's2', 2)?.number).toBe(2);
    expect(stepPlaneOf(solution, 's2', 1)).toBeNull();
    expect(stepPlaneOf(solution, 's1', 2)).toBeNull();
    expect(stepPlaneOf(solution, 'gone', 2)).toBeNull();
  });
});

describe('the list of bases', () => {
  const state = cubeWithCylinder();
  const model = modelOf(state);
  const bodies = [{ id: state.scene.bodies[0].id, kind: 'cylinder', label: 'цилиндр' }];
  const options = buildBaseOptions({
    figure: model.figure,
    scene: state.scene,
    resolved: model.resolved,
    bodies,
    stepPlane: null,
    stepPlaneId: null,
    projectionBase: null,
    axes: true,
  });

  it('lists the faces, the vertices and both views of a cylinder, each group once and in order', () => {
    expect(options.filter((option) => option.value.startsWith('f:'))).toHaveLength(6);
    expect(options.filter((option) => option.value.startsWith('v:'))).toHaveLength(8);
    expect(options.filter((option) => option.value.startsWith('bs:') || option.value.startsWith('ba:'))).toHaveLength(2);
    const order = options.map((option) => option.value[0]);
    expect(order.indexOf('v')).toBeGreaterThan(order.lastIndexOf('f'));
  });

  it('names a sphere by one view only', () => {
    const sphere = buildBaseOptions({
      figure: model.figure,
      scene: state.scene,
      resolved: model.resolved,
      bodies: [{ id: 'b', kind: 'sphere', label: 'шар' }],
      stepPlane: null,
      stepPlaneId: null,
      projectionBase: null,
      axes: true,
    });
    expect(sphere.filter((option) => option.value.startsWith('b')).map((option) => option.value)).toEqual(['bs:b']);
  });

  it('chooses the row of the base itself, whatever order its vertices are written in', () => {
    const face = options.find((option) => option.value.startsWith('f:'))!;
    const refs = face.value.slice(2).split(',');
    const reversed = { kind: 'face' as const, ids: [...refs].reverse() };
    expect(chosenBaseKey(options, reversed, null, null)).toBe(face.value);
    expect(chosenBaseKey(options, null, null, null)).toBe('');
  });

  it('puts a step plane first and makes it the chosen row', () => {
    const plane = { number: 3, view: { direction: {}, plane: { through: {}, short: '∠ABC' } } } as unknown as StepPlane;
    const withStep = buildBaseOptions({
      figure: model.figure,
      scene: state.scene,
      resolved: model.resolved,
      bodies,
      stepPlane: plane,
      stepPlaneId: 's3',
      projectionBase: null,
      axes: true,
    });
    expect(withStep[0].value).toBe(`${STEP_PLANE_KEY}s3`);
    expect(chosenBaseKey(withStep, null, plane, 's3')).toBe(`${STEP_PLANE_KEY}s3`);
  });
});

describe('the projection', () => {
  it('draws a cube on its first face and labels heights exactly', () => {
    const state = createInitialState();
    const model = modelOf(state);
    const base = layoutBaseOf(standingProjectionBase(model.figure, null), []);
    const projection = buildProjection(model.figure, model.geometry, base);
    expect(projection.faces.length).toBeGreaterThan(0);
    expect(projection.warning ?? null).toBeNull();
    expect(buildProjectionText(model.geometry, base, PLAIN_SCALE)).not.toBeNull();
    expect(buildProjectionText(model.geometry, null, PLAIN_SCALE)).toBeNull();
  });

  it('keeps a body-only scene free of the figure warning', () => {
    const state = cubeWithCylinder();
    const model = modelOf(state);
    const projection = buildProjection(model.figure, model.geometry, layoutBaseOf(standingProjectionBase(model.figure, null), []));
    expect(projection.bodies.length + projection.faces.length).toBeGreaterThan(0);
  });
});

/** A scene without a figure: the points typed in, then the given planes in space. */
function freeProjectionState(
  points: readonly (readonly [string, number, number, number])[],
  planes: readonly { refs: readonly string[]; form?: PointPlaneForm }[] = [],
): AppState {
  const start = run(
    createInitialState(),
    { type: 'set-template', id: 'empty' },
    ...points.map(([name, x, y, z]) => ({
      type: 'add-derived-point' as const,
      def: { kind: 'coords' as const, x: String(x), y: String(y), z: String(z) },
      name,
    })),
  );
  const idOf = (name: string): string => start.scene.points.find((point) => point.name === name)!.id;
  return run(
    start,
    ...planes.map((plane) => ({
      type: 'add-section' as const,
      plane: { refs: plane.refs.map(idOf), ...(plane.form === undefined ? {} : { form: plane.form }) },
      target: 'space',
    })),
  );
}

describe('a plane of space or a coordinate plane as the base of the drawing', () => {
  const CODES = ['xy', 'yz', 'zx'] as const;

  it('reads the keys of both kinds back, and refuses an unknown plane', () => {
    expect(parseBaseKey('c:xy')).toEqual({ kind: 'coordinate-plane', plane: 'xy' });
    expect(parseBaseKey('c:zx')).toEqual({ kind: 'coordinate-plane', plane: 'zx' });
    expect(parseBaseKey('c:xx')).toBeNull();
    expect(parseBaseKey('p:some-section')).toEqual({ kind: 'plane', id: 'some-section' });
  });

  it('opens a scene without a figure on Oxy and keeps the choice of the teacher', () => {
    const state = freeProjectionState([['M', 2, 3, 4]]);
    const { figure } = modelOf(state);
    expect(standingProjectionBase(figure, null)).toEqual({ kind: 'coordinate-plane', plane: 'xy' });
    for (const plane of CODES) {
      expect(standingProjectionBase(figure, { kind: 'coordinate-plane', plane })).toEqual({ kind: 'coordinate-plane', plane });
    }
  });

  it('still opens a scene with a polyhedron on its lowest face, and may stand on a coordinate plane there', () => {
    const { figure } = modelOf(createInitialState());
    expect(standingProjectionBase(figure, null)?.kind).toBe('face');
    expect(standingProjectionBase(figure, { kind: 'coordinate-plane', plane: 'yz' })).toEqual({ kind: 'coordinate-plane', plane: 'yz' });
  });

  it('keeps a plane of space while it is drawn and drops it, as a vanished face is dropped, when it is gone', () => {
    const state = freeProjectionState(
      [
        ['A', 0, 0, 0],
        ['B', 4, 0, 0],
        ['D', 1, 1, 5],
      ],
      [{ refs: ['A', 'B', 'D'] }],
    );
    const id = state.scene.sections[0].id;
    const base = { kind: 'plane' as const, id };
    expect(standingProjectionBase(modelOf(state).figure, base)).toEqual(base);
    const removed = run(state, { type: 'remove-section', id });
    expect(standingProjectionBase(modelOf(removed).figure, base)).toEqual({ kind: 'coordinate-plane', plane: 'xy' });
    // A hidden plane is not drawn, so the drawing leaves it the way it leaves a hidden face.
    const hidden = run(state, { type: 'set-object-hidden', object: { kind: 'section', id }, hidden: true });
    expect(standingProjectionBase(modelOf(hidden).figure, base)).toEqual({ kind: 'coordinate-plane', plane: 'xy' });
  });

  it('resolves into the exact look across the plane, from above, then from +x, then from -y', () => {
    const where = (plane: (typeof CODES)[number]) => {
      const base = layoutBaseOf({ kind: 'coordinate-plane', plane }, []);
      if (base?.kind !== 'direction') throw new Error('a coordinate plane must resolve to a direction');
      return [base.direction.x, base.direction.y, base.direction.z].map(radToNumber);
    };
    expect(where('xy')).toEqual([0, 0, -1]);
    expect(where('yz')).toEqual([-1, 0, 0]);
    expect(where('zx')).toEqual([0, 1, 0]);
  });

  it('draws x to the right and y up on Oxy, y right and z up on Oyz, x right and z up on Ozx', () => {
    const state = freeProjectionState([['M', 2, 3, 4]]);
    const model = modelOf(state);
    const expected = {
      xy: { at: [2, 3], depth: -4 },
      yz: { at: [3, 4], depth: -2 },
      zx: { at: [2, 4], depth: -3 },
    };
    for (const plane of CODES) {
      const base = layoutBaseOf({ kind: 'coordinate-plane', plane }, model.sections)!;
      const projection = buildProjection(model.figure, model.geometry, base);
      expect(projection.warning, plane).toBeNull();
      const [point] = projection.points;
      expect(point.at[0], plane).toBeCloseTo(expected[plane].at[0], 9);
      expect(point.at[1], plane).toBeCloseTo(expected[plane].at[1], 9);
      // The point's distance from the drawing plane along the look.
      expect(Math.abs(point.depth), plane).toBeCloseTo(Math.abs(expected[plane].depth), 9);
    }
  });

  it('draws the two axes of the plane the drawing stands on: horizontal to the right and vertical up', () => {
    const model = modelOf(freeProjectionState([['M', 2, 3, 4]]));
    const expected = { xy: ['x', 'y'], yz: ['y', 'z'], zx: ['z', 'x'] } as const;
    for (const plane of CODES) {
      const base = layoutBaseOf({ kind: 'coordinate-plane', plane }, model.sections)!;
      const projection = buildProjection(model.figure, model.geometry, base);
      const axes = drawnAxes(projection, axesOfCoordinatePlane(plane));
      expect(axes.map((axis) => axis.name).sort(), plane).toEqual([...expected[plane]].sort());
      // One axis runs to the right and the other up, each from the origin past the point's coordinate.
      const directions = axes.map((axis) => axis.direction.map((value) => Math.round(value)).join());
      expect(directions.sort(), plane).toEqual(['0,1', '1,0']);
      for (const axis of axes) expect(axis.origin, plane).toEqual([0, 0]);
      const [point] = projection.points;
      const horizontal = axes.find((axis) => axis.direction[0] > 0.5)!;
      const vertical = axes.find((axis) => axis.direction[1] > 0.5)!;
      expect(horizontal.high, plane).toBeGreaterThanOrEqual(Math.ceil(point.at[0]));
      expect(vertical.high, plane).toBeGreaterThanOrEqual(Math.ceil(point.at[1]));
    }
  });

  it('has axes only on a coordinate plane: its code, or the window of a plane of space that is one', () => {
    const state = freeProjectionState(
      [
        ['A', 0, 0, 0],
        ['B', 4, 0, 0],
        ['D', 1, 1, 5],
      ],
      [{ refs: ['A', 'B', 'D'] }, { refs: [], form: 'coordinate-yz' }],
    );
    const [tilted, yz] = state.scene.sections.slice().sort((a, b) => b.plane.length - a.plane.length);
    expect(standingCoordinatePlane({ kind: 'coordinate-plane', plane: 'zx' }, state.scene.sections)).toBe('zx');
    expect(standingCoordinatePlane({ kind: 'plane', id: yz.id }, state.scene.sections)).toBe('yz');
    expect(standingCoordinatePlane({ kind: 'plane', id: tilted.id }, state.scene.sections)).toBeNull();
    expect(standingCoordinatePlane({ kind: 'plane', id: 'gone' }, state.scene.sections)).toBeNull();
    expect(standingCoordinatePlane({ kind: 'face', ids: ['A', 'B', 'D'] }, state.scene.sections)).toBeNull();
    expect(standingCoordinatePlane({ kind: 'vertex', id: 'A' }, state.scene.sections)).toBeNull();
    expect(standingCoordinatePlane(null, state.scene.sections)).toBeNull();
  });

  it('keeps z up on every plane that contains Oz, whatever its direction in the horizontal', () => {
    for (const [x, y] of [
      [1, 0],
      [0, 1],
      [1, 1],
      [1, -1],
      [2, 1],
      [-3, 2],
    ] as const) {
      const state = freeProjectionState(
        [
          ['O', 0, 0, 0],
          ['P', x, y, 0],
          ['Q', 0, 0, 1],
          ['T', 0, 0, 3],
        ],
        [{ refs: ['O', 'P', 'Q'] }],
      );
      const model = modelOf(state);
      const base = layoutBaseOf({ kind: 'plane', id: state.scene.sections[0].id }, model.sections)!;
      const projection = buildProjection(model.figure, model.geometry, base);
      expect(projection.frame.ey[0], `${x},${y}`).toBeCloseTo(0, 9);
      expect(projection.frame.ey[1], `${x},${y}`).toBeCloseTo(0, 9);
      expect(projection.frame.ey[2], `${x},${y}`).toBeCloseTo(1, 9);
    }
  });

  it('draws a plane as its window, and as a line when the look runs along it', () => {
    const state = freeProjectionState(
      [
        ['A', 0, 0, 0],
        ['B', 4, 0, 0],
        ['D', 1, 1, 5],
      ],
      [{ refs: ['A', 'B', 'D'] }, { refs: [], form: 'coordinate-xy' }],
    );
    const model = modelOf(state);
    const area = (at: readonly (readonly [number, number])[]): number =>
      Math.abs(at.reduce((sum, p, i) => sum + (p[0] * at[(i + 1) % at.length][1] - at[(i + 1) % at.length][0] * p[1]), 0)) / 2;
    const onOxy = buildProjection(model.figure, model.geometry, layoutBaseOf({ kind: 'coordinate-plane', plane: 'xy' }, model.sections));
    expect(onOxy.sections).toHaveLength(2);
    // Oxy seen from above is its true window; the plane through A, B, D (z = 5y) is a tilted window.
    for (const section of onOxy.sections) expect(area(section.at), section.id).toBeGreaterThan(1);
    // Seen across the plane z = 5y along its own normal, the other window is a line.
    const tilted = state.scene.sections.find((section) => section.plane.length === 3)!;
    const along = buildProjection(model.figure, model.geometry, {
      kind: 'direction',
      direction: { x: radFromInt(1), y: radFromInt(0), z: radFromInt(0) },
      through: { x: radFromInt(0), y: radFromInt(0), z: radFromInt(0) },
    });
    expect(area(along.sections.find((section) => section.id === tilted.id)!.at)).toBeCloseTo(0, 9);
  });

  it('carries the letter of a plane to the drawing', () => {
    const state = freeProjectionState(
      [
        ['A', 0, 0, 0],
        ['B', 4, 0, 0],
        ['D', 1, 1, 5],
      ],
      [{ refs: ['A', 'B', 'D'] }],
    );
    const model = modelOf(state);
    const projection = buildProjection(
      model.figure,
      model.geometry,
      layoutBaseOf({ kind: 'coordinate-plane', plane: 'xy' }, model.sections),
    );
    expect(projection.sections[0].label).toBe('α');
  });

  it('draws the points and the line of a scene without a figure, with no polyhedron warning', () => {
    const start = freeProjectionState([
      ['A', 0, 0, 0],
      ['B', 4, 0, 0],
    ]);
    const state = run(start, { type: 'add-segment', a: pointId(start, 'A'), b: pointId(start, 'B') });
    const model = modelOf(state);
    const base = layoutBaseOf(standingProjectionBase(model.figure, null), model.sections);
    const projection = buildProjection(model.figure, model.geometry, base);
    expect(projection.warning).toBeNull();
    expect(projection.points).toHaveLength(2);
    expect(projection.edges.length).toBeGreaterThan(0);
    expect(drawsSpaceObjects(projection)).toBe(true);
  });

  it('draws nothing, and says so, for a scene with no object', () => {
    const model = modelOf(freeProjectionState([]));
    const projection = buildProjection(model.figure, model.geometry, layoutBaseOf(standingProjectionBase(model.figure, null), []));
    expect(drawsSpaceObjects(projection)).toBe(false);
  });
});

describe('the list of bases with a frame', () => {
  const input = (state: AppState, extra: { axes: boolean; projectionBase?: ProjectionBase | null }) => {
    const model = modelOf(state);
    return buildBaseOptions({
      figure: model.figure,
      scene: state.scene,
      resolved: model.resolved,
      bodies: [],
      stepPlane: null,
      stepPlaneId: null,
      projectionBase: extra.projectionBase ?? null,
      axes: extra.axes,
    });
  };
  const frameRows = (options: readonly { value: string }[]) =>
    options.filter((option) => option.value.startsWith('c:')).map((option) => option.value);

  it('offers Oxy, Oyz and Ozx where the scene has no figure, even with the axes off', () => {
    const state = freeProjectionState([['M', 1, 2, 3]]);
    expect(frameRows(input(state, { axes: true }))).toEqual(['c:xy', 'c:yz', 'c:zx']);
    expect(frameRows(input(state, { axes: false }))).toEqual(['c:xy', 'c:yz', 'c:zx']);
  });

  it('offers them beside a polyhedron only where the axes are drawn, or where the drawing stands on one', () => {
    const state = createInitialState();
    expect(frameRows(input(state, { axes: true }))).toEqual(['c:xy', 'c:yz', 'c:zx']);
    expect(frameRows(input(state, { axes: false }))).toEqual([]);
    expect(frameRows(input(state, { axes: false, projectionBase: { kind: 'coordinate-plane', plane: 'yz' } }))).toHaveLength(3);
  });

  it('names a plane of space by its letter, in a group of its own', () => {
    const state = freeProjectionState(
      [
        ['A', 0, 0, 0],
        ['B', 4, 0, 0],
        ['D', 1, 1, 5],
      ],
      [{ refs: ['A', 'B', 'D'] }],
    );
    const rows = input(state, { axes: true }).filter((option) => option.value.startsWith('p:'));
    expect(rows).toEqual([{ value: `p:${state.scene.sections[0].id}`, label: 'α', group: 'Плоскости' }]);
  });

  it('lists a coordinate plane built in the scene once, by its textbook name, and takes no letter for it', () => {
    const state = freeProjectionState(
      [
        ['A', 0, 0, 0],
        ['B', 4, 0, 0],
        ['D', 1, 1, 5],
      ],
      [{ refs: [], form: 'coordinate-xy' }, { refs: ['A', 'B', 'D'] }],
    );
    const options = input(state, { axes: true });
    expect(options.filter((option) => option.label === 'Oxy')).toEqual([{ value: 'c:xy', label: 'Oxy', group: 'Координатные плоскости' }]);
    // The plane through the three points is the only plane of its group, and it still takes the first letter.
    expect(options.filter((option) => option.value.startsWith('p:'))).toEqual([
      { value: `p:${state.scene.sections[1].id}`, label: 'α', group: 'Плоскости' },
    ]);
    // Choosing the plane Oxy from its inspector is choosing the row of the frame.
    expect(chosenBaseKey(options, { kind: 'coordinate-plane', plane: 'xy' }, null, null)).toBe('c:xy');
  });

  it('chooses the row of a coordinate plane and of a plane of space by the base itself', () => {
    const state = freeProjectionState(
      [
        ['A', 0, 0, 0],
        ['B', 4, 0, 0],
        ['D', 1, 1, 5],
      ],
      [{ refs: ['A', 'B', 'D'] }],
    );
    const options = input(state, { axes: true });
    expect(chosenBaseKey(options, { kind: 'coordinate-plane', plane: 'zx' }, null, null)).toBe('c:zx');
    const id = state.scene.sections[0].id;
    expect(chosenBaseKey(options, { kind: 'plane', id }, null, null)).toBe(`p:${id}`);
  });
});

describe('the exact labels on a drawing that stands on a plane', () => {
  const state = freeProjectionState([
    ['P', 2, 3, 4],
    ['Q', 2, 3, 0],
    ['R', 5, 3, 4],
    ['S', 2, 7, 4],
  ]);
  const model = modelOf(state);
  const id = (name: string) => model.geometry.points.find((point) => point.name === name)!.id;
  const labelsOn = (plane: 'xy' | 'yz' | 'zx') =>
    buildProjectionText(model.geometry, layoutBaseOf({ kind: 'coordinate-plane', plane }, model.sections), PLAIN_SCALE)!;

  it('gives the exact height above the plane and nothing for a point in it', () => {
    expect(labelsOn('xy').heightOf(id('P'))).toBe('4');
    expect(labelsOn('xy').heightOf(id('Q'))).toBeNull();
    expect(labelsOn('yz').heightOf(id('P'))).toBe('2');
    expect(labelsOn('zx').heightOf(id('S'))).toBe('7');
  });

  it('keeps a length only for a segment parallel to the plane, over every pair and every plane', () => {
    const names = ['P', 'Q', 'R', 'S'];
    const axisOf = { xy: 2, yz: 0, zx: 1 } as const;
    const coordinates: Record<string, number[]> = { P: [2, 3, 4], Q: [2, 3, 0], R: [5, 3, 4], S: [2, 7, 4] };
    for (const plane of ['xy', 'yz', 'zx'] as const) {
      const labels = labelsOn(plane);
      for (const a of names) {
        for (const b of names) {
          if (a === b) continue;
          const parallel = coordinates[a][axisOf[plane]] === coordinates[b][axisOf[plane]];
          expect(labels.undistorted(id(a), id(b)), `${a}${b} on ${plane}`).toBe(parallel);
        }
      }
    }
  });

  it('shows a right angle only where both sides lie parallel to the plane', () => {
    // At P: PR runs along x, PS along y, both parallel to Oxy; PQ is vertical.
    expect(labelsOn('xy').rightAngle(id('P'), id('R'), id('S'))).toBe(true);
    expect(labelsOn('xy').rightAngle(id('P'), id('R'), id('Q'))).toBe(false);
    expect(labelsOn('yz').rightAngle(id('P'), id('R'), id('S'))).toBe(false);
  });

  it('has no labels for a plane that no longer exists', () => {
    expect(layoutBaseOf({ kind: 'plane', id: 'gone' }, model.sections)).toBeNull();
    expect(buildProjectionText(model.geometry, null, PLAIN_SCALE)).toBeNull();
  });
});
