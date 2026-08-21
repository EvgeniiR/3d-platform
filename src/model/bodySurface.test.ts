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

  it('полюс шара задан точно и остаётся полюсом при другом радиусе', () => {
    const sphere = (radiusSq: number): BodyGeometry => ({
      kind: 'sphere',
      center: v3int(1, 2, 3),
      radiusSq: radFromInt(radiusSq),
    });
    // Начало стереографической карты — полюс: (0; 0) даёт центр плюс радиус по z.
    for (const [radiusSq, radius] of [[4, 2], [9, 3]] as const) {
      const north = pointOnBody(sphere(radiusSq), {
        kind: 'on-body', bodyId: 'body-1', surface: 'sphere', chart: 'positive', u: '0', v: '0',
      });
      const south = pointOnBody(sphere(radiusSq), {
        kind: 'on-body', bodyId: 'body-1', surface: 'sphere', chart: 'negative', u: '0', v: '0',
      });
      if (typeof north === 'string') throw new Error(north);
      if (typeof south === 'string') throw new Error(south);
      expect(vApprox(north)).toEqual([1, 2, 3 + radius]);
      expect(vApprox(south)).toEqual([1, 2, 3 - radius]);
    }
  });

  it('точка окружности основания лежит на ней точно', () => {
    const rim = pointOnBody(cylinder, {
      kind: 'on-body', bodyId: 'body-1', surface: 'base', u: '1', v: '0',
    });
    const opposite = pointOnBody(cylinder, {
      kind: 'on-body', bodyId: 'body-1', surface: 'base', u: '-1', v: '0',
    });
    if (typeof rim === 'string') throw new Error(rim);
    if (typeof opposite === 'string') throw new Error(opposite);
    const [x, y, z] = vApprox(rim);
    // Радиус 2: точка ровно на окружности, в плоскости основания.
    expect(x * x + y * y).toBeCloseTo(4, 12);
    expect(z).toBeCloseTo(0, 12);
    // Противоположная — та же окружность, диаметрально: сумма даёт удвоенный центр.
    const [ox, oy, oz] = vApprox(opposite);
    expect([x + ox, y + oy, z + oz]).toEqual([0, 0, 0]);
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
    // Без привязки перенос идёт ровно за курсором: доли записаны десятичными.
    const def = bodyTargetToPointDef(before, sphere, [5, 4, 3], { snap: false });
    const point = def && pointOnBody(sphere, def);
    if (!point || typeof point === 'string') throw new Error(String(point));
    const [x, y, z] = vApprox(point);
    expect(Math.hypot(x - 1, y - 2, z - 3)).toBeCloseTo(3, 12);
    expect((y - 2) / (x - 1)).toBeCloseTo(0.5, 12);
    // Persisted chart coordinates are rounded decimals, so direction follows the drag
    // target to UI precision while the reconstructed radius remains exact.
    expect(z).toBeCloseTo(3, 3);
  });

  it('с привязкой щелчок и перенос дают точные доли четвертной сетки', () => {
    const sphere: BodyGeometry = {
      kind: 'sphere', center: v3int(0, 0, 0), radiusSq: radFromInt(4),
    };
    // Точка у самого полюса приходит полюсом, а не дробью рядом с ним.
    expect(bodyClickToPointDef('body-3', sphere, [0.05, -0.03, 1.999])).toMatchObject({
      surface: 'sphere', chart: 'positive', u: '0', v: '0',
    });
    // Дальняя половина берёт свою карту: доли не уходят в бесконечность у полюса.
    expect(bodyClickToPointDef('body-3', sphere, [0.05, -0.03, -1.999])).toMatchObject({
      chart: 'negative', u: '0', v: '0',
    });
    // Осевая точка экватора выражается точно: (1; 0) в карте.
    expect(bodyClickToPointDef('body-3', sphere, [1.99, 0.06, 0.02])).toMatchObject({
      chart: 'positive', u: '1', v: '0',
    });

    // Любой другой щелчок тоже точен и читаем: доли кратны четверти, а точка лежит
    // на сфере ровно — карта переводит рациональные доли в рациональные точки.
    const def = bodyClickToPointDef('body-3', sphere, [1.2, 0.9, 1.3]);
    if (!def) throw new Error('щелчок по сфере даёт точку');
    expect(def.u).toMatch(/^-?\d+(\/[24])?$/);
    expect(def.v).toMatch(/^-?\d+(\/[24])?$/);
    const point = pointOnBody(sphere, def);
    if (typeof point === 'string') throw new Error(point);
    const [x, y, z] = vApprox(point);
    expect(Math.hypot(x, y, z)).toBeCloseTo(2, 12);
  });

  it('щелчок по основанию не вылезает за его край', () => {
    const cone: BodyGeometry = {
      kind: 'cone', base: v3int(0, 0, 0), apex: v3int(0, 0, 4), radiusSq: radFromInt(4),
    };
    // Место у края под 45°: округление каждой доли по отдельности дало бы (3/4; 3/4),
    // а такая точка лежит уже вне круга основания.
    const def = bodyClickToPointDef('body-4', cone, [1.41, 1.41, 0], 'base');
    if (!def) throw new Error('щелчок по основанию даёт точку');
    const point = pointOnBody(cone, def);
    expect(typeof point).not.toBe('string');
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
