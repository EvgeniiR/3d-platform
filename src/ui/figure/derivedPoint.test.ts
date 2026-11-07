import { describe, expect, it } from 'vitest';
import { createInitialState, reducer } from '../../app/store';
import { computeFigure } from '../../model/figure';
import { resolveScene } from '../../model/resolveScene';
import { templateScene } from '../../test/scenes';
import {
  INITIAL_POINT_INPUTS,
  bodyAnglesStatus,
  pendingPointDefinition,
  pointFormReady,
  pointKindNeeds,
  pointKindPrerequisite,
  polyhedronCenterOf,
  polyhedronSphereOf,
  ratioInputStatus,
  triangleStatus,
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

describe('the centres of the spheres of a figure and of a cone', () => {
  const vertices = (figure: typeof scene) => figure.points.filter((point) => point.role === 'vertex').map((point) => point.id);

  it('stand for exactly the definitions the model resolves, once the figure has such a sphere', () => {
    const cube = templateScene('cube', { a: '4' });
    const cubeEnv = { scene: cube, chosenBody: undefined, selectedFace: undefined, centerDef: null };
    for (const [kind, sphere] of [
      ['insphere-center', 'inscribed'],
      ['circumsphere-center', 'circumscribed'],
    ] as const) {
      const found = polyhedronSphereOf(cube, resolveScene(cube), sphere);
      expect(found.def).toEqual({ kind: 'polyhedron-sphere-center', sphere, refs: vertices(cube) });
      const env = { ...cubeEnv, sphereDef: found.def };
      expect(pointFormReady(inputsOf({ kind }), pointKindNeeds(kind), env)).toBe(true);
      expect(pendingPointDefinition(inputsOf({ kind }), env)).toEqual(found.def);
      expect(pointKindPrerequisite(kind, cube, resolveScene(cube), computeFigure(cube, resolveScene(cube)).faces)).toBeNull();
    }
  });

  it('give the reason when a box has no insphere, and still circumscribe', () => {
    const box = templateScene('box', { a: '2', b: '3', c: '4' });
    const resolved = resolveScene(box);
    const faces = computeFigure(box, resolved).faces;
    expect(pointKindPrerequisite('insphere-center', box, resolved, faces)).toBe(
      'В этот многогранник нельзя вписать шар: нет точки, равноудалённой от плоскостей всех граней.',
    );
    expect(pointKindPrerequisite('circumsphere-center', box, resolved, faces)).toBeNull();
  });

  it('need a cone, and are ready once one is chosen', () => {
    const cube = templateScene('cube', { a: '4' });
    const resolved = resolveScene(cube);
    expect(pointKindPrerequisite('cone-insphere-center', cube, resolved, [])).toBe('Сначала добавьте конус.');

    const cone = templateScene('cone', { r: '3', h: '4' });
    const body = cone.bodies[0];
    const env = { scene: cone, chosenBody: body, selectedFace: undefined, centerDef: null };
    for (const [kind, sphere] of [
      ['cone-insphere-center', 'inscribed'],
      ['cone-circumsphere-center', 'circumscribed'],
    ] as const) {
      const inputs = inputsOf({ kind, bodyId: body.id });
      expect(pointKindPrerequisite(kind, cone, resolveScene(cone), [])).toBeNull();
      expect(pointFormReady(inputs, pointKindNeeds(kind), env)).toBe(true);
      expect(pendingPointDefinition(inputs, env)).toEqual({ kind: 'cone-sphere-center', sphere, bodyId: body.id });
      expect(pointFormReady(inputs, pointKindNeeds(kind), { ...env, chosenBody: undefined })).toBe(false);
    }
  });
});

describe('the centres of a triangle on three points', () => {
  const vertices = scene.points.filter((point) => point.role === 'vertex').map((point) => point.id);
  const resolved = resolveScene(scene);
  const [one, two, three] = vertices;
  const kinds = ['triangle-centroid', 'triangle-incentre', 'triangle-circumcentre', 'triangle-orthocentre'] as const;
  const centres = ['centroid', 'incentre', 'circumcentre', 'orthocentre'] as const;

  it('ask three different points and stand for the definition the model resolves', () => {
    kinds.forEach((kind, index) => {
      const inputs = inputsOf({ kind, source: one, first: two, second: three });
      const env = { ...environment, resolved };
      expect(pointKindNeeds(kind).triangle).toBe(true);
      expect(pointFormReady(inputs, pointKindNeeds(kind), env)).toBe(true);
      expect(pendingPointDefinition(inputs, env)).toEqual({ kind: 'triangle-point', centre: centres[index], refs: [one, two, three] });
      expect(pointFormReady(inputsOf({ kind, source: one, first: one, second: three }), pointKindNeeds(kind), env)).toBe(false);
      expect(pointFormReady(inputsOf({ kind, source: one, first: two }), pointKindNeeds(kind), env)).toBe(false);
    });
    expect(pointKindNeeds('midpoint').triangle).toBe(false);
  });

  it('say why three points are no triangle', () => {
    const same = triangleStatus(inputsOf({ kind: 'triangle-centroid', source: one, first: one, second: two }), resolved);
    expect(same.ok).toBe(false);
    const empty = triangleStatus(inputsOf({ kind: 'triangle-centroid' }), resolved);
    expect(empty).toEqual({ ok: false, reason: '' });
    expect(triangleStatus(inputsOf({ kind: 'triangle-centroid', source: one, first: two, second: three }), resolved).ok).toBe(true);
  });

  it('need three points of the scene', () => {
    const tiny = { ...scene, points: scene.points.slice(0, 2) };
    expect(pointKindPrerequisite('triangle-incentre', tiny, resolveScene(tiny), [])).toBe('Нужны хотя бы три точки.');
    expect(pointKindPrerequisite('triangle-incentre', scene, resolved, [])).toBeNull();
  });
});
