import { describe, expect, it } from 'vitest';
import { radFromInt } from '../math/rad';
import { rat } from '../math/rational';
import { v3int, vApprox } from '../math/vec3';
import {
  bodyClickToPointDef,
  bodyDefChart,
  bodyNetToPointDef,
  bodySurfacePoint,
  bodyTargetToPointDef,
  heightShareInRange,
  latitudeInRange,
  pointOnBody,
  pointOnSide,
  pointOnSphereAngle,
} from './bodySurface';
import type { BodyGeometry } from './bodies';

/**
 * A point on an Oz-aligned solid at an angle from the body's frame origin.
 *
 * A cylinder or cone does not necessarily use Ox as its zero direction; `bodyFrame`
 * chooses it deterministically. This helper reproduces that frame instead of copying
 * numbers observed from one run.
 */
function aroundAxis(radius: number, degrees: number, height: number): [number, number, number] {
  const radians = (degrees * Math.PI) / 180;
  return [-radius * Math.sin(radians), radius * Math.cos(radians), height];
}

describe('exact points on round-solid surfaces', () => {
  const cylinder: BodyGeometry = {
    kind: 'cylinder',
    base: v3int(0, 0, 0),
    top: v3int(0, 0, 4),
    radiusSq: radFromInt(4),
  };

  it('keeps lateral points exactly on a cylinder', () => {
    const point = pointOnBody(cylinder, {
      kind: 'on-body',
      bodyId: 'body-1',
      surface: 'side',
      chart: 'positive',
      u: '1/2',
      v: '0',
      t: '3/4',
    });
    if (typeof point === 'string') throw new Error(point);
    const [x, y, z] = vApprox(point);
    expect(x * x + y * y).toBeCloseTo(4, 12);
    expect(z).toBeCloseTo(3, 12);
  });

  it('the sphere pole is defined exactly and stays a pole at another radius', () => {
    const sphere = (radiusSq: number): BodyGeometry => ({
      kind: 'sphere',
      center: v3int(1, 2, 3),
      radiusSq: radFromInt(radiusSq),
    });
    // The origin of the stereographic chart is the pole: (0; 0) gives the center plus the radius along z.
    for (const [radiusSq, radius] of [
      [4, 2],
      [9, 3],
    ] as const) {
      const north = pointOnBody(sphere(radiusSq), {
        kind: 'on-body',
        bodyId: 'body-1',
        surface: 'sphere',
        chart: 'positive',
        u: '0',
        v: '0',
      });
      const south = pointOnBody(sphere(radiusSq), {
        kind: 'on-body',
        bodyId: 'body-1',
        surface: 'sphere',
        chart: 'negative',
        u: '0',
        v: '0',
      });
      if (typeof north === 'string') throw new Error(north);
      if (typeof south === 'string') throw new Error(south);
      expect(vApprox(north)).toEqual([1, 2, 3 + radius]);
      expect(vApprox(south)).toEqual([1, 2, 3 - radius]);
    }
  });

  it('a point of the base circle lies on it exactly', () => {
    const rim = pointOnBody(cylinder, {
      kind: 'on-body',
      bodyId: 'body-1',
      surface: 'base',
      u: '1',
      v: '0',
    });
    const opposite = pointOnBody(cylinder, {
      kind: 'on-body',
      bodyId: 'body-1',
      surface: 'base',
      u: '-1',
      v: '0',
    });
    if (typeof rim === 'string') throw new Error(rim);
    if (typeof opposite === 'string') throw new Error(opposite);
    const [x, y, z] = vApprox(rim);
    // Radius 2: the point is exactly on the circle, in the base plane.
    expect(x * x + y * y).toBeCloseTo(4, 12);
    expect(z).toBeCloseTo(0, 12);
    // The opposite one is the same circle, diametrically: the sum gives twice the center.
    const [ox, oy, oz] = vApprox(opposite);
    expect([x + ox, y + oy, z + oz]).toEqual([0, 0, 0]);
  });

  it('keeps disk points inside their selected cap', () => {
    const point = pointOnBody(cylinder, {
      kind: 'on-body',
      bodyId: 'body-1',
      surface: 'top',
      u: '1/2',
      v: '-1/2',
    });
    if (typeof point === 'string') throw new Error(point);
    expect(vApprox(point)[2]).toBeCloseTo(4, 12);
  });

  it('round-trips a sphere raycast through the angle ladder', () => {
    const sphere: BodyGeometry = {
      kind: 'sphere',
      center: v3int(1, 2, 3),
      radiusSq: radFromInt(9),
    };
    const def = bodyClickToPointDef('body-2', sphere, [4, 2, 3]);
    expect(def).toMatchObject({ kind: 'sphere-angle', latitude: '0', longitude: '0' });
    const point = def && bodySurfacePoint(sphere, def);
    if (!point || typeof point === 'string') throw new Error(String(point));
    expect(vApprox(point)).toEqual([4, 2, 3]);
  });

  it('keeps an unsnapped sphere click as a surface chart', () => {
    const sphere: BodyGeometry = {
      kind: 'sphere',
      center: v3int(1, 2, 3),
      radiusSq: radFromInt(9),
    };
    const def = bodyClickToPointDef('body-2', sphere, [4, 2, 3], undefined, { snap: false });
    expect(def).toMatchObject({ kind: 'on-body', surface: 'sphere', chart: 'positive' });
    const point = def && bodySurfacePoint(sphere, def);
    if (!point || typeof point === 'string') throw new Error(String(point));
    expect(vApprox(point)).toEqual([4, 2, 3]);
  });

  it('projects an arbitrary sphere drag target radially before charting it', () => {
    const sphere: BodyGeometry = {
      kind: 'sphere',
      center: v3int(1, 2, 3),
      radiusSq: radFromInt(9),
    };
    const before = {
      kind: 'on-body' as const,
      bodyId: 'body-2',
      surface: 'sphere' as const,
      chart: 'positive' as const,
      u: '0',
      v: '0',
    };
    // Without snapping, dragging follows the pointer and stores decimal chart values.
    const def = bodyTargetToPointDef(before, sphere, [5, 4, 3], { snap: false });
    const point = def && bodySurfacePoint(sphere, def);
    if (!point || typeof point === 'string') throw new Error(String(point));
    const [x, y, z] = vApprox(point);
    expect(Math.hypot(x - 1, y - 2, z - 3)).toBeCloseTo(3, 12);
    expect((y - 2) / (x - 1)).toBeCloseTo(0.5, 12);
    // Persisted chart coordinates are rounded decimals, so direction follows the drag
    // target to UI precision while the reconstructed radius remains exact.
    expect(z).toBeCloseTo(3, 3);
  });

  it('snaps a sphere click to latitude and longitude multiples of 15 degrees', () => {
    const sphere: BodyGeometry = {
      kind: 'sphere',
      center: v3int(0, 0, 0),
      radiusSq: radFromInt(4),
    };
    // A pole has no longitude to persist.
    expect(bodyClickToPointDef('body-3', sphere, [0.05, -0.03, 1.999])).toMatchObject({
      kind: 'sphere-angle',
      latitude: '90',
      longitude: '0',
    });
    expect(bodyClickToPointDef('body-3', sphere, [0.05, -0.03, -1.999])).toMatchObject({
      kind: 'sphere-angle',
      latitude: '-90',
      longitude: '0',
    });

    // A click on the drawn equator stays on it at the intended longitude. The former
    // quarter chart could move this point thirteen degrees away.
    expect(bodyClickToPointDef('body-3', sphere, [2 * Math.cos(0.52), 2 * Math.sin(0.52), 0.01])).toMatchObject({
      kind: 'sphere-angle',
      latitude: '0',
      longitude: '30',
    });

    // Latitude 45°, longitude 30° resolves exactly in radicals.
    const def = bodyClickToPointDef('body-3', sphere, [1.22, 0.71, 1.41]);
    expect(def).toMatchObject({ kind: 'sphere-angle', latitude: '45', longitude: '30' });
    const point = def && bodySurfacePoint(sphere, def);
    if (!point || typeof point === 'string') throw new Error(String(point));
    const [x, y, z] = vApprox(point);
    expect(Math.hypot(x, y, z)).toBeCloseTo(2, 12);
    expect(z).toBeCloseTo(Math.SQRT2, 12);
  });

  it('places a point that divides a generatrix in the ratio 1 to 2', () => {
    const cone: BodyGeometry = {
      kind: 'cone',
      base: v3int(0, 0, 0),
      apex: v3int(0, 0, 6),
      radiusSq: radFromInt(9),
    };
    // A third of the height at 60° uses the same useful shares as an edge point.
    const def = bodyClickToPointDef('body-5', cone, aroundAxis(2.05, 62, 1.98));
    expect(def).toMatchObject({ kind: 'side-angle', angle: '60', t: '1/3' });
    const point = def && bodySurfacePoint(cone, def);
    if (!point || typeof point === 'string') throw new Error(String(point));
    const [x, y, z] = vApprox(point);
    expect(z).toBeCloseTo(2, 12);
    expect(Math.hypot(x, y)).toBeCloseTo(2, 12);
  });

  it('treats a lateral boundary as the base rim', () => {
    const cylinder2: BodyGeometry = {
      kind: 'cylinder',
      base: v3int(0, 0, 0),
      top: v3int(0, 0, 4),
      radiusSq: radFromInt(4),
    };
    expect(bodyClickToPointDef('body-6', cylinder2, aroundAxis(1.99, 3, 0.06))).toMatchObject({
      kind: 'rim-angle',
      cap: 'base',
      angle: '0',
    });
    expect(bodyClickToPointDef('body-6', cylinder2, aroundAxis(1.99, 177, 3.94))).toMatchObject({
      kind: 'rim-angle',
      cap: 'top',
      angle: '180',
    });
  });

  it('a click on the base does not go past its edge', () => {
    const cone: BodyGeometry = {
      kind: 'cone',
      base: v3int(0, 0, 0),
      apex: v3int(0, 0, 4),
      radiusSq: radFromInt(4),
    };
    // A spot near the edge at 45°: rounding each fraction separately would give (3/4; 3/4),
    // and such a point already lies outside the base disc.
    const def = bodyClickToPointDef('body-4', cone, aroundAxis(2, 45, 0), 'base');
    if (!def) throw new Error('a click on the base gives a point');
    // A cap-edge click lands on the drawn circle instead of moving into the disk.
    expect(def).toMatchObject({ kind: 'rim-angle', cap: 'base', angle: '45' });
    const point = bodySurfacePoint(cone, def);
    expect(typeof point).not.toBe('string');
  });

  it('keeps the quarter grid inside a cap disk', () => {
    const cone: BodyGeometry = {
      kind: 'cone',
      base: v3int(0, 0, 0),
      apex: v3int(0, 0, 4),
      radiusSq: radFromInt(4),
    };
    const def = bodyClickToPointDef('body-4', cone, aroundAxis(0.98, 1, 0), 'base');
    expect(def).toMatchObject({ kind: 'on-body', surface: 'base', u: '1/2', v: '0' });
  });

  it('uses a canonical generator for the cone apex', () => {
    const cone: BodyGeometry = {
      kind: 'cone',
      base: v3int(0, 0, 0),
      apex: v3int(0, 0, 4),
      radiusSq: radFromInt(4),
    };
    const def = bodyClickToPointDef('body-3', cone, [0, 0, 4]);
    expect(def).toMatchObject({ kind: 'on-body', surface: 'side', chart: 'positive', u: '0', t: '1' });
    const point = def && bodySurfacePoint(cone, def);
    if (!point || typeof point === 'string') throw new Error(String(point));
    expect(vApprox(point)).toEqual([0, 0, 4]);
  });

  it('refuses a point outside a circular cap', () => {
    expect(
      pointOnBody(cylinder, {
        kind: 'on-body',
        bodyId: 'body-1',
        surface: 'base',
        u: '1',
        v: '1',
      }),
    ).toContain('вне круга');
  });

  it('requires an explicit chart for a curved surface', () => {
    expect(
      pointOnBody(cylinder, {
        kind: 'on-body',
        bodyId: 'body-1',
        surface: 'side',
        u: '0',
        v: '0',
        t: '1/2',
      }),
    ).toContain('задано не полностью');
  });

  it('converts net clicks through the same angle and rim snapping pipeline', () => {
    const cylinder2: BodyGeometry = {
      kind: 'cylinder',
      base: v3int(0, 0, 0),
      top: v3int(0, 0, 6),
      radiusSq: radFromInt(4),
    };
    expect(
      bodyNetToPointDef('body-7', cylinder2, {
        surface: 'side',
        chart: 'positive',
        u: 0,
        v: 0,
        t: 0.34,
      })?.def,
    ).toMatchObject({ kind: 'side-angle', angle: '0', t: '1/3' });
    expect(
      bodyNetToPointDef('body-7', cylinder2, {
        surface: 'base',
        u: 0.99,
        v: 0.02,
      })?.def,
    ).toMatchObject({ kind: 'rim-angle', cap: 'base', angle: '0' });
    expect(
      bodyNetToPointDef(
        'body-7',
        cylinder2,
        {
          surface: 'side',
          chart: 'positive',
          u: 0,
          v: 0,
          t: 0.34,
        },
        { snap: false },
      )?.def,
    ).toMatchObject({ kind: 'on-body', surface: 'side' });
  });

  it('does not approximate invalid surface definitions on a net', () => {
    expect(bodyDefChart({ kind: 'rim-angle', bodyId: 'body-1', cap: 'base', angle: '20' })).toBeNull();
    expect(bodyDefChart({ kind: 'side-angle', bodyId: 'body-1', angle: '30', t: '2' })).toBeNull();
    expect(bodyDefChart({ kind: 'on-body', bodyId: 'body-1', surface: 'base', u: '1', v: '1' })).toBeNull();
  });
});

