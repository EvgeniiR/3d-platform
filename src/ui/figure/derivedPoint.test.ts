import { describe, expect, it } from 'vitest';
import { createInitialState, reducer } from '../../app/store';
import { computeFigure } from '../../model/figure';
import { resolveScene } from '../../model/resolveScene';
import {
  INITIAL_POINT_INPUTS,
  bodyAnglesStatus,
  pendingPointDefinition,
  pointFormReady,
  pointKindNeeds,
  pointKindPrerequisite,
  polyhedronCenterOf,
  ratioInputStatus,
  type DerivedKind,
  type DerivedPointInputs,
} from './derivedPoint';

const scene = createInitialState().scene;
const [a, b] = scene.points.filter((point) => point.role === 'vertex').map((point) => point.id);
const environment = { scene, chosenBody: undefined, selectedFace: undefined, centerDef: null };

function inputsOf(patch: Partial<DerivedPointInputs>): DerivedPointInputs {
  return { ...INITIAL_POINT_INPUTS, ...patch };
}

describe('the add-point form without a screen', () => {
  it('needs two different ends for a midpoint and builds exactly that definition', () => {
    const inputs = inputsOf({ kind: 'midpoint', first: a, second: b });
    const needs = pointKindNeeds('midpoint');
    expect(pointFormReady(inputs, needs, environment)).toBe(true);
    expect(pendingPointDefinition(inputs, environment)).toEqual({ kind: 'midpoint', a, b });
    expect(pointFormReady(inputsOf({ kind: 'midpoint', first: a, second: a }), needs, environment)).toBe(false);
    expect(pointFormReady(inputsOf({ kind: 'midpoint', first: a }), needs, environment)).toBe(false);
  });

  it('refuses a ratio of 0 : 0 and a negative term, and names the first thing wrong', () => {
    const needs = pointKindNeeds('ratio');
    expect(pointFormReady(inputsOf({ kind: 'ratio', first: a, second: b, m: '2', n: '3' }), needs, environment)).toBe(true);
    expect(pointFormReady(inputsOf({ kind: 'ratio', first: a, second: b, m: '0', n: '0' }), needs, environment)).toBe(false);
    expect(ratioInputStatus({ m: '0', n: '0' }).error).not.toBeNull();
    expect(ratioInputStatus({ m: '-1', n: '0' }).error).not.toBeNull();
    expect(ratioInputStatus({ m: '1', n: '2' }).error).toBeNull();
  });

  it('checks the latitude and the height share against the model ranges, ends included', () => {
    const sphere = pointKindNeeds('sphere-angle');
    expect(bodyAnglesStatus(sphere, { angle: '0', latitude: '90', share: '1/2' })).toMatchObject({
      latitudeOutside: false,
      error: null,
      valid: true,
    });
    expect(bodyAnglesStatus(sphere, { angle: '0', latitude: '-105', share: '1/2' })).toMatchObject({ latitudeOutside: true, valid: false });
    expect(bodyAnglesStatus(sphere, { angle: '20', latitude: '0', share: '1/2' }).valid).toBe(false);
    const side = pointKindNeeds('side-angle');
    expect(bodyAnglesStatus(side, { angle: '0', latitude: '999', share: '1' })).toMatchObject({ shareOutside: false, valid: true });
    expect(bodyAnglesStatus(side, { angle: '0', latitude: '0', share: '4/3' })).toMatchObject({ shareOutside: true, valid: false });
    expect(bodyAnglesStatus(pointKindNeeds('midpoint'), { angle: 'x', latitude: 'x', share: 'x' }).valid).toBe(true);
  });

  it('describes the centre of the figure only when its vertices give one', () => {
    const center = polyhedronCenterOf(scene, resolveScene(scene));
    expect(center.support.supported).toBe(true);
    expect(center.def).toMatchObject({ kind: 'polyhedron-center' });
  });

  it('asks the face of a face kind and names the face by its display order', () => {
    const face = computeFigure(scene, resolveScene(scene)).faces[0];
    const kind: DerivedKind = 'face-incenter';
    const needs = pointKindNeeds(kind);
    expect(pointFormReady(inputsOf({ kind }), needs, environment)).toBe(false);
    const withFace = { ...environment, selectedFace: face };
    expect(pointFormReady(inputsOf({ kind }), needs, withFace)).toBe(true);
    expect(pendingPointDefinition(inputsOf({ kind }), withFace)).toMatchObject({ kind: 'face-incenter' });
  });
});

describe('point operation prerequisites', () => {
  it('keeps coordinate construction available while refusing missing geometric operands', () => {
    const empty = reducer(createInitialState(), { type: 'set-template', id: 'empty' }).scene;
    const resolved = resolveScene(empty);
    expect(pointKindPrerequisite('coords', empty, resolved, [])).toBeNull();
    for (const kind of [
      'midpoint',
      'ratio',
      'foot-plane',
      'foot-line',
      'reflect-point',
      'face-center',
      'sphere-angle',
      'rim-angle',
      'side-angle',
    ] as const)
      expect(pointKindPrerequisite(kind, empty, resolved, [])).toBeTruthy();
  });
  it('distinguishes sphere operands from cylindrical and conical surfaces', () => {
    for (const template of ['sphere', 'cylinder', 'cone']) {
      const scene = reducer(createInitialState(), { type: 'set-template', id: template }).scene;
      const resolved = resolveScene(scene);
      expect(pointKindPrerequisite('sphere-angle', scene, resolved, []) === null).toBe(template === 'sphere');
      for (const kind of ['rim-angle', 'side-angle'] as const)
        expect(pointKindPrerequisite(kind, scene, resolved, []) === null).toBe(template !== 'sphere');
    }
  });
});
