import { describe, expect, it } from 'vitest';
import { radEq, radFromInt, radToNumber } from '../math/rad';
import { resolveBodies } from './bodies';
import { bodyDefinitionKey } from './definitions';
import { resolveScene } from './resolveScene';
import { addPoint, withBody } from './sceneObjects';
import type { NewBody, Scene } from './types';
import { facesOf } from '../test/scenes';
import { templateScene } from '../test/scenes';

/** A point at the center of the bottom base and a second one above it — the axis of the future solid. */
function withAxis(figure: Scene, height: string): { scene: Scene; base: string; top: string } {
  const first = addPoint(figure, {
    name: 'O',
    role: 'aux',
    def: { kind: 'coords', x: '2', y: '2', z: '0' },
  });
  const second = addPoint(first.scene, {
    name: 'O1',
    role: 'aux',
    def: { kind: 'coords', x: '2', y: '2', z: height },
  });
  return { scene: second.scene, base: first.id, top: second.id };
}

function only(figure: Scene, body: NewBody) {
  const withOne = withBody(figure, body);
  return resolveBodies(withOne, resolveScene(withOne))[0];
}

describe('round solids of the scene', () => {
  const cube = () => templateScene('cube', { a: '4' });

  it('resolves a cylinder from its axis and an expression radius', () => {
    const { scene: figure, base, top } = withAxis(cube(), '4');
    const body = only(figure, { kind: 'cylinder', base, top, radius: { kind: 'expr', value: '√2' } });

    expect(body.error).toBeNull();
    expect(body.geometry?.kind).toBe('cylinder');
    expect(radToNumber(body.geometry?.radiusSq ?? { terms: [] })).toBeCloseTo(2, 12);
  });

  it('inscribes a cone by taking the radius from the circle of its base face', () => {
    // A cone inscribed in a cube: the base is the inscribed circle of the bottom face, r = 2.
    const { scene: figure, base, top } = withAxis(cube(), '4');
    const face = facesOf(figure)[0];
    const body = only(figure, {
      kind: 'cone',
      base,
      apex: top,
      radius: { kind: 'face-incircle', refs: [...face.ids] },
    });

    expect(body.error).toBeNull();
    expect(radToNumber(body.geometry?.radiusSq ?? { terms: [] })).toBeCloseTo(4, 12);
  });

  it('takes a sphere radius as the distance to a vertex', () => {
    // A sphere circumscribed about a cube with edge 4: center at (2;2;2), radius to a vertex 2√3.
    const centre = addPoint(cube(), {
      name: 'O',
      role: 'aux',
      def: { kind: 'coords', x: '2', y: '2', z: '2' },
    });
    const vertex = centre.scene.points[0].id;
    const body = only(centre.scene, {
      kind: 'sphere',
      center: centre.id,
      radius: { kind: 'to-point', from: centre.id, to: vertex },
    });

    expect(body.error).toBeNull();
    expect(radToNumber(body.geometry?.radiusSq ?? { terms: [] })).toBeCloseTo(12, 12);
  });

  it('takes a sphere radius as the distance to the plane of a face', () => {
    // The sphere inscribed in a cube with edge 4: centre (2;2;2), the distance to the bottom face is 2.
    const centre = addPoint(cube(), { name: 'M', role: 'aux', def: { kind: 'coords', x: '2', y: '2', z: '2' } });
    const figure = centre.scene;
    const face = facesOf(figure)[0];
    const body = only(figure, { kind: 'sphere', center: centre.id, radius: { kind: 'to-plane', from: centre.id, refs: [...face.ids] } });

    expect(body.error).toBeNull();
    expect(radEq(body.geometry?.radiusSq ?? { terms: [] }, radFromInt(4))).toBe(true);
  });

  it('refuses a plane radius whose points are collinear or whose centre lies in the plane', () => {
    const centre = addPoint(cube(), { name: 'M', role: 'aux', def: { kind: 'coords', x: '2', y: '2', z: '2' } });
    const [a, b] = [centre.scene.points[0].id, centre.scene.points[1].id];
    const line = only(centre.scene, { kind: 'sphere', center: centre.id, radius: { kind: 'to-plane', from: centre.id, refs: [a, b, a] } });
    expect(line.geometry).toBeNull();
    expect(line.error).toBe('Точки плоскости, до которой отсчитан радиус, лежат на одной прямой');

    const face = facesOf(centre.scene)[0];
    const inside = addPoint(centre.scene, { name: 'N', role: 'aux', def: { kind: 'coords', x: '1', y: '1', z: '0' } });
    const flat = only(inside.scene, {
      kind: 'sphere',
      center: inside.id,
      radius: { kind: 'to-plane', from: inside.id, refs: [...face.ids] },
    });
    expect(flat.error).toBe('Радиус должен быть положительным');
  });

  it('refuses a solid with no height', () => {
    const { scene: figure, base } = withAxis(cube(), '4');
    const body = only(figure, { kind: 'cylinder', base, top: base, radius: { kind: 'expr', value: '2' } });

    expect(body.geometry).toBeNull();
    expect(body.error).toContain('высоты нет');
  });

  it('refuses a radius that is not positive', () => {
    const { scene: figure, base, top } = withAxis(cube(), '4');
    const body = only(figure, { kind: 'cylinder', base, top, radius: { kind: 'expr', value: '0' } });

    expect(body.geometry).toBeNull();
    expect(body.error).toContain('положительным');
  });

  it('passes on the reason when the face has no such circle', () => {
    const box = templateScene('box', { a: '4', b: '3', c: '5' });
    const { scene: figure, base, top } = withAxis(box, '5');
    const resolved = resolveScene(figure);
    const side = facesOf(figure).find((face) => {
      const heights = face.ids.map((id) => radToNumber(resolved.byId.get(id)?.position?.z ?? { terms: [] }));
      return Math.max(...heights) !== Math.min(...heights);
    });
    if (!side) throw new Error('the box must have a lateral face');

    const body = only(figure, {
      kind: 'cylinder',
      base,
      top,
      radius: { kind: 'face-incircle', refs: [...side.ids] },
    });
    expect(body.geometry).toBeNull();
    expect(body.error).toContain('вписать окружность');
  });

  it('loses a body whose point is gone', () => {
    const { scene: figure, base, top } = withAxis(cube(), '4');
    const withOne = withBody(figure, { kind: 'cylinder', base, top, radius: { kind: 'expr', value: '2' } });
    expect(withOne.bodies).toHaveLength(1);

    const cut = { ...withOne, points: withOne.points.filter((point) => point.id !== base) };
    const body = resolveBodies(cut, resolveScene(cut))[0];
    expect(body.geometry).toBeNull();
    expect(body.error).toContain('не найдена');
  });
});

