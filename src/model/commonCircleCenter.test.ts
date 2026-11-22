import { describe, expect, it } from 'vitest';
import { vEq } from '../math/vec3';
import { isBodySurfaceDef } from './bodySurface';
import { isDraggable } from './drag';
import { circleId, definitionRefs, faceCircleCenterDefSupports } from './definitions';
import { resolveScene } from './resolveScene';
import { addPoint, withoutPoint } from './sceneObjects';
import { sceneFromTemplate } from './sceneTemplate';
import type { FaceCircle, FaceCircleKind, PointDef } from './types';
import { cubeScene } from '../test/scenes';

const refs = ['A', 'B', 'C', 'D'];
const common: PointDef = { kind: 'face-common-circle-center', refs };
function circle(kind: FaceCircleKind, face = refs): FaceCircle {
  return { id: circleId(kind, face), kind, refs: face };
}

describe('common face-circle centre assertion', () => {
  it.each(['1/3', '1', '2', '7', 'sqrt(2)'])('proves both centre properties at scale %s', (size) => {
    let scene = cubeScene(size);
    for (const [name, kind] of [
      ['O', 'face-common-circle-center'],
      ['I', 'face-incenter'],
      ['C0', 'face-circumcenter'],
    ] as const) {
      scene = addPoint(scene, { name, role: 'aux', def: { kind, refs } }).scene;
    }
    const resolved = resolveScene(scene);
    expect(resolved.errors).toEqual([]);
    const positions = ['O', 'I', 'C0'].map((id) => resolved.byId.get(id)?.position);
    if (!positions[0] || !positions[1] || !positions[2]) throw new Error('Centres must resolve');
    expect(vEq(positions[0], positions[1])).toBe(true);
    expect(vEq(positions[0], positions[2])).toBe(true);
  });

  it.each(['1', '2', '5'])('refuses distinct exact triangle centres at scale %s and invalidates dependants', (size) => {
    const base = cubeScene(size);
    const scene = {
      ...base,
      points: base.points.map((point) => {
        if (point.id === 'A') return { ...point, def: { kind: 'coords' as const, x: '0', y: '0', z: '0' } };
        if (point.id === 'B') return { ...point, def: { kind: 'coords' as const, x: `6*${size}`, y: '0', z: '0' } };
        if (point.id === 'C') return { ...point, def: { kind: 'coords' as const, x: '0', y: `8*${size}`, z: '0' } };
        return point;
      }),
    };
    const centre = addPoint(scene, { name: 'O', role: 'aux', def: { kind: 'face-common-circle-center', refs: ['A', 'B', 'C'] } });
    const withDependant = addPoint(centre.scene, {
      name: 'T',
      role: 'aux',
      def: { kind: 'foot-line', point: centre.id, a: 'A', b: 'B' },
    }).scene;
    const resolved = resolveScene(withDependant);
    expect(resolved.byId.get(centre.id)?.position).toBeNull();
    expect(resolved.byId.get(centre.id)?.error).toContain('больше не совпадают');
    expect(resolved.byId.get('T')?.position).toBeNull();
  });

  it('refuses when editing a square to a rectangle removes its incircle', () => {
    const built = sceneFromTemplate('box', { a: '2', b: '3', c: '4' });
    if (!built.ok) throw new Error(built.error);
    const added = addPoint(built.scene, { name: 'O', role: 'aux', def: common });
    expect(resolveScene(added.scene).byId.get(added.id)?.error).toContain('Вписанная окружность не построена');
  });

  it('keeps centre dependencies and cannot be dragged onto another surface', () => {
    const centre = addPoint(cubeScene('2'), { name: 'O', role: 'aux', def: common });
    const dependant = addPoint(centre.scene, { name: 'T', role: 'aux', def: { kind: 'foot-line', point: centre.id, a: 'A', b: 'B' } });
    expect(definitionRefs(common)).toEqual(refs);
    expect(isDraggable(common)).toBe(false);
    expect(isBodySurfaceDef(common)).toBe(false);
    expect(withoutPoint(dependant.scene, 'A').points.some((point) => point.id === centre.id || point.id === dependant.id)).toBe(false);
  });

  it('recognizes only asserted circle properties over the same face traversal', () => {
    for (const kind of ['face-incircle', 'face-circumcircle'] as const) {
      for (const face of [refs, ['B', 'C', 'D', 'A'], [...refs].reverse()]) {
        expect(faceCircleCenterDefSupports(common, circle(kind, face))).toBe(true);
      }
      expect(faceCircleCenterDefSupports(common, circle(kind, ['A', 'B', 'C', 'A1']))).toBe(false);
      expect(faceCircleCenterDefSupports({ kind: 'face-center', refs, definition: 'parallelogram-diagonals' }, circle(kind))).toBe(false);
    }
    expect(faceCircleCenterDefSupports({ kind: 'face-incenter', refs }, circle('face-incircle'))).toBe(true);
    expect(faceCircleCenterDefSupports({ kind: 'face-incenter', refs }, circle('face-circumcircle'))).toBe(false);
    expect(faceCircleCenterDefSupports({ kind: 'face-circumcenter', refs }, circle('face-circumcircle'))).toBe(true);
    expect(faceCircleCenterDefSupports({ kind: 'face-circumcenter', refs }, circle('face-incircle'))).toBe(false);
  });
});
