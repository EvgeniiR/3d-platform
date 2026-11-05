import { describe, expect, it } from 'vitest';
import { createInitialState } from '../app/store';
import { PLAIN_SCALE } from '../math/dimension';
import { statementBodyText } from '../tasks/bodyStatement';
import { facesOf, templateScene } from '../test/scenes';
import { run } from '../test/storeHarness';
import { bodyRelation } from './bodyRelations';
import { withPolyhedron } from './polyhedra';
import { addPoint, updatePoint, withBody } from './sceneObjects';
import { describeBody } from './sceneWording';
import type { BodyRadius, NewBody, PointDef, Scene } from './types';

const idOf = (scene: Scene, name: string): string => {
  const point = scene.points.find((item) => item.name === name);
  if (!point) throw new Error(`no point ${name}`);
  return point.id;
};
const vertexIds = (scene: Scene) => scene.points.filter((point) => point.role === 'vertex').map((point) => point.id);
const faceWith = (scene: Scene, names: string[]): string[] => {
  const wanted = names.map((name) => idOf(scene, name));
  const face = facesOf(scene).find((item) => item.ids.length === wanted.length && wanted.every((id) => item.ids.includes(id)));
  if (!face) throw new Error(`no face ${names.join('')}`);
  return face.ids;
};
function withPoint(scene: Scene, name: string, def: PointDef): { scene: Scene; id: string } {
  return addPoint(scene, { name, role: 'aux', def });
}
const last = (scene: Scene) => scene.bodies[scene.bodies.length - 1];

