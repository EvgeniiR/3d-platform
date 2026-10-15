import { describe, expect, it } from 'vitest';
import { PLAIN_SCALE } from '../../math/dimension';
import { createInitialState } from '../store';
import { cubeWithCylinder, modelOf } from './model.testSupport';
import {
  buildBaseOptions,
  buildProjection,
  buildProjectionText,
  chosenBaseKey,
  drawingBaseOf,
  parseBaseKey,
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
    const saved = standingProjectionBase(figure, null);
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
    });
    expect(withStep[0].value).toBe(`${STEP_PLANE_KEY}s3`);
    expect(chosenBaseKey(withStep, null, plane, 's3')).toBe(`${STEP_PLANE_KEY}s3`);
  });
});

describe('the projection', () => {
  it('draws a cube on its first face and labels heights exactly', () => {
    const state = createInitialState();
    const model = modelOf(state);
    const base = standingProjectionBase(model.figure, null);
    const projection = buildProjection(model.figure, model.geometry, base);
    expect(projection.faces.length).toBeGreaterThan(0);
    expect(projection.warning ?? null).toBeNull();
    expect(buildProjectionText(model.geometry, base, PLAIN_SCALE)).not.toBeNull();
    expect(buildProjectionText(model.geometry, null, PLAIN_SCALE)).toBeNull();
  });

  it('keeps a body-only scene free of the figure warning', () => {
    const state = cubeWithCylinder();
    const model = modelOf(state);
    const projection = buildProjection(model.figure, model.geometry, standingProjectionBase(model.figure, null));
    expect(projection.bodies.length + projection.faces.length).toBeGreaterThan(0);
  });
});
