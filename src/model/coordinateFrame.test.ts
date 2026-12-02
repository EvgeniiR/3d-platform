import { describe, expect, it } from 'vitest';
import { RAD_ZERO, radEq, radFromInt, radIsZero, radNeg, radSqrt, type Rad } from '../math/rad';
import { V3_ZERO, v3, vDot, vEq, vLenSq } from '../math/vec3';
import {
  COORDINATE_AXES,
  COORDINATE_PLANES,
  axisDirection,
  axisFoot,
  axisLabel,
  axisNoun,
  coordinateNoun,
  coordinatePlaneLabel,
  planeAxes,
  planeNormalAxis,
} from './coordinateFrame';
import { resolveScene } from './resolveScene';
import { addPoint } from './sceneObjects';
import type { PointDef, Scene } from './types';
import { templateScene } from '../test/scenes';

const rad = (n: number) => radFromInt(n);
const sqrt2 = radSqrt(rad(2)) as Rad;
const M = v3(rad(3), rad(-2), sqrt2);

describe('the coordinate frame vocabulary', () => {
  it('has exact orthonormal axis directions', () => {
    for (const a of COORDINATE_AXES) {
      expect(radEq(vLenSq(axisDirection(a)), rad(1)), `|e${a}|`).toBe(true);
      for (const b of COORDINATE_AXES) {
        if (a !== b) expect(radIsZero(vDot(axisDirection(a), axisDirection(b))), `${a}·${b}`).toBe(true);
      }
    }
  });

  it('pairs each plane with the axis perpendicular to it', () => {
    expect(COORDINATE_PLANES.map(planeNormalAxis)).toEqual(['z', 'x', 'y']);
    for (const plane of COORDINATE_PLANES) {
      const axes = planeAxes(plane);
      expect(axes).toHaveLength(2);
      expect(axes).not.toContain(planeNormalAxis(plane));
    }
  });

  it('drops the other two coordinates exactly in the foot on an axis', () => {
    expect(vEq(axisFoot(M, 'x'), v3(rad(3), RAD_ZERO, RAD_ZERO))).toBe(true);
    expect(vEq(axisFoot(M, 'y'), v3(RAD_ZERO, rad(-2), RAD_ZERO))).toBe(true);
    expect(vEq(axisFoot(M, 'z'), v3(RAD_ZERO, RAD_ZERO, sqrt2))).toBe(true);
    expect(vEq(axisFoot(V3_ZERO, 'x'), V3_ZERO)).toBe(true);
  });

  it('names the axes and the planes in the textbook notation', () => {
    expect(COORDINATE_AXES.map(axisLabel)).toEqual(['Ox', 'Oy', 'Oz']);
    expect(COORDINATE_PLANES.map(coordinatePlaneLabel)).toEqual(['Oxy', 'Oyz', 'Ozx']);
    expect(COORDINATE_AXES.map(axisNoun)).toEqual(['ось абсцисс', 'ось ординат', 'ось аппликат']);
    expect(COORDINATE_AXES.map(coordinateNoun)).toEqual(['абсцисса', 'ордината', 'аппликата']);
  });
});

