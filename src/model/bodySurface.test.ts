import { describe, expect, it } from 'vitest';
import { radFromInt } from '../math/rad';
import { v3int, vApprox } from '../math/vec3';
import { bodyClickToPointDef, bodyTargetToPointDef, pointOnBody } from './bodySurface';
import type { BodyGeometry } from './bodies';

describe('exact points on round-solid surfaces', () => {
  const cylinder: BodyGeometry = {
    kind: 'cylinder',
    base: v3int(0, 0, 0),
    top: v3int(0, 0, 4),
    radiusSq: radFromInt(4),
  };

  it('keeps lateral points exactly on a cylinder', () => {
    const point = pointOnBody(cylinder, {
      kind: 'on-body', bodyId: 'body-1', surface: 'side', chart: 'positive', u: '1/2', v: '0', t: '3/4',
    });
    if (typeof point === 'string') throw new Error(point);
    const [x, y, z] = vApprox(point);
    expect(x * x + y * y).toBeCloseTo(4, 12);
    expect(z).toBeCloseTo(3, 12);
  });

  it('keeps disk points inside their selected cap', () => {
    const point = pointOnBody(cylinder, {
      kind: 'on-body', bodyId: 'body-1', surface: 'top', u: '1/2', v: '-1/2',
    });
    if (typeof point === 'string') throw new Error(point);
    expect(vApprox(point)[2]).toBeCloseTo(4, 12);
  });

  it('round-trips a sphere raycast through a rational chart', () => {
    const sphere: BodyGeometry = {
      kind: 'sphere', center: v3int(1, 2, 3), radiusSq: radFromInt(9),
    };
    const def = bodyClickToPointDef('body-2', sphere, [4, 2, 3]);
    expect(def).not.toBeNull();
    const point = def && pointOnBody(sphere, def);
    if (!point || typeof point === 'string') throw new Error(String(point));
    expect(vApprox(point)).toEqual([4, 2, 3]);
  });

  it('projects an arbitrary sphere drag target radially before charting it', () => {
    const sphere: BodyGeometry = {
      kind: 'sphere', center: v3int(1, 2, 3), radiusSq: radFromInt(9),
    };
    const before = {
      kind: 'on-body' as const, bodyId: 'body-2', surface: 'sphere' as const,
      chart: 'positive' as const, u: '0', v: '0',
    };
    const def = bodyTargetToPointDef(before, sphere, [5, 4, 3]);
    const point = def && pointOnBody(sphere, def);
    if (!point || typeof point === 'string') throw new Error(String(point));
    const [x, y, z] = vApprox(point);
    expect(Math.hypot(x - 1, y - 2, z - 3)).toBeCloseTo(3, 12);
    expect((y - 2) / (x - 1)).toBeCloseTo(0.5, 12);
    // Persisted chart coordinates are rounded decimals, so direction follows the drag
    // target to UI precision while the reconstructed radius remains exact.
    expect(z).toBeCloseTo(3, 3);
  });

  it('uses a canonical generator for the cone apex', () => {
    const cone: BodyGeometry = {
      kind: 'cone', base: v3int(0, 0, 0), apex: v3int(0, 0, 4), radiusSq: radFromInt(4),
    };
    const def = bodyClickToPointDef('body-3', cone, [0, 0, 4]);
    expect(def).toMatchObject({ surface: 'side', chart: 'positive', u: '0', t: '1' });
    const point = def && pointOnBody(cone, def);
    if (!point || typeof point === 'string') throw new Error(String(point));
    expect(vApprox(point)).toEqual([0, 0, 4]);
  });

  it('refuses a point outside a circular cap', () => {
    expect(pointOnBody(cylinder, {
      kind: 'on-body', bodyId: 'body-1', surface: 'base', u: '1', v: '1',
    })).toContain('вне круга');
  });

  it('requires an explicit chart for a curved surface', () => {
    expect(pointOnBody(cylinder, {
      kind: 'on-body', bodyId: 'body-1', surface: 'side', u: '0', v: '0', t: '1/2',
    })).toContain('карта');
  });
});