describe('a radius taken from another body', () => {
  /** A cylinder of radius 2 on the cube's axis and a cone that follows it. */
  function withCylinder() {
    const base = addPoint(templateScene('cube', { a: '4' }), { name: 'O', role: 'aux', def: { kind: 'coords', x: '2', y: '2', z: '0' } });
    const top = addPoint(base.scene, { name: 'O1', role: 'aux', def: { kind: 'coords', x: '2', y: '2', z: '4' } });
    const cylinder = withBody(top.scene, { kind: 'cylinder', base: base.id, top: top.id, radius: { kind: 'expr', value: '2' } });
    return { scene: cylinder, base: base.id, top: top.id, cylinderId: cylinder.bodies[0].id };
  }
  const radiusSqOf = (scene: Scene, index: number) => resolveBodies(scene, resolveScene(scene))[index].geometry?.radiusSq;

  it('has the same radius as the body it follows', () => {
    const { scene, base, top, cylinderId } = withCylinder();
    const withCone = withBody(scene, { kind: 'cone', base, apex: top, radius: { kind: 'body-radius', bodyId: cylinderId } });
    expect(radEq(radiusSqOf(withCone, 1) ?? { terms: [] }, radFromInt(4))).toBe(true);
  });

  it('scales the radius by an exact factor and refuses one that is not positive', () => {
    const { scene, base, top, cylinderId } = withCylinder();
    const half = withBody(scene, { kind: 'cone', base, apex: top, radius: { kind: 'body-radius', bodyId: cylinderId, factor: '1/2' } });
    expect(radEq(radiusSqOf(half, 1) ?? { terms: [] }, radFromInt(1))).toBe(true);

    const negative = withBody(scene, { kind: 'cone', base, apex: top, radius: { kind: 'body-radius', bodyId: cylinderId, factor: '-1' } });
    expect(resolveBodies(negative, resolveScene(negative))[1].error).toBe('Множитель радиуса должен быть положительным');
    const broken = withBody(scene, { kind: 'cone', base, apex: top, radius: { kind: 'body-radius', bodyId: cylinderId, factor: '1/' } });
    expect(resolveBodies(broken, resolveScene(broken))[1].error).toContain('Множитель радиуса');
  });

  it('refuses a body that is gone and carries the reason of a body that does not resolve', () => {
    const { scene, base, top, cylinderId } = withCylinder();
    const lost = withBody(scene, { kind: 'cone', base, apex: top, radius: { kind: 'body-radius', bodyId: 'body-9' } });
    expect(resolveBodies(lost, resolveScene(lost))[1].error).toBe('Тело, радиус которого взят, удалено');

    const brokenHost = { ...scene, bodies: scene.bodies.map((body) => ({ ...body, radius: { kind: 'expr' as const, value: '0' } })) };
    const follower = withBody(brokenHost, { kind: 'cone', base, apex: top, radius: { kind: 'body-radius', bodyId: cylinderId } });
    expect(resolveBodies(follower, resolveScene(follower))[1].error).toBe('Радиус должен быть положительным');
  });

  it('marks both bodies of a cycle with the cycle sentence and does not overflow the stack', () => {
    const { scene, base, top } = withCylinder();
    const first = withBody(scene, { kind: 'cone', base, apex: top, radius: { kind: 'body-radius', bodyId: 'body-3' } });
    const second = withBody(first, { kind: 'cone', base: top, apex: base, radius: { kind: 'body-radius', bodyId: 'body-2' } });
    const resolved = resolveBodies(second, resolveScene(second));
    expect(resolved[1].error).toBe('Радиусы тел заданы друг через друга по кругу');
    expect(resolved[2].error).toBe('Радиусы тел заданы друг через друга по кругу');
    expect(resolved[0].error).toBeNull();
  });

  it('is told apart from a radius of its own in the identity of a body', () => {
    const { base, top, cylinderId } = withCylinder();
    const key = (factor?: string) =>
      bodyDefinitionKey({
        kind: 'cone',
        base,
        apex: top,
        radius: { kind: 'body-radius', bodyId: cylinderId, ...(factor === undefined ? {} : { factor }) },
      });
    expect(key()).not.toBe(key('1/2'));
    expect(key('2')).not.toBe(key('1/2'));
  });
});
