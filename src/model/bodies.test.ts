import { describe, expect, it } from 'vitest';
import { radToNumber } from '../math/rad';
import { resolveBodies } from './bodies';
import { computeFigure } from './figure';
import { addPoint, resolveScene, sceneFromTemplate, withBody } from './scene';
import type { NewBody, Scene } from './types';

function scene(id: string, params: Record<string, string>): Scene {
  const built = sceneFromTemplate(id, params);
  if (!built.ok) throw new Error(built.error);
  return built.scene;
}

function facesOf(figure: Scene) {
  return computeFigure(figure, resolveScene(figure)).faces;
}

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
  const cube = () => scene('cube', { a: '4' });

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
    const box = scene('box', { a: '4', b: '3', c: '5' });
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