describe('the relation of a body to its host', () => {
  /** The sphere inscribed in the cube, built from the new definitions. */
  function cubeSphere(radius: (centre: string, face: string[]) => BodyRadius, edge = '4') {
    const cube = templateScene('cube', { a: edge });
    const centre = withPoint(cube, 'M', { kind: 'polyhedron-sphere-center', sphere: 'inscribed', refs: vertexIds(cube) });
    const body: NewBody = { kind: 'sphere', center: centre.id, radius: radius(centre.id, faceWith(cube, ['A', 'B', 'C', 'D'])) };
    return withBody(centre.scene, body);
  }

  it('names the sphere inscribed in a cube by the cube', () => {
    const scene = cubeSphere((centre, face) => ({ kind: 'to-plane', from: centre, refs: face }));
    expect(bodyRelation(scene, last(scene).id)).toEqual({ relation: 'inscribed', host: { kind: 'figure' } });
    expect(describeBody(scene, last(scene))).toBe('шар с центром M, вписанный в куб ABCDA₁B₁C₁D₁');
  });

  it('recognizes a sphere from coordinates and an expression radius, and drops the name when the cube changes', () => {
    const cube = templateScene('cube', { a: '4' });
    const centre = withPoint(cube, 'M', { kind: 'coords', x: '2', y: '2', z: '2' });
    const scene = withBody(centre.scene, { kind: 'sphere', center: centre.id, radius: { kind: 'expr', value: '2' } });
    expect(describeBody(scene, last(scene))).toBe('шар с центром M, вписанный в куб ABCDA₁B₁C₁D₁');

    const resized = run({ ...createInitialState(), scene }, { type: 'set-template-param', key: 'a', value: '6' }).scene;
    expect(bodyRelation(resized, last(resized).id)).toBeNull();
    expect(describeBody(resized, last(resized))).toBe('шар с центром M, радиус 2');
  });

  it('keeps the sphere of the new definitions related when the cube is resized', () => {
    const scene = cubeSphere((centre, face) => ({ kind: 'to-plane', from: centre, refs: face }));
    const resized = run({ ...createInitialState(), scene }, { type: 'set-template-param', key: 'a', value: '6' }).scene;
    expect(describeBody(resized, last(resized))).toBe('шар с центром M, вписанный в куб ABCDA₁B₁C₁D₁');
  });

  it('names the sphere circumscribed about a cube', () => {
    const cube = templateScene('cube', { a: '4' });
    const centre = withPoint(cube, 'M', { kind: 'polyhedron-sphere-center', sphere: 'circumscribed', refs: vertexIds(cube) });
    const scene = withBody(centre.scene, {
      kind: 'sphere',
      center: centre.id,
      radius: { kind: 'to-point', from: centre.id, to: idOf(cube, 'A') },
    });
    expect(describeBody(scene, last(scene))).toBe('шар с центром M, описанный около куба ABCDA₁B₁C₁D₁');
  });

  it('names the cone inscribed in a regular pyramid and drops the name for an oblique apex', () => {
    const pyramid = templateScene('pyramid', { n: '4', a: '6', h: '4' });
    const base = faceWith(pyramid, ['A', 'B', 'C', 'D']);
    const centre = withPoint(pyramid, 'O', { kind: 'face-incenter', refs: base });
    const scene = withBody(centre.scene, {
      kind: 'cone',
      base: centre.id,
      apex: idOf(pyramid, 'S'),
      radius: { kind: 'face-incircle', refs: base },
    });
    expect(describeBody(scene, last(scene))).toBe('конус с вершиной S, вписанный в правильную четырёхугольную пирамиду ABCDS');

    const oblique = updatePoint(scene, idOf(scene, 'S'), { def: { kind: 'coords', x: '1', y: '0', z: '4' } });
    expect(bodyRelation(oblique, last(oblique).id)).toBeNull();
  });

  it('names the cylinder inscribed in and circumscribed about a right prism', () => {
    const prism = templateScene('prism', { n: '3', a: '2*√3', h: '2' });
    const base = faceWith(prism, ['A', 'B', 'C']);
    const top = faceWith(prism, ['A1', 'B1', 'C1']);
    for (const kind of ['inscribed', 'circumscribed'] as const) {
      const lower = withPoint(prism, 'O', { kind: kind === 'inscribed' ? 'face-incenter' : 'face-circumcenter', refs: base });
      const upper = withPoint(lower.scene, 'P', { kind: kind === 'inscribed' ? 'face-incenter' : 'face-circumcenter', refs: top });
      const scene = withBody(upper.scene, {
        kind: 'cylinder',
        base: lower.id,
        top: upper.id,
        radius: { kind: kind === 'inscribed' ? 'face-incircle' : 'face-circumcircle', refs: base },
      });
      expect(bodyRelation(scene, last(scene).id)).toEqual({ relation: kind, host: { kind: 'figure' } });
    }
  });

  it('names a cone inscribed in a cylinder', () => {
    const cylinder = templateScene('cylinder', { r: '2', h: '4' });
    const host = cylinder.bodies[0];
    const scene = withBody(cylinder, {
      kind: 'cone',
      base: idOf(cylinder, 'O'),
      apex: idOf(cylinder, 'O1'),
      radius: { kind: 'body-radius', bodyId: host.id },
    });
    expect(bodyRelation(scene, last(scene).id)).toEqual({ relation: 'inscribed', host: { kind: 'body', id: host.id } });
    expect(describeBody(scene, last(scene))).toBe('конус с вершиной O₁, вписанный в цилиндр OO₁');
  });

  it('names the spheres of a cone and of a cylinder', () => {
    const cone = templateScene('cone', { r: '3', h: '4' });
    const coneId = cone.bodies[0].id;
    const inside = withPoint(cone, 'M', { kind: 'cone-sphere-center', sphere: 'inscribed', bodyId: coneId });
    const innerScene = withBody(inside.scene, {
      kind: 'sphere',
      center: inside.id,
      radius: { kind: 'to-point', from: inside.id, to: idOf(cone, 'O') },
    });
    expect(bodyRelation(innerScene, last(innerScene).id)).toEqual({ relation: 'inscribed', host: { kind: 'body', id: coneId } });
    expect(describeBody(innerScene, last(innerScene))).toBe('шар с центром M, вписанный в конус SO');

    const around = withPoint(cone, 'M', { kind: 'cone-sphere-center', sphere: 'circumscribed', bodyId: coneId });
    const outerScene = withBody(around.scene, {
      kind: 'sphere',
      center: around.id,
      radius: { kind: 'to-point', from: around.id, to: idOf(cone, 'S') },
    });
    expect(describeBody(outerScene, last(outerScene))).toBe('шар с центром M, описанный около конуса SO');

    const cylinder = templateScene('cylinder', { r: '2', h: '4' });
    const middle = withPoint(cylinder, 'M', { kind: 'midpoint', a: idOf(cylinder, 'O'), b: idOf(cylinder, 'O1') });
    const sphere = withBody(middle.scene, {
      kind: 'sphere',
      center: middle.id,
      radius: { kind: 'to-point', from: middle.id, to: idOf(cylinder, 'O') },
    });
    expect(describeBody(sphere, last(sphere))).toBe('шар с центром M, вписанный в цилиндр OO₁');
    const tall = templateScene('cylinder', { r: '2', h: '5' });
    const tallMiddle = withPoint(tall, 'M', { kind: 'midpoint', a: idOf(tall, 'O'), b: idOf(tall, 'O1') });
    const none = withBody(tallMiddle.scene, {
      kind: 'sphere',
      center: tallMiddle.id,
      radius: { kind: 'to-point', from: tallMiddle.id, to: idOf(tall, 'O') },
    });
    expect(bodyRelation(none, last(none).id)).toBeNull();
  });

  it('names a sphere about a polyhedron on points by the neutral word', () => {
    let scene = templateScene('cube', { a: '4' });
    const ids: string[] = [];
    for (const [name, x, y, z] of [
      ['P', '10', '0', '0'],
      ['Q', '12', '0', '0'],
      ['R', '10', '2', '0'],
      ['T', '10', '0', '2'],
    ]) {
      const added = withPoint(scene, name, { kind: 'coords', x, y, z });
      scene = added.scene;
      ids.push(added.id);
    }
    scene = withPolyhedron(scene, ids);
    const centre = withPoint(scene, 'N', { kind: 'polyhedron-sphere-center', sphere: 'circumscribed', refs: ids });
    const result = withBody(centre.scene, { kind: 'sphere', center: centre.id, radius: { kind: 'to-point', from: centre.id, to: ids[0] } });
    expect(bodyRelation(result, last(result).id)?.relation).toBe('circumscribed');
    expect(describeBody(result, last(result))).toBe('шар с центром N, описанный около многогранника PQRT');
  });

  it('states a related body by the relation alone', () => {
    const scene = cubeSphere((centre, face) => ({ kind: 'to-plane', from: centre, refs: face }));
    expect(statementBodyText(scene, last(scene), PLAIN_SCALE)).toBe('шар с центром M, вписанный в куб ABCDA₁B₁C₁D₁');
  });
});