describe('the ranges a round-surface point accepts', () => {
  it('takes a latitude from −90° to 90° and a height share from 0 to 1, both ends included', () => {
    for (const [value, inside] of [
      [rat(-91n), false],
      [rat(-90n), true],
      [rat(0n), true],
      [rat(90n), true],
      [rat(91n), false],
    ] as const) {
      expect(latitudeInRange(value), String(value.n)).toBe(inside);
    }
    for (const [value, inside] of [
      [rat(-1n, 3n), false],
      [rat(0n), true],
      [rat(1n, 3n), true],
      [rat(1n), true],
      [rat(4n, 3n), false],
    ] as const) {
      expect(heightShareInRange(value), `${value.n}/${value.d}`).toBe(inside);
    }
  });

  it('refuses the same values when resolving a point', () => {
    const sphere: BodyGeometry = { kind: 'sphere', center: v3int(0, 0, 0), radiusSq: radFromInt(4) };
    expect(typeof pointOnSphereAngle(sphere, rat(105n), rat(0n))).toBe('string');
    expect(typeof pointOnSphereAngle(sphere, rat(90n), rat(0n))).not.toBe('string');
    const cylinder: BodyGeometry = { kind: 'cylinder', base: v3int(0, 0, 0), top: v3int(0, 0, 4), radiusSq: radFromInt(4) };
    expect(typeof pointOnSide(cylinder, rat(0n), rat(4n, 3n))).toBe('string');
    expect(typeof pointOnSide(cylinder, rat(0n), rat(1n))).not.toBe('string');
  });
});
