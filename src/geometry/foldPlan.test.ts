import { describe, expect, test } from 'vitest';
import {
  coneFoldEndpoint,
  coneFoldSidePoint,
  coneFoldSourcePlacement,
  coneFoldSurfacePoint,
  mergeConeFoldMarks,
  placeConeFoldPoint,
  type ConeFoldComponent,
} from './foldPlan';
import { solidNetPoint, unfoldSolid, type NetSurfacePosition, type SolidNet } from './solidNet';
import type { Vec } from './vec';

function distance(a: Vec, b: Vec): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function vectorFrame(axis: Vec): { axis: Vec; first: Vec; second: Vec } {
  const length = Math.hypot(...axis);
  const along: Vec = [axis[0] / length, axis[1] / length, axis[2] / length];
  const cross = (a: Vec, b: Vec): Vec => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  const candidates: Vec[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const components = along.map(Math.abs);
  const raw = cross(along, candidates[components.indexOf(Math.min(...components))]);
  const rawLength = Math.hypot(...raw);
  const first: Vec = [raw[0] / rawLength, raw[1] / rawLength, raw[2] / rawLength];
  return { axis: along, first, second: cross(along, first) };
}

function shifted(net: SolidNet, dx: number): SolidNet {
  const move = ([x, y]: readonly [number, number]): [number, number] => [x + dx, y];
  return {
    rects: net.rects.map((rect) => ({ ...rect, at: move(rect.at) })),
    sectors: net.sectors.map((sector) => ({ ...sector, center: move(sector.center) })),
    circles: net.circles.map((circle) => ({ ...circle, center: move(circle.center) })),
    measures: net.measures.map((measure) => ({ ...measure, at: move(measure.at) })),
    bounds: { min: move(net.bounds.min), max: move(net.bounds.max) },
  };
}

function component(dx = 0): ConeFoldComponent {
  const outcome = unfoldSolid({ kind: 'cone', radius: 3, height: 4 });
  if (!outcome.ok) throw new Error(outcome.reason);
  return {
    id: 'cone',
    apex: [2, -1, 5],
    base: [2, -1, 1],
    radius: 3,
    net: shifted(outcome.net, dx),
    color: 0,
    marks: [],
    segments: [],
  };
}

function side(angle: number, along: number): NetSurfacePosition {
  const q = Math.tan(angle / 2);
  return { surface: 'side', chart: 'positive', u: q, v: 0, t: along };
}

describe('isometric cone unfolding', () => {
  test('mark assembly deduplicates ids but preserves coincident semantic points', () => {
    const position = { surface: 'base', u: 0, v: 0 } as const;
    const marks = mergeConeFoldMarks(
      [{ id: 'O', name: 'O', role: 'vertex', position }],
      [
        { id: 'O', name: 'duplicate O', role: 'aux', position },
        { id: 'M', name: 'M', role: 'aux', position },
      ],
    );
    expect(marks.map((mark) => mark.id)).toEqual(['O', 'M']);
  });

  test('the closed endpoint reproduces the model chart for several body axes', () => {
    for (const axis of [[0, 0, 4], [4, 0, 0], [0, -4, 0], [0, 2.4, 3.2]] as Vec[]) {
      const cone = component();
      cone.base = [-1, 2, 0.5];
      cone.apex = [cone.base[0] + axis[0], cone.base[1] + axis[1], cone.base[2] + axis[2]];
      const placement = coneFoldSourcePlacement(cone);
      expect(placement).not.toBeNull();
      if (!placement) continue;
      const frame = vectorFrame(axis);

      for (const angle of [0, Math.PI / 2, Math.PI]) {
        for (const along of [0, 0.35, 1]) {
          const local = coneFoldSurfacePoint(cone, side(angle, along), 0);
          if (!local) throw new Error('Cone side was not produced');
          const expected: Vec = [0, 1, 2].map((index) => cone.base[index]
            + axis[index] * along
            + cone.radius * (1 - along) * (
              frame.first[index] * Math.cos(angle) + frame.second[index] * Math.sin(angle)
            )) as unknown as Vec;
          const actual = placeConeFoldPoint(placement, local);
          actual.forEach((value, index) => expect(value).toBeCloseTo(expected[index], 10));
        }
      }

      for (const [u, v] of [[0.25, -0.5], [-1, 0], [0, 1]]) {
        const local = coneFoldSurfacePoint(cone, { surface: 'base', u, v }, 0);
        if (!local) throw new Error('Cone base was not produced');
        const expected: Vec = [
          cone.base[0] + cone.radius * (frame.first[0] * u + frame.second[0] * v),
          cone.base[1] + cone.radius * (frame.first[1] * u + frame.second[1] * v),
          cone.base[2] + cone.radius * (frame.first[2] * u + frame.second[2] * v),
        ];
        const actual = placeConeFoldPoint(placement, local);
        actual.forEach((value, index) => expect(value).toBeCloseTo(expected[index], 10));
      }
    }
  });

  test('the open endpoint is exactly the existing shifted solid-net mapping', () => {
    const cone = component(7.25);
    const positions: NetSurfacePosition[] = [
      side(0, 0),
      side(Math.PI / 3, 0.4),
      side(Math.PI, 0.75),
      { surface: 'base', u: 0.25, v: -0.5 },
    ];
    for (const position of positions) {
      const moving = coneFoldSurfacePoint(cone, position, 1);
      const endpoint = coneFoldEndpoint(cone, position);
      const flat = solidNetPoint(cone.net, { kind: 'cone', radius: 3, height: 4 }, position);
      expect(moving).not.toBeNull();
      expect(endpoint).not.toBeNull();
      expect(moving?.[0]).toBeCloseTo(flat?.[0] ?? NaN, 10);
      expect(moving?.[1]).toBeCloseTo(flat?.[1] ?? NaN, 10);
      expect(moving?.[2]).toBeCloseTo(0, 10);
      expect(endpoint).toEqual(flat ? [flat[0], flat[1], 0] : null);
    }
  });

  test('the material apex is fixed in world space and the path has no final jump', () => {
    const cone = component(7.25);
    const placement = coneFoldSourcePlacement(cone);
    if (!placement) throw new Error('Cone source placement was not produced');
    for (const progress of [0, 0.1, 0.35, 0.7, 0.999999, 1]) {
      const localApex = coneFoldSurfacePoint(cone, side(0, 1), progress);
      if (!localApex) throw new Error('Cone apex was not produced');
      const worldApex = placeConeFoldPoint(placement, localApex);
      worldApex.forEach((value, index) => expect(value).toBeCloseTo(cone.apex[index], 12));
    }

    const before = coneFoldSurfacePoint(cone, side(1.2, 0.4), 0.999999);
    const final = coneFoldSurfacePoint(cone, side(1.2, 0.4), 1);
    if (!before || !final) throw new Error('Cone side was not produced');
    expect(distance(
      placeConeFoldPoint(placement, before),
      placeConeFoldPoint(placement, final),
    )).toBeLessThan(1e-5);
  });

  test('the side metric is preserved over sizes, progress, angles, and slant shares', () => {
    for (const [radius, height] of [[1, 10], [3, 4], [8, 1]]) {
      const outcome = unfoldSolid({ kind: 'cone', radius, height });
      if (!outcome.ok) throw new Error(outcome.reason);
      const cone = { radius, net: outcome.net };
      const slant = Math.hypot(radius, height);
      const epsilon = 1e-5;
      for (const progress of [0, 0.2, 0.5, 0.85, 1]) {
        for (const around of [0.2, 1.3, 3.4, 5.8]) {
          for (const along of [0.1, 0.45, 0.8]) {
            const p = coneFoldSidePoint(cone, around, along, progress);
            const ds = coneFoldSidePoint(cone, around, along + epsilon, progress);
            const da = coneFoldSidePoint(cone, around + epsilon, along, progress);
            if (!p || !ds || !da) throw new Error('Cone point was not produced');
            expect(distance(p, ds) / epsilon).toBeCloseTo(slant, 5);
            expect(distance(p, da) / epsilon).toBeCloseTo(slant * (1 - along) * radius / slant, 5);
            const tangentS: Vec = [
              (ds[0] - p[0]) / epsilon,
              (ds[1] - p[1]) / epsilon,
              (ds[2] - p[2]) / epsilon,
            ];
            const tangentA: Vec = [
              (da[0] - p[0]) / epsilon,
              (da[1] - p[1]) / epsilon,
              (da[2] - p[2]) / epsilon,
            ];
            const dot = tangentS.reduce((sum, value, index) => sum + value * tangentA[index], 0);
            expect(Math.abs(dot)).toBeLessThan(2e-3);
          }
        }
      }
    }
  });

  test('the base remains a rigid disk and touches the moving sector rim', () => {
    const cone = component();
    const first = { surface: 'base', u: 0.2, v: -0.4 } as const;
    const second = { surface: 'base', u: -0.7, v: 0.1 } as const;
    const expected = cone.radius * Math.hypot(first.u - second.u, first.v - second.v);
    for (const progress of [0, 0.1, 0.35, 0.7, 1]) {
      const a = coneFoldSurfacePoint(cone, first, progress);
      const b = coneFoldSurfacePoint(cone, second, progress);
      const centre = coneFoldSurfacePoint(cone, { surface: 'base', u: 0, v: 0 }, progress);
      const sector = cone.net.sectors[0];
      const middle = (sector.from + sector.to) / 2;
      const hinge = {
        surface: 'base',
        u: Math.cos(middle + Math.PI),
        v: Math.sin(middle + Math.PI),
      } as const;
      const diskContact = coneFoldSurfacePoint(cone, hinge, progress);
      const sideContact = coneFoldSidePoint(cone, 3 * Math.PI / 2 - progress * Math.PI / 2, 0, progress);
      if (!a || !b || !centre || !diskContact || !sideContact) throw new Error('Cone base was not produced');
      expect(distance(a, b)).toBeCloseTo(expected, 10);
      expect(distance(centre, diskContact)).toBeCloseTo(cone.radius, 10);
      expect(distance(diskContact, sideContact)).toBeLessThan(1e-10);
    }
  });
});