describe('a point of the frame resolved through the scene', () => {
  const only = (def: PointDef, from: Scene = templateScene('empty')) => {
    const added = addPoint(from, { name: 'M', role: 'aux', def });
    return { scene: added.scene, id: added.id };
  };
  const at = (scene: Scene, id: string) => resolveScene(scene).byId.get(id)?.position;
  const exact = (scene: Scene, id: string, x: Rad, y: Rad, z: Rad) => {
    const p = at(scene, id);
    expect(p && vEq(p, v3(x, y, z)), id).toBe(true);
  };
  /** M(3; −2; √2) and its projections onto the frame, built the way the editor will build them. */
  function projections() {
    const m = only({ kind: 'coords', x: '3', y: '-2', z: 'sqrt(2)' });
    let scene = m.scene;
    const add = (name: string, def: PointDef) => {
      const next = addPoint(scene, { name, role: 'aux', def });
      scene = next.scene;
      return next.id;
    };
    return {
      get scene() {
        return scene;
      },
      m: m.id,
      xy: add('A', { kind: 'foot-plane', point: m.id, refs: [], form: 'coordinate-xy' }),
      yz: add('B', { kind: 'foot-plane', point: m.id, refs: [], form: 'coordinate-yz' }),
      zx: add('C', { kind: 'foot-plane', point: m.id, refs: [], form: 'coordinate-zx' }),
      x: add('D', { kind: 'foot-line', point: m.id, axis: 'x' }),
      y: add('E', { kind: 'foot-line', point: m.id, axis: 'y' }),
      z: add('F', { kind: 'foot-line', point: m.id, axis: 'z' }),
    };
  }

  it('projects M(3; -2; √2) exactly onto the coordinate planes and the axes', () => {
    const p = projections();
    const zero = RAD_ZERO;
    exact(p.scene, p.xy, rad(3), rad(-2), zero);
    exact(p.scene, p.yz, zero, rad(-2), sqrt2);
    exact(p.scene, p.zx, rad(3), zero, sqrt2);
    exact(p.scene, p.x, rad(3), zero, zero);
    exact(p.scene, p.y, zero, rad(-2), zero);
    exact(p.scene, p.z, zero, zero, sqrt2);
  });

  it('puts the origin at O and a point on an axis at t·e', () => {
    const o = only({ kind: 'origin' });
    exact(o.scene, o.id, RAD_ZERO, RAD_ZERO, RAD_ZERO);
    for (const [axis, expected] of [
      ['x', v3(rad(5), RAD_ZERO, RAD_ZERO)],
      ['y', v3(RAD_ZERO, rad(5), RAD_ZERO)],
      ['z', v3(RAD_ZERO, RAD_ZERO, rad(5))],
    ] as const) {
      const p = only({ kind: 'on-line', axis, t: '5' });
      const got = at(p.scene, p.id);
      expect(got && vEq(got, expected), axis).toBe(true);
    }
    const radical = only({ kind: 'on-line', axis: 'y', t: '-sqrt(2)' });
    exact(radical.scene, radical.id, RAD_ZERO, radNeg(sqrt2), RAD_ZERO);
  });

  it('is the point itself when it already lies on the axis or in the plane, and the origin for O', () => {
    const m = only({ kind: 'coords', x: '0', y: '0', z: '4' });
    let scene = m.scene;
    const onZ = addPoint(scene, { name: 'P', role: 'aux', def: { kind: 'foot-line', point: m.id, axis: 'z' } });
    exact(onZ.scene, onZ.id, RAD_ZERO, RAD_ZERO, rad(4));
    scene = onZ.scene;
    const inXy = addPoint(scene, { name: 'Q', role: 'aux', def: { kind: 'foot-plane', point: onZ.id, refs: [], form: 'coordinate-xy' } });
    exact(inXy.scene, inXy.id, RAD_ZERO, RAD_ZERO, RAD_ZERO);
  });

  it('projects onto the plane through a point perpendicular to an axis, also for a point in a coordinate plane', () => {
    const a = only({ kind: 'coords', x: '1', y: '2', z: '0' });
    const b = addPoint(a.scene, { name: 'B', role: 'aux', def: { kind: 'coords', x: '-1', y: 'sqrt(3)', z: '4' } });
    const feet: [PointDef, Rad, Rad, Rad][] = [
      // (xB, yB, zA): B onto the plane through A perpendicular to Oz.
      [{ kind: 'foot-plane', point: b.id, refs: [a.id], form: 'axis-perpendicular-z' }, rad(-1), radSqrt(rad(3)), rad(0)],
      // (xA, yA, zB): A onto the plane through B perpendicular to Oz.
      [{ kind: 'foot-plane', point: a.id, refs: [b.id], form: 'axis-perpendicular-z' }, rad(1), rad(2), rad(4)],
      // (xA, yB, zB): B onto the plane through A perpendicular to Ox.
      [{ kind: 'foot-plane', point: b.id, refs: [a.id], form: 'axis-perpendicular-x' }, rad(1), radSqrt(rad(3)), rad(4)],
    ].map(([def, x, y, z]) => [def, x, y, z] as [PointDef, Rad, Rad, Rad]);
    for (const [def, x, y, z] of feet) {
      const added = addPoint(b.scene, { name: 'F', role: 'aux', def });
      exact(added.scene, added.id, x as Rad, y as Rad, z as Rad);
    }
  });

  it('refuses a coordinate plane that is given points', () => {
    const m = only({ kind: 'coords', x: '1', y: '1', z: '1' });
    const bad = addPoint(m.scene, {
      name: 'F',
      role: 'aux',
      def: { kind: 'foot-plane', point: m.id, refs: [m.id], form: 'coordinate-xy' },
    });
    const got = resolveScene(bad.scene).byId.get(bad.id);
    expect(got?.position).toBeNull();
    expect(got?.error).toBe('Координатная плоскость не задаётся точками');
  });
});
